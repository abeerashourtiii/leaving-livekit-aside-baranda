import { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { useIsFocused } from "@react-navigation/native";
import { SponsoredAd, trackSponsoredAd } from "../../lib/hooks/useSponsoredAds";
import { CTA_LABELS } from "../../lib/sponsoredAds";
import { cldOptimized, cldVideoPosterUrl } from "../../lib/cloudinary";
import { bunnyThumbnailUrl } from "../../lib/bunny";
import { useBunnyReady } from "../../lib/hooks/useBunnyReady";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { openSponsoredCta } from "./openSponsoredCta";
import { SponsoredViewer } from "./SponsoredViewer";
import { ProcessingNotice } from "./ProcessingNotice";

// ↔ بطاقة «ممول» فى صفحة البحث بأسلوب YouTube Home: وسائط بعرض البطاقة ← العنوان ← المعلن + «ممول» ← الوصف ← زر إجراء عريض.
// ↔ v65: (١) ارتفاع الوسائط 75% مما كان (نسبة 4:3 بدل 1:1)؛ (٢) fullBleed: من حافة الشاشة للحافة بلا هوامش/إطار/زوايا مدوّرة (كاليوتيوب) مع إبقاء هوامش 14 للنصوص والزر؛
//   (٣) أثناء ترميز فيديو Bunny (3–5 دقائق) يظهر «جاري تجهيز ومعالجة الفيديو…» بدل الشاشة السوداء ويُعاد الفحص تلقائيًا؛ (٤) المعاينة تستخدم غلاف/ملف جهاز المعلن المحلى فورًا.
export const SPONSORED_MEDIA_ASPECT = 1 / 0.75;
export function SponsoredSearchCard({ ad, preview, fullBleed }: { ad: SponsoredAd; preview?: boolean; fullBleed?: boolean }) {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const focused = useIsFocused();
  const [viewing, setViewing] = useState(false);
  const [viewerMore, setViewerMore] = useState(false);
  const [capLines, setCapLines] = useState<string[]>([]);
  useEffect(() => { if (!preview) trackSponsoredAd(ad.id, "view"); }, [ad.id, preview]);
  useEffect(() => { if (!focused) setViewing(false); }, [focused]);
  const isVideo = ad.mediaType === "video";
  const ready = useBunnyReady(ad.mediaUrl, isVideo && !ad.localUri && !ad.localThumb);
  const remotePoster = ad.thumbUrl
    ? cldOptimized(ad.thumbUrl)
    : ad.mediaUrl ? (isVideo ? (bunnyThumbnailUrl(ad.mediaUrl) ?? cldVideoPosterUrl(ad.mediaUrl)) : cldOptimized(ad.mediaUrl)) : "";
  // المعاينة: غلاف/صورة محلية من جهاز المعلن أولًا (لا انتظار لترميز Bunny).
  const poster = ad.localThumb || (!isVideo && ad.localUri ? ad.localUri : "") || (isVideo && !ready ? "" : remotePoster);
  const processing = isVideo && !ready && !poster;
  const openMore = () => { setViewerMore(true); setViewing(true); };
  const cta = () => { if (!preview) openSponsoredCta(ad); };
  const pad = fullBleed ? 14 : 12;

  return (
    <View style={[styles.card, fullBleed ? styles.bleed : { borderRadius: 16, borderWidth: 1, maxWidth: 560, alignSelf: "center" }, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.media}>
        {/* ↔ الضغط على الوسائط: بوست الصورة يُفتح ويُكبَّر، والفيديو يُفتح بعارض كامل (SponsoredViewer) مع زر التحويل. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setViewing(true)} accessibilityRole="button" accessibilityLabel={ad.title || t("ممول")}>
          {!!poster && <Image key={poster} source={{ uri: poster }} style={StyleSheet.absoluteFill} contentFit="cover" />}
          {isVideo && !processing && <View style={styles.play}><Text style={styles.playIcon}>▶</Text></View>}
        </Pressable>
        {processing && <ProcessingNotice compact />}
        {/* ↔ v71: شارة «ممول» فى أعلى زاوية الوسائط: كبسولة داكنة شبه شفافة بنص أبيض. */}
        <View style={styles.mediaBadge} pointerEvents="none"><Text style={styles.mediaBadgeText}>{t("ممول")}</Text></View>
      </View>
      <View style={[styles.body, { padding: pad }]}>
        {/* ↔ v71: الأيقونة الدائرية + العنوان + اسم المعلن + شارة «ممول» فى كتلة واحدة مدمجة (بلا فراغات رأسية زائدة). */}
        <View style={styles.head}>
          <View style={[styles.avatar, { backgroundColor: colors.surface }]}>
            {ad.advertiserAvatar
              ? <Image source={{ uri: cldOptimized(ad.advertiserAvatar, "w_96,q_auto,f_auto") }} style={StyleSheet.absoluteFill} contentFit="cover" />
              : <Text style={{ color: colors.text, fontWeight: "900" }}>{(ad.advertiserName || "•").slice(0, 1)}</Text>}
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            {!!ad.title && <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{ad.title}</Text>}
            <View style={styles.nameRow}>
              <Text style={[styles.name, { color: colors.textMuted }]} numberOfLines={1}>{ad.advertiserName || t("معلن")}</Text>
              <View style={[styles.pill, { backgroundColor: colors.isDark ? colors.surface : "#F3F4F6", borderColor: colors.isDark ? colors.border : "#D9DEE5" }]}>
                <Text style={[styles.pillText, { color: colors.textMuted }]}>{t("ممول")}</Text>
              </View>
            </View>
          </View>
        </View>
        {!!ad.caption && (
          <View>
            {/* قياس الوصف كاملًا (مخفى) لمعرفة أسطره واقتطاعه عند السطر الثالث ووضع «… المزيد» فى نهايته. */}
            <View pointerEvents="none">
              <Text style={[styles.caption, styles.measure]} onTextLayout={(e) => setCapLines(e.nativeEvent.lines.map((l) => l.text))}>{ad.caption}</Text>
            </View>
            {capLines.length > 3 ? (
              <Text style={[styles.caption, { color: colors.textMuted }]} onPress={openMore}>
                {capLines.slice(0, 2).join("")}{capLines[2].replace(/\s+$/, "").slice(0, Math.max(0, capLines[2].replace(/\s+$/, "").length - 9))}
                <Text style={styles.more} onPress={openMore}>… {t("المزيد")}</Text>
              </Text>
            ) : (
              <Text style={[styles.caption, { color: colors.textMuted }]} numberOfLines={capLines.length === 0 ? 3 : undefined}>{ad.caption}</Text>
            )}
            {capLines.length === 0 && ad.caption.length > 140 && <Text style={styles.more} onPress={openMore}>… {t("المزيد")}</Text>}
          </View>
        )}
        <Pressable style={[styles.cta, { backgroundColor: colors.text }]} onPress={cta} accessibilityRole="button">
          <Text style={[styles.ctaText, { color: colors.background }]}>{t(CTA_LABELS[ad.ctaLabel])}</Text>
        </Pressable>
      </View>
      <SponsoredViewer ad={ad} visible={viewing} onClose={() => { setViewing(false); setViewerMore(false); }} preview={preview} openExpanded={viewerMore} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: "hidden", width: "100%" },
  bleed: { borderRadius: 0, borderWidth: 0, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, marginHorizontal: 0, alignSelf: "stretch" },
  media: { width: "100%", aspectRatio: SPONSORED_MEDIA_ASPECT, backgroundColor: "#000" },
  play: { position: "absolute", alignSelf: "center", top: "42%", width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  playIcon: { color: "white", fontSize: 22 },
  body: { gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  pillText: { fontSize: 10.5, fontWeight: "800" },
  mediaBadge: { position: "absolute", top: 10, start: 10, backgroundColor: "rgba(0,0,0,0.65)", borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4 },
  mediaBadgeText: { color: "white", fontSize: 11.5, fontWeight: "900" },
  measure: { position: "absolute", opacity: 0, start: 0, end: 0, top: 0 },
  more: { color: "#1D6FD8", fontSize: 13, fontWeight: "900" },
  title: { fontSize: 15, fontWeight: "900", textAlign: "left" },
  avatar: { width: 40, height: 40, borderRadius: 20, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  name: { flexShrink: 1, fontSize: 12.5, fontWeight: "700", textAlign: "left" },
  caption: { fontSize: 13, lineHeight: 20, fontWeight: "600", textAlign: "left" },
  cta: { borderRadius: 999, paddingVertical: 12, alignItems: "center" },
  ctaText: { fontSize: 14.5, fontWeight: "900" },
});
