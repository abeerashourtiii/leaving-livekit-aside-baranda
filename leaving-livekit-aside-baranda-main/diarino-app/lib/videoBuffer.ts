// ↔ D1 + «تشغيل فورى»: ضبط التخزين المسبق (buffer) لكل مشغّل ريل حسب دوره، وبدء التشغيل بأقل انتظار ممكن:
//   • الريل النشط: ~11 ثانية قدّامه (تشغيل سلس بلا توقف).
//   • الجيران (التالى +1 و+2 قدّام، والسابق): ~5 ثوانٍ قدّامهم — بحجم ≈ 1–2 ميجابايت بمعدل 1.5–3Mbps — يكفى لبدء لحظى عند السحب إليهم
//     دون هدر بيانات على ريلز يتخطاها المستخدم سريعًا (يتحمّلوا فى الخلفية وهو بيشوف الريل الحالى لأن مشغّلاتهم بتتركّب مسبقًا — ReelCard/PRELOAD_AHEAD).
//   • بدء سريع (Fast-Start): الفيديو يبدأ فور وصول أول بيانات بدل انتظار تخزين كبير:
//       - أندرويد: `minBufferForPlayback` (= bufferForPlaybackMs وbufferForPlaybackAfterRebufferMs فى ExoPlayer). ⚠ فى expo-video 2.0.6 القيمة
//         بتتحوّل لـ long مباشرة بدون ضرب فى 1000 (فالافتراضى 2 = 2ms فعليًا)، وأى قيمة أكبر من هدف الـ buffer بتتقصّ لهدف الـ buffer نفسه
//         (يعنى تمرير 500 كان هيخلّى الانتظار = 5 ثوانٍ!). عشان كده بنثبّتها على 1 (≈ 1ms = أقل انتظار آمن، نفس سلوك الافتراضى) صراحةً.
//       - آيفون: `waitsToMinimizeStalling = false` فيبدأ AVPlayer التشغيل فور الجاهزية بدل ما ينتظر تقدير شبكة (ده سبب انتظار شائع على iOS).
// الخاصية player.bufferOptions (expo-video) تُضبط فقط إن كانت موجودة على المشغّل (حارس للنسخ التى لا تدعمها) وبـ try/catch فلا تُسقط التشغيل.
export const ACTIVE_FORWARD_BUFFER_SEC = 11;
export const NEIGHBOR_FORWARD_BUFFER_SEC = 5;
export const FAST_START_MIN_BUFFER = 1;

type MaybeBufferPlayer = { bufferOptions?: Record<string, unknown> } | null | undefined;

export function applyReelBufferOptions(player: unknown, isActive: boolean): boolean {
  const p = player as MaybeBufferPlayer;
  if (!p || typeof p !== "object" || !("bufferOptions" in p)) return false; // النسخة المثبّتة لا تدعمها
  try {
    p.bufferOptions = {
      ...(p.bufferOptions ?? {}),
      preferredForwardBufferDuration: isActive ? ACTIVE_FORWARD_BUFFER_SEC : NEIGHBOR_FORWARD_BUFFER_SEC,
      minBufferForPlayback: FAST_START_MIN_BUFFER,
      waitsToMinimizeStalling: false,
    };
    return true;
  } catch (err) {
    console.warn("[videoBuffer] bufferOptions rejected:", err);
    return false;
  }
}
