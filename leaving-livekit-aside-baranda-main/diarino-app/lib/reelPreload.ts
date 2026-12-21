// ↔ التحميل المسبق الموفّر للميزانية للريلز (Bunny Stream bandwidth) — دوال/ثوابت صرفة بلا استيرادات (تُختبر فى scripts/test-units.mjs).
//   المبدأ: نجهّز فقط الريل التالى (+1) والذى يليه (+2) وبأول ~5–8 ثوانٍ منهما فقط؛ باقى الفيديو لا يُسحب إلا لما المستخدم يوصل للريل فعلًا.
//     • +1: مشغّله يتركّب فورًا (سرعة فورية عند أول سحبة).
//     • +2: يتركّب بعد ما المستخدم «يستقر» على الريل الحالى PRELOAD_DWELL_MS — فالتمرير السريع عبر ريلز كتير لا يحمّل شيئًا للريلز اللى بيعدّيها.
//     • لا تحميل للريل السابق (PRELOAD_BEHIND = 0): الرجوع له إجراء من المستخدم نفسه.
//   كمية البيانات لكل ريل جار: HLS (موبايل) ≈ أول قطعتين (~5–8ث) عبر preferredForwardBufferDuration (lib/videoBuffer.ts)، والويب: تسخين Range
//   لأول WARM_BYTES_BUNNY (≈ 5–8ث من MP4) فى lib/reelWarmup.ts.
export const PRELOAD_AHEAD = 2;
export const PRELOAD_BEHIND = 0;
export const PRELOAD_DWELL_MS = 1200;
/** تأخير بدء تسخين الـ CDN بعد الوصول لريل (يُلغى لو المستخدم تخطّاه قبلها). أول تشغيل بلا تأخير. */
export const WARM_DEBOUNCE_MS = 900;
/** حجم تسخين ملف MP4 من Bunny: ≈ 5–8 ثوانٍ من 720p (نحو 1.5MB). */
export const WARM_BYTES_BUNNY = 1_500_000;

/** هل يُركَّب مشغّل الفيديو لهذا الريل؟ settledIndex = آخر ريل استقر عليه المستخدم لمدة PRELOAD_DWELL_MS. */
export function isNearActiveIndex(index: number, activeIndex: number, settledIndex: number): boolean {
  const d = index - activeIndex;
  if (d < -PRELOAD_BEHIND || d > PRELOAD_AHEAD) return false;
  return d <= 1 || settledIndex === activeIndex;
}
