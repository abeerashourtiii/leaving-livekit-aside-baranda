import { View, Text, Pressable, StyleSheet } from "react-native";
import { router, type Href } from "expo-router";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { AD_KIND_LABELS, AD_TIERS } from "../../lib/adPackages";

// ↔ «باقات الإعلانات»: بطاقة فى صفحة إدارة الحساب أسفل «باقات الشركات» — تفتح app/ad-packages.tsx (اختيار الباقة والعدد والمدة + اختيار الإعلانات
//   من إعلاناتى + حدود الأحياء والجدولة + بطاقة طلب «الإعلان الافتتاحى»). للحساب المسجَّل فقط.
export function AdPackagesEntry() {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const { user } = useCurrentUser();
  if (!user || user.is_anonymous) return null;
  return (
    <View style={[styles.wrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>{t("باقات الإعلانات")}</Text>
      <Text style={[styles.sub, { color: colors.textSubtle }]}>{t("رقِّ إعلاناتك لتصل لعدد أكبر: مميز، مكرر في البحث، وريلز ممول. تفعيل مرتبط بموافقة الإدارة وبحد أقصى لكل حي.")}</Text>
      {AD_TIERS.map((tr) => (
        <Text key={tr.key} style={[styles.line, { color: colors.textMuted }]}>• {t(tr.label)}: {tr.kinds.map((k) => t(AD_KIND_LABELS[k])).join(" + ")}</Text>
      ))}
      <Pressable style={styles.btn} onPress={() => router.push("/ad-packages" as Href)} accessibilityRole="button">
        <Text style={styles.btnText}>{t("عرض باقات الإعلانات")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 18, borderWidth: 1.5, gap: 6 },
  title: { fontSize: 16, fontWeight: "900", textAlign: "left" },
  sub: { fontSize: 12, lineHeight: 18, fontWeight: "600", textAlign: "left" },
  line: { fontSize: 12.5, lineHeight: 19, fontWeight: "700", textAlign: "left" },
  btn: { marginTop: 6, backgroundColor: "#1E5AA8", borderRadius: 999, paddingVertical: 11, alignItems: "center" },
  btnText: { color: "white", fontSize: 14, fontWeight: "900" },
});
