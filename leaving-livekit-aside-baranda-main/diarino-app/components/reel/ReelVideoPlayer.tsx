import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { Platform, StyleSheet } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { acquireKeepAwake, releaseKeepAwake } from "../../lib/keepAwake";
import { isAppForeground, setPiPActive, registerPiPArmed, notePlayback, takePiPResumePosition, applyPiPDismissal, subscribePiPDismissed, subscribePiPSessionReset } from "../../lib/pipState";
import { useEventListener } from "expo";
import { usePiPPreference } from "../../lib/hooks/usePiPPreference";
import { recordVideoSeconds, useVideoMeter } from "../../lib/videoDataMeter";
import { applyReelBufferOptions } from "../../lib/videoBuffer";
import { bunnyMp4Url, bunnyNextMp4Step, bunnyQualityUri, isBunnyUrl } from "../../lib/bunny";
import { getVideoQuality, useVideoQuality } from "../../lib/hooks/useVideoQuality";
import { VideoProcessingNotice } from "../shared/VideoProcessingNotice";
import { lockWebSound, useWebSoundUnlocked } from "../../lib/webAutoplay";

export type ReelVideoPlayerHandle = { seekToPct: (pct: number) => void };

type Props = {
  uri: string;
  isActive: boolean;
  paused: boolean;
  speed: number; // ↔ 0.75–2 (سرعة المستخدم المختارة، أو 2 أثناء الضغط المطوّل)
  autoAdvance: boolean;
  muted: boolean;
  onPosition: (currentSec: number, durationSec: number) => void;
  onFinished: () => void;
  // ↔ بيتنده لما الفيديو يبدأ يشتغل فعليًا (أول مرة isPlaying = true) —
  // ReelCard بيستخدمه يشيل صورة البوستر اللي فوق الفيديو (لحد وقتها
  // الـ VideoView الأصلية بتبقى سودا)، فمفيش وميض أسود عند الوصول لريل.
  onPlayingChange?: (isPlaying: boolean) => void;
  // ↔ بيتنده لما المستخدم يقفل نافذة PiP العائمة بزر ✕ (مش بزر التوسيع): الريل وقف بصوته،
  // وReelCard بيحوّل حالته لـ "متوقف" فلما المستخدم يرجع للتطبيق يلاقيه واقف (زى يوتيوب).
  onPiPClosed?: () => void;
  // ↔ بعد إغلاق PiP بـ ✕ ورجوع المستخدم للتطبيق: جلسة جديدة من 0:00 — ReelCard بيشيل حالة «متوقف» اللى حطّها onPiPClosed فالريل يشتغل من البداية.
  onSessionReset?: () => void;
  /** ↔ ملاءمة الفيديو داخل صندوقه: contain (الافتراضى) أو cover عند مدّ الصندوق لأسفل (قصّ جانبى طفيف). ReelCard يحدّدها ويطابقها على البوستر. */
  contentFit?: "contain" | "cover";
};

// ↔ ترقية expo-av → expo-video (طلب المستخدم — الميزة 2: PiP). العنصر ده
// بيحل محل <Video> بتاعت expo-av فى ReelCard.tsx بالظبط بنفس السلوك
// (كتم/تمرير تلقائي/سرعة 2x/تتبع الموضع/اكتشاف الانتهاء)، زائد PiP حقيقي
// عبر allowsPictureInPicture — أول مرة الخاصية دي بقت شغالة فعليًا فى
// التطبيق (كانت قبل كده مجرد تفضيل متخزّن بدون تشغيل فعلي، شوف
// usePiPPreference.ts).
//
// ↔ ليه فى كومبوننت منفصل: useVideoPlayer() هوك، ومينفعش يتنده شرطيًا
// جوه ReelCard (اللي بس بيعمل mount لعنصر الفيديو الحقيقي لما
// isNearActive تكون true). عزل الهوك هنا جوه كومبوننت بيتعمله mount/
// unmount بالكامل حسب isNearActive بيحل المشكلة من غير ما يخالف قواعد
// الـ Hooks.
export const ReelVideoPlayer = forwardRef<ReelVideoPlayerHandle, Props>(function ReelVideoPlayer(
  { uri, isActive, paused, speed, autoAdvance, muted, onPosition, onFinished, onPlayingChange, onPiPClosed, onSessionReset, contentFit = "contain" },
  ref
) {
  const { preference: pipPreference } = usePiPPreference();
  // ↔ حالة التشغيل الفعلية — عشان PiP التلقائى (الخروج من التطبيق) يشتغل بس والريل شغّال، زى يوتيوب (شوف startsPictureInPictureAutomatically تحت).
  const [isPlayingNow, setIsPlayingNow] = useState(false);
  // ↔ الشاشة ما تنطفيش والريل شغّال (زى يوتيوب): نفعّل «إبقاء الشاشة مضاءة» طول ما الريل نشط + مش موقوف + بيشتغل فعلًا (أو بيتحمّل)،
  // ونفكّه فورًا لما يتوقف/ينتهى/يخرج من الشاشة أو يتفك المشغّل — فالشاشة تنام عادى بعدها (مفيش استنزاف بطارية والتطبيق ما بيفضلش صاحى).
  // أندرويد: FLAG_KEEP_SCREEN_ON (إذن WAKE_LOCK موجود)، آيفون: idleTimerDisabled، الويب: Screen Wake Lock API (لو المتصفح بيدعمها).
  const keepAwakeTag = useRef(`baranda-reel-${Math.random().toString(36).slice(2, 10)}`).current;
  const [isLoadingNow, setIsLoadingNow] = useState(false);
  // ↔ الفيديو خلص (playToEnd) ← مفيش PiP تلقائى. ما بنعتمدش على «بيشتغل دلوقتى» عشان لحظة خروج التطبيق أندرويد بيوقّف المشغّل
  // مؤقتًا (auto-pause) وكان ده بيقلب الخاصية false لحظة بدء PiP فيفشل اختيار «مالك» النافذة العائمة فيتعرض التطبيق كله مصغّرًا
  // والفيديو يقف. دلوقتى الخاصية ثابتة طالما الريل نشط وغير موقوف يدويًا ولم ينتهِ.
  const [ended, setEnded] = useState(false);
  // ↔ استئناف بعد PiP: لو المشغّل اتعمل من جديد بعد الخروج من النافذة العائمة (الشاشة/الـ Activity أُعيد بناؤها) نكمّل من نفس الثانية
  //   اللى كان واقف عندها لحظة دخول PiP بدل البداية من 0:00. لقطة فى الذاكرة (lib/pipState.ts) تُسلَّم مرة واحدة ولنفس الفيديو فقط،
  //   وفى التشغيل العادى = null فلا يتغيّر أى سلوك.
  const [resumeAt] = useState<number | null>(() => takePiPResumePosition(uri));
  const resumeAppliedRef = useRef(false);
  // ↔ جودة الفيديو (Bunny): مصدر البداية يحترم الجودة المختارة فى الجلسة (الكروت اللى بتتركّب بعد الاختيار). غير Bunny = uri كما هو.
  const startUriRef = useRef<string | null>(null);
  if (startUriRef.current === null) {
    const q = getVideoQuality();
    startUriRef.current = isBunnyUrl(uri) && q !== "auto" ? (bunnyQualityUri(uri, Platform.OS, q) ?? uri) : uri;
  }
  const player = useVideoPlayer(startUriRef.current, (p) => {
    p.loop = !autoAdvance;
    // ↔ مهم: timeUpdateEventInterval بيبقى 0 افتراضيًا فى expo-video (يعني
    // event الـ "timeUpdate" مش بيتبعت خالص من غير ما نحدده صراحةً) —
    // بدونها شريط الـ seek كان هيفضل واقف على 0:00 طول الوقت، من غير أي
    // خطأ ظاهر فى الكونسول يوضح السبب.
    p.timeUpdateEventInterval = 0.25;
    // ↔ إصلاح "الصوت بيتغيّر عند التسريع": على أندرويد قيمة preservesPitch
    // الافتراضية فى الكود الأصلى لـ expo-video هى false (عكس التوثيق) — يعني
    // عند 2x الصوت كان بيتسرّع مع ارتفاع طبقته (صوت رفيع/مختلف عن الأصلي).
    // بنفعّلها صراحةً (تصحيح الطبقة) فالصوت المسرَّع هو نفس الصوت الأصلي بنفس
    // الطبقة والجرس، بس أسرع — على أندرويد وآيفون والويب والـ APK.
    p.preservesPitch = true;
    // ↔ D1: حجم التخزين المسبق حسب الدور (نشط ~11ث / جار ~2.5ث) — بحارس لو الخاصية غير متاحة.
    applyReelBufferOptions(p, isActive);
  });
  // ↔ D1: لما يتغيّر دور المشغّل (جار ← نشط أو العكس) نحدّث حجم التخزين فورًا.
  useEffect(() => { applyReelBufferOptions(player, isActive); }, [player, isActive]);

  // ↔ نفس الـ workaround اللي كان موجود مع expo-av: لما الفيديو يوصل
  // لآخره من غير loop (autoAdvance مفعّل)، الـ player بيفضل واقف عند آخر
  // فريم ومبيرجعش لأول تلقائيًا — فلو المستخدم رجع لنفس الريل ده تانى،
  // finishedRef بيسجّل إننا محتاجين نرجّع currentTime لصفر قبل ما نشغّله.
  const finishedRef = useRef(false);

  // ↔ إصلاح "توقف شريط الـ seek عند إعادة الريل تلقائيًا": باغ موثّق فى
  // expo-video نفسها (expo/expo#34700 على أندرويد، #37299 على آيفون) —
  // عند لحظة اللف التلقائي (loop)، player.duration وplayer.currentTime
  // ممكن يترجعوا قيمة غلط لحظيًا (duration بيبقى 0 مثلاً) قبل ما يستقروا
  // تانى. من غير الحماية دي، onPosition(currentSec, 0) كانت بتتبعت لحظة
  // اللف، فـ ReelSeekBar بيحسب النسبة (currentSec/duration) بقيمة duration
  // صفر ويجمّد الشريط. الحل: بنحتفظ بآخر duration صحيحة (أكبر من صفر)
  // اتسجلت فعلاً، وبنفضل نبعتها حتى لو الحدث الحالي رجع قيمة فاسدة مؤقتًا.
  const lastGoodDurationRef = useRef(0);

  useEffect(() => { player.loop = !autoAdvance; }, [player, autoAdvance]);
  // ↔ الويب: يبدأ الفيديو مكتومًا لحد أول تفاعل من المستخدم (سياسة Autoplay فى المتصفحات) فيشتغل تلقائيًا من أول مرة؛ بعدها يتبع `muted` العادى.
  //   خارج الويب webSoundUnlocked دايمًا true فلا يتغيّر شىء. (الـ useEffect بعده يعيد play() لو اتغيّر الكتم على الويب.)
  const webSoundUnlocked = useWebSoundUnlocked();
  const effectiveMuted = muted || !webSoundUnlocked;
  useEffect(() => {
    player.muted = effectiveMuted;
    if (Platform.OS === "web" && isActive && !paused) { try { player.play(); } catch { /* المشغّل اتفكّ */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, effectiveMuted]);
  // ↔ الترتيب مهم: preservesPitch الأول وبعدين playbackRate (أندرويد بيحسب
  // PlaybackParameters(speed, pitch) عند كل تغيير). speedRef بيخلّينا نعيد
  // تطبيق نفس القيمتين لحظة التشغيل كمان (بعض المنصات بترجّع المعدّل/الطبقة
  // الافتراضيين بعد تحميل المصدر أو بعد pause/play).
  const speedRef = useRef(speed);
  useEffect(() => {
    speedRef.current = speed;
    player.preservesPitch = true;
    player.playbackRate = speed;
  }, [player, speed]);

  useEffect(() => {
    const shouldPlay = isActive && !paused;
    if (shouldPlay) {
      if (finishedRef.current) {
        finishedRef.current = false;
        player.currentTime = 0;
      }
      player.preservesPitch = true;
      player.playbackRate = speedRef.current;
      player.play();
    } else {
      player.pause();
    }
  }, [player, isActive, paused]);

  // ↔ الويب: لو الريل النشط (بصوت) ما بدأش خلال ~1.5 ثانية رغم جاهزيته، المتصفح رفض التشغيل بصوت → نرجع للتشغيل المكتوم مع زر الصوت.
  const playingRef = useRef(false);
  playingRef.current = isPlayingNow;
  useEffect(() => {
    if (Platform.OS !== "web" || !isActive || paused || effectiveMuted || ended) return;
    const id = setTimeout(() => {
      if (!playingRef.current && player.status === "readyToPlay") lockWebSound();
    }, 1500);
    return () => clearTimeout(id);
  }, [player, isActive, paused, effectiveMuted, ended]);

  // ↔ إغلاق نافذة PiP بزر ✕ لازم يوقّف الريل وصوته. السبب إن الإغلاق بيوصل للتطبيق بنفس حدث
  // "التوسيع" (onPictureInPictureStop) وكان الصوت بيكمّل شغال فى الخلفية. الفرق بين الحالتين:
  // بعد التوسيع التطبيق بيرجع للواجهة، وبعد الإغلاق بيفضل فى الخلفية — فبنستنى لحظة (لحد ما
  // حالة التطبيق تستقر) ونوقف الـ player لو لسه فى الخلفية. أندرويد كمان عنده إيقاف أصلى فى
  // patches/expo-video+2.0.6.patch (PiPSessionFragment.onStop) — دى الحماية الثانية للمنصات كلها.
  const pipStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (pipStopTimerRef.current) clearTimeout(pipStopTimerRef.current);
  }, []);
  // ↔ إنهاء الجلسة عند إغلاق PiP بـ ✕ (مشترك بين كل مصادر الاكتشاف): إيقاف + تصفير الموضع 0:00 + إبلاغ ReelCard.
  //   (مسح الاستئناف المحفوظ وعلامة «أُغلقت النافذة» فى applyPiPDismissal — lib/pipState.ts.)
  const finishSession = () => {
    try { player.pause(); player.currentTime = 0; } catch { /* الـ player اتفكّ */ }
    onPiPClosed?.();
  };
  const finishSessionRef = useRef(finishSession);
  finishSessionRef.current = finishSession;
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onSessionResetRef = useRef(onSessionReset);
  onSessionResetRef.current = onSessionReset;
  // ↔ أى إغلاق ✕ مكتشَف (حدث/علامة native على أندرويد، حقل dismissed على آيفون، أو الفحص الاحتياطى) يوقف الريل النشط ويصفّره فورًا.
  useEffect(() => subscribePiPDismissed(() => { if (isActiveRef.current) finishSessionRef.current(); }), []);
  // ↔ المستخدم رجع للتطبيق بعد ✕ (شاشة الريلز بدأت جلسة جديدة): لو ده لسه الريل النشط يبدأ من 0:00 ويشتغل، بدل ما يفضل واقف.
  useEffect(() => subscribePiPSessionReset(() => {
    if (!isActiveRef.current) return;
    onSessionResetRef.current?.();
    try { player.currentTime = 0; if (!pausedRef.current) player.play(); } catch { /* الـ player اتفكّ */ }
  }), [player]);

  const handlePiPStop = (event?: unknown) => {
    setPiPActive(false);
    if (pipStopTimerRef.current) clearTimeout(pipStopTimerRef.current);
    // ↔ آيفون: patches/expo-video+2.0.6.patch بيضيف dismissed للحدث (true = ✕ لأن «استعادة الواجهة» ما اتطلبتش، false = توسيع). القرار native
    //   فبيصلّح حالة تجمّد JS بعد ✕ (التطبيق بيتعلّق فى الخلفية قبل ما المؤقّت يشتغل). لو القيمة موجودة نعتمد عليها بدل الفحص بالمؤقّت.
    const ne = (event as { nativeEvent?: { dismissed?: unknown }; dismissed?: unknown } | undefined);
    const flag = ne?.nativeEvent?.dismissed ?? ne?.dismissed;
    if (flag === true) { applyPiPDismissal(); return; }
    if (flag === false) return; // توسيع — الريل يكمّل عادى
    // ↔ احتياطى (أندرويد/الويب أو نسخة بدون patch): آيفون بيفحص مرتين (600ms ثم 700ms) قبل ما نعتبرها «إغلاق ✕». أندرويد: فحص واحد.
    //   أندرويد عنده كمان اكتشاف native دائم (MainActivity.kt) فالفحص هنا مجرد طبقة إضافية.
    const checks = Platform.OS === "ios" ? [600, 700] : [600];
    const check = (i: number) => {
      pipStopTimerRef.current = setTimeout(() => {
        pipStopTimerRef.current = null;
        if (isAppForeground()) return; // رجع للتطبيق (توسيع) — الريل يكمّل عادى
        if (i + 1 < checks.length) { check(i + 1); return; }
        applyPiPDismissal();
      }, checks[i]);
    };
    check(0);
  };

  // ↔ إصلاح «بعض الريلز بتتعطل ومبتشتغلش»: لو تحميل الفيديو فشل (شبكة ضعيفة/انقطاع لحظى/decoder مشغول) الـ player كان بيفضل
  // فى حالة error والريل واقف على البوستر للأبد. دلوقتى بنعيد تحميل نفس المصدر تلقائيًا (لحد 3 محاولات بفاصل متزايد)،
  // وبنعيد المحاولة كمان لما الريل يبقى هو النشط. لما يتحمّل بنجاح العدّاد بيتصفّر.
  const retryCountRef = useRef(0);
  // ↔ فيديو Bunny لسه بيترمّز (404 فى أول دقائق بعد النشر): رسالة «جاري المعالجة» فوق المشغّل مع الاستمرار فى إعادة المحاولة تلقائيًا، بدل شاشة سودا صامتة.
  const [processing, setProcessing] = useState(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (retryTimerRef.current) clearTimeout(retryTimerRef.current); }, []);
  // ↔ Bunny Stream: الفيديو الجديد قد لا يكون انتهى ترميزه بعد (HLS/MP4 يرجّع 404 لثوانٍ إلى دقائق بعد الرفع) فنعيد المحاولة لفترة أطول (حتى 12 مرة كل 4ث)
  //   بدل 3 محاولات سريعة. وعلى الويب (MP4 fallback) لو درجة 720p غير متاحة لهذا الفيديو (مصدر أصغر) ننزل 480p ثم 360p بعد محاولات متكرّرة.
  const bunnySource = isBunnyUrl(uri);
  const MAX_RETRIES = bunnySource ? 12 : 3;
  // ↔ «جودة الفيديو» (قائمة •••): stepRef = درجة MP4 الثابتة المستخدمة الآن (null = Auto: HLS على الموبايل / سلسلة 720p على الويب).
  //   عند تغيير الجودة نستبدل المصدر فورًا ونكمّل من نفس الثانية (seekBackRef يُطبَّق عند readyToPlay). لو الدرجة غير متاحة لهذا الفيديو
  //   (مصدره أصغر) ينزل تلقائيًا للأعلى المتاح (720→480→360→240) ثم Auto بدون خطأ أو شاشة سوداء.
  const { quality } = useVideoQuality();
  const bunnyResRef = useRef(720);
  const stepRef = useRef<number | null>(typeof quality === "number" && bunnySource ? quality : null);
  const seekBackRef = useRef<number | null>(null);
  // ↔ بعد أى replace() للمصدر (تغيير الجودة/نزول درجة/إعادة محاولة) الويب لا يُصدر حدث readyToPlay جديد وplay() الفورى بيتلغى بالتحميل الجديد
  //   فكان الفيديو بيقف. نعيد الأمر بعد لحظات لو لسه المفروض يشتغل ولم يبدأ.
  const replayAfterSwap = () => {
    [350, 1200, 2800].forEach((ms) => setTimeout(() => {
      // بدون فحص player.playing: على الويب replace() يضبطها true مسبقًا (قيمة قديمة).
      try { if (isActiveRef.current && !pausedRef.current) player.play(); } catch { /* الـ player اتفكّ */ }
    }, ms));
  };
  const qualityFirstRun = useRef(true);
  useEffect(() => {
    if (qualityFirstRun.current) { qualityFirstRun.current = false; return; }
    if (!bunnySource) return;
    stepRef.current = typeof quality === "number" ? quality : null;
    if (retryTimerRef.current) { clearTimeout(retryTimerRef.current); retryTimerRef.current = null; }
    retryCountRef.current = 0;
    bunnyResRef.current = 720;
    let at = 0;
    try { at = player.currentTime || 0; } catch { /* الـ player اتفكّ */ }
    seekBackRef.current = at > 0.3 ? at : null;
    try {
      player.replace(bunnyQualityUri(uri, Platform.OS, quality) ?? uri);
      if (isActive && !paused) player.play();
    } catch { /* الـ player اتفكّ */ }
    replayAfterSwap();
    armWatch(2500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);
  const sourceForRetry = () => {
    if (bunnySource && stepRef.current != null) return bunnyMp4Url(uri, stepRef.current) ?? uri;
    if (bunnySource && Platform.OS === "web" && retryCountRef.current >= 6 && retryCountRef.current % 2 === 0) {
      const next = bunnyNextMp4Step(bunnyResRef.current);
      if (next) { bunnyResRef.current = next; }
    }
    return bunnySource && Platform.OS === "web" && bunnyResRef.current !== 720 ? (bunnyMp4Url(uri, bunnyResRef.current) ?? uri) : uri;
  };
  const reloadSource = () => {
    try {
      player.replace(sourceForRetry());
      if (isActive && !paused) player.play();
    } catch { /* الـ player اتفكّ */ }
    replayAfterSwap();
  };
  // ↔ معالجة فشل تحميل المصدر (حدث error أو watchdog):
  //   • جودة ثابتة (Bunny): ننزل فورًا للدرجة الأقل المتاحة (720→480→360→240) ثم Auto (HLS/720p) — بلا رسالة ولا شاشة سودا.
  //   • غير ذلك: إعادة محاولة (Bunny أثناء الترميز: حتى 12×4ث مع رسالة المعالجة؛ الباقى 3 محاولات سريعة).
  //   ⚠ على الويب expo-video لا يُصدر حدث error جديد لو الحالة ظلّت error (فشل متتالٍ) ← بعد كل إعادة تحميل نسلّح watchdog يفحص player.status
  //   ويكمل السلسلة، وإلا كانت تقف عند ثانى فشل.
  const watchRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armWatch = (ms: number) => {
    if (watchRef.current) clearTimeout(watchRef.current);
    watchRef.current = setTimeout(() => {
      watchRef.current = null;
      let st = "";
      try { st = player.status; } catch { return; }
      if (st === "error" && !retryTimerRef.current) handleError();
    }, ms);
  };
  useEffect(() => () => { if (watchRef.current) clearTimeout(watchRef.current); }, []);
  const handleError = () => {
    if (bunnySource && stepRef.current != null) {
      const next = bunnyNextMp4Step(stepRef.current);
      stepRef.current = next;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        try {
          player.replace(next ? (bunnyMp4Url(uri, next) ?? uri) : (bunnyQualityUri(uri, Platform.OS, "auto") ?? uri));
          if (isActive && !paused) player.play();
        } catch { /* الـ player اتفكّ */ }
        replayAfterSwap();
        armWatch(2500);
      }, 250);
      return;
    }
    if (bunnySource) setProcessing(true);
    if (retryCountRef.current >= MAX_RETRIES) return;
    retryCountRef.current += 1;
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      reloadSource();
      armWatch(2500);
    }, bunnySource ? 4000 : 600 * retryCountRef.current);
  };
  useEventListener(player, "statusChange", (payload) => {
    setIsLoadingNow(payload.status === "loading");
    if (payload.status === "error") { handleError(); return; }
    if (bunnySource && payload.status === "readyToPlay") setProcessing(false);
    if (payload.status === "readyToPlay") {
      if (seekBackRef.current != null) {
        const at = seekBackRef.current;
        seekBackRef.current = null;
        try { player.currentTime = at; } catch { /* الـ player اتفكّ */ }
      }
      retryCountRef.current = 0;
      if (resumeAt != null && !resumeAppliedRef.current) {
        resumeAppliedRef.current = true;
        try { player.currentTime = resumeAt; } catch { /* الـ player اتفكّ */ }
      }
      return;
    }
  });
  useEffect(() => {
    if (isActive && player.status === "error") {
      retryCountRef.current = 0;
      reloadSource();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  useEffect(() => {
    if (resumeAt == null || resumeAppliedRef.current) return;
    if (player.status === "readyToPlay") {
      resumeAppliedRef.current = true;
      try { player.currentTime = resumeAt; } catch { /* الـ player اتفكّ */ }
    }
  }, [player, resumeAt]);

  useEventListener(player, "playingChange", (payload) => {
    setIsPlayingNow(payload.isPlaying);
    if (payload.isPlaying) setEnded(false);
    onPlayingChange?.(payload.isPlaying);
  });

  // (الـ keep-awake: الـ effects تحت بعد حساب isLoadingNow)
  useEventListener(player, "playToEnd", () => {
    setEnded(true);
    if (autoAdvance) finishedRef.current = true;
    onFinished();
  });

  useEventListener(player, "timeUpdate", (payload) => {
    if (player.duration > 0) lastGoodDurationRef.current = player.duration;
    if (isActive) notePlayback(uri, payload.currentTime);
    onPosition(payload.currentTime, lastGoodDurationRef.current);
  });

  // ↔ D3: عدّاد بيانات الفيديو (أدمن فقط): نأخذ عيّنة كل 3 ثوانٍ (المشغّلات المتوقفة المجاورة لا تُطلق timeUpdate لكنها تحمّل) وعند الإزالة.
  //   القراءة defensive: bufferedPosition قد لا تكون متاحة فى expo-video 2.0.6 فنكتفى بـ currentTime كحد أدنى.
  const { enabled: meterOn } = useVideoMeter();
  useEffect(() => {
    if (!meterOn) return;
    const sample = () => {
      try {
        const p = player as unknown as { bufferedPosition?: number; currentTime?: number };
        recordVideoSeconds(uri, Math.max(Number(p.bufferedPosition) || 0, Number(p.currentTime) || 0));
      } catch { /* المشغّل اتفكّ */ }
    };
    sample();
    const id = setInterval(sample, 3000);
    return () => { sample(); clearInterval(id); };
  }, [meterOn, player, uri]);

  const pipArmed = pipPreference !== "declined" && isActive && !paused && !ended;
  useEffect(() => {
    if (!pipArmed) return;
    registerPiPArmed(1);
    return () => registerPiPArmed(-1);
  }, [pipArmed]);

  const wantsAwake = isActive && !paused && (isPlayingNow || isLoadingNow);
  useEffect(() => {
    if (wantsAwake) acquireKeepAwake(keepAwakeTag);
    else releaseKeepAwake(keepAwakeTag);
  }, [wantsAwake, keepAwakeTag]);
  useEffect(() => () => releaseKeepAwake(keepAwakeTag), [keepAwakeTag]);

  useImperativeHandle(ref, () => ({
    seekToPct(pct: number) {
      if (!player.duration) return;
      finishedRef.current = false;
      player.currentTime = Math.max(0, Math.min(1, pct)) * player.duration;
      // ↔ الريل لازم *يستأنف* من نقطة إفلات الكرة: بنطلب التشغيل صراحةً بعد ضبط الموضع (بعض الـ players —
      //   الويب خصوصًا، وأحيانًا أثناء buffering على أندرويد/آيفون — بترجع لحالة "متوقف" بعد تغيير currentTime).
      //   ReelCard بيشيل حالة الإيقاف (paused/scrubbing) فى نفس اللحظة، فالـ effect تحت كمان بيشغّله.
      player.play();
    },
  }), [player]);

  return (
    <>
    <VideoView
      player={player as unknown as ComponentProps<typeof VideoView>["player"]}
      style={StyleSheet.absoluteFill}
      contentFit={contentFit}
      nativeControls={false}
      // ↔ إصلاح "إيقاف/استمرار الريل شغّال على الويب بس، مش شغّال على
      // الـ APK/أندرويد/آيفون": باغ موثّق فى expo-video (expo/expo#30275،
      // #34630) — الـ VideoView الأصلية (SurfaceView على أندرويد) بتفضل
      // دايمًا فوق فى ترتيب استقبال اللمس على المنصات الأصلية بغض النظر
      // عن ترتيب الـ JSX، حتى لو الـ Pressable الشفاف بتاع "اضغط للإيقاف/
      // التشغيل" فى ReelCard.tsx متعرّف بعدها فى الكود (يعني المفروض يبقى
      // فوقها). ده اللي كان بيمنع الضغطة توصل للـ Pressable على المنصات
      // الأصلية بس — الويب (react-native-web) بيرندر VideoView كعنصر DOM
      // عادي محترم لترتيب العناصر، عشان كده كانت شغالة هناك بس.
      // pointerEvents="none" هنا بيمنع VideoView من إنها تاخد أي لمسة
      // أصلاً (مش محتاجينها؛ nativeControls أصلاً false)، فاللمس كله
      // بيوصل للـ Pressable اللي فوقها زي المفروض على كل المنصات.
      pointerEvents="none"
      // ↔ الميزة 2 (PiP): مفعّلة بس لو المستخدم وافق صراحةً من مودال
      // "عرض التطبيق فوق التطبيقات الأخرى" (شوف PictureInPictureModal.tsx)
      // — مش مفعّلة بشكل افتراضي لكل الفيديوهات.
      allowsPictureInPicture={pipPreference !== "declined"}
      // ↔ الخروج من التطبيق يفتح النافذة العائمة *بس لو الريل شغّال فعلًا* (isActive + مش موقوف + بيشتغل/بيتحمّل).
      // لو المستخدم وقف الريل قبل ما يخرج (أو الفيديو خلص) مفيش PiP والتطبيق يتقفل للخلفية عادى زى يوتيوب. أندرويد 12+: بيتحوّل
      // لـ setAutoEnterEnabled(false) فمفيش دخول تلقائى؛ آيفون: نفس الخاصية على AVPictureInPictureController.
      startsPictureInPictureAutomatically={pipArmed}
      // ↔ شاشة الريلز بتثبّت ارتفاع الريل والريل النشط طول مدة PiP (شوف lib/pipState.ts) عشان
      // نافذة PiP تفضل بتعرض نفس الريل بدل ما تتبدّل أو تتوقف.
      onPictureInPictureStart={() => setPiPActive(true)}
      onPictureInPictureStop={handlePiPStop}
    />
    {bunnySource && processing && isActive ? <VideoProcessingNotice compact /> : null}
    </>
  );
});
