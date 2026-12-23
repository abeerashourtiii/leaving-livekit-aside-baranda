import { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { router, type Href } from "expo-router";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useMyCompany } from "../../lib/hooks/useCompanies";
import { useMyPromotions } from "../../lib/hooks/usePromotions";
import { useMyAdPackages } from "../../lib/hooks/useAdPackages";
import { AD_TIERS, adItemStatusLabel, adRemaining } from "../../lib/adPackages";
import { COMPANY_TIERS, formatCompanyDate } from "../../lib/companies";
import { isOfficeCategory } from "../../lib/manageLabel";
import { adsWalletItems, companyWalletState } from "../../lib/packagesWallet";

// ↔ «محفظة الباقات» — بطاقة علوية فى صفحة إدارة الحساب (للحساب المسجَّل فقط):
//   ١) باقة الشركات: اسم الباقة السارية (برو / سوبر / إيليت) وتاريخ انتهائها، أو الفترة المجانية، أو «بلا باقة»، وحالة الطلب المعلّق.
//   ٢) باقات الإعلانات (المرحلة الثانية): اسم الباقة المشترك بها + «متبقي X من Y إعلانات» + حالة كل إعلان (نشط / بانتظار موافقة الأدمن / مجدول بتاريخ مستقبلى)،
//      وزر إضافة إعلان للرصيد المتبقى؛ ويُعرض معها الترويج القديم القائم (إن وُجد) كقائمة منفصلة.
//   قاعدة المدة: لا تبدأ مدة أى باقة إلا بعد موافقة الأدمن وتفعيل الطلب رسميًا (المنطق فى lib/packagesWallet.ts).
const TIER_COLOR: Record<string, string> = { pro: "#2563EB", super: "#D97706", elite: "#7C3AED" };

export function PackagesWallet() {
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: company } = useMyCompany(isGuest ? undefined : user?.id);
  const { data: promos } = useMyPromotions(isGuest ? undefined : user?.id);
  const { data: adOrders = [] } = useMyAdPackages(isGuest ? undefined : user?.id);
  const liveAdOrders = adOrders.filter((o) => o.status === "active" || o.status === "submitted" || o.status === "pending_payment");

  const state = useMemo(() => (company ? companyWalletState(company, Date.now()) : null), [company]);
  const ads = useMemo(() => adsWalletItems(promos, Date.now()), [promos]);
  if (isGuest) return null;

  const tierLabel = (key: string | null | undefined) => t(COMPANY_TIERS.find((x) => x.key === key)?.label ?? "");
  const stateLabel = (s: string) => (s === "active" ? t("نشط") : s === "scheduled" ? t("مجدول بتاريخ مستقبلي") : t("بانتظار موافقة الأدمن"));
  const stateColor = (s: string) => (s === "active" ? "#16A34A" : s === "scheduled" ? "#2563EB" : "#B45309");
  const date = (iso: string | null) => formatCompanyDate(iso, locale);

  function companyBody() {
    if (!company || !state) {
      return (
        <View style={{ gap: 8 }}>
          <Text style={[styles.line, { color: colors.textMuted }]}>{t("لا يوجد نشاط مسجّل بحسابك — أضف نشاطك للاشتراك في باقات الشركات.")}</Text>
          <Pressable style={[styles.linkBtn, { borderColor: colors.border }]} onPress={() => router.push("/company-form" as Href)} accessibilityRole="button">
            <Text style={[styles.linkBtnText, { color: colors.text }]}>{t("أضف نشاطك")}</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={{ gap: 5 }}>
        {state.phase === "pending_review" && <Text style={[styles.line, { color: "#B45309" }]}>{t("شركتك قيد مراجعة الإدارة — تبدأ الفترة المجانية والاشتراكات بعد اعتمادها.")}</Text>}
        {state.phase === "blocked" && <Text style={[styles.line, { color: "#DC2626" }]}>{isOfficeCategory(company.category) ? t("مكتبك غير ظاهر حاليًا (مرفوض أو مخفي) — راجع «إدارة المكتب».") : t("شركتك غير ظاهرة حاليًا (مرفوضة أو مخفية) — راجع «إدارة الشركة».")}</Text>}
        {state.phase === "paid" && (
          <>
            <Text style={[styles.big, { color: TIER_COLOR[state.tier ?? "pro"] }]}>{tierLabel(state.tier)}</Text>
            <Text style={[styles.line, { color: colors.textMuted }]}>{t("ينتهي في")} {date(state.until)}{state.daysLeft !== null ? ` — ${t("متبقي")} ${Math.max(state.daysLeft, 0)} ${t("يومًا")}` : ""}</Text>
          </>
        )}
        {state.phase === "free" && (
          <>
            <Text style={[styles.big, { color: colors.text }]}>{t("الفترة المجانية")}</Text>
            <Text style={[styles.line, { color: colors.textMuted }]}>{t("بمزايا باقة برو حتى")} {date(state.until)}{state.daysLeft !== null ? ` — ${t("متبقي")} ${Math.max(state.daysLeft, 0)} ${t("يومًا")}` : ""}</Text>
          </>
        )}
        {state.phase === "expired" && <Text style={[styles.line, { color: "#DC2626" }]}>{t("لا توجد باقة سارية — الهاتف والصور مخفيان وشركتك بالترتيب العادي. اشترك من «باقات الشركات» في صفحة حسابي.")}</Text>}
        {state.expiringSoon && (state.phase === "paid" || state.phase === "free") && <Text style={[styles.line, { color: "#B45309" }]}>⚠️ {t("تنتهي قريبًا — جدّد لتبقى المزايا فعّالة.")}</Text>}
        {!!state.pendingOrder && (
          <Text style={[styles.line, { color: "#B45309" }]}>
            {state.pendingOrder.status === "submitted"
              ? `${tierLabel(state.pendingOrder.plan)}: ${t("طلبك بانتظار موافقة الأدمن — لا تبدأ المدة إلا بعد التفعيل.")}`
              : `${tierLabel(state.pendingOrder.plan)}: ${t("بانتظار إتمام السداد.")}`}
          </Text>
        )}
        {state.queuedOrders.map((q) => (
          <Text key={q.startsAt} style={[styles.line, { color: "#2563EB" }]}>{tierLabel(q.plan)}: {t("مجدولة تبدأ في")} {date(q.startsAt)}</Text>
        ))}
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text }]}>👛 {t("محفظة الباقات")}</Text>

      <View style={[styles.block, { backgroundColor: colors.surface }]}>
        <Text style={[styles.blockTitle, { color: colors.text }]}>{t("باقة الشركات النشطة")}</Text>
        {companyBody()}
      </View>

      <View style={[styles.block, { backgroundColor: colors.surface }]}>
        <Text style={[styles.blockTitle, { color: colors.text }]}>{t("محفظة رصيد باقات الإعلانات")}</Text>
        {liveAdOrders.length === 0 && ads.length === 0 ? (
          <View style={{ gap: 8 }}>
            <Text style={[styles.line, { color: colors.textMuted }]}>{t("لا توجد باقة إعلانات مفعّلة حاليًا. ستظهر هنا باقتك والمتبقي من إعلاناتك فور اشتراكك.")}</Text>
            <Pressable style={[styles.linkBtn, { borderColor: colors.border }]} onPress={() => router.push("/ad-packages" as Href)} accessibilityRole="button">
              <Text style={[styles.linkBtnText, { color: colors.text }]}>{t("عرض باقات الإعلانات")}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {liveAdOrders.map((o) => {
              const left = adRemaining(o.qty, o.used);
              const accent = TIER_COLOR[o.tier] ?? colors.text;
              return (
                <View key={o.id} style={{ gap: 4 }}>
                  <Text style={[styles.big, { color: accent, fontSize: 16 }]}>{t(AD_TIERS.find((x) => x.key === o.tier)?.label ?? "")}</Text>
                  {o.status === "active" ? (
                    <Text style={[styles.line, { color: colors.textMuted }]}>{t("متبقي")} {left} {t("من")} {o.qty} {t("إعلانات")}{o.expiresAt ? ` · ${t("الرصيد صالح حتى")} ${date(o.expiresAt)}` : ""}</Text>
                  ) : (
                    <Text style={[styles.line, { color: "#B45309" }]}>{o.status === "submitted" ? t("طلبك بانتظار موافقة الأدمن — لا تبدأ المدة إلا بعد التفعيل.") : t("بانتظار إتمام السداد.")}</Text>
                  )}
                  {o.items.map((it) => (
                    <View key={it.id} style={styles.adRow}>
                      <Text style={[styles.adTitle, { color: colors.text }]} numberOfLines={1}>{it.title || t("إعلان")}</Text>
                      <Text style={[styles.adState, { color: it.status === "active" ? "#16A34A" : it.status === "scheduled" ? "#2563EB" : it.status === "pending" ? "#B45309" : colors.textSubtle }]}>
                        {t(adItemStatusLabel(it.status, it.wantStart))}
                        {it.status === "active" && it.endsAt ? ` · ${t("حتى")} ${date(it.endsAt)}` : it.status === "scheduled" && it.wantStart ? ` · ${date(`${it.wantStart}T12:00:00Z`)}` : ""}
                      </Text>
                    </View>
                  ))}
                  {o.status === "active" && left > 0 && (
                    <Pressable style={[styles.linkBtn, { borderColor: accent }]} onPress={() => router.push({ pathname: "/ad-package-featured", params: { orderId: o.id } } as Href)} accessibilityRole="button">
                      <Text style={[styles.linkBtnText, { color: accent }]}>{t("أضف إعلانًا إلى باقتك")}</Text>
                    </Pressable>
                  )}
                  {(o.status === "submitted" || o.status === "pending_payment") && (
                    <Pressable style={[styles.linkBtn, { borderColor: colors.border }]} onPress={() => router.push({ pathname: "/ad-package-invoice", params: { orderId: o.id } } as Href)} accessibilityRole="button">
                      <Text style={[styles.linkBtnText, { color: colors.text }]}>{t("عرض الفاتورة")}</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
            {ads.length > 0 && (
              <View style={{ gap: 6 }}>
                <Text style={[styles.line, { color: colors.textMuted }]}>{t("ترويج قائم")}: {ads.length}</Text>
                {ads.map((a) => (
                  <View key={a.id} style={styles.adRow}>
                    <Text style={[styles.adTitle, { color: colors.text }]} numberOfLines={1}>{a.title || t("إعلان")}</Text>
                    <Text style={[styles.adState, { color: stateColor(a.state) }]}>
                      {stateLabel(a.state)}{a.state === "active" && a.endsAt ? ` · ${t("حتى")} ${date(a.endsAt)}` : a.state === "scheduled" && a.startsAt ? ` · ${date(a.startsAt)}` : ""}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 18, borderWidth: 1.5, gap: 10 },
  title: { fontSize: 16, fontWeight: "900", textAlign: "left" },
  block: { borderRadius: 14, padding: 12, gap: 6 },
  blockTitle: { fontSize: 13.5, fontWeight: "900", textAlign: "left" },
  big: { fontSize: 20, fontWeight: "900", textAlign: "left" },
  line: { fontSize: 12.5, lineHeight: 19, fontWeight: "700", textAlign: "left" },
  linkBtn: { alignSelf: "flex-start", borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  linkBtnText: { fontSize: 13, fontWeight: "900" },
  adRow: { gap: 1 },
  adTitle: { fontSize: 13, fontWeight: "800", textAlign: "left" },
  adState: { fontSize: 12, fontWeight: "800", textAlign: "left" },
});
