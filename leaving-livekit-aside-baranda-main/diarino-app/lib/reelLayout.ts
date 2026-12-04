// ↔ ارتفاع صندوق الفيديو الرأسى فى كارت الريل (دالة نقية قابلة للاختبار): الفيديو الرأسى (نسبة < 1) بعرض الكارت ارتفاعه الطبيعى = العرض ÷ النسبة،
//   ويُمَدّ لأسفل ليشغل المساحة الموفّرة بعد تقليص فواصل الجزء الأسود: حدّه السفلى أعلى صف الـ seek (reelHeight − (bottomOffset + rowHeight))،
//   بحدّ أقصى تكبير maxZoom (قصّ جانبى طفيف بـ cover). لا يتجاوز ارتفاع الكارت أبدًا، ولا يُمَدّ إن كان أطول أصلًا من الحدّ المطلوب.
//   العريض/المجهول النسبة ← height = null (بلا تغيير). extended = هل مُدّ فعلًا (يستعمل cover بدل contain).
export type ReelVideoBox = { base: number | null; height: number | null; extended: boolean };

export function computeReelVideoBox(p: {
  cardW: number; videoAspect: number | null; reelHeight: number; bottomOffset: number; rowHeight: number; maxZoom: number;
}): ReelVideoBox {
  const { cardW, videoAspect, reelHeight, bottomOffset, rowHeight, maxZoom } = p;
  if (videoAspect == null || !(videoAspect > 0) || videoAspect >= 1 || !(cardW > 0)) return { base: null, height: null, extended: false };
  const base = cardW / videoAspect;
  const fill = reelHeight - (bottomOffset + rowHeight);
  const wanted = base < fill ? Math.min(fill, base * Math.max(1, maxZoom)) : base;
  const height = Math.min(reelHeight, wanted);
  return { base, height, extended: height > base + 0.5 };
}
