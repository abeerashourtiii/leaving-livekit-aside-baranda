import { UploadQuotaError, CloudinaryUploadError } from "./cloudinary";
import { BunnyImageUploadError } from "./bunnyImageUpload";
import { VideoTooLongError } from "./bunnyStream";

// ↔ v68: رسالة خطأ رفع دقيقة بدل «حاول مرة أخرى» العامة: السبب بالعربى/الإنجليزى + الكود (حالة HTTP أو كود داخلى) لتسهيل التشخيص.
//   مثال: «تعذر رفع الملف — الصورة أكبر من 8MB (حجمها 11.2MB). اختر صورة أصغر.  [image_too_large]».
export function describeUploadError(err: unknown, t: (k: string) => string): string {
  const mb = (n?: number) => (n ? (n / 1048576).toFixed(1) : "?");
  const withCode = (msg: string, code: string) => `${msg}\n[${code}]`;
  if (err instanceof UploadQuotaError) return withCode(t("وصلت للحد اليومي لرفع الملفات، حاول غدًا."), "429");
  if (err instanceof CloudinaryUploadError) return withCode(err.message, err.code);
  if (err instanceof VideoTooLongError) return withCode(t("الحد الأقصى لمدة الفيديو ٣ دقائق."), "video_too_long");
  if (err instanceof BunnyImageUploadError) {
    const c = err.code; const st = err.status;
    switch (c) {
      case "image_too_large": return withCode(`${t("الصورة أكبر من 8MB")} (${t("حجمها")} ${mb(err.bytes)}MB). ${t("اختر صورة أصغر.")}`, c);
      case "unsupported_image_type": return withCode(t("نوع الصورة غير مدعوم (المقبول: JPEG أو PNG أو WEBP). جرّب صورة أخرى."), c);
      case "cannot_read_image": return withCode(`${t("تعذر قراءة الصورة من الجهاز. اختر صورة أخرى.")}${err.detail ? ` (${err.detail})` : ""}`, c);
      case "empty_image": return withCode(t("الملف المختار فارغ. اختر صورة أخرى."), c);
      case "network": return withCode(`${t("تعذر الاتصال بخادم رفع الصور. تحقق من الإنترنت وحاول مرة أخرى.")}${err.detail ? ` (${err.detail})` : ""}`, c);
      case "bunny_images_disabled":
      case "bunny_images_unavailable": return withCode(t("خدمة رفع الصور غير متاحة مؤقتًا. حاول بعد قليل."), c);
      case "incomplete_response": return withCode(t("استجابة غير مكتملة من خادم رفع الصور."), `${c}${err.detail ? `:${err.detail}` : ""}`);
      default: break;
    }
    const detail = err.detail ? ` — ${err.detail}` : "";
    if (st === 401) return withCode(`${t("انتهت جلسة الدخول. سجّل الدخول من جديد ثم حاول.")}${detail}`, "401");
    if (st === 403) return withCode(`${t("الرفع يتطلب حسابًا مسجَّلًا (ليس زائرًا).")}${detail}`, "403");
    if (st === 404 || st === 501) return withCode(`${t("خدمة رفع الصور غير مفعّلة على الخادم (bunny-image-upload).")}${detail}`, String(st));
    if (st === 413) return withCode(t("الصورة أكبر من الحد المسموح (8MB). اختر صورة أصغر."), "413");
    if (st === 415) return withCode(t("نوع الصورة غير مدعوم (المقبول: JPEG أو PNG أو WEBP)."), "415");
    if (st && st >= 500) return withCode(`${t("خطأ فى خادم رفع الصور")}${detail}`, String(st));
    return withCode(`${t("تعذر رفع الصورة")}${detail}`, c);
  }
  // أى خطأ آخر (مثلًا فيديو Bunny): نعرض الاسم/الرسالة الفعلية بدل نص عام.
  if (err instanceof Error) return withCode(`${t("خطأ غير متوقع")}: ${err.message || err.name}`, err.name || "error");
  return withCode(t("حاول مرة أخرى."), "unknown");
}
