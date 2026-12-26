import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, View, Text, Pressable, StyleSheet, Switch, PanResponder, ScrollView, Platform, Linking, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { showToast } from "../shared/Toast";
import Svg, { Path, Rect } from "react-native-svg";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useReelPreferences } from "../../lib/hooks/useReelPreferences";
import { usePiPPreference } from "../../lib/hooks/usePiPPreference";
import { PLAYBACK_SPEEDS, formatSpeed, usePlaybackSpeed } from "../../lib/hooks/usePlaybackSpeed";
import { QUALITY_OPTIONS, qualityBadge, useVideoQuality } from "../../lib/hooks/useVideoQuality";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";

type Props = {
  visible: boolean;
  onClose: () => void;
  onOpenReport: () => void;
  // ↔ صوت الخلفية بيبان بس لو الريل ده فعليًا معاه موسيقى مرفقة
  // (property.music) — زي ما اتطلب بالظبط: "فى حالة ارفاق موسيقى للريل".
  hasMusic: boolean;
  /** يظهر صف «جودة الفيديو» فقط لريلز فيديو Bunny Stream (فيديوهات Cloudinary القديمة والصور بلا جودات متعددة). */
  showQuality?: boolean;
  /** «مهتم»: يسجّل تفضيل المستخدم لهذا المحتوى/التصنيف فى خوارزمية التوصية (والشاشة تعرض Toast تأكيد أسفل الفيديو). */
  onInterested?: () => void;
  /** «غير مهتم»: يقلّل ظهور ريلز مشابهة ويؤخّر الريل الحالى وينتقل للتالى (والشاشة تعرض Toast تأكيد أسفل الفيديو). */
  onNotInterested?: () => void;
};

// ↔ قائمة خيارات الريل (تفتح بزر ••• فى العمود الجانبى وبالضغط المطوّل على كارت وصف الريل — نفس القائمة):
//   مهتم / غير مهتم (إشارتان صريحتان لخوارزمية التوصية)، سرعة التشغيل (0.5x–2x، تُطبَّق فورًا وتظهر السرعة النشطة بجانب الخيار)،
//   تمرير تلقائي (مفتاح)، صوت الخلفية (مفتاح، لو للريل موسيقى)، عرض التطبيق فوق التطبيقات الأخرى (مفتاح مباشر بنفس شكل «تمرير تلقائي»)،
//   الإبلاغ عن هذا الريل، إلغاء. تمت إزالة «الترجمة النصية (Captions)» نهائيًا من هذه القائمة.
//   تفضيلات التمرير/الصوت/PiP تُخزَّن فى lib/hooks/useReelPreferences.ts وusePiPPreference.ts (نفس مخازن شاشة الإعدادات: التغيير يظهر فى المكانين فورًا)،
//   والسرعة فى lib/hooks/usePlaybackSpeed.ts (مشتركة مع مشغل الريل).
export function ReelOptionsSheet({ visible, onClose, onOpenReport, hasMusic, showQuality, onInterested, onNotInterested }: Props) {
  const { t } = useLanguage();
  const { autoAdvance, setAutoAdvance, musicMuted, setMusicMuted } = useReelPreferences();
  const { preference: pipPreference, setPreference: setPipPreference } = usePiPPreference();
  const pipOn = pipPreference !== "declined"; // "unset" يُعامَل كمفعّل (المفعّل افتراضيًا)
  const { speed, setSpeed } = usePlaybackSpeed();
  const [speedOpen, setSpeedOpen] = useState(false);
  // ↔ جودة الفيديو (Bunny): Auto/720/480/360/240 — جلسة فقط (lib/hooks/useVideoQuality.ts) وتُطبَّق فورًا على الريل الحالى وباقى الريلز.
  const { quality, setQuality } = useVideoQuality();
  const [qualityOpen, setQualityOpen] = useState(false);
  useEffect(() => { if (!visible) { setSpeedOpen(false); setQualityOpen(false); } }, [visible]);
  const themeColors = useThemeColors();
  const { height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // ↔ الويب: نافذة عائمة للفيديو (Picture-in-Picture) حيث يدعمها المتصفح؛ وإلا يُخفى الصف.
  const webPipSupported = Platform.OS === "web" && typeof document !== "undefined" && !!(document as unknown as { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled;
  function openWebPip() {
    // يجب أن يبقى داخل حدث الضغط نفسه (شرط المتصفح).
    const videos = Array.from(document.querySelectorAll("video")).filter((v) => !v.paused && v.readyState > 1);
    const video = videos.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0] as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }) | undefined;
    if (!video?.requestPictureInPicture) { showToast(t("شغّل فيديو أولًا لفتحه في نافذة عائمة")); return; }
    video.requestPictureInPicture().catch(() => showToast(t("تعذر فتح النافذة العائمة في هذا المتصفح")));
    onClose();
  }
  const styles = createStyles(themeColors);

  // ↔ #3: إغلاق القائمة بالسحب لأسفل من مقبض السحب أو من أي فراغ فى
  // الشريط العلوي — نفس الفكرة والتقنية المستخدمة فى لوحة تفاصيل العقار
  // (components/reel/ReelCard.tsx، sheetPanResponder) بس بمقياس أبسط:
  // translateY بالبكسل مباشرة (مش قيمة 0..1 مُطبَّقة على تفاعل ثانوي)،
  // لأن القائمة دي مالهاش حالة "مصغّرة" زي لوحة التفاصيل، بس مفتوحة أو
  // مقفولة.
  const translateY = useRef(new Animated.Value(0)).current;
  const sheetHeight = useRef(0);
  const dragStartY = useRef(0);

  function animateCloseFromDrag() {
    Animated.timing(translateY, {
      toValue: sheetHeight.current || 400, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true,
    }).start(() => {
      translateY.setValue(0);
      onClose();
    });
  }

  const dragPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt, gesture) => Math.abs(gesture.dy) > 4 && gesture.dy > 0,
      onPanResponderGrant: () => {
        translateY.stopAnimation((value) => { dragStartY.current = value; });
      },
      onPanResponderMove: (_evt, gesture) => {
        if (gesture.dy <= 0) return;
        translateY.setValue(dragStartY.current + gesture.dy);
      },
      onPanResponderRelease: (_evt, gesture) => {
        const threshold = (sheetHeight.current || 400) * 0.3;
        if (gesture.dy > threshold || gesture.vy > 0.8) {
          animateCloseFromDrag();
        } else {
          Animated.timing(translateY, {
            toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.timing(translateY, { toValue: 0, duration: 200, useNativeDriver: true }).start();
      },
    })
  ).current;

  if (!visible) return null;

  const iconProps = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: themeColors.text, strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { setSpeedOpen(false); onClose(); }}>
      <Pressable style={styles.backdrop} onPress={() => { setSpeedOpen(false); onClose(); }} />
      <Animated.View
        style={[styles.sheet, { maxHeight: winH * 0.85, paddingBottom: insets.bottom + 10, transform: [{ translateY }] }]}
        onLayout={(e) => { sheetHeight.current = e.nativeEvent.layout.height; }}
      >
        {/* ↔ v78: السحب للإغلاق من المقبض فقط، والصفوف داخل ScrollView حتى لا تخرج القائمة عن الشاشة. */}
        <View style={styles.dragZone} {...dragPanResponder.panHandlers}>
          <View style={styles.handle} />
        </View>

        <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
        {onInterested ? (
          <Pressable style={styles.row} onPress={() => { onClose(); onInterested(); }} accessibilityRole="button">
            <Svg {...iconProps}>
              <Path d="M7 10v12M15 5.88L14 10h5.83a2 2 0 011.92 2.56l-2.33 8A2 2 0 0117.5 22H4a2 2 0 01-2-2v-8a2 2 0 012-2h2.76a2 2 0 001.79-1.11L12 2a3.13 3.13 0 013 3.88z" />
            </Svg>
            <View style={styles.rowTextCol}>
              <Text style={styles.rowTitle}>{t("مهتم")}</Text>
              <Text style={styles.rowSub}>{t("ستشاهد ريلز مشابهة لهذا المحتوى")}</Text>
            </View>
          </Pressable>
        ) : null}

        {onNotInterested ? (
          <Pressable style={styles.row} onPress={() => { onClose(); onNotInterested(); }} accessibilityRole="button">
            <Svg {...iconProps}>
              <Path d="M17 14V2M9 18.12L10 14H4.17a2 2 0 01-1.92-2.56l2.33-8A2 2 0 016.5 2H20a2 2 0 012 2v8a2 2 0 01-2 2h-2.76a2 2 0 00-1.79 1.11L12 22a3.13 3.13 0 01-3-3.88z" />
            </Svg>
            <View style={styles.rowTextCol}>
              <Text style={styles.rowTitle}>{t("غير مهتم")}</Text>
              <Text style={styles.rowSub}>{t("سيتم تقليل وإخفاء الريلز المشابهة")}</Text>
            </View>
          </Pressable>
        ) : null}

        <Pressable style={styles.row} onPress={() => { setQualityOpen(false); setSpeedOpen((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: speedOpen }}>
          <Svg {...iconProps}>
            <Path d="M12 14l4-4" />
            <Path d="M3.34 19a10 10 0 1117.32 0" />
          </Svg>
          <Text style={styles.rowText}>{t("سرعة التشغيل")}</Text>
          <Text style={styles.rowBadge}>{speed === 1 ? `${t("عادية")} (${formatSpeed(1)})` : formatSpeed(speed)}</Text>
        </Pressable>
        {speedOpen ? (
          <View style={styles.speedRow}>
            {PLAYBACK_SPEEDS.map((v) => {
              const on = speed === v;
              return (
                <Pressable
                  key={v}
                  style={[styles.speedChip, on && styles.speedChipActive]}
                  onPress={() => { setSpeed(v); setSpeedOpen(false); }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.speedText, on && styles.speedTextActive]}>{formatSpeed(v)}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {showQuality ? (
          <>
            <Pressable style={styles.row} onPress={() => { setSpeedOpen(false); setQualityOpen((v) => !v); }} accessibilityRole="button" accessibilityState={{ expanded: qualityOpen }}>
              <Svg {...iconProps}>
                <Rect x={2} y={5} width={20} height={14} rx={2} />
                <Path d="M6.5 9v6M6.5 12h4M10.5 9v6M14 9h1.5a2.5 2.5 0 012.5 2.5v1a2.5 2.5 0 01-2.5 2.5H14z" />
              </Svg>
              <Text style={styles.rowText}>{t("جودة الفيديو")}</Text>
              <Text style={styles.rowBadge}>{t(qualityBadge(quality))}</Text>
            </Pressable>
            {qualityOpen ? (
              <View style={styles.qualityList}>
                {QUALITY_OPTIONS.map((o) => {
                  const on = quality === o.value;
                  return (
                    <Pressable
                      key={String(o.value)}
                      style={[styles.qualityItem, on && styles.speedChipActive]}
                      onPress={() => { setQuality(o.value); setQualityOpen(false); }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.qualityTitle, on && styles.speedTextActive]}>{t(o.title)}</Text>
                      {o.sub ? <Text style={[styles.qualitySub, on && styles.speedTextActive]}>{t(o.sub)}</Text> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </>
        ) : null}

        <View style={styles.row}>
          <Svg {...iconProps}>
            <Path d="M5 12h14M13 6l6 6-6 6" />
          </Svg>
          <Text style={styles.rowText}>{t("تمرير تلقائي")}</Text>
          <Switch value={autoAdvance} onValueChange={setAutoAdvance} trackColor={{ true: "#22A652" }} />
        </View>

        {hasMusic && (
          <View style={styles.row}>
            <Svg {...iconProps}>
              {musicMuted ? (
                <Path d="M11 5L6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6" />
              ) : (
                <Path d="M11 5L6 9H2v6h4l5 4V5zM19.07 4.93a10 10 0 010 14.14M15.54 8.46a5 5 0 010 7.07" />
              )}
            </Svg>
            <Text style={styles.rowText}>{t("صوت الخلفية")}</Text>
            <Switch value={!musicMuted} onValueChange={(on) => setMusicMuted(!on)} trackColor={{ true: "#22A652" }} />
          </View>
        )}

        {/* ↔ النافذة العائمة: أندرويد/آيفون = Picture-in-Picture الأصلى (بلا إذن SYSTEM_ALERT_WINDOW)؛ الويب = PiP المتصفح إن وُجد. */}
        {Platform.OS === "web" ? (webPipSupported ? (
          <Pressable style={styles.row} onPress={openWebPip} accessibilityRole="button">
            <Svg {...iconProps}><Rect x={3} y={3} width={18} height={14} rx={2} /><Rect x={12} y={11} width={7} height={5} rx={1} /></Svg>
            <Text style={styles.rowText}>{t("تشغيل في نافذة عائمة")}</Text>
          </Pressable>
        ) : null) : (
          <>
            <View style={styles.row}>
              <Svg {...iconProps}><Rect x={3} y={3} width={18} height={14} rx={2} /><Rect x={12} y={11} width={7} height={5} rx={1} /></Svg>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>{t("عرض التطبيق فوق التطبيقات الأخرى")}</Text>
                <Text style={styles.rowSub}>{t("صورة داخل صورة: تظهر عند خروجك من التطبيق أثناء تشغيل الفيديو")}</Text>
              </View>
              <Switch value={pipOn} onValueChange={(on) => setPipPreference(on ? "enabled" : "declined")} trackColor={{ true: "#22A652" }} />
            </View>
            {Platform.OS === "android" && pipOn && (
              <Pressable onPress={() => { void Linking.openSettings().catch(() => {}); }} style={styles.hintRow} accessibilityRole="button">
                <Text style={styles.rowSub}>{t("لم تظهر النافذة؟ اسمح بـ«صورة داخل صورة» للتطبيق من إعدادات الهاتف")} ›</Text>
              </Pressable>
            )}
          </>
        )}

        <Pressable style={styles.hintRow} accessibilityRole="button"
          onPress={() => { setSpeed(1); setAutoAdvance(false); setQuality("auto"); setPipPreference("enabled"); showToast(t("تمت إعادة إعدادات التشغيل للوضع الافتراضي")); }}>
          <Text style={styles.resetText}>{t("إعادة إعدادات التشغيل للوضع الافتراضي")}</Text>
        </Pressable>

        <View style={styles.divider} />
        <Pressable style={styles.row} onPress={() => { onClose(); onOpenReport(); }} accessibilityRole="button">
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={themeColors.isDark ? "#F0A5A5" : "#B4534F"} strokeWidth={2}>
            <Path d="M4 22V4" /><Path d="M4 4h13l-2 4 2 4H4" />
          </Svg>
          <Text style={[styles.rowText, styles.rowTextDanger]}>{t("الإبلاغ عن هذا المحتوى")}</Text>
        </Pressable>
        </ScrollView>

        <Pressable style={styles.cancelItem} onPress={() => { setSpeedOpen(false); onClose(); }}>
          <Text style={styles.cancelItemText}>{t("إلغاء")}</Text>
        </Pressable>
      </Animated.View>
    </Modal>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.55)" },
    sheet: {
      position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: themeColors.card,
      borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 24, paddingTop: 6,
    },
    handle: { width: 42, height: 4, borderRadius: 2, backgroundColor: themeColors.border, alignSelf: "center" },
    dragZone: { paddingTop: 10, paddingBottom: 10 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, paddingHorizontal: 20 },
    rowText: { fontSize: 13.5, fontWeight: "900", color: themeColors.text, flex: 1, textAlign: "left" },
    // ↔ «مهتم / غير مهتم»: عنوان + سطر وصف فرعى رمادى صغير (مثل فيسبوك).
    rowTextCol: { flex: 1, gap: 2 },
    rowTitle: { fontSize: 13.5, fontWeight: "900", color: themeColors.text, textAlign: "left" },
    rowSub: { fontSize: 11.5, fontWeight: "600", color: themeColors.textSubtle, lineHeight: 16, textAlign: "left" },
    rowTextDanger: { color: themeColors.isDark ? "#F0A5A5" : "#B4534F" },
    divider: { height: 1, backgroundColor: themeColors.border, marginHorizontal: 20, marginVertical: 4 },
    hintRow: { paddingHorizontal: 20, paddingVertical: 8 },
    resetText: { fontSize: 12, fontWeight: "800", color: themeColors.textSubtle, textAlign: "left" },
    rowBadge: { fontSize: 11, fontWeight: "900", color: "#22A652" },
    speedRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 20, paddingBottom: 8, marginTop: -2 },
    speedChip: { minWidth: 56, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: themeColors.surface, alignItems: "center" },
    speedChipActive: { backgroundColor: "#22A652" },
    speedText: { fontSize: 12.5, fontWeight: "900", color: themeColors.textSubtle },
    speedTextActive: { color: "white" },
    qualityList: { gap: 8, paddingHorizontal: 20, paddingBottom: 8, marginTop: -2 },
    qualityItem: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: themeColors.surface, gap: 2 },
    qualityTitle: { fontSize: 14, fontWeight: "900", color: themeColors.text },
    qualitySub: { fontSize: 11.5, fontWeight: "700", color: themeColors.textSubtle },
    cancelItem: { paddingVertical: 14, alignItems: "center", marginTop: 4 },
    cancelItemText: { fontSize: 13.5, fontWeight: "900", color: themeColors.textSubtle },
  });
}
