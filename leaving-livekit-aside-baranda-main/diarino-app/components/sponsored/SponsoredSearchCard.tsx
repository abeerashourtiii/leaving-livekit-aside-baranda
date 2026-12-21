import { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { useIsFocused } from "@react-navigation/native";
import { SponsoredAd, trackSponsoredAd } from "../../lib/hooks/useSponsoredAds";
import { CTA_LABELS } from "../../lib/sponsoredAds";
import { cldOptimized, cldVideoPosterUrl } from "../../lib/cloudinary";
import { bunnyThumbnailUrl } from "../../lib/bunny";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { openSponsoredCta } from "./openSponsoredCta";
import { SponsoredViewer } from "./SponsoredViewer";

// ↔ بطاقة «ممول» فى صفحة البحث بأسلوب YouTube Home: وسائط بعرض البطاقة ← العنوان ← المعلن + «ممول» ← الوصف ← زر إجراء عريض.
export function SponsoredSearchCard({ ad, preview }: { ad: SponsoredAd; preview?: boolean }) {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const focused = useIsFocused();
  const [viewing, setViewing] = useState(false);
  useEffect(() => { if (!preview) trackSponsoredAd(ad.id, "view"); }, [ad.id, preview]);
  useEffect(() => { if (!focused) setViewing(false); }, [focused]);
  const poster = ad.thumbUrl
    ? cldOptimized(ad.thumbUrl)
    : ad.mediaUrl ? (ad.mediaType === "video" ? (bunnyThumbnailUrl(ad.mediaUrl) ?? cldVideoPosterUrl(ad.mediaUrl)) : cldOptimized(ad.mediaUrl)) : "";
  const cta = () => { if (!preview) openSponsoredCta(ad); };

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.media}>
        {/* ↔ الضغط على الوسائط: بوست الصورة يُفتح ويُكبَّر، والفيديو يُفتح بعارض كامل (SponsoredViewer) مع زر التحويل. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setViewing(true)} accessibilityRole="button" accessibilityLabel={ad.title || t("ممول")}>
          {!!poster && <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} contentFit="cover" />}
          {ad.mediaType === "video" && <View style={styles.play}><Text style={styles.playIcon}>▶</Text></View>}
        </Pressable>
      </View>
      <View style={styles.body}>
        {!!ad.title && <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{ad.title}</Text>}
        <View style={styles.who}>
          <View style={[styles.avatar, { backgroundColor: colors.surface }]}>
            {ad.advertiserAvatar
              ? <Image source={{ uri: cldOptimized(ad.advertiserAvatar, "w_96,q_auto,f_auto") }} style={StyleSheet.absoluteFill} contentFit="cover" />
              : <Text style={{ color: colors.text, fontWeight: "900" }}>{(ad.advertiserName || "•").slice(0, 1)}</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { color: colors.textMuted }]} numberOfLines={1}>{ad.advertiserName || t("معلن")}</Text>
            <Text style={[styles.badge, { color: colors.text }]}>{t("ممول")}</Text>
          </View>
        </View>
        {!!ad.caption && <Text style={[styles.caption, { color: colors.textMuted }]} numberOfLines={3}>{ad.caption}</Text>}
        <Pressable style={[styles.cta, { backgroundColor: colors.text }]} onPress={cta} accessibilityRole="button">
          <Text style={[styles.ctaText, { color: colors.background }]}>{t(CTA_LABELS[ad.ctaLabel])}</Text>
        </Pressable>
      </View>
      <SponsoredViewer ad={ad} visible={viewing} onClose={() => setViewing(false)} preview={preview} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, overflow: "hidden", width: "100%", maxWidth: 560, alignSelf: "center" },
  media: { width: "100%", aspectRatio: 1, backgroundColor: "#000" },
  play: { position: "absolute", alignSelf: "center", top: "42%", width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  playIcon: { color: "white", fontSize: 22 },
  body: { padding: 12, gap: 8 },
  title: { fontSize: 15, fontWeight: "900", textAlign: "left" },
  who: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  name: { fontSize: 13, fontWeight: "700", textAlign: "left" },
  badge: { fontSize: 12, fontWeight: "900", textAlign: "left" },
  caption: { fontSize: 13, lineHeight: 20, fontWeight: "600", textAlign: "left" },
  cta: { borderRadius: 999, paddingVertical: 12, alignItems: "center" },
  ctaText: { fontSize: 14.5, fontWeight: "900" },
});
