// @ts-nocheck
// supabase/functions/bunny-image-upload/index.ts
//
// رفع **كل الصور الجديدة** (ريلز الصور، صور الإعلانات، البانرات، المساحات الإعلانية، الشعارات، البروفايل، الدردشة، صورة الإعلان الممول…) إلى Bunny — مفتاح Bunny لا يخرج من هنا أبدًا.
//   ⚠ Bunny Stream مكتبة فيديو فقط ولا تستضيف صورًا؛ الصور تُخزَّن فى Bunny Edge Storage (Storage Zone) وتُخدَّم عبر Pull Zone (CDN).
//   POST (جسم الطلب = بايتات الصورة الخام، Content-Type: image/jpeg | image/png | image/webp) → { url, imageId, path, bytes }
//
// الشروط: جلسة غير مجهولة + حد يومى لكل مستخدم (bump_upload_quota — نفس عدّاد رفع الوسائط) + فحص بايتات الملف (JPEG/PNG/WEBP فقط) وحجم ≤ 8MB
//   + تسجيل الملكية فى public.bunny_images (يُستخدم لحذف الصور عند حذف الإعلان وفحص اليتامى — bunny-cleanup).
// المسار: ri/<userId>/<imageId>.<ext> (التطبيق يتعرّف على الروابط من هذا الشكل: lib/bunnyImage.ts).
//
// الأسرار (supabase secrets set):
//   BUNNY_STORAGE_ZONE            اسم الـ Storage Zone
//   BUNNY_STORAGE_ACCESS_KEY      كلمة مرور المنطقة (Password — ليس Read-only password)
//   BUNNY_IMAGE_CDN_HOSTNAME      نطاق الـ Pull Zone المرتبط بالمنطقة (مثل shahir-img.b-cdn.net أو نطاق مخصّص)
//   اختيارى: BUNNY_STORAGE_HOST (الافتراضى storage.bunnycdn.com؛ لمنطقة غير Falkenstein مثل ny.storage.bunnycdn.com)،
//            BUNNY_UPLOAD_DAILY_LIMIT (نفس حد الفيديو: الافتراضى UPLOAD_DAILY_LIMIT أو 60).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { serveWithCors } from "../_shared/cors.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const MAX_BYTES = 8 * 1024 * 1024;

// نوع الصورة الحقيقى من البايتات الأولى (لا نثق بـ Content-Type القادم من العميل).
export function sniffImage(b: Uint8Array): { ext: "jpg" | "png" | "webp"; mime: string } | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

serveWithCors(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const zone = Deno.env.get("BUNNY_STORAGE_ZONE");
  const accessKey = Deno.env.get("BUNNY_STORAGE_ACCESS_KEY");
  const cdnHost = (Deno.env.get("BUNNY_IMAGE_CDN_HOSTNAME") ?? "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const storageHost = (Deno.env.get("BUNNY_STORAGE_HOST") ?? "storage.bunnycdn.com").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!zone || !accessKey || !cdnHost) {
    console.error("bunny-image-upload: Bunny Storage secrets are not configured");
    return json({ error: "Bunny image storage is not configured" }, 501);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Missing Authorization header" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);
  if (user.is_anonymous) return json({ error: "Registered account required" }, 403);

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES) return json({ error: "File too large" }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length) return json({ error: "Empty body" }, 400);
  if (bytes.length > MAX_BYTES) return json({ error: "File too large" }, 413);
  const kind = sniffImage(bytes);
  if (!kind) return json({ error: "Unsupported image type (JPEG, PNG or WEBP only)" }, 415);

  const service = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: adminRow } = await service.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").maybeSingle();
  const baseLimit = Number(Deno.env.get("BUNNY_UPLOAD_DAILY_LIMIT") ?? Deno.env.get("UPLOAD_DAILY_LIMIT") ?? "60") || 60;
  const limit = adminRow ? baseLimit * 10 : baseLimit;
  const { data: allowed, error: quotaError } = await service.rpc("bump_upload_quota", { p_user: user.id, p_limit: limit });
  if (quotaError) {
    console.error("bunny-image-upload quota error:", quotaError);
    return json({ error: "Failed to verify upload quota" }, 500);
  }
  if (!allowed) return json({ error: "Daily upload limit reached", reason: "quota" }, 429);

  const imageId = crypto.randomUUID();
  const path = `ri/${user.id}/${imageId}.${kind.ext}`;
  const put = await fetch(`https://${storageHost}/${encodeURIComponent(zone)}/${path}`, {
    method: "PUT",
    headers: { AccessKey: accessKey, "Content-Type": "application/octet-stream" },
    body: bytes,
  });
  if (!put.ok) {
    console.error("bunny-image-upload: storage PUT failed", put.status, await put.text().catch(() => ""));
    return json({ error: "Failed to store image" }, 502);
  }

  // نطاق الـ CDN يُسجَّل لتتحقق قاعدة البيانات من روابط الصور (is_bunny_image_url — migration 20261219000000). فشله لا يوقف الرفع.
  await service.from("bunny_media_hosts").upsert({ host: cdnHost.toLowerCase(), kind: "image" }, { onConflict: "host", ignoreDuplicates: true }).then(() => {}, () => {});

  const { error: insertError } = await service.from("bunny_images").insert({ image_id: imageId, owner_id: user.id, path, bytes: bytes.length });
  if (insertError) {
    console.error("bunny-image-upload: ledger insert failed", insertError);
    // لا نترك ملفًا بلا مالك مسجّل (لا يُحذف لاحقًا): نحذفه فورًا.
    await fetch(`https://${storageHost}/${encodeURIComponent(zone)}/${path}`, { method: "DELETE", headers: { AccessKey: accessKey } }).catch(() => {});
    return json({ error: "Failed to register image" }, 500);
  }

  return json({ url: `https://${cdnHost}/${path}`, imageId, path, bytes: bytes.length });
});
