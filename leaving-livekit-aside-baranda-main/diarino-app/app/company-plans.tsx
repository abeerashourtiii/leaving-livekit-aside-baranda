import { View, Text, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { router, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useMyCompany } from "../lib/hooks/useCompanies";
import { ChipLabel } from "../components/shared/ChipLabel";
import { waLink } from "../lib/whatsapp";
import { openExternalUrl } from "../lib/linking";
import { CompanyTierCards } from "../components/account/CompanyTierCards";
import { createCompanyStyles } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";
import { DocIcon, StorePlusIcon, WhatsappIcon } from "../components/ads/AdFlowUi";

// ↔ «باقات الشركات» (من الصف الثلاثي فى صفحة إدارة الحساب): برو / سوبر / إيليت — اشتراك/تجديد/ترقية بنفس مكوّن CompanyTierCards ومنطقه كما هو.
// ↔ v64: الصفحة مرئية لجميع المستخدمين (زائر، أو مسجَّل بلا شركة، أو صاحب شركة) ليطّلع الجميع على المزايا والأسعار؛ وأعلاها كارت «أضف شركتك» التحفيزى
//   (يفتح /company-form مباشرة). الاشتراك الفعلى ما زال يتطلب شركة معتمدة (يُتحقق منه عند الضغط).
export default function CompanyPlansScreen() {
  const hide = useHideOnScroll();
  const { t } = useLanguage();
  const colors = useThemeColors();
  const dk = colors.isDark;
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: company, isLoading } = useMyCompany(isGuest ? undefined : user?.id);
  const soft = dk ? colors.border : "#E3E8EE";
  const chips: { text: string; bg: string; fg: string; bd: string }[] = [
    { text: "مجاني بالكامل بدون رسوم", bg: dk ? "rgba(34,197,94,0.15)" : "#E8F6EC", fg: dk ? "#86EFAC" : "#1B6B4A", bd: dk ? "rgba(34,197,94,0.35)" : "#C5E6D0" },
    { text: "وصول أوسع لآلاف العملاء", bg: dk ? "rgba(96,165,250,0.15)" : "#E8F0FB", fg: dk ? "#93C5FD" : "#1E4E8C", bd: dk ? "rgba(96,165,250,0.35)" : "#C9DAF3" },
    { text: "زيادة الانتشار والمبيعات", bg: dk ? "rgba(245,158,11,0.15)" : "#FBF0DC", fg: dk ? "#FCD34D" : "#9A5B0B", bd: dk ? "rgba(245,158,11,0.35)" : "#F1DDB5" },
  ];
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <HideOnScrollHeader hide={hide}><CompanyScreenHeader title={t("باقات الشركات")} color={colors.text} styles={styles} fallback="/(tabs)/account" /></HideOnScrollHeader>
      <ScrollView contentContainerStyle={[{ padding: 14, gap: 10, paddingBottom: insets.bottom + 40, alignSelf: "center", width: "100%", maxWidth: 760 }, hide.contentStyle]} showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
        {/* كارت «أضف شركتك» التحفيزى — يفتح صفحة إضافة الشركة */}
        <Pressable onPress={() => router.push("/company-form" as Href)} accessibilityRole="button" accessibilityLabel={t("أضف شركتك")}
          style={{ borderRadius: 14, borderWidth: 1, borderColor: dk ? colors.border : "#CFE2D8", backgroundColor: dk ? colors.card : "#F0F7F3", padding: 11, gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: "900", textAlign: "left" }}>{t("أضف شركتك")}</Text>
            <StorePlusIcon color={dk ? "#5DC9A6" : "#1B6B58"} size={20} />
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 18, textAlign: "left" }}>{t("انضم إلينا الآن مجانًا بدون أي رسوم! أضف شركتك لتصل لآلاف العملاء وتزيد من مبيعاتك وتواجدك في السوق.")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {chips.map((c) => (
              <View key={c.text} style={{ flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 8, borderWidth: 1, borderColor: c.bd, backgroundColor: c.bg, paddingHorizontal: 8, paddingVertical: 2 }}>
                <ChipLabel text={`✓ ${t(c.text)}`} active textStyle={{ color: c.fg, fontSize: 11, fontWeight: "800" }} activeTextStyle={{ color: c.fg, fontSize: 11, fontWeight: "800" }} />
              </View>
            ))}
          </View>
        </Pressable>

        {!isGuest && isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: "center" }}><ActivityIndicator color="#22A652" /></View>
        ) : (
          <CompanyTierCards company={company ?? null} />
        )}

        <Pressable style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 6 }} onPress={() => router.push("/policy/sales" as Href)} accessibilityRole="link">
          <DocIcon color={dk ? "#5DC9A6" : "#1B6B58"} size={18} />
          <Text style={[styles.link, { color: dk ? "#5DC9A6" : "#1B6B58" }]}>{t("سياسة البيع والرسوم")}</Text>
        </Pressable>
        <Pressable onPress={() => openExternalUrl(waLink(t("مرحبًا، أحتاج مساعدة بخصوص باقات الشركات")), t("تعذر فتح واتساب"))} accessibilityRole="button"
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: soft, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: colors.card }}>
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: "800" }}>{t("تحتاج لمساعدة؟ تواصل مع الدعم الفني")}</Text>
          <WhatsappIcon color="#25A244" size={20} />
        </Pressable>
      </ScrollView>
    </View>
  );
}
