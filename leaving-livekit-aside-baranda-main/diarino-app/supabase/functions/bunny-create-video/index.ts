// @ts-nocheck
// supabase/functions/bunny-create-video/index.ts
//
// Bunny Stream — إنشاء فيديو وإصدار توقيع رفع TUS آمن (فيديوهات الريلز الجديدة). مفتاح Bunny لا يخرج من هنا أبدًا.
//
//   POST {}                         → ينشئ فيديو فارغًا فى مكتبة Bunny ويرجّع بيانات الرفع المباشر من التطبيق/الويب (TUS) + روابط التشغيل.
//   POST { mode: "status", videoId } → حالة الترميز لفيديو يملكه المستخدم (اختيارى — للتحقق من الجاهزية).
//
// الشروط: جلسة غير مجهولة + حد يومى لكل مستخدم (bump_upload_quota، نفس عدّاد رفع الوسائط) + تسجيل ملكية الفيديو فى public.bunny_videos
//   (يمنع ربط إعلان بفيديو مستخدم آخر ويحدّد أصحاب الفيديوهات لفحص اليتامى).
// ما يتولّاه Bunny بعد الرفع: ضغط الفيديو ومعالجة HDR وتوليد جودات HLS (360/480/720) + نسخة MP4 + صورة الغلاف تلقائيًا (إعدادات المكتبة: docs/bunny-stream.md).
//
// الأسرار (supabase secrets set): BUNNY_STREAM_API_KEY, BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_CDN_HOSTNAME (مثل vz-xxxxxxxx-xxx.b-cdn.net)،
//   اختيارى: BUNNY_UPLOAD_DAILY_LIMIT (الافتراضى = UPLOAD_DAILY_LIMIT أو 60)، BUNNY_TUS_EXPIRE_SECONDS (الافتراضى 21600 = 6 ساعات).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { serveWithCors } from "../_shared/cors.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// توقيع رفع TUS لدى Bunny: SHA256_HEX(libraryId + apiKey + expirationTime + videoId)
export async function tusSignature(libraryId: string, apiKey: string, expire: number, videoId: string): Promise<string> {
  return sha256Hex(`${libraryId}${apiKey}${expire}${videoId}`);
}

serveWithCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const apiKey = Deno.env.get("BUNNY_STREAM_API_KEY");
  const libraryId = Deno.env.get("BUNNY_STREAM_LIBRARY_ID");
  const cdnHost = (Deno.env.get("BUNNY_STREAM_CDN_HOSTNAME") ?? "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!apiKey || !libraryId || !cdnHost) {
    console.error("bunny-create-video: Bunny secrets are not configured");
    return json({ error: "Bunny Stream is not configured" }, 501);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Missing Authorization header" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);
  if (user.is_anonymous) return json({ error: "Registered account required" }, 403);

  let body: { mode?: string; videoId?: string; title?: string } = {};
  try { body = await req.json(); } catch { body = {}; }
  const service = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // ───────────── status ─────────────
  if (body.mode === "status") {
    const videoId = String(body.videoId ?? "");
    if (!/^[0-9a-fA-F-]{8,64}$/.test(videoId)) return json({ error: "Invalid videoId" }, 400);
    const { data: own } = await service.from("bunny_videos").select("video_id").eq("video_id", videoId).eq("owner_id", user.id).maybeSingle();
    if (!own) return json({ error: "Not found" }, 404);
    const res = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos/${videoId}`, { headers: { AccessKey: apiKey, Accept: "application/json" } });
    if (!res.ok) return json({ error: "Bunny status failed", status: res.status }, 502);
    const v = await res.json();
    // status: 0 created, 1 uploaded, 2 processing, 3 transcoding, 4 finished, 5 error, 6 upload failed, 7 jit-segmenting, 8 jit-playlists
    return json({ status: v.status, ready: v.status === 4 || v.status === 3, encodeProgress: v.encodeProgress ?? null, availableResolutions: v.availableResolutions ?? null, width: v.width ?? null, height: v.height ?? null, length: v.length ?? null });
  }

  // ───────────── create ─────────────
  const { data: adminRow } = await service.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
  const baseLimit = Number(Deno.env.get("BUNNY_UPLOAD_DAILY_LIMIT") ?? Deno.env.get("UPLOAD_DAILY_LIMIT") ?? "60") || 60;
  const limit = adminRow ? baseLimit * 10 : baseLimit;
  const { data: allowed, error: quotaError } = await service.rpc("bump_upload_quota", { p_user: user.id, p_limit: limit });
  if (quotaError) {
    console.error("bunny-create-video quota error:", quotaError);
    return json({ error: "Failed to verify upload quota" }, 500);
  }
  if (!allowed) return json({ error: "Daily upload limit reached", reason: "quota" }, 429);

  const title = String(body.title ?? "reel").replace(/[^\p{L}\p{N} _.\-]/gu, "").slice(0, 80) || "reel";
  const createRes = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos`, {
    method: "POST",
    headers: { AccessKey: apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ title: `${user.id.slice(0, 8)}-${title}` }),
  });
  if (!createRes.ok) {
    console.error("bunny-create-video: create failed", createRes.status, await createRes.text().catch(() => ""));
    return json({ error: "Failed to create video" }, 502);
  }
  const created = await createRes.json();
  const videoId = String(created.guid ?? "");
  if (!videoId) return json({ error: "Bunny returned no video id" }, 502);

  const { error: insertError } = await service.from("bunny_videos").insert({ video_id: videoId, library_id: String(libraryId), owner_id: user.id, title });
  if (insertError) {
    console.error("bunny-create-video: ledger insert failed", insertError);
    // لا نترك فيديو بلا مالك مسجّل (كان سيُرفض عند ربطه بإعلان): نحذفه فورًا.
    await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos/${videoId}`, { method: "DELETE", headers: { AccessKey: apiKey } }).catch(() => {});
    return json({ error: "Failed to register video" }, 500);
  }

  const expireSeconds = Math.max(600, Number(Deno.env.get("BUNNY_TUS_EXPIRE_SECONDS") ?? "21600") || 21600);
  const expire = Math.floor(Date.now() / 1000) + expireSeconds;
  const signature = await tusSignature(String(libraryId), apiKey, expire, videoId);
  return json({
    videoId,
    libraryId: String(libraryId),
    tusEndpoint: "https://video.bunnycdn.com/tusupload",
    authorizationSignature: signature,
    authorizationExpire: expire,
    cdnHostname: cdnHost,
    hlsUrl: `https://${cdnHost}/${videoId}/playlist.m3u8`,
    mp4Url: `https://${cdnHost}/${videoId}/play_720p.mp4`,
    thumbnailUrl: `https://${cdnHost}/${videoId}/thumbnail.jpg`,
  });
});
