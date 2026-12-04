import { View, Text, Pressable, StyleSheet } from "react-native";
import { router, type Href } from "expo-router";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useCreateCompanyPlanOrder, useMyCompany, tierMaxPhotos, tierPrice, type MyCompany } from "../../lib/hooks/useCompanies";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { COMPANY_TIERS, type CompanyTierKey } from "../../lib/companies";
import { showToast } from "../shared/Toast";
import { TierGrid, TierCardShell } from "../shared/TierGrid";

// ↔ «باقات الشركات» — 3 باقات شهرية (برو 250 / سوبر 500 «الأفضل» / إيليت 700) تحل محل باقات الهاتف/الصور القديمة.
//   تُعرض فى صفحة إدارة الحساب (وفى «إدارة شركتي»). الأسعار وحدود الصور من company_settings (يعدّلها المشرف الرئيسى) — المعروض هنا هو ما يطبّقه الخادم.
//   «اشترك/جدّد/ترقية» ← يُنشئ طلب اشتراك ويفتح فاتورة السداد (فودافون كاش/اتصالات كاش/إنستاباي ← مراجعة الأدمن ← تفعيل).
//   المدة (30 يومًا) **لا تبدأ إلا بعد موافقة الأدمن وتفعيل الطلب**؛ وعند الانتهاء دون تجديد تسقط المزايا تلقائيًا (تُخفى الهواتف والصور وتعود الشركة للترتيب العادى).
// ↔ القسم كما يظهر فى صفحة إدارة الحساب: لصاحب شركة مسجّلة فقط (الحساب بلا شركة يرى زر «أضف شركتك» فى المحفظة).
export function MyCompanyTierSection() {
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: company } = useMyCompany(isGuest ? undefined : user?.id);
  if (!company) return null;
  return <CompanyTierCards company={company} />;
}

const TIER_COLOR: Record<CompanyTierKey, string> = { pro: "#2563EB", super: "#D97706", elite: "#7C3AED" };
const RANK: Record<CompanyTierKey, number> = { pro: 1, super: 2, elite: 3 };

export function CompanyTierCards({ company, embedded = false }: { company: MyCompany; embedded?: boolean }) {
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const createOrder = useCreateCompanyPlanOrder();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const fmt = (n: number) => n.toLocaleString(locale);
  const approved = company.status === "approved";
  const paidTier = company.tierSource === "paid" ? company.tier : null;
  const open = company.orders.find((o) => o.status === "pending_payment" || o.status === "submitted");

  function subscribe(tier: CompanyTierKey) {
    if (createOrder.isPending) return;
    createOrder.mutate(tier, {
      onSuccess: (row) => router.push({ pathname: "/company-plan-invoice", params: { orderId: row.id } } as Href),
      onError: (err) => {
        const code = err instanceof Error ? err.message : "";
        showToast(code === "company_not_approved" ? t("الاشتراك متاح بعد اعتماد الشركة من الإدارة") : t("تعذر إصدار الفاتورة، حاول مرة أخرى"));
      },
    });
  }

  return (
    <View style={[styles.wrap, embedded && { marginHorizontal: 0, marginTop: 0 }, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>{t("باقات الشركات")}</Text>
      <Text style={[styles.sub, { color: colors.textSubtle }]}>
        {t("اشتراك شهري (30 يومًا) يبدأ احتسابه بعد موافقة الإدارة على طلبك وتفعيله. عند الانتهاء دون تجديد تُخفى الهواتف والصور الزائدة وتعود شركتك للترتيب العادي.")}
      </Text>

      <TierGrid>
        {COMPANY_TIERS.map((tier) => {
          const accent = TIER_COLOR[tier.key];
          const price = tierPrice(company.settings, tier.key);
          const photos = tierMaxPhotos(company.settings, tier.key);
          const isCurrent = paidTier === tier.key;
          const hasOpen = open?.plan === tier.key;
          const higher = paidTier ? RANK[tier.key] > RANK[paidTier] : true;
          const label = !approved ? t("متاحة بعد اعتماد الشركة")
            : hasOpen ? (open?.status === "submitted" ? t("قيد مراجعة الإدارة") : t("إكمال الدفع"))
            : isCurrent ? t("تجديد الاشتراك")
            : paidTier && higher ? t("ترقية إلى هذه الباقة")
            : t("اشترك الآن");
          const disabled = !approved || createOrder.isPending;
          const features = [
            t("إظهار أرقام الهواتف للعملاء في صفحة الشركة"),
            `${t("معرض صور بحد أقصى")} ${fmt(photos)} ${t("صورة")}`,
            ...(tier.provinceFirst ? [t("الظهور في مقدمة ترتيب الشركات داخل محافظة الشركة")] : []),
            ...(tier.allProvincesFirst ? [t("الظهور في مقدمة ترتيب الشركات على مستوى جميع المحافظات")] : []),
          ];
          return (
            <TierCardShell
              key={tier.key}
              id={tier.key}
              borderColor={isCurrent ? accent : colors.border}
              backgroundColor={colors.surface}
              body={(
                <>
                  <View style={styles.tierHead}>
                    <View style={[styles.dot, { backgroundColor: accent }]} />
                    <Text style={[styles.tierName, { color: colors.text }]}>{t(tier.label)}</Text>
                  </View>
                  {(!!tier.badge || isCurrent) && (
                    <View style={styles.tierHead}>
                      {!!tier.badge && <View style={[styles.badge, { backgroundColor: accent }]}><Text style={styles.badgeText}>{t(tier.badge)}</Text></View>}
                      {isCurrent && <View style={[styles.badge, { backgroundColor: "#16A34A" }]}><Text style={styles.badgeText}>{t("باقتك الحالية")}</Text></View>}
                    </View>
                  )}
                  <View>
                    <Text style={[styles.price, { color: accent }]}>{fmt(price)}</Text>
                    <Text style={[styles.priceUnit, { color: colors.textSubtle }]}>{t("جنيه")} / {t("شهريًا")}</Text>
                  </View>
                  {features.map((f) => (
                    <Text key={f} style={[styles.feature, { color: colors.textMuted }]}>✓ {f}</Text>
                  ))}
                </>
              )}
              footer={(
                <Pressable
                  style={[styles.btn, { backgroundColor: disabled ? colors.border : accent }]}
                  onPress={() => subscribe(tier.key)}
                  disabled={disabled}
                  accessibilityRole="button"
                >
                  <Text style={[styles.btnText, disabled && { color: colors.textSubtle }]}>{label}</Text>
                </Pressable>
              )}
            />
          );
        })}
      </TierGrid>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 18, borderWidth: 1.5, gap: 10 },
  title: { fontSize: 16, fontWeight: "900", textAlign: "left" },
  sub: { fontSize: 12, lineHeight: 18, fontWeight: "600", textAlign: "left" },
  tierHead: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  dot: { width: 10, height: 10, borderRadius: 5 },
  tierName: { fontSize: 14, fontWeight: "900", flexShrink: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  badgeText: { color: "white", fontSize: 11, fontWeight: "900" },
  price: { fontSize: 22, fontWeight: "900", textAlign: "left", lineHeight: 28 },
  priceUnit: { fontSize: 12, fontWeight: "700" },
  feature: { fontSize: 12, lineHeight: 18, fontWeight: "700", textAlign: "left" },
  btn: { borderRadius: 999, paddingVertical: 10, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", minHeight: 42 },
  btnText: { color: "white", fontSize: 13, fontWeight: "900", textAlign: "center" },
});
