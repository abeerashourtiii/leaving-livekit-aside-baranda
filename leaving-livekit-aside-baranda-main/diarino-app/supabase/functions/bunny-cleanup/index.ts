// @ts-nocheck
// supabase/functions/bunny-cleanup/index.ts
//
// حذف فيديوهات Bunny Stream نهائيًا عند حذف الإعلان/الريل أو استبدال فيديوه (مفتاح Bunny على الخادم فقط).
//
// الطابور (public.bunny_cleanup_queue) تملؤه triggers قاعدة البيانات داخل نفس معاملة الحذف/الاستبدال (migration 20261207000000_bunny_stream.sql)
// فيغطى *كل* المسارات: التطبيق، لوحة الأدمن، حذف الحساب (cascade). هذه الدالة:
//   mode "process" (الافتراضى): تعالج دفعة من الطابور — لكل فيديو: تتأكد أنه لم يعد مستخدمًا فى أى إعلان/مسودة (bunny_video_in_use)، ثم
//        DELETE عبر Bunny API. «not found» = نجاح. أى خطأ مؤقت = إعادة محاولة بتأخير متصاعد (5 دقائق × 2^المحاولة، حتى 8 محاولات).
//   mode "process_own": للمستخدم بعد حذفه إعلانًا: يعالج صفوفه هو فقط فورًا (بلا انتظار مهلة الساعة، مع نفس التحقق من الاستخدام).
//   mode "scan": فيديوهات يتيمة (أنشأها المستخدم ولم تُربط بإعلان/مسودة ≥ 48 ساعة). dryRun افتراضيًا (قائمة للمراجعة)، وdryRun:false يُدخلها للطابور.
//   mode "verify": يوثّق مدة الفيديوهات الحديثة (الحد الأقصى 3 دقائق) ويعلّم المتجاوز too_long.
//   mode "stats": أعداد الطابور.
// الصلاحية: process_own لأى مستخدم مسجَّل (صفوفه فقط)؛ والباقى برأس x-cleanup-secret = CLEANUP_CRON_SECRET (الجدولة) أو المشرف الرئيسى.
// صور «ريلز الصور» (Bunny Edge Storage — bunny-image-upload): تمر من نفس الطابور بمفتاح video_id = 'img:<uuid>' (migration 20261218000000):
//   in-use عبر bunny_image_in_use ثم DELETE من Storage (يتطلب أسرار Storage)، وفحص اليتامى (scan) يشملها أيضًا.
// الأسرار: BUNNY_STREAM_API_KEY, BUNNY_STREAM_LIBRARY_ID, CLEANUP_CRON_SECRET (اختيارى للجدولة — نفس سر cloudinary-cleanup)،
//   وللصور: BUNNY_STORAGE_ZONE, BUNNY_STORAGE_ACCESS_KEY, اختيارى BUNNY_STORAGE_HOST.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { serveWithCors } from "../_shared/cors.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const MAX_ATTEMPTS = 8;
const BACKOFF_MIN = 5; // دقائق × 2^المحاولة

async function deleteVideo(libraryId: string, apiKey: string, videoId: string): Promise<{ status: number; body: any }> {
  const res = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos/${encodeURIComponent(videoId)}`, {
    method: "DELETE",
    headers: { AccessKey: apiKey, Accept: "application/json" },
  });
  let body: any = null;
  try { body = await res.json(); } catch { /* بلا جسم */ }
  return { status: res.status, body };
}

const IMG_PREFIX = "img:";
// حذف صورة من Edge Storage: نقرأ مسارها من سجل الملكية (لا نبنيه من مدخلات خارجية).
async function deleteImage(service: any, imageId: string): Promise<{ status: number; message?: string }> {
  const zone = Deno.env.get("BUNNY_STORAGE_ZONE");
  const key = Deno.env.get("BUNNY_STORAGE_ACCESS_KEY");
  const host = (Deno.env.get("BUNNY_STORAGE_HOST") ?? "storage.bunnycdn.com").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!zone || !key) return { status: 501, message: "Bunny Storage secrets are not configured" };
  const { data: row } = await service.from("bunny_images").select("path").eq("image_id", imageId).maybeSingle();
  if (!row?.path) return { status: 404 };
  const res = await fetch(`https://${host}/${encodeURIComponent(zone)}/${row.path}`, { method: "DELETE", headers: { AccessKey: key } });
  return { status: res.status, message: res.ok ? undefined : await res.text().catch(() => "") };
}

serveWithCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const apiKey = Deno.env.get("BUNNY_STREAM_API_KEY");
  const libraryId = Deno.env.get("BUNNY_STREAM_LIBRARY_ID");
  if (!apiKey || !libraryId) return json({ error: "Bunny secrets are not configured" }, 501);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const service = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // ── الصلاحية ──
  let isSuper = false;
  let viaCron = false;
  let userId: string | null = null;
  const cronSecret = Deno.env.get("CLEANUP_CRON_SECRET");
  const given = req.headers.get("x-cleanup-secret");
  if (cronSecret && given && safeEqual(given, cronSecret)) {
    viaCron = true;
  } else {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);
    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: "Unauthorized" }, 401);
    userId = user.id;
    const { data: roleRow } = await service
      .from("user_roles").select("is_super_admin").eq("user_id", user.id).eq("role", "admin").eq("is_super_admin", true).maybeSingle();
    isSuper = !!roleRow;
  }

  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }
  const mode = String(body.mode ?? "process");
  if (!viaCron && !isSuper && mode !== "process_own") return json({ error: "Forbidden" }, 403);
  if (mode === "process_own" && !userId) return json({ error: "process_own requires a signed-in user" }, 400);

  // ───────────── stats ─────────────
  if (mode === "stats") {
    const { data } = await service.from("bunny_cleanup_queue").select("done_at, attempts, result, last_error");
    const rows = data ?? [];
    const pending = rows.filter((r: any) => !r.done_at);
    return json({
      pending: pending.length,
      failing: pending.filter((r: any) => r.attempts > 0 && r.last_error).length,
      gaveUp: pending.filter((r: any) => r.attempts >= MAX_ATTEMPTS).length,
      done: rows.filter((r: any) => r.done_at).length,
      deleted: rows.filter((r: any) => r.result === "deleted" || r.result === "not_found").length,
      skippedInUse: rows.filter((r: any) => r.result === "in_use_skipped").length,
    });
  }

  // ───────────── process / process_own ─────────────
  if (mode === "process" || mode === "process_own") {
    const limit = Math.min(Math.max(Number(body.limit ?? 25) || 25, 1), mode === "process_own" ? 50 : 100);
    const { data: claimed, error: claimError } = mode === "process_own"
      ? await service.rpc("claim_bunny_cleanup_for", { p_owner: userId, p_limit: limit })
      : await service.rpc("claim_bunny_cleanup", { p_limit: limit });
    if (claimError) {
      console.error("bunny-cleanup claim error:", claimError);
      return json({ error: "Failed to read cleanup queue" }, 500);
    }
    const summary = { claimed: (claimed ?? []).length, deleted: 0, notFound: 0, skippedInUse: 0, retry: 0, gaveUp: 0 };
    for (const row of claimed ?? []) {
      const finish = async (result: string) => {
        await service.from("bunny_cleanup_queue").update({ done_at: new Date().toISOString(), result, last_error: null }).eq("id", row.id);
      };
      const fail = async (message: string) => {
        const minutes = BACKOFF_MIN * Math.pow(2, Math.max(0, row.attempts - 1));
        await service.from("bunny_cleanup_queue").update({
          last_error: message.slice(0, 500),
          next_attempt_at: new Date(Date.now() + minutes * 60_000).toISOString(),
        }).eq("id", row.id);
        if (row.attempts >= MAX_ATTEMPTS) summary.gaveUp++; else summary.retry++;
        console.error(`bunny-cleanup: ${row.video_id} attempt ${row.attempts} failed: ${message}`);
      };
      try {
        if (String(row.video_id).startsWith(IMG_PREFIX)) {
          const imageId = String(row.video_id).slice(IMG_PREFIX.length);
          const { data: used, error: usedError } = await service.rpc("bunny_image_in_use", { p_image_id: imageId });
          if (usedError) { await fail(`in-use check failed: ${usedError.message}`); continue; }
          if (used) { await finish("in_use_skipped"); summary.skippedInUse++; continue; }
          const del = await deleteImage(service, imageId);
          if (del.status === 200 || del.status === 204) { await finish("deleted"); summary.deleted++; }
          else if (del.status === 404) { await finish("not_found"); summary.notFound++; }
          else { await fail(`Bunny Storage ${del.status}: ${del.message ?? "unknown error"}`); continue; }
          await service.from("bunny_images").delete().eq("image_id", imageId);
          continue;
        }
        const { data: inUse, error: inUseError } = await service.rpc("bunny_video_in_use", { p_video_id: row.video_id });
        if (inUseError) { await fail(`in-use check failed: ${inUseError.message}`); continue; }
        if (inUse) { await finish("in_use_skipped"); summary.skippedInUse++; continue; }

        const { status, body: res } = await deleteVideo(libraryId, apiKey, row.video_id);
        if (status === 200 || status === 204) {
          await finish("deleted"); summary.deleted++;
        } else if (status === 404) {
          await finish("not_found"); summary.notFound++;
        } else {
          await fail(`Bunny ${status}: ${res?.message ?? "unknown error"}`);
          continue;
        }
        await service.from("bunny_videos").delete().eq("video_id", row.video_id);
      } catch (e) {
        await fail(String(e?.message ?? e));
      }
    }
    return json({ mode, ...summary });
  }

  // ───────────── scan (يتامى) ─────────────
  if (mode === "scan") {
    const dryRun = body.dryRun !== false;
    const olderThanHours = Math.max(Number(body.olderThanHours ?? 48) || 48, 48);
    const limit = Math.min(Math.max(Number(body.limit ?? 200) || 200, 1), 1000);
    const { data, error } = await service.rpc("bunny_orphan_candidates", { p_older_than: `${olderThanHours} hours`, p_limit: limit });
    if (error) { console.error("bunny-cleanup scan error:", error); return json({ error: "Scan failed" }, 500); }
    const candidates = data ?? [];
    // صور يتيمة (best-effort: قبل تطبيق migration 20261218000000 تُتجاهل بلا خطأ).
    const { data: imgData } = await service.rpc("bunny_image_orphan_candidates", { p_older_than: `${olderThanHours} hours`, p_limit: limit });
    const imageCandidates = imgData ?? [];
    if (dryRun) return json({ mode, dryRun: true, count: candidates.length, sample: candidates.slice(0, 200), imageCount: imageCandidates.length, imageSample: imageCandidates.slice(0, 200) });
    let queued = 0;
    for (const c of imageCandidates) {
      const { error: e } = await service.rpc("bunny_enqueue_video", { p_video_id: `${IMG_PREFIX}${c.image_id}`, p_owner: c.owner_id, p_table: "bunny_images", p_source: c.image_id, p_reason: "orphan_scan" });
      if (!e) queued++;
    }
    for (const c of candidates) {
      const { error: e } = await service.rpc("bunny_enqueue_video", { p_video_id: c.video_id, p_owner: c.owner_id, p_table: "bunny_videos", p_source: c.video_id, p_reason: "orphan_scan" });
      if (!e) queued++;
    }
    return json({ mode, dryRun: false, queued });
  }

  // ───────────── verify ─────────────
  // الحد الأقصى لمدة الفيديو (3 دقائق): يفحص مدة الفيديوهات غير الموثّقة بعد (رُفعت قبل ≥10 دقائق وخلال 7 أيام) فى Bunny ويحدّث bunny_videos
  // (duration_sec/verified_at/too_long). too_long يمنع ربطه بإعلان جديد (trigger) أو إعلان ممول. لا يحذف شيئًا (الحذف الفورى يتم وقت الرفع عبر bunny-create-video verify).
  if (mode === "verify") {
    const limit = Math.min(Math.max(Number(body.limit ?? 25) || 25, 1), 100);
    const maxSec = Number(Deno.env.get("BUNNY_MAX_VIDEO_SEC") ?? "180") || 180;
    const { data: rows, error: rowsError } = await service
      .from("bunny_videos").select("video_id")
      .is("verified_at", null)
      .lt("created_at", new Date(Date.now() - 10 * 60_000).toISOString())
      .gt("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
      .order("created_at", { ascending: true }).limit(limit);
    if (rowsError) return json({ error: rowsError.message }, 500);
    let checked = 0, tooLong = 0, unknown = 0;
    for (const r of rows ?? []) {
      const res = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos/${encodeURIComponent(r.video_id)}`, { headers: { AccessKey: apiKey, Accept: "application/json" } });
      if (!res.ok) { unknown++; continue; }
      const v = await res.json();
      const length = Number(v.length ?? 0);
      if (!(length > 0)) { unknown++; continue; }
      const long = length > maxSec;
      await service.from("bunny_videos").update({ duration_sec: Math.round(length), verified_at: new Date().toISOString(), too_long: long }).eq("video_id", r.video_id);
      checked++;
      if (long) tooLong++;
    }
    return json({ mode, checked, tooLong, unknown });
  }

  return json({ error: `Unknown mode: ${mode}` }, 400);
});
