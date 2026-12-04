import { useEffect, useRef, useState } from "react";
import { I18nManager, View, Text, Pressable, StyleSheet, PanResponder, GestureResponderEvent, PanResponderGestureState, ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useReelControlsBottomOffset, REEL_SEEK_ROW_HEIGHT } from "../../lib/uiConstants";
import { physicalSide } from "../../lib/rtl";

// ↔ .reel-seek-bar / .reel-seek-track — شريط تقدّم الوقت (زي أي مشغّل
// فيديو) بيفضل بنفس الترتيب البصري دايمًا (تشغيل → الوقت الحالي → الشريط
// → المدة الكاملة، من اليسار لليمين) فى اللغتين، بدل ما ينعكس مع RTL —
// نفس المنطق المستخدم فى شريط المهام العائم (_floating-tab-bar.tsx):
// flexDirection صريح بيلغي أثر الـ auto-mirroring بدل ما يعتمد عليه.
const FIXED_ROW_DIRECTION = I18nManager.isRTL ? "row-reverse" : "row";

// ↔ خلفية الشريط شفافة بالكامل (المحتوى/الفيديو ظاهر من خلفه على كل المنصات)، فالعناصر فوقه
// (الوقت/الأيقونة/المسار/الكرة) بألوان فاتحة ثابتة مع ظل خفيف عشان تفضل مقروءة فوق أي فيديو،
// بغض النظر عن ثيم التطبيق (فاتح/داكن) — الشريط بيتعرض فوق فيديو دايمًا مش فوق خلفية الثيم.
const CONTROL_COLOR = "#FFFFFF";
const CONTROL_SHADOW = "rgba(0,0,0,0.6)";

// ↔ إصلاح "كرة/شريط الـ seek بيتحركوا فى الاتجاه المعاكس للسحب فى
// العربي (أندرويد/آيفون/الـ APK فقط)": نفس فئة العطل الموثّقة فوق فى
// physicalSide()/ReelActionRail، بس هنا على خاصية "left" الحرفية بتاعة
// الشريط الأخضر (fill) والكرة (thumb) نفسهم، مش على flexDirection.
// Yoga بتقلب left↔right تلقائيًا لأي عنصر position:absolute لما
// I18nManager.isRTL شغالة — فـ "left: pct%" (اللي المفروض يعني "المسافة
// المقطوعة من نقطة البداية الفعلية على الشمال") كانت بترندر فعليًا كـ
// "right: pct%" (المسافة من اليمين)، فكل ما pct تزيد (سحب ناحية النهاية)
// كانت الكرة تتحرك فعليًا ناحية اليسار (بعيد عن اليمين) — عكس الاتجاه
// المطلوب بالظبط. الحل: نحسب مقدّمًا أنهي خاصية حرفية (left/right) لازم
// نكتبها عشان النتيجة النهائية، بعد أي قلب تلقائي محتمل، تفضل "شمال =
// بداية الريل دايمًا" ثابتة على كل المنصات (بنفس فكرة physicalSide()،
// وbtrue لأن الاتجاه المطلوب هنا ثابت ومش تابع للغة، زي FIXED_ROW_DIRECTION).
const TRACK_ORIGIN_SIDE = physicalSide(true);
// ↔ نفس فكرة railLeft/railRight فى ReelActionRail.tsx بالظبط: أنماط
// جاهزة مسبقًا لكل حافة بدل computed key، عشان يفضل التحقق من الأنواع
// (TypeScript) سليم 100% زي باقي المشروع.
const trackOriginStyle = TRACK_ORIGIN_SIDE === "left" ? { left: 0 } : { right: 0 };
function trackPositionStyle(pctValue: number): ViewStyle {
  return TRACK_ORIGIN_SIDE === "left" ? { left: `${pctValue * 100}%` } : { right: `${pctValue * 100}%` };
}
// ↔ transform: translateX هندسي بحت (مش منطقي) وثابت الاتجاه على كل
// المنصات — لما نرسو العنصر بـ "right: X%" بدل "left: X%" (حالة الـ
// RTL الأصلية فوق)، اتجاه الإزاحة المطلوب لتوسيط العنصر فوق نقطته
// بيتقلب هندسيًا (لازم نزيح يمين مش شمال)، فبنعكس إشارة الإزاحة تبعًا
// لأنهي حافة احنا مرسيين عليها فعليًا.
const CENTER_SIGN = TRACK_ORIGIN_SIDE === "left" ? -1 : 1;

function formatTime(seconds: number): string {
  if (!seconds || isNaN(seconds)) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

type Props = {
  currentSec: number;
  durationSec: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (pct: number) => void; // 0..1 — بيتنده لما المستخدم يفلت الكرة (الريل لازم يستأنف من النقطة دى)
  // ↔ بدء/إلغاء السحب: ReelCard بيوقف الفيديو مؤقتًا أثناء السحب (سحب سلس من غير تقطيع صوت/تعارض مع
  //   تحديثات الموضع) ويستأنفه من نقطة الإفلات فى onSeek.
  onScrubStart?: () => void;
  onScrubCancel?: () => void;
};

export function ReelSeekBar({ currentSec, durationSec, isPlaying, onTogglePlay, onSeek, onScrubStart, onScrubCancel }: Props) {
  const trackRef = useRef<View>(null);
  const trackWidth = useRef(0);
  // ↔ إصلاح "كرة الـ seek مش سلسة أثناء السحب على الويب": كان الحساب
  // معتمد على e.nativeEvent.locationX، وده بيتحسب بالنسبة للعنصر اللي
  // تحت المؤشر فعليًا لحظة كل حدث — وبما إن الكرة (thumb) والتلميح
  // (tooltip) بيتحركوا مع السحب وبيبقوا فوق نفس منطقة اللمس، على الويب
  // (react-native-web بيحوّل حركة الماوس لأحداث لمس) العنصر اللي تحت
  // المؤشر بيتغيّر لحظيًا أثناء السحب السريع، فـ locationX كان بيترجرج
  // بدل ما يتحرك بسلاسة. الحل: نقيس موضع الشريط الثابت مرة واحدة على
  // الشاشة (trackPageX عبر measureInWindow) ونحسب النسبة من
  // gestureState.moveX (إحداثي شاشة مطلق، ثابت المرجع، مش تابع لأي عنصر
  // تحت المؤشر) بدل locationX. هنستخدم نفس الأسلوب على كل المنصات عشان
  // يفضل السحب متسق بينهم.
  const trackPageX = useRef(0);
  const pct = durationSec > 0 ? Math.min(1, currentSec / durationSec) : 0;
  // ↔ #2/#3: الكارت بقى fullscreen كامل دلوقتي (useReelHeight)، فشريط الـ
  // seek لازم ياخد bottom offset صريح عشان يوقف فوق شريط المهام العائم
  // بدل ما يتغطّى بيه — بدل ما كان معتمد على bottom:0 من كارت مُنقّص الطول.
  const bottomOffset = useReelControlsBottomOffset();

  // ↔ إصلاح باغ #3: أثناء السحب، الـ pct والوقت المعروضين بياخدوا من هنا
  // (قيمة UI محلية بس، من غير أي seek فعلي للفيديو مع كل حركة إصبع) —
  // مش من `currentSec`/`pct` الحقيقيين (اللي بيتحدّثوا بس من التشغيل
  // الفعلي). ده اللي بيدّي سحب سلس وفوري + يعرض توقيت اللحظة المختارة
  // لحظيًا، وبيمنع عمل setPositionAsync (عملية native مكلفة) مع كل بكسل
  // تتحرك — بدل كده بتتنده مرة واحدة بس (onSeek) لما المستخدم يفلت
  // إصبعه، فالفيديو بينتقل فورًا للنقطة المختارة زي المطلوب بالظبط.
  const [dragging, setDragging] = useState(false);
  const [dragPct, setDragPct] = useState(0);
  // ↔ بعد الإفلات: الـ player بيحتاج لحظة لحد ما يتنفّذ الـ seek ويبعت موضع جديد (timeUpdate كل 0.25s، وممكن
  //   أول حدث بعد الـ seek يكون لسه بموضع قديم) — فمن غير تثبيت كانت الكرة بترجع للموضع القديم لحظيًا وبعدين
  //   تقفز للجديد (تقطيع واضح). heldPct بيثبّت الكرة على نقطة الإفلات لحد ما الموضع الحقيقي يوصلها (أو 1.5 ثانية).
  const [heldPct, setHeldPct] = useState<number | null>(null);
  useEffect(() => {
    if (heldPct == null) return;
    const timeout = setTimeout(() => setHeldPct(null), 1500);
    return () => clearTimeout(timeout);
  }, [heldPct]);
  useEffect(() => {
    if (heldPct != null && durationSec > 0 && Math.abs(currentSec - heldPct * durationSec) < 0.6) setHeldPct(null);
  }, [currentSec, heldPct, durationSec]);
  const displayPct = dragging ? dragPct : heldPct ?? pct;
  const displaySec = dragging ? dragPct * durationSec : heldPct != null ? heldPct * durationSec : currentSec;

  function pctFromPageX(pageX: number): number {
    if (!trackWidth.current) return 0;
    const x = pageX - trackPageX.current;
    return Math.max(0, Math.min(1, x / trackWidth.current));
  }

  function pctFromEvent(e: GestureResponderEvent, g?: PanResponderGestureState): number {
    // ↔ moveX بيتوفر بس مع حركة فعلية (onPanResponderMove/Release)؛ لحظة
    // أول لمسة (onPanResponderGrant) بنرجع لـ pageX من الحدث نفسه، وهو
    // برضه إحداثي شاشة مطلق زي moveX بالظبط، مش بيعاني من نفس مشكلة
    // locationX لأنه مش محسوب بالنسبة لعنصر متداخل.
    const pageX = g?.moveX || e.nativeEvent.pageX;
    return pctFromPageX(pageX);
  }

  // ↔ الـ PanResponder بيتعمل مرة واحدة، فبنقرا الـ callbacks من refs عشان تفضل دايمًا آخر نسخة (بدل ما
  //   تتجمّد على closure أول render — كان بيخلّى seek يستخدم حالة قديمة).
  const onSeekRef = useRef(onSeek);
  onSeekRef.current = onSeek;
  const onScrubStartRef = useRef(onScrubStart);
  onScrubStartRef.current = onScrubStart;
  const onScrubCancelRef = useRef(onScrubCancel);
  onScrubCancelRef.current = onScrubCancel;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e, g) => {
        const pageX = g?.moveX || e.nativeEvent.pageX;
        setHeldPct(null);
        setDragging(true);
        setDragPct(pctFromPageX(pageX));
        onScrubStartRef.current?.();
        // ↔ نعيد قياس موضع الشريط لحظة اللمس: الريل المفتوح من البحث/المعلن/الحساب بيظهر داخل شاشة/نافذة
        //   (fullScreenModal / Modal) بتتحرك أثناء الانتقال، فالقياس الأولي (onLayout) ممكن يبقى متزحزح
        //   فتتحسب نقطة الإفلات غلط. القياس هنا بعد ما الشاشة تستقر، وبنعيد حساب النسبة بيه فورًا.
        trackRef.current?.measureInWindow((x, _y, w) => {
          trackPageX.current = x;
          if (w) trackWidth.current = w;
          setDragPct(pctFromPageX(pageX));
        });
      },
      onPanResponderMove: (e, g) => {
        setDragPct(pctFromEvent(e, g));
      },
      onPanResponderRelease: (e, g) => {
        const finalPct = pctFromEvent(e, g);
        setDragging(false);
        setHeldPct(finalPct);
        onSeekRef.current(finalPct);
      },
      onPanResponderTerminate: () => {
        setDragging(false);
        onScrubCancelRef.current?.();
      },
    })
  ).current;

  return (
    <View style={[styles.bar, { bottom: bottomOffset, flexDirection: FIXED_ROW_DIRECTION }]} onStartShouldSetResponder={() => true}>
      <Pressable style={styles.playBtn} onPress={onTogglePlay} hitSlop={6}>
        <Svg width={14} height={14} viewBox="0 0 24 24" fill={CONTROL_COLOR}>
          {isPlaying ? <Path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <Path d="M8 5v14l11-7z" />}
        </Svg>
      </Pressable>
      <Text style={styles.time}>{formatTime(displaySec)}</Text>
      {/* ↔ إصلاح باغ #3: منطقة اللمس الفعلية بقت أطول رأسيًا (44pt عن
          طريق minHeight + التوسيط) من الشريط المرئي الرفيع (5px) نفسه —
          بدل ما تكون منطقة السحب بس بارتفاع الشريط الرفيع، اللي كانت
          أصغر بكتير من 44×44 المطلوبة لسهولة السحب بالإصبع. */}
      <View
        ref={trackRef}
        style={styles.trackTouchArea}
        onLayout={(e) => {
          trackWidth.current = e.nativeEvent.layout.width;
          trackRef.current?.measureInWindow((x) => { trackPageX.current = x; });
        }}
        {...panResponder.panHandlers}
      >
        {dragging && (
          <View style={[styles.dragTooltip, trackPositionStyle(displayPct)]} pointerEvents="none">
            <Text style={styles.dragTooltipText}>{formatTime(displaySec)}</Text>
          </View>
        )}
        {/* ↔ pointerEvents="none" هنا عشان مؤشر الويب يفضل دايمًا فوق
            trackTouchArea نفسها بس أثناء السحب، مش فوق الكرة أو الشريط
            الملوّن اللي بيتحركوا تحته — ده جزء من إصلاح عدم السلاسة فوق. */}
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, trackOriginStyle, { width: `${displayPct * 100}%` }]} />
          <View
            style={[
              styles.thumb,
              dragging && styles.thumbDragging,
              trackPositionStyle(displayPct),
            ]}
          />
        </View>
      </View>
      <Text style={styles.time}>{formatTime(durationSec)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 45,
    // ↔ كل عناصر الصف (زر التشغيل/الوقتان/الشريط) ملتصقة بقاع الصف (flex-end) وخط مركزها واحد (14dp فوق القاع): الصف كله يقف
    //   فوق شريط التنقل بفاصل REEL_SEEK_BAR_GAP فقط بلا حشو سفلى — مع بقاء منطقة اللمس 44dp كاملة (تمتد لأعلى فقط، فلا تلمس شريط التنقل).
    alignItems: "flex-end",
    gap: 8,
    backgroundColor: "transparent",
    paddingTop: 4,
    paddingBottom: 0,
    paddingHorizontal: 12,
  },
  playBtn: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center", justifyContent: "center",
  },
  time: {
    color: CONTROL_COLOR, fontSize: 10, fontWeight: "900", minWidth: 34, textAlign: "center",
    lineHeight: 14, marginBottom: 7, includeFontPadding: false, // مركز النص = 14dp فوق القاع (نفس مركز زر التشغيل والشريط)
    textShadowColor: CONTROL_SHADOW, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
  },
  trackTouchArea: {
    // الشريط المرئى (5dp) فى أسفل منطقة اللمس: مركزه 14dp فوق القاع (paddingBottom 11.5 + نصف الارتفاع 2.5)؛ باقى الـ 44dp فوقه.
    flex: 1, minHeight: REEL_SEEK_ROW_HEIGHT, justifyContent: "flex-end", paddingBottom: 11.5, position: "relative",
  },
  track: {
    height: 5, backgroundColor: "rgba(255,255,255,0.35)", borderRadius: 3, position: "relative",
  },
  fill: {
    height: "100%", backgroundColor: "#22A652", borderRadius: 3, position: "absolute", top: 0,
  },
  thumb: {
    position: "absolute", top: "50%", marginTop: -7,
    transform: [{ translateX: 7 * CENTER_SIGN }],
    width: 14, height: 14, borderRadius: 7, backgroundColor: CONTROL_COLOR,
    shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 2,
  },
  thumbDragging: {
    width: 18, height: 18, borderRadius: 9, marginTop: -9,
    transform: [{ translateX: 9 * CENTER_SIGN }],
    borderWidth: 2, borderColor: "#22A652",
  },
  dragTooltip: {
    position: "absolute", bottom: 30,
    transform: [{ translateX: 18 * CENTER_SIGN }],
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4,
    shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 4,
  },
  dragTooltipText: { color: CONTROL_COLOR, fontSize: 11, fontWeight: "900" },
});
