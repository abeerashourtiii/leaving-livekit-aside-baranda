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
//   mode "stats": أعداد الطابور.
// الصلاحية: process_own لأى مستخدم مسجَّل (صفوفه فقط)؛ والباقى برأس x-cleanup-secret = CLEANUP_CRON_SECRET (الجدولة) أو المشرف الرئيسى.
// الأسرار: BUNNY_STREAM_API_KEY, BUNNY_STREAM_LIBRARY_ID, CLEANUP_CRON_SECRET (اختيارى للجدولة — نفس سر cloudinary-cleanup).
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
    if (dryRun) return json({ mode, dryRun: true, count: candidates.length, sample: candidates.slice(0, 200) });
    let queued = 0;
    for (const c of candidates) {
      const { error: e } = await service.rpc("bunny_enqueue_video", { p_video_id: c.video_id, p_owner: c.owner_id, p_table: "bunny_videos", p_source: c.video_id, p_reason: "orphan_scan" });
      if (!e) queued++;
    }
    return json({ mode, dryRun: false, queued });
  }

  return json({ error: `Unknown mode: ${mode}` }, 400);
});
