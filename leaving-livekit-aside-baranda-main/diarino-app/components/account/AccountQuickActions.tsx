import { View, Text, Pressable, StyleSheet } from "react-native";
import { router, type Href } from "expo-router";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { rowStartingAt } from "../../lib/rtl";

// ↔ صف «حسابي» الموحّد: 4 بطاقات متجاورة فى سطر واحد (من اليمين إلى اليسار): المحفظة 👛💰 / باقات الإعلانات / باقات الشركات / المساحة الإعلانية.
//   كل بطاقة تفتح صفحتها مباشرة (app/wallet.tsx — app/ad-packages.tsx — app/company-plans.tsx — app/ad-space-manage.tsx). للحساب المسجَّل فقط.
//   الأربع بنفس العرض (flex:1) والعنوان سطران كحدّ أقصى بلا اقتصاص (خط أصغر قليلًا + adjustsFontSizeToFit).
//   rowStartingAt("right") يضمن أن أول بطاقة (المحفظة) على اليمين فى الويب وأندرويد/آيفون/APK معًا.
export function AccountQuickActions() {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const { user } = useCurrentUser();
  if (!user || user.is_anonymous) return null;

  const items: { key: string; icon: string; label: string; href: Href; accent: string }[] = [
    { key: "wallet", icon: "👛💰", label: "المحفظة", href: "/wallet" as Href, accent: "#16A34A" },
    { key: "ads", icon: "📣", label: "باقات الإعلانات", href: "/ad-packages" as Href, accent: "#2563EB" },
    { key: "company", icon: "🏢", label: "باقات الشركات", href: "/company-plans" as Href, accent: "#7C3AED" },
    { key: "adspace", icon: "🖼️", label: "المساحة الإعلانية", href: "/ad-space-manage" as Href, accent: "#D97706" },
  ];

  return (
    <View style={[styles.row, { flexDirection: rowStartingAt("right") }]}>
      {items.map((it) => (
        <Pressable
          key={it.key}
          style={[styles.tile, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => router.push(it.href)}
          accessibilityRole="button"
          accessibilityLabel={t(it.label)}
        >
          <Text style={styles.icon}>{it.icon}</Text>
          <Text style={[styles.label, { color: colors.text }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85}>{t(it.label)}</Text>
          <View style={[styles.bar, { backgroundColor: it.accent }]} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginHorizontal: 16, marginTop: 12, gap: 8 },
  tile: { flex: 1, minWidth: 0, minHeight: 96, borderRadius: 16, borderWidth: 1.5, paddingVertical: 12, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", gap: 6 },
  icon: { fontSize: 24, lineHeight: 30 },
  label: { fontSize: 11.5, fontWeight: "900", textAlign: "center", lineHeight: 16, alignSelf: "stretch" },
  bar: { width: 26, height: 3, borderRadius: 2 },
});
