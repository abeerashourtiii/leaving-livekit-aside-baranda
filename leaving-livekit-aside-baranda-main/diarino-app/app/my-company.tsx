import { useState } from "react";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { View, Text, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { router, type Href } from "expo-router";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useDeleteMyCompany, useMyCompany } from "../lib/hooks/useCompanies";
import {
  COMPANY_PLAN_STATUS_LABELS, COMPANY_STATUS_LABELS, COMPANY_TIERS, companyCategoryLabel, companyPlanLabel,
  daysUntil, formatCompanyDate,
} from "../lib/companies";
import { CompanyTierCards } from "../components/account/CompanyTierCards";
import { cldOptimized } from "../lib/cloudinary";
import { ConfirmModal } from "../components/shared/ConfirmModal";
import { showToast } from "../components/shared/Toast";
import { createCompanyStyles, SERVICES_GREEN_LIGHT } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";
import { manageActivityLabel } from "../lib/manageLabel";

// ↔ «إدارة شركتي» (من صفحة إدارة الحساب): حالة الشركة، تنبيهات انتهاء الفترة المجانية/الباقة، باقات الشركات (برو/سوبر/إيليت)،
//   تعديل البيانات والصور، حذف الشركة. الدفع بنفس آلية الفواتير فى التطبيق (إصدار فاتورة ← تأكيد سداد ← مراجعة الأدمن ← تفعيل تبدأ منه المدة).
export default function MyCompanyScreen() {
  const hide = useHideOnScroll();
  const { t, language } = useLanguage();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: c, isLoading, refetch } = useMyCompany(isGuest ? undefined : user?.id);
  const del = useDeleteMyCompany();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fmt = (n: number) => n.toLocaleString(locale);

  function onDelete() {
    del.mutate(undefined, {
      onSuccess: () => {
        setConfirmDelete(false);
        showToast(t("تم حذف الشركة"));
        router.replace("/(tabs)/account" as Href);
      },
      onError: (err) => {
        setConfirmDelete(false);
        const code = err instanceof Error ? err.message : "";
        showToast(code === "has_open_fees" ? t("لديك تأكيد سداد قيد المراجعة، انتظر قرار الإدارة أولًا") : t("تعذر حذف الشركة"));
      },
    });
  }

  // ↔ تنبيهات: لا باقة سارية (الهاتف والصور مخفيان) أو الباقة/الفترة المجانية تنتهى خلال 7 أيام.
  const warnings: string[] = [];
  if (c && c.status === "approved") {
    const left = daysUntil(c.tierUntil);
    if (!c.tier) warnings.push(t("لا توجد باقة سارية — الهاتف ومعرض الصور مخفيان عن الزوار وشركتك بالترتيب العادي. اشترك في إحدى باقات الشركات."));
    else if (left !== null && left <= 7) warnings.push(`${c.tierSource === "free" ? t("تنتهي الفترة المجانية") : t("ينتهي اشتراكك")} ${t("خلال")} ${Math.max(left, 0)} ${t("يومًا — اشترك/جدّد لتبقى المزايا فعّالة.")}`);
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <HideOnScrollHeader hide={hide}><CompanyScreenHeader title={t(manageActivityLabel(c?.category))} color={colors.text} styles={styles} fallback="/(tabs)/account" /></HideOnScrollHeader>
      <ScrollView contentContainerStyle={[[styles.content, { paddingBottom: insets.bottom + 40, alignSelf: "center", width: "100%", maxWidth: 760 }], hide.contentStyle]} showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
        {authLoading || (!isGuest && isLoading) ? (
          <ActivityIndicator color={SERVICES_GREEN_LIGHT} style={{ marginTop: 40 }} />
        ) : isGuest ? (
          <View style={styles.card}>
            <Text style={styles.paragraph}>{t("سجّل الدخول بحسابك لإدارة شركتك.")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login" as Href)}><Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text></Pressable>
          </View>
        ) : !c ? (
          <View style={styles.card}>
            <Text style={styles.paragraph}>{t("لا توجد شركة مسجّلة بحسابك بعد.")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/company-form" as Href)}><Text style={styles.primaryBtnText}>{t("أضف نشاطك")}</Text></Pressable>
          </View>
        ) : (
          <>
            <View style={[styles.card, { flexDirection: "row", gap: 12, alignItems: "center" }]}>
              <Image source={{ uri: cldOptimized(c.logoUrl, "w_480,q_auto,f_auto") }} style={{ width: 144, height: 144, borderRadius: 18, backgroundColor: colors.surface }} contentFit="cover" />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.sectionTitle} numberOfLines={2}>{c.name}</Text>
                <Text style={styles.small} numberOfLines={2}>{t(companyCategoryLabel(c.category))}</Text>
                {c.status === "approved" && (
                  <Pressable
                    style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, borderRadius: 999, borderWidth: 1.5, borderColor: SERVICES_GREEN_LIGHT, paddingVertical: 7, paddingHorizontal: 12 }}
                    onPress={() => router.push(`/company/${c.id}` as Href)}
                    accessibilityRole="button"
                    accessibilityLabel={t("عرض صفحة شركتي كما يراها الزوار")}
                  >
                    <Text style={{ fontSize: 14 }}>👁️</Text>
                    <Text style={{ color: SERVICES_GREEN_LIGHT, fontSize: 13, fontWeight: "900", flexShrink: 1 }}>{t("معاينة الصفحة")}</Text>
                  </Pressable>
                )}
              </View>
            </View>

            {c.status !== "approved" && (
            <View style={[styles.card, c.status === "rejected" ? styles.badCard : styles.warnCard]}>
              <Text style={c.status === "rejected" ? styles.badTitle : styles.warnTitle}>{t(COMPANY_STATUS_LABELS[c.status])}</Text>
              {c.status === "pending" && <Text style={styles.paragraph}>{t("تراجع الإدارة بيانات شركتك قبل ظهورها للجمهور. ستصلك رسالة عند اتخاذ القرار، وتبدأ الفترة المجانية من تاريخ الموافقة.")}</Text>}
              {c.status === "rejected" && (
                <>
                  {!!c.rejectReason && <Text style={styles.paragraph}>{c.rejectReason}</Text>}
                  <Text style={styles.small}>{t("عدّل البيانات ثم احفظ لإعادة إرسالها للمراجعة.")}</Text>
                </>
              )}
              {c.status === "hidden" && <Text style={styles.paragraph}>{t("تم إخفاء شركتك من قسم «الخدمات» بقرار الإدارة. تواصل مع الدعم للاستفسار.")}</Text>}
            </View>
            )}

            {warnings.length > 0 && (
              <View style={[styles.card, styles.warnCard]}>
                <Text style={styles.warnTitle}>⚠️ {t("تنبيه")}</Text>
                {warnings.map((w) => <Text key={w} style={styles.paragraph}>{w}</Text>)}
              </View>
            )}

            {c.status === "approved" && (
              <>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>{t("باقتك الحالية")}</Text>
                  <View style={styles.row}>
                    <Text style={styles.rowKey}>{t("الباقة")}</Text>
                    <View style={styles.rowValWrap}>
                      <Text style={[styles.rowVal, { color: c.tier ? "#15803D" : "#DC2626" }]}>
                        {c.tier ? `${t(COMPANY_TIERS.find((x) => x.key === c.tier)?.label ?? "")}${c.tierSource === "free" ? ` (${t("الفترة المجانية")})` : ""}` : t("لا توجد باقة سارية")}
                      </Text>
                      {!!c.tier && <Text style={styles.small}>{t("حتى")} {formatCompanyDate(c.tierUntil, locale)}</Text>}
                    </View>
                  </View>
                  <Text style={styles.small}>{t("بيانات شركتك الأساسية (الاسم والصورة والنشاط والوصف والعنوان) ظاهرة للجميع مجانًا دائمًا. الهاتف ومعرض الصور والترتيب المتقدم حسب الباقة.")}</Text>
                </View>
                <CompanyTierCards company={c} embedded />
              </>
            )}

            {c.orders.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>{t("طلبات الاشتراك")}</Text>
                {c.orders.map((o) => (
                  <Pressable key={o.id} style={styles.row} onPress={() => router.push({ pathname: "/company-plan-invoice", params: { orderId: o.id } } as Href)}>
                    <Text style={[styles.rowKey, { flex: 1, color: colors.textMuted }]} numberOfLines={2}>
                      {t(companyPlanLabel(o.plan))} · {fmt(o.priceEgp)} {t("جنيه")} — {t(COMPANY_PLAN_STATUS_LABELS[o.status])}
                    </Text>
                    <Text style={styles.link}>{t("عرض")}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <Pressable style={styles.primaryBtn} onPress={() => router.push("/company-form" as Href)}>
              <Text style={styles.primaryBtnText}>{t("تعديل البيانات والصور")}</Text>
            </Pressable>
            <Pressable style={styles.dangerBtn} onPress={() => setConfirmDelete(true)} disabled={del.isPending}>
              <Text style={styles.dangerBtnText}>{t("حذف الشركة")}</Text>
            </Pressable>
            <Pressable style={styles.linkBtn} onPress={() => router.push("/policy/sales" as Href)}>
              <Text style={styles.link}>{t("سياسة البيع والرسوم")}</Text>
            </Pressable>
            <Pressable style={styles.linkBtn} onPress={() => void refetch()}>
              <Text style={styles.small}>{t("تحديث")}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <ConfirmModal
        visible={confirmDelete}
        title={t("حذف الشركة")}
        text={t("سيتم حذف شركتك وصورها نهائيًا من قسم «الخدمات». لا يمكن التراجع. هل أنت متأكد؟")}
        confirmLabel={t("حذف")}
        danger
        onConfirm={onDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </View>
  );
}
