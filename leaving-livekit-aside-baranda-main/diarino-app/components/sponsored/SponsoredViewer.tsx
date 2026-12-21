import { useState } from "react";
import { Modal, View, Text, Pressable, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SponsoredAd } from "../../lib/hooks/useSponsoredAds";
import { CTA_LABELS } from "../../lib/sponsoredAds";
import { cldOptimized } from "../../lib/cloudinary";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { openSponsoredCta } from "./openSponsoredCta";
import { SponsoredVideo } from "./SponsoredVideo";

// ↔ عارض الإعلان الممول بملء الشاشة (v59): الضغط على بوست الصورة يفتحه ويكبّره (ضغطة = تكبير/تصغير + سحب فى كل الاتجاهات عند التكبير)،
//   والضغط على الفيديو يفتحه بعارض كامل بأزرار تحكم (تشغيل/إيقاف/تقدّم) — وفى الحالتين شريط سفلى بالمعلن + «ممول» + الوصف + زر التحويل (CTA).
const ZOOM = 2.6;

export function SponsoredViewer({ ad, visible, onClose, preview }: { ad: SponsoredAd; visible: boolean; onClose: () => void; preview?: boolean }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const [zoomed, setZoomed] = useState(false);
  const isVideo = ad.mediaType === "video";
  const close = () => { setZoomed(false); onClose(); };
  const z = zoomed ? ZOOM : 1;
  const bottomBar = 150 + insets.bottom;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={close} statusBarTranslucent presentationStyle="overFullScreen">
      <View style={styles.root}>
        {isVideo ? (
          ad.mediaUrl && visible ? (
            <View style={[styles.mediaBox, { top: insets.top + 48, bottom: bottomBar }]}>
              <SponsoredVideo url={ad.mediaUrl} playing active muted={false} contentFit="contain" style={StyleSheet.absoluteFill} controls />
            </View>
          ) : null
        ) : (
          <View style={[styles.mediaBox, { top: insets.top + 48, bottom: bottomBar }]}>
            <ScrollView horizontal scrollEnabled={zoomed} showsHorizontalScrollIndicator={false} contentContainerStyle={{ width: W * z, height: "100%" }} bounces={false}>
              <ScrollView scrollEnabled={zoomed} showsVerticalScrollIndicator={false} contentContainerStyle={{ width: W * z, height: (H - insets.top - 48 - bottomBar) * z }} bounces={false}>
                <Pressable style={{ flex: 1 }} onPress={() => setZoomed((v) => !v)} accessibilityRole="button" accessibilityLabel={t(zoomed ? "تصغير" : "تكبير")}>
                  {!!ad.mediaUrl && <Image source={{ uri: cldOptimized(ad.mediaUrl, "w_1600,q_auto,f_auto") }} style={StyleSheet.absoluteFill} contentFit="contain" />}
                </Pressable>
              </ScrollView>
            </ScrollView>
          </View>
        )}

        <Pressable style={[styles.close, { top: insets.top + 8 }]} onPress={close} accessibilityRole="button" accessibilityLabel={t("إغلاق")}>
          <Text style={styles.closeText}>✕</Text>
        </Pressable>

        <View style={[styles.bar, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.who}>
            <Text style={styles.name} numberOfLines={1}>{ad.advertiserName || t("معلن")}</Text>
            <Text style={styles.badge}>{t("ممول")}</Text>
          </View>
          {!!ad.caption && <Text style={styles.caption} numberOfLines={2}>{ad.caption}</Text>}
          <Pressable style={styles.cta} onPress={() => { if (!preview) openSponsoredCta(ad); }} accessibilityRole="button">
            <Text style={styles.ctaText}>{t(CTA_LABELS[ad.ctaLabel])}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  mediaBox: { position: "absolute", left: 0, right: 0, overflow: "hidden" },
  close: { position: "absolute", end: 12, width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center", zIndex: 5 },
  closeText: { color: "white", fontSize: 17, fontWeight: "900" },
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 14, paddingTop: 12, gap: 8, backgroundColor: "rgba(0,0,0,0.78)" },
  who: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { flexShrink: 1, color: "white", fontSize: 14.5, fontWeight: "900" },
  badge: { color: "#FBBF24", fontSize: 12.5, fontWeight: "900" },
  caption: { color: "rgba(255,255,255,0.92)", fontSize: 13.5, lineHeight: 20, fontWeight: "600", textAlign: "left" },
  cta: { backgroundColor: "white", borderRadius: 999, paddingVertical: 12, alignItems: "center" },
  ctaText: { color: "#111", fontSize: 15, fontWeight: "900" },
});
