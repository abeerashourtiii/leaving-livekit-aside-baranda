// ↔ حدود الوسائط الموحّدة (دوال/ثوابت صرفة — تُختبر فى scripts/test-units.mjs).
//   الحد الأقصى لمدة أى فيديو/ريل يُرفع فى التطبيق (مجانى أو ممول) = 3 دقائق (180 ثانية).
//   يُفرض فى: الواجهة (اختيار الملف) ← الدالة bunny-create-video (المدة المُعلنة + التحقق الفعلى من Bunny بعد الرفع mode "verify") ←
//   قاعدة البيانات (bunny_videos.too_long + triggers ترفض ربط فيديو تجاوز الحد بإعلان/إعلان ممول) — migration 20261221000000.
export const MAX_VIDEO_SEC = 180;
export const MAX_VIDEO_MS = MAX_VIDEO_SEC * 1000;

/** durationMs غير معروفة (undefined/null/0: الويب أحيانًا) ← false: لا نحكم هنا، والتحقق الفعلى بعد الرفع على الخادم. */
export function videoTooLong(durationMs: number | null | undefined): boolean {
  return typeof durationMs === "number" && durationMs > MAX_VIDEO_MS;
}
