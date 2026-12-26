import { memo, useCallback, useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useFeaturedAds, type FeaturedAd, type FeaturedFilters } from "../../lib/hooks/useFeaturedAds";
import { featuredCardThumbnailUrl } from "../../lib/cloudinary";
import { priceText, type Property } from "../../lib/types";
import Svg, { Path } from "react-native-svg";
import { AD_GRID_MAX_WIDTH } from "../property/AdGridCard";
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

// ↔ v69: كارت «الإعلان المميز» بتصميم أنيق بجزء أبيض سفلى: النصف العلوى صورة العقار (زوايا علوية مستديرة) مع شارات مرتبة (★ مميز، بيع/إيجار، كاش/تقسيط)،
//   والسفلى خلفية بيضاء: العنوان ← 📍 الموقع ← المواصفات ← السعر. ↔ v77: يظهر كارت كامل + نصف التالى (بحد أقصى 320 للشاشات العريضة).
export const FEATURED_GAP = 10;
const FEATURED_VISIBLE = 1.5;
const FEATURED_MAX_WIDTH = 320;
export function featuredCardWidth(viewportWidth: number): number {
  return Math.min(FEATURED_MAX_WIDTH, Math.round((Math.min(viewportWidth, AD_GRID_MAX_WIDTH) - FEATURED_GAP) / FEATURED_VISIBLE));
}

type Props = { filters?: FeaturedFilters; style?: StyleProp<ViewStyle>; onOpenChange?: (open: boolean) => void };

export function FeaturedAdsStrip({ filters, style, onOpenChange }: Props) {
  const { t } = useLanguage();
  const themeColors = useThemeColors();
  const { ads } = useFeaturedAds(filters);
  const [open, setOpen] = useState<FeaturedAd | null>(null);
  // ↔ فتح المشغّل يوقف معاينة كروت الصفحة.
  useEffect(() => {
    onOpenChange?.(!!open);
    return () => { if (open) onOpenChange?.(false); };
  }, [open, onOpenChange]);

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

      <AutoCarousel items={ads} keyOf={(a) => a.reelId} renderItem={renderItem} itemWidth={featuredCardWidth} gap={FEATURED_GAP} />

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
  const colors = useThemeColors();
  const dk = colors.isDark;
  const p: Property = ad.property;
  const thumb = featuredCardThumbnailUrl(p);
  const purposeText = p.purpose === "sale" ? t("بيع") : t("إيجار");
  const specs = [
    p.rooms ? `${p.rooms} ${t("غرف")}` : "",
    p.baths ? `${p.baths} ${t("حمام")}` : "",
    p.area ? `${p.area} ${t("م²")}` : "",
  ].filter(Boolean).join(" • ");
  return (
    <Pressable style={[styles.card, { width, backgroundColor: colors.card, shadowOpacity: dk ? 0 : 0.1, elevation: dk ? 0 : 3, borderColor: dk ? colors.border : "transparent", borderWidth: dk ? 1 : 0 }]} onPress={onOpen} accessibilityRole="button" accessibilityLabel={p.title}>
      <View style={styles.media}>
        {thumb ? (
          <Image source={{ uri: thumb }} style={StyleSheet.absoluteFillObject} contentFit="cover" transition={150} recyclingKey={p.id} />
        ) : (
          <ReelBackground index={0} type={p.type} />
        )}
        <View style={styles.badges} pointerEvents="none">
          <View style={styles.featuredBadge}><Text style={styles.featuredBadgeText}>★ {t("مميز")}</Text></View>
          <View style={[styles.purposeBadge, { backgroundColor: p.purpose === "sale" ? "#22A652" : "#F4673F" }]}><Text style={styles.purposeBadgeText}>{purposeText}</Text></View>
          {!!p.payment && (
            <View style={styles.payBadge}><Text style={styles.payBadgeText}>{p.payment === "cash" ? t("كاش") : t("تقسيط")}</Text></View>
          )}
        </View>
      </View>
      <View style={styles.info}>
        <Text style={[styles.infoTitle, { color: colors.text }]} numberOfLines={2} ellipsizeMode="tail">{p.shortTitle?.trim() || p.title?.trim() || t(p.type)}</Text>
        <View style={styles.locRow}>
          <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={colors.textSubtle} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" />
            <Path d="M12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />
          </Svg>
          <Text style={[styles.infoLoc, { color: colors.textSubtle }]} numberOfLines={1}>{formatLocationLine(p.province, p.location, t, " - ", p.subArea)}</Text>
        </View>
        <Text style={[styles.infoSpecs, { color: colors.textMuted }]} numberOfLines={1}>{specs || " "}</Text>
        <Text style={[styles.infoPrice, { color: dk ? "#5DC9A6" : "#0F6B4F" }]} numberOfLines={1}>{priceText(p.price, p.purpose, t)}</Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  wrap: { marginTop: 12, marginBottom: 6, paddingHorizontal: 14 },
  header: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 10, gap: 12 },
  title: { fontSize: 19, fontWeight: "900" },
  viewAll: { color: "#1D6FD8", fontSize: 13, fontWeight: "800", paddingBottom: 3 },
  card: { borderRadius: 16, overflow: "hidden", shadowColor: "#000", shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, marginBottom: 6 },
  media: { width: "100%", aspectRatio: 1.62, backgroundColor: "#1f2937", borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: "hidden" },
  badges: { position: "absolute", top: 8, right: 8, left: 8, flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" },
  featuredBadge: { backgroundColor: "rgba(217,119,6,0.96)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  featuredBadgeText: { color: "white", fontSize: 11, fontWeight: "900" },
  payBadge: { backgroundColor: "rgba(15,32,68,0.92)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  payBadgeText: { color: "white", fontSize: 11, fontWeight: "800" },
  purposeBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  purposeBadgeText: { color: "white", fontSize: 11, fontWeight: "900" },
  info: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 10, gap: 3 },
  infoTitle: { fontSize: 13.5, lineHeight: 19, minHeight: 38, fontWeight: "800", textAlign: "left" },
  locRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  infoLoc: { flexShrink: 1, fontSize: 11.5, fontWeight: "600", textAlign: "left" },
  infoSpecs: { fontSize: 11.5, fontWeight: "700", textAlign: "left" },
  infoPrice: { fontSize: 15.5, fontWeight: "900", textAlign: "left", marginTop: 2 },
});
