import { View, ScrollView } from "react-native";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { router, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, Pressable } from "react-native";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { PackagesWallet } from "../components/account/PackagesWallet";
import { createCompanyStyles } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";

// ↔ «المحفظة» (من الصف الثلاثي فى صفحة إدارة الحساب): تفاصيل الرصيد والاشتراكات — باقة الشركات النشطة + رصيد باقات الإعلانات وحالة كل إعلان.
//   نفس مكوّن «محفظة الباقات» الذى كان مضمّنًا فى الصفحة (components/account/PackagesWallet.tsx) بلا أى تغيير فى منطقه.
export default function WalletScreen() {
  const hide = useHideOnScroll();
  const { t } = useLanguage();
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <HideOnScrollHeader hide={hide}><CompanyScreenHeader title={t("المحفظة")} color={colors.text} styles={styles} fallback="/(tabs)/account" /></HideOnScrollHeader>
      <ScrollView contentContainerStyle={[{ paddingBottom: insets.bottom + 40, alignSelf: "center", width: "100%", maxWidth: 760 }, hide.contentStyle]} showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
        {isGuest ? (
          <View style={[styles.card, { margin: 16 }]}>
            <Text style={styles.paragraph}>{t("سجّل الدخول بحسابك أولًا.")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login" as Href)}><Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text></Pressable>
          </View>
        ) : <PackagesWallet />}
      </ScrollView>
    </View>
  );
}
