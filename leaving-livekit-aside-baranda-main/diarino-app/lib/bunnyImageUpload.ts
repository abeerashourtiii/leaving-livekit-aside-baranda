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
  if (!BUNNY_IMAGES_ENABLED) throw new BunnyUnavailableError("bunny_images_disabled");
  if (Date.now() < unavailableUntil) throw new BunnyUnavailableError("bunny_images_unavailable");

  let blob: Blob;
  try {
    blob = await (await fetch(uri)).blob();
  } catch {
    throw new BunnyUnavailableError("cannot_read_image");
  }
  if (Platform.OS === "web") blob = await webDownscale(blob);
  if (!blob.size) throw new BunnyUnavailableError("empty_image");
  if (blob.size > BUNNY_IMAGE_MAX_BYTES) throw new BunnyUnavailableError("image_too_large"); // Cloudinary يصغّر عند العرض
  // نوع الملف من بايتاته (HEIC وغيره غير مدعوم ← Cloudinary).
  const head = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  const mime = sniffImageMime(head);
  if (!mime) throw new BunnyUnavailableError("unsupported_image_type");

  const { data, error } = await supabase.functions.invoke<{ url?: string; imageId?: string; bytes?: number }>("bunny-image-upload", {
    body: blob,
    headers: { "Content-Type": mime },
  });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 429) throw new UploadQuotaError();
    if (status === 501 || status === 404) unavailableUntil = Date.now() + 10 * 60_000;
    throw new BunnyUnavailableError(`bunny-image-upload failed${status ? ` (${status})` : ""}`);
  }
  if (!data?.url || !isBunnyImageUrl(data.url) || !data.imageId) throw new BunnyUnavailableError("incomplete bunny-image-upload response");
  return { url: data.url, imageId: data.imageId, bytes: data.bytes ?? blob.size };
}
