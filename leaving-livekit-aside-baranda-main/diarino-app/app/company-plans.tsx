import { View, Text, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { router, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useMyCompany } from "../lib/hooks/useCompanies";
import { CompanyTierCards } from "../components/account/CompanyTierCards";
import { createCompanyStyles } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";

// ↔ «باقات الشركات» (من الصف الثلاثي فى صفحة إدارة الحساب): برو / سوبر / إيليت — اشتراك/تجديد/ترقية بنفس مكوّن CompanyTierCards ومنطقه كما هو.
//   الحساب بلا شركة مسجّلة: رسالة + زر «أضف شركتك» (الاشتراك يتطلب شركة معتمدة).
export default function CompanyPlansScreen() {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: company, isLoading } = useMyCompany(isGuest ? undefined : user?.id);
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <CompanyScreenHeader title={t("باقات الشركات")} color={colors.text} styles={styles} fallback="/(tabs)/account" />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40, alignSelf: "center", width: "100%", maxWidth: 760 }} showsVerticalScrollIndicator={false}>
        {isGuest ? (
          <View style={[styles.card, { margin: 16 }]}>
            <Text style={styles.paragraph}>{t("سجّل الدخول بحسابك أولًا.")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login" as Href)}><Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text></Pressable>
          </View>
        ) : isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: "center" }}><ActivityIndicator color="#22A652" /></View>
        ) : company ? (
          <CompanyTierCards company={company} />
        ) : (
          <View style={[styles.card, { margin: 16 }]}>
            <Text style={styles.paragraph}>{t("لا توجد شركة مسجّلة بحسابك — أضف شركتك للاشتراك في باقات الشركات.")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.push("/company-form" as Href)} accessibilityRole="button"><Text style={styles.primaryBtnText}>{t("أضف شركتك")}</Text></Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
