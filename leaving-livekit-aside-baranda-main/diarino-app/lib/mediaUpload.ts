import { CloudinaryUploadResult, UploadQuotaError, uploadToCloudinary } from "./cloudinary";
import { BunnyUnavailableError } from "./bunnyStream";
import { BUNNY_IMAGES_ENABLED, uploadImageToBunny } from "./bunnyImageUpload";

// ↔ نقطة الرفع الموحّدة للصور الجديدة: **Bunny حصريًا** (Edge Storage عبر bunny-image-upload). Cloudinary للعرض القديم فقط.
//   • الفيديو الجديد: Bunny Stream (lib/bunnyStream.ts uploadVideoToBunny).
//   • الملفات الصوتية (موسيقى الأدمن) ما زالت على Cloudinary (خارج قرار الصور/الفيديو).
//   • رجوع طارئ لـ Cloudinary عند تعذّر Bunny: EXPO_PUBLIC_CLOUDINARY_FALLBACK=1 (الافتراضى مغلق). تجاوز الحد اليومى لا يرجع أبدًا.
export const CLOUDINARY_FALLBACK = process.env.EXPO_PUBLIC_CLOUDINARY_FALLBACK === "1";

export type UploadedImage = CloudinaryUploadResult & { provider: "bunny" | "cloudinary" };

export async function uploadImage(uri: string): Promise<UploadedImage> {
  try {
    if (!BUNNY_IMAGES_ENABLED) throw new BunnyUnavailableError("bunny_images_disabled");
    const b = await uploadImageToBunny(uri);
    // شكل متوافق مع نتيجة Cloudinary حتى لا تتغير أماكن الاستدعاء؛ provider = "bunny" يمنع تسجيله فى سجل media (Cloudinary فقط).
    return {
      provider: "bunny", url: b.url, publicId: b.imageId, width: null, height: null, duration: null, thumbnailUrl: null,
      format: b.url.split(".").pop() ?? "jpg", bytes: b.bytes,
    };
  } catch (err) {
    if (err instanceof UploadQuotaError || !CLOUDINARY_FALLBACK || !(err instanceof BunnyUnavailableError)) throw err;
    console.warn("Bunny image upload unavailable; falling back to Cloudinary:", err);
    return { ...(await uploadToCloudinary(uri, "image")), provider: "cloudinary" };
  }
}
