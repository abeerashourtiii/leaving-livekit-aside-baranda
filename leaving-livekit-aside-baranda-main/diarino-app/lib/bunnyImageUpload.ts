import { Platform } from "react-native";
import { supabase } from "./supabase";
import { UploadQuotaError } from "./cloudinary";
import { BUNNY_STRICT, BunnyUnavailableError } from "./bunnyStream";
import { BUNNY_IMAGE_MAX_BYTES, isBunnyImageUrl, sniffImageMime } from "./bunnyImage";

// ↔ رفع صور «ريلز الصور» إلى Bunny (Edge Storage + CDN) عبر الدالة bunny-image-upload — بدل Cloudinary. نفس الكود على أندرويد/آيفون/الويب/APK.
//   • مفعّل افتراضيًا لكل الصور الجديدة؛ EXPO_PUBLIC_BUNNY_IMAGES=0 يعطّله (طوارئ).
//   • لو الدالة غير مهيّأة (501/404) أو تعذّر الاتصال/الحجم أكبر من الحد ← BunnyUnavailableError. المستدعى هو `uploadImage` (lib/mediaUpload.ts):
//     لا رجوع لـ Cloudinary إلا مع EXPO_PUBLIC_CLOUDINARY_FALLBACK=1. تجاوز الحد اليومى = UploadQuotaError (لا رجوع أبدًا).
//   • بعد 501/404 لا نعيد المحاولة لمدة 10 دقائق (لا استدعاءات ضائعة مع كل صورة).
//   • الويب: تصغير بالـ canvas (أطول ضلع 1600px، JPEG 0.82) قبل الرفع. الموبايل: الملف كما اختاره المستخدم (الـ picker يضغطه بجودة 0.8)،
//     والعرض مصغَّر عبر Bunny Optimizer (lib/bunnyImage.ts).
export const BUNNY_IMAGES_ENABLED = process.env.EXPO_PUBLIC_BUNNY_IMAGES !== "0";
export { BUNNY_STRICT as BUNNY_IMAGES_STRICT };

const WEB_MAX_SIDE = 1600;
let unavailableUntil = 0;

export type BunnyImageResult = { url: string; imageId: string; bytes: number };

// ↔ v68: خطأ رفع مصنَّف (يبقى BunnyUnavailableError فلا تتغير قواعد الرجوع/الحد اليومى) مع كود دقيق وحالة HTTP ورسالة الخادم — تُعرض للمستخدم عبر lib/uploadErrors.ts
//   بدل «حاول مرة أخرى» العامة. code: cannot_read_image | empty_image | image_too_large | unsupported_image_type | bunny_images_disabled | bunny_images_unavailable |
//   network | http_<status> | incomplete_response.
export class BunnyImageUploadError extends BunnyUnavailableError {
  code: string; status?: number; detail?: string; bytes?: number;
  constructor(code: string, opts: { status?: number; detail?: string; bytes?: number } = {}) {
    super(`${code}${opts.status ? ` (${opts.status})` : ""}${opts.detail ? `: ${opts.detail}` : ""}`);
    this.name = "BunnyImageUploadError";
    this.code = code; this.status = opts.status; this.detail = opts.detail; this.bytes = opts.bytes;
  }
}

// أول 16 بايت لفحص النوع: arrayBuffer() أولًا، ثم بديل عبر fetch لو لم تتوفر على هذا الجهاز (بعض إصدارات React Native).
async function readHead(blob: Blob, uri: string): Promise<Uint8Array> {
  try {
    const part = blob.slice(0, 16) as Blob & { arrayBuffer?: () => Promise<ArrayBuffer> };
    if (typeof part.arrayBuffer === "function") return new Uint8Array(await part.arrayBuffer());
  } catch { /* نجرّب البديل */ }
  const buf = await (await fetch(uri)).arrayBuffer();
  return new Uint8Array(buf.slice(0, 16));
}

async function webDownscale(blob: Blob): Promise<Blob> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") return blob;
  try {
    const bmp = await createImageBitmap(blob);
    const scale = Math.min(1, WEB_MAX_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && blob.size <= 2_500_000) { bmp.close?.(); return blob; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return blob;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const out: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.82));
    return out && out.size < blob.size ? out : blob;
  } catch {
    return blob; // أى فشل فى التصغير: نرفع الأصل
  }
}

/** يرفع صورة (file:// على الموبايل، blob:/data: على الويب) إلى Bunny ويرجّع رابطها. راجع الشروط أعلاه. */
export async function uploadImageToBunny(uri: string): Promise<BunnyImageResult> {
  if (!BUNNY_IMAGES_ENABLED) throw new BunnyImageUploadError("bunny_images_disabled");
  if (Date.now() < unavailableUntil) throw new BunnyImageUploadError("bunny_images_unavailable");

  let blob: Blob;
  try {
    blob = await (await fetch(uri)).blob();
  } catch (e) {
    throw new BunnyImageUploadError("cannot_read_image", { detail: e instanceof Error ? e.message : undefined });
  }
  if (Platform.OS === "web") blob = await webDownscale(blob);
  if (!blob.size) throw new BunnyImageUploadError("empty_image");
  if (blob.size > BUNNY_IMAGE_MAX_BYTES) throw new BunnyImageUploadError("image_too_large", { bytes: blob.size }); // الحد 8MB (يطابق الدالة)
  // نوع الملف من بايتاته (HEIC وغيره غير مدعوم ← يلزم JPEG/PNG/WEBP).
  let head: Uint8Array;
  try { head = await readHead(blob, uri); } catch (e) { throw new BunnyImageUploadError("cannot_read_image", { detail: e instanceof Error ? e.message : undefined }); }
  const mime = sniffImageMime(head);
  if (!mime) throw new BunnyImageUploadError("unsupported_image_type", { bytes: blob.size });

  const { data, error } = await supabase.functions.invoke<{ url?: string; imageId?: string; bytes?: number }>("bunny-image-upload", {
    body: blob,
    headers: { "Content-Type": mime },
  });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const status = ctx?.status;
    // رسالة الخادم (JSON { error }) إن وُجدت — مثل "Failed to store image" أو "Bunny image storage is not configured".
    let detail: string | undefined;
    try { const j = await ctx?.clone().json(); detail = typeof j?.error === "string" ? j.error : undefined; } catch { /* بلا جسم */ }
    if (status === 429) throw new UploadQuotaError();
    if (status === 501 || status === 404) unavailableUntil = Date.now() + 10 * 60_000;
    if (!status) throw new BunnyImageUploadError("network", { detail: error.message });
    throw new BunnyImageUploadError(`http_${status}`, { status, detail });
  }
  if (!data?.url || !isBunnyImageUrl(data.url) || !data.imageId) throw new BunnyImageUploadError("incomplete_response", { detail: data?.url ? "url_not_recognized" : "no_url" });
  return { url: data.url, imageId: data.imageId, bytes: data.bytes ?? blob.size };
}
