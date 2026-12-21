import { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, Platform } from "react-native";
import { Image } from "expo-image";
import { SponsoredAd, trackSponsoredAd } from "../../lib/hooks/useSponsoredAds";
import { CTA_LABELS } from "../../lib/sponsoredAds";
import { cldOptimized, cldVideoPosterUrl } from "../../lib/cloudinary";
import { bunnyThumbnailUrl } from "../../lib/bunny";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useReelPreferences } from "../../lib/hooks/useReelPreferences";
import { useReelControlsBottomOffset } from "../../lib/uiConstants";
import { openSponsoredCta } from "./openSponsoredCta";
import { SponsoredVideo } from "./SponsoredVideo";

const VIEW_DWELL_MS = 1500;

// ↔ ريل ممول بملء الشاشة بأسلوب YouTube Shorts: وسائط ← المعلن + «ممول» ← الوصف ← بطاقة سفلية بصورة مصغّرة وزر إجراء عريض.
export function SponsoredReelSlide({ ad, isActive, isNear }: { ad: SponsoredAd; isActive: boolean; isNear: boolean }) {
  const { t } = useLanguage();
  const bottom = useReelControlsBottomOffset();
  const { musicMuted } = useReelPreferences();
  // الويب يمنع التشغيل التلقائى بالصوت: نبدأ صامتًا ويشغّل المستخدم الصوت بزر.
  const [muted, setMuted] = useState(Platform.OS === "web" || musicMuted);
  const [paused, setPaused] = useState(false);
  useEffect(() => { if (!isActive) setPaused(false); }, [isActive]);
  useEffect(() => {
    if (!isActive) return;
    const timer = setTimeout(() => trackSponsoredAd(ad.id, "view"), VIEW_DWELL_MS);
    return () => clearTimeout(timer);
  }, [isActive, ad.id]);

  const isVideo = ad.mediaType === "video";
  const poster = ad.mediaUrl ? (isVideo ? (ad.thumbUrl ? cldOptimized(ad.thumbUrl) : (bunnyThumbnailUrl(ad.mediaUrl) ?? cldVideoPosterUrl(ad.mediaUrl))) : cldOptimized(ad.mediaUrl)) : "";
  const thumb = ad.thumbUrl ? cldOptimized(ad.thumbUrl, "w_200,q_auto,f_auto") : poster;

  return (
    <View style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => isVideo && setPaused((p) => !p)} accessibilityLabel={ad.title || t("ممول")}>
        {!!poster && <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} contentFit="contain" />}
        {isVideo && !!ad.mediaUrl && (isActive || isNear) && (
          <SponsoredVideo url={ad.mediaUrl} playing={isActive && !paused} active={isActive} muted={muted || !isActive} contentFit="contain" style={StyleSheet.absoluteFill} />
        )}
      </Pressable>
      {isVideo && (
        <Pressable style={[styles.sound, { bottom: bottom + 230 }]} onPress={() => setMuted((m) => !m)} accessibilityRole="button" accessibilityLabel={t(muted ? "تشغيل الصوت" : "كتم الصوت")}>
          <Text style={styles.soundIcon}>{muted ? "🔇" : "🔊"}</Text>
        </Pressable>
      )}
      <View style={[styles.overlay, { bottom }]} pointerEvents="box-none">
        <View style={styles.who}>
          <View style={styles.avatar}>
            {ad.advertiserAvatar
              ? <Image source={{ uri: cldOptimized(ad.advertiserAvatar, "w_96,q_auto,f_auto") }} style={StyleSheet.absoluteFill} contentFit="cover" />
              : <Text style={styles.white}>{(ad.advertiserName || "•").slice(0, 1)}</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>{ad.advertiserName || t("معلن")}</Text>
            <Text style={styles.badge}>{t("ممول")}</Text>
          </View>
        </View>
        {!!ad.caption && <Text style={styles.caption} numberOfLines={2}>{ad.caption}</Text>}
        <View style={styles.card}>
          <View style={styles.cardRow}>
            <Image source={{ uri: thumb }} style={styles.thumb} contentFit="cover" />
            <Text style={styles.cardTitle} numberOfLines={2}>{ad.title || ad.advertiserName}</Text>
          </View>
          <Pressable style={styles.cta} onPress={() => openSponsoredCta(ad)} accessibilityRole="button">
            <Text style={styles.ctaText}>{t(CTA_LABELS[ad.ctaLabel])}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const shadow = { textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 4 } as const;
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  overlay: { position: "absolute", left: 10, right: 10, gap: 8, maxWidth: 560, alignSelf: "center" },
  who: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, overflow: "hidden", backgroundColor: "#1f2937", alignItems: "center", justifyContent: "center" },
  white: { color: "white", fontWeight: "900" },
  name: { color: "white", fontSize: 14, fontWeight: "900", textAlign: "left", ...shadow },
  badge: { color: "white", fontSize: 12.5, fontWeight: "900", textAlign: "left", ...shadow },
  caption: { color: "white", fontSize: 13.5, lineHeight: 20, fontWeight: "600", textAlign: "left", ...shadow },
  card: { backgroundColor: "rgba(30,30,30,0.85)", borderRadius: 16, padding: 10, gap: 10 },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  thumb: { width: 44, height: 56, borderRadius: 8, backgroundColor: "#111" },
  cardTitle: { flex: 1, color: "white", fontSize: 13.5, fontWeight: "800", textAlign: "left" },
  cta: { backgroundColor: "white", borderRadius: 999, paddingVertical: 11, alignItems: "center" },
  ctaText: { color: "#111", fontSize: 14.5, fontWeight: "900" },
  sound: { position: "absolute", right: 12, width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  soundIcon: { fontSize: 18 },
});
