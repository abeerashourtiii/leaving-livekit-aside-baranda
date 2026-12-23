import { View, Text, Pressable, ScrollView } from "react-native";
import Svg, { Path, Rect, Circle } from "react-native-svg";
import { Redirect, router, useLocalSearchParams, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ReactNode } from "react";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useAdPackagePrices } from "../lib/hooks/useAdPackages";
import { useSponsoredPrices } from "../lib/hooks/useSponsoredAds";
import { adPriceFor } from "../lib/adPackages";
import { waLink } from "../lib/whatsapp";
import { openExternalUrl } from "../lib/linking";
import { createCompanyStyles } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";

// ↔ v61: «باقات الإعلانات» = صفحة اختيار نوع الباقة (3 بطاقات مستقلة: إعلان مميز / إعلان ممول / المساحات الإعلانية). كل بطاقة تفتح صفحتها المستقلة:
//   إعلان مميز ← /ad-package-featured (كانت تُفتح سابقًا داخل هذه الصفحة كـ Accordion) — إعلان ممول ← /sponsored-ad — المساحات ← /ad-space-manage.
//   التوافق: أى رابط قديم إلى /ad-packages يحمل ‎?orderId=…‎ أو ‎?renew…‎ (إضافة لرصيد باقة / تجديد) يُحوَّل تلقائيًا إلى صفحة «الإعلان المميز» بنفس المعاملات.
type CardDef = {
  key: string; title: string; href: string; badges: [string, string]; desc: string; pills: string[];
  accent: string; accentDark: string; iconBg: string; tint: string; border: string; icon: ReactNode;
};

const Star = () => (<Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={1.9} strokeLinejoin="round"><Path d="M12 3.4l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.7 6.8 19.4l1-5.8-4.2-4.1 5.8-.8L12 3.4z" /></Svg>);
const Megaphone = () => (<Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><Path d="M3 10v4a1 1 0 001 1h2l7 4V5L6 9H4a1 1 0 00-1 1z" /><Path d="M16.5 9a4 4 0 010 6" /><Path d="M19 6.5a7.5 7.5 0 010 11" /></Svg>);
const Billboard = () => (<Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><Rect x={3} y={5} width={18} height={10} rx={1.5} /><Path d="M8 15v5M16 15v5M7 5V3M17 5V3" /><Circle cx={12} cy={10} r={0.6} /></Svg>);

export default function AdPackagesHub() {
  const params = useLocalSearchParams<{ orderId?: string; renewTier?: string; renewQty?: string; renewDays?: string; renewProperty?: string }>();
  const hide = useHideOnScroll();
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { prices } = useAdPackagePrices();
  const { prices: sponsoredPrices } = useSponsoredPrices();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const fmt = (n: number) => n.toLocaleString(locale);
  const dk = colors.isDark;

  const legacy = params.orderId || params.renewTier || params.renewProperty;
  if (legacy) {
    return <Redirect href={{ pathname: "/ad-package-featured", params: params as Record<string, string> } as unknown as Href} />;
  }

  const proFrom = adPriceFor(prices, "pro", 1, 7);
  const sponsoredFrom = Math.min(...Object.values(sponsoredPrices).filter((n) => n > 0));
  const cards: CardDef[] = [
    {
      key: "featured", title: "إعلان مميز", href: "/ad-package-featured", badges: ["الأكثر طلباً", "ترقية سريعة"],
      desc: "اختر أحد إعلاناتك المنشورة ليظهر في قسم «الإعلانات المميزة».",
      pills: [`${t("يبدأ من")} ${fmt(proFrom)} ${t("جنيه")}`, t("باقات ٧ أيام و ٣٠ يوماً"), t("أولوية ظهور في البحث")],
      accent: dk ? "#7FB0E8" : "#1E3A8A", accentDark: "#1E3A8A", iconBg: "#FBBF24", tint: dk ? "#1F2937" : "#EEF3FC", border: dk ? "#2E3237" : "#DCE4F2", icon: <Star />,
    },
    {
      key: "sponsored", title: "إعلان ممول", href: "/sponsored-ad", badges: ["وصول واسع", "أعلى انتشار"],
      desc: "يظهر إعلانك أو تطبيقك أو موقعك في الصفحة الرئيسية بصفة متكررة وبالتناوب.",
      pills: [`${t("يبدأ من")} ${fmt(Number.isFinite(sponsoredFrom) ? sponsoredFrom : 200)} ${t("جنيه")}`, t("فيديو أو بوست صورة"), t("استهداف جميع المحافظات")],
      accent: dk ? "#FDBA74" : "#C2570C", accentDark: "#C2570C", iconBg: "#F97316", tint: dk ? "#2B2118" : "#FFF3E4", border: dk ? "#4A3320" : "#F8D9B5", icon: <Megaphone />,
    },
    {
      key: "spaces", title: "المساحات الإعلانية", href: "/ad-space-manage", badges: ["مساحة مخصصة", "حجز مباشر"],
      desc: "يظهر بصفة ثابتة في أعلى الصفحة الرئيسية وصفحة القائمة.",
      pills: [t("بنرات مخصصة"), t("أعلى الصفحة الرئيسية"), t("زيادة مباشرة للزيارات")],
      accent: dk ? "#86EFAC" : "#0F6B4F", accentDark: "#0F6B4F", iconBg: "#22A06B", tint: dk ? "#1B2A22" : "#EAF6F0", border: dk ? "#2E3237" : "#D3E8DD", icon: <Billboard />,
    },
  ];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <HideOnScrollHeader hide={hide}><CompanyScreenHeader title={t("باقات الإعلانات")} color={colors.text} styles={styles} fallback="/(tabs)/account" /></HideOnScrollHeader>
      <ScrollView
        contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: insets.bottom + 40, alignSelf: "center", width: "100%", maxWidth: 760 }, hide.contentStyle]}
        showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}
      >
        <Text style={{ color: colors.textSubtle, fontSize: 13.5, fontWeight: "700", textAlign: "center" }}>{t("اختر نوع الباقة المناسبة للترويج لإعلاناتك")}</Text>

        {cards.map((c) => (
          <Pressable key={c.key} onPress={() => router.push(c.href as Href)} accessibilityRole="button" accessibilityLabel={t(c.title)}
            style={{ borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: colors.card, overflow: "hidden", shadowColor: "#000", shadowOpacity: dk ? 0 : 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: dk ? 0 : 2 }}>
            <View style={{ padding: 14, gap: 10 }}>
              <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
                <View style={{ width: 58, height: 58, borderRadius: 16, backgroundColor: c.iconBg, alignItems: "center", justifyContent: "center" }}>{c.icon}</View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: c.accent, fontSize: 19, fontWeight: "900", textAlign: "left" }}>{t(c.title)}</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {c.badges.map((b) => (
                      <View key={b} style={{ borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: c.tint, borderWidth: 1, borderColor: c.border }}>
                        <Text style={{ color: c.accent, fontSize: 11.5, fontWeight: "800" }}>{t(b)}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>
              <Text style={{ color: colors.textMuted, fontSize: 13.5, lineHeight: 21, textAlign: "left" }}>{t(c.desc)}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {c.pills.map((p) => (
                  <View key={p} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: c.tint }}>
                    <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c.accent }} />
                    <Text style={{ color: c.accent, fontSize: 11.5, fontWeight: "700" }}>{p}</Text>
                  </View>
                ))}
              </View>
            </View>
            {/* شريط سفلى فاتح + سهم دائرى: «<» فى العربية (RTL) و«>» فى الإنجليزية (LTR) — يوضح أن الضغط ينقل لصفحة مستقلة. */}
            <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 14, paddingVertical: 9, backgroundColor: c.tint, borderTopWidth: 1, borderTopColor: c.border }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: c.accent, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={c.accent} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round">
                  <Path d={language === "ar" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
                </Svg>
              </View>
            </View>
          </Pressable>
        ))}

        <Pressable style={styles.linkBtn} onPress={() => router.push("/policy/sales" as Href)}>
          <Text style={styles.link}>{t("سياسة البيع والرسوم")}</Text>
        </Pressable>

        <Pressable onPress={() => openExternalUrl(waLink(t("مرحبًا، أحتاج مساعدة بخصوص باقات الإعلانات")), t("تعذر فتح واتساب"))} accessibilityRole="button"
          style={{ borderWidth: 1, borderColor: dk ? colors.border : "#E3E8EE", borderRadius: 14, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: colors.card, alignItems: "center" }}>
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: "800" }}>{t("تحتاج لمساعدة؟ تواصل مع الدعم الفني")}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
