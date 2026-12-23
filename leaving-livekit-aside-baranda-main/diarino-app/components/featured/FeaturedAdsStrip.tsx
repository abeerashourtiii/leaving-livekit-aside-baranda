import { memo, useCallback, useState } from "react";
import { View, Text, Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useFeaturedAds, type FeaturedAd, type FeaturedFilters } from "../../lib/hooks/useFeaturedAds";
import { featuredCardThumbnailUrl } from "../../lib/cloudinary";
import { priceText, type Property } from "../../lib/types";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { AD_GRID_GAP, AD_GRID_MAX_WIDTH } from "../property/AdGridCard";
import { formatLocationLine } from "../../lib/formatLocation";
import { AutoCarousel } from "../shared/AutoCarousel";
import { SectionBadge } from "../shared/SectionBadge";
import { SponsoredAdReelModal } from "../search/SponsoredAdReelModal";
import { ReelBackground } from "../reel/ReelBackground";

// ↔ قسم «إعلانات مميزة» — مكوّن واحد يُستخدم فى 4 أماكن بنفس الشكل والحركة (لا تكرار كود):
//   ١) صفحة البحث (بعد شريط البحث والفلترة)  ٢) صفحة تفاصيل العقار (أسفل الصفحة)  ٣) صفحة القائمة (نهايتها)  ٤) صفحة الشركة (نهايتها).
//   • الرأس: شارة «عقارات في الصدارة» (نفس شارة عنوان «الخدمات»: SectionBadge الزرقاء + أيقونة) + «إعلانات مميزة» + «عرض الكل» (يفتح /featured-ads بكل الإعلانات المميزة النشطة).
//   • الكروت: غلاف مصغّر (featuredCardThumbnailUrl — تحويل Cloudinary بحجم الكارت على نفس الرابط المخزّن، لا رفع جديد ولا فيديو) +
//     نوع الدفع كاش/تقسيط + شارة «مميز» + المفضلة + التصنيف + العنوان + المنطقة + السعر + المساحة/الغرف/الحمامات.
//   • الضغط على كارت يفتح مشغّل الريل للإعلان (SponsoredAdReelModal = نفس ReelCard + تسجيل الوصول) — الفيديو لا يُحمَّل إلا حينها.
//   • لا يظهر شىء لو لا توجد إعلانات مميزة نشطة؛ ويختفى الإعلان فور انتهاء مدة تمييزه (useFeaturedAds).
export function propertyCategoryLabel(type: string): string {
  if (type === "أرض") return "أرض";
  if (type === "تجاري" || type === "إداري" || type === "طبي") return "تجاري";
  return "سكني";
}

// ↔ v66: كارت «الإعلان المميز» بأسلوب YouTube Shorts (مثل كارت الشبكة العادى): صورة تملأ الكارت + تدرّج أسود سفلى + بيانات بيضاء فوقها، بلا جزء أبيض سفلى،
//   متلاصقة (AD_GRID_GAP = 2px) وبلا هوامش جانبية. الارتفاع = ارتفاع كارت الشبكة العادى تمامًا (نسبة 2:3 لنصف عرض الصفحة)،
//   والعرض 64% من عرض الصفحة (أكبر من الكارت العادى = 50%) فيظهر إعلان مميز كامل + نحو نصف التالى فى الصف.
//   لا توجد أيقونة قلب هنا: الإعجاب/المفضلة من داخل شاشة الريل عند فتح الإعلان.
export const FEATURED_WIDTH_FRACTION = 0.64;
export function featuredCardWidth(viewportWidth: number): number {
  return Math.round(Math.min(viewportWidth, AD_GRID_MAX_WIDTH) * FEATURED_WIDTH_FRACTION);
}
export function featuredCardHeight(cardWidth: number): number {
  const page = cardWidth / FEATURED_WIDTH_FRACTION;
  return Math.round(((page - AD_GRID_GAP) / 2) * 1.5);
}

type Props = { filters?: FeaturedFilters; style?: StyleProp<ViewStyle> };

export function FeaturedAdsStrip({ filters, style }: Props) {
  const { t } = useLanguage();
  const themeColors = useThemeColors();
  const { ads } = useFeaturedAds(filters);
  const [open, setOpen] = useState<FeaturedAd | null>(null);

  const renderItem = useCallback(
    (ad: FeaturedAd, width: number) => (
      <FeaturedAdCard ad={ad} width={width} onOpen={() => setOpen(ad)} />
    ),
    []
  );

  if (ads.length === 0) return open ? (
    <SponsoredAdReelModal property={open.property} sponsoredReelId={open.reelId} onClose={() => setOpen(null)} />
  ) : null;

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.header}>
        <View style={{ flexShrink: 1 }}>
          <SectionBadge label={t("عقارات في الصدارة")} icon="star" style={{ marginBottom: 5 }} />
          <Text style={[styles.title, { color: themeColors.text }]}>{t("إعلانات مميزة")}</Text>
        </View>
        <Pressable onPress={() => router.push("/featured-ads" as Href)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("عرض الكل")}>
          <Text style={styles.viewAll}>{t("عرض الكل")}</Text>
        </Pressable>
      </View>

      <AutoCarousel items={ads} keyOf={(a) => a.reelId} renderItem={renderItem} itemWidth={featuredCardWidth} gap={AD_GRID_GAP} />

      <SponsoredAdReelModal property={open?.property ?? null} sponsoredReelId={open?.reelId} onClose={() => setOpen(null)} />
    </View>
  );
}

// ↔ كارت إعلان مميز (يُستخدم أيضًا فى شاشة «عرض الكل» عبر الـ export).
export const FeaturedAdCard = memo(function FeaturedAdCard({ ad, width, onOpen }: {
  ad: FeaturedAd;
  width: number;
  onOpen: () => void;
}) {
  const { t } = useLanguage();
  const p: Property = ad.property;
  const thumb = featuredCardThumbnailUrl(p);
  const height = featuredCardHeight(width);
  const purposeText = p.purpose === "sale" ? t("بيع") : t("إيجار");
  return (
    <Pressable style={[styles.card, { width, height }]} onPress={onOpen} accessibilityRole="button" accessibilityLabel={p.title}>
      {thumb ? (
        <Image source={{ uri: thumb }} style={StyleSheet.absoluteFillObject} contentFit="cover" transition={150} recyclingKey={p.id} />
      ) : (
        <ReelBackground index={0} type={p.type} />
      )}
      <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0)", "rgba(0,0,0,0)", "rgba(0,0,0,0.82)"]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.badges} pointerEvents="none">
        <View style={styles.featuredBadge}><Text style={styles.featuredBadgeText}>★ {t("مميز")}</Text></View>
        {!!p.payment && (
          <View style={styles.payBadge}><Text style={styles.payBadgeText}>{p.payment === "cash" ? t("كاش") : t("تقسيط")}</Text></View>
        )}
        <View style={[styles.purposeBadge, { backgroundColor: p.purpose === "sale" ? "#22A652" : "#F4673F" }]}><Text style={styles.purposeBadgeText}>{purposeText}</Text></View>
      </View>
      <View style={styles.overlayInfo} pointerEvents="none">
        <Text style={styles.ovTitle} numberOfLines={1} ellipsizeMode="tail">{p.shortTitle?.trim() || p.title?.trim() || t(p.type)}</Text>
        <View style={styles.ovLocRow}>
          <Svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" />
            <Path d="M12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />
          </Svg>
          <Text style={styles.ovLoc} numberOfLines={1}>{formatLocationLine(p.province, p.location, t, " - ", p.subArea)}</Text>
        </View>
        <View style={styles.ovPriceRow}>
          <Text style={styles.ovPrice} numberOfLines={1}>{priceText(p.price, p.purpose, t)}</Text>
          {!!p.area && <Text style={styles.ovArea} numberOfLines={1}>{p.area} {t("م²")}</Text>}
        </View>
      </View>
    </Pressable>
  );
});

const SHADOW = { textShadowColor: "rgba(0,0,0,0.55)", textShadowRadius: 3 } as const;
const styles = StyleSheet.create({
  wrap: { marginTop: 12, marginBottom: 6 },
  header: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 8, gap: 12, paddingHorizontal: 14 },
  title: { fontSize: 19, fontWeight: "900" },
  viewAll: { color: "#1D6FD8", fontSize: 13, fontWeight: "800", paddingBottom: 3 },
  card: { borderRadius: 4, overflow: "hidden", backgroundColor: "#1f2937" },
  badges: { position: "absolute", top: 8, right: 8, left: 8, flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" },
  featuredBadge: { backgroundColor: "rgba(217,119,6,0.95)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  featuredBadgeText: { color: "white", fontSize: 10, fontWeight: "900" },
  payBadge: { backgroundColor: "rgba(15,32,68,0.92)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  payBadgeText: { color: "white", fontSize: 10, fontWeight: "800" },
  purposeBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  purposeBadgeText: { color: "white", fontSize: 10, fontWeight: "900" },
  overlayInfo: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 10, paddingBottom: 10, paddingTop: 24, gap: 2 },
  ovTitle: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "800", ...SHADOW },
  ovLocRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  ovLoc: { flexShrink: 1, color: "rgba(255,255,255,0.92)", fontSize: 11.5, fontWeight: "600", ...SHADOW },
  ovPriceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 1 },
  ovPrice: { flexShrink: 1, color: "#FFFFFF", fontSize: 15, fontWeight: "900", ...SHADOW },
  ovArea: { flexShrink: 0, color: "#FFFFFF", fontSize: 12, fontWeight: "800", ...SHADOW },
});
