import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, View, Text, Pressable, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SponsoredAd } from "../../lib/hooks/useSponsoredAds";
import { CTA_LABELS } from "../../lib/sponsoredAds";
import { cldOptimized } from "../../lib/cloudinary";
import { useBunnyReady } from "../../lib/hooks/useBunnyReady";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { openSponsoredCta } from "./openSponsoredCta";
import { SponsoredVideo } from "./SponsoredVideo";
import { ProcessingNotice } from "./ProcessingNotice";

// ↔ عارض الإعلان الممول بملء الشاشة (v59): الضغط على بوست الصورة يفتحه ويكبّره (ضغطة = تكبير/تصغير + سحب فى كل الاتجاهات عند التكبير)،
//   والضغط على الفيديو يفتحه بعارض كامل بأزرار تحكم (تشغيل/إيقاف/تقدّم) — وفى الحالتين شريط سفلى بالمعلن + «ممول» + الوصف + زر التحويل (CTA).
// ↔ v65: (١) «… المزيد» عند طول الوصف ← تنزلق الوسائط لأعلى بحركة سلسة وتظهر لوحة سفلية قابلة للتمرير بالوصف الكامل (والوسائط ظاهرة فوقها)، وزر «عرض أقل ✕» يعيدها؛
//   (٢) فيديو Bunny قيد الترميز ← «جاري تجهيز ومعالجة الفيديو…» بدل الشاشة السوداء + إعادة محاولة تلقائية؛ (٣) المعاينة تشغّل ملف جهاز المعلن المحلى فورًا.
const ZOOM = 2.6;
const COLLAPSED_LINES = 2;
const LONG_CAPTION_CHARS = 110;

export function SponsoredViewer({ ad, visible, onClose, preview, openExpanded }: { ad: SponsoredAd; visible: boolean; onClose: () => void; preview?: boolean; openExpanded?: boolean }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const [zoomed, setZoomed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [lines, setLines] = useState(0);
  const [playerFailed, setPlayerFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const p = useRef(new Animated.Value(0)).current;
  const isVideo = ad.mediaType === "video";
  const ready = useBunnyReady(ad.mediaUrl, visible && isVideo && !ad.localUri);
  const showNotice = isVideo && !ad.localUri && (!ready || playerFailed);
  const videoSrc = ad.localUri || ad.mediaUrl;

  const close = () => { setZoomed(false); setExpanded(false); p.setValue(0); onClose(); };
  const mediaTop = insets.top + 48;
  const panelH = Math.max(300, Math.round((H - mediaTop) * 0.52));
  const z = zoomed ? ZOOM : 1;
  const caption = ad.caption || "";
  const isLong = !!caption && (lines > COLLAPSED_LINES || caption.length > LONG_CAPTION_CHARS || caption.split("\n").length > COLLAPSED_LINES);
  const barH = (isLong ? 184 : 150) + insets.bottom; // «المزيد» يضيف سطرًا للشريط

  // فشل المشغّل (404 قيد الترميز) ← إشعار + إعادة محاولة تلقائية كل 6 ثوانٍ.
  const onPlayerError = useCallback(() => setPlayerFailed(true), []);
  useEffect(() => {
    if (!playerFailed) return;
    const id = setTimeout(() => { setPlayerFailed(false); setRetry((r) => r + 1); }, 6000);
    return () => clearTimeout(id);
  }, [playerFailed]);
  useEffect(() => { if (!visible) { setPlayerFailed(false); } }, [visible]);
  // ↔ v71: الفتح من «… المزيد» فى البطاقة ← تُفتح لوحة الوصف الكاملة مباشرة (الوسائط مزاحة لأعلى).
  useEffect(() => { if (visible && openExpanded) { setExpanded(true); p.setValue(1); } }, [visible, openExpanded, p]);

  const open = () => { setZoomed(false); setExpanded(true); Animated.timing(p, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); };
  const fold = () => { Animated.timing(p, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(() => setExpanded(false)); };

  const mediaBottom = p.interpolate({ inputRange: [0, 1], outputRange: [barH, panelH] });
  const barHeight = p.interpolate({ inputRange: [0, 1], outputRange: [barH, panelH] });

  const ctaBtn = (
    <Pressable style={styles.cta} onPress={() => { if (!preview) openSponsoredCta(ad); }} accessibilityRole="button">
      <Text style={styles.ctaText}>{t(CTA_LABELS[ad.ctaLabel])}</Text>
    </Pressable>
  );

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={close} statusBarTranslucent presentationStyle="overFullScreen">
      <View style={styles.root}>
        <Animated.View style={[styles.mediaBox, { top: mediaTop, bottom: mediaBottom }]}>
          {isVideo ? (
            showNotice ? (
              <ProcessingNotice />
            ) : videoSrc && visible ? (
              <SponsoredVideo key={`v${retry}`} url={videoSrc} playing active muted={false} contentFit="contain" style={StyleSheet.absoluteFill} controls onError={onPlayerError} />
            ) : null
          ) : (
            <ScrollView horizontal scrollEnabled={zoomed} showsHorizontalScrollIndicator={false} contentContainerStyle={{ width: W * z, height: "100%" }} bounces={false}>
              <ScrollView scrollEnabled={zoomed} showsVerticalScrollIndicator={false} contentContainerStyle={{ width: W * z, height: (H - mediaTop - barH) * z }} bounces={false}>
                <Pressable style={{ flex: 1 }} onPress={() => { if (!expanded) setZoomed((v) => !v); }} accessibilityRole="button" accessibilityLabel={t(zoomed ? "تصغير" : "تكبير")}>
                  {!!(ad.localUri || ad.mediaUrl) && <Image source={{ uri: ad.localUri || cldOptimized(ad.mediaUrl as string, "w_1600,q_auto,f_auto") }} style={StyleSheet.absoluteFill} contentFit="contain" />}
                </Pressable>
              </ScrollView>
            </ScrollView>
          )}
        </Animated.View>

        <Pressable style={[styles.close, { top: insets.top + 8 }]} onPress={close} accessibilityRole="button" accessibilityLabel={t("إغلاق")}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>

        {/* قياس عدد أسطر الوصف كاملًا (مخفى) لمعرفة هل يُقتطع. */}
        {!!caption && (
          <View pointerEvents="none">
            <Text style={[styles.caption, styles.measure, { width: W - 28 }]} onTextLayout={(e) => setLines(e.nativeEvent.lines.length)}>{caption}</Text>
          </View>
        )}

        <Animated.View style={[styles.bar, { height: barHeight, paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.who}>
            <Text style={styles.name} numberOfLines={1}>{ad.advertiserName || t("معلن")}</Text>
            <Text style={styles.badge}>{t("ممول")}</Text>
            <View style={{ flex: 1 }} />
            {expanded && (
              <Pressable style={styles.fold} onPress={fold} accessibilityRole="button" accessibilityLabel={t("عرض أقل")}>
                <Text style={styles.foldText}>{t("عرض أقل")} ✕</Text>
              </Pressable>
            )}
          </View>
          {expanded ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 8 }} showsVerticalScrollIndicator>
              {!!ad.title && <Text style={styles.titleText}>{ad.title}</Text>}
              <Text style={styles.caption}>{caption}</Text>
            </ScrollView>
          ) : (
            <>
              {!!caption && <Text style={styles.caption} numberOfLines={COLLAPSED_LINES}>{caption}</Text>}
              {isLong && (
                <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={t("المزيد")} hitSlop={8}>
                  <Text style={styles.more}>… {t("المزيد")}</Text>
                </Pressable>
              )}
            </>
          )}
          {ctaBtn}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  mediaBox: { position: "absolute", left: 0, right: 0, overflow: "hidden" },
  close: { position: "absolute", end: 12, width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center", zIndex: 5 },
  closeText: { color: "white", fontSize: 17, fontWeight: "900" },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, gap: 8, backgroundColor: "rgba(0,0,0,0.86)" },
  who: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { flexShrink: 1, color: "white", fontSize: 14.5, fontWeight: "900" },
  badge: { color: "#FBBF24", fontSize: 12.5, fontWeight: "900" },
  fold: { backgroundColor: "rgba(255,255,255,0.16)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  foldText: { color: "white", fontSize: 12.5, fontWeight: "900" },
  titleText: { color: "white", fontSize: 15, fontWeight: "900", textAlign: "left", marginBottom: 6 },
  caption: { color: "rgba(255,255,255,0.92)", fontSize: 13.5, lineHeight: 20, fontWeight: "600", textAlign: "left" },
  measure: { position: "absolute", opacity: 0, top: -2000, start: 14 },
  more: { color: "#FBBF24", fontSize: 13.5, fontWeight: "900", textAlign: "left" },
  cta: { backgroundColor: "white", borderRadius: 999, paddingVertical: 12, alignItems: "center" },
  ctaText: { color: "#111", fontSize: 15, fontWeight: "900" },
});
