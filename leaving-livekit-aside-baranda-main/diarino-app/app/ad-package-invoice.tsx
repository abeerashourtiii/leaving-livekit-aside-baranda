import { View, Text, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useProfile } from "../lib/hooks/useProfile";
import { useCancelAdPackageOrder, useConfirmAdPackagePayment, useMyAdPackages } from "../lib/hooks/useAdPackages";
import { AD_KIND_LABELS, AD_TIERS, adDurationLabel, adItemStatusLabel, isOpeningTier } from "../lib/adPackages";
import { formatCompanyDate } from "../lib/companies";
import { PaymentSection } from "../components/payments/PaymentSection";
import { showToast } from "../components/shared/Toast";
import { createCompanyStyles, SERVICES_GREEN_LIGHT } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";

// ↔ فاتورة باقة الإعلانات: نفس آلية فواتير الشركات/الترويج — فودافون كاش / اتصالات كاش / إنستاباي + اسم الراسل ثلاثيًا ← مراجعة الأدمن ← تفعيل.
//   المدة (7/30 يومًا) تبدأ لكل إعلان من لحظة تفعيله الفعلى بعد موافقة الإدارة (وقد يُجدول إن كان حيّه مكتملًا أو اخترت تاريخًا لاحقًا).
export default function AdPackageInvoiceScreen() {
  const hide = useHideOnScroll();
  const { orderId: raw } = useLocalSearchParams<{ orderId?: string }>();
  const orderId = Array.isArray(raw) ? raw[0] : raw;
  const { t, language } = useLanguage();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { profile } = useProfile();
  const { data: orders = [], isLoading } = useMyAdPackages(isGuest ? undefined : user?.id);
  const confirm = useConfirmAdPackagePayment();
  const cancel = useCancelAdPackageOrder();
  const order = orders.find((o) => o.id === orderId);
  const canPay = order?.status === "pending_payment" || order?.status === "submitted" || order?.status === "rejected";
  const fmt = (n: number) => n.toLocaleString(locale);
  const tier = AD_TIERS.find((x) => x.key === order?.tier);
  const STATUS: Record<string, string> = {
    pending_payment: "بانتظار السداد", submitted: "قيد مراجعة الإدارة", active: "مفعّل", rejected: "مرفوض", cancelled: "ملغى", expired: "منتهٍ",
  };

  function onSubmitPayment(v: { method: string; senderName: string; contactPhone: string }) {
    if (!order) return;
    confirm.mutate({ id: order.id, ...v }, {
      onSuccess: () => showToast(t("تم إرسال تأكيد السداد وقيد المراجعة")),
      onError: (err) => {
        const code = err instanceof Error ? err.message : "";
        if (code === "order_closed") showToast(t("هذا الطلب مغلق بالفعل"));
        else if (code === "bad_sender_name") showToast(t("اكتب اسم الراسل ثلاثيًا"));
        else if (code === "bad_contact_phone") showToast(t("اكتب رقمًا صحيحًا للتواصل"));
        else if (code === "bad_method") showToast(t("اختر طريقة السداد"));
        else showToast(t("تعذر إرسال تأكيد السداد، حاول مرة أخرى"));
      },
    });
  }

  function onCancelOrder() {
    if (!order) return;
    cancel.mutate(order.id, {
      onSuccess: () => { showToast(t("تم إلغاء الطلب")); router.replace("/ad-packages" as Href); },
      onError: () => showToast(t("تعذر إلغاء الطلب")),
    });
  }

  const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
    <View style={styles.row}>
      <Text style={styles.rowKey}>{k}</Text>
      <View style={styles.rowValWrap}><Text style={[styles.rowVal, strong && styles.rowValStrong]}>{v}</Text></View>
    </View>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <HideOnScrollHeader hide={hide}><CompanyScreenHeader title={t("فاتورة باقة الإعلانات")} color={colors.text} styles={styles} fallback="/ad-packages" /></HideOnScrollHeader>
      <ScrollView contentContainerStyle={[[styles.content, { paddingBottom: insets.bottom + 40, alignSelf: "center", width: "100%", maxWidth: 760 }], hide.contentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
        {isGuest ? (
          <View style={styles.card}>
            <Text style={styles.paragraph}>{t("سجّل الدخول بحسابك أولًا.")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login" as Href)}><Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text></Pressable>
          </View>
        ) : isLoading && !order ? (
          <ActivityIndicator color={SERVICES_GREEN_LIGHT} style={{ marginTop: 40 }} />
        ) : !order || !tier ? (
          <View style={styles.card}><Text style={styles.paragraph}>{t("لم يتم العثور على الطلب.")}</Text></View>
        ) : (
          <>
            <View style={styles.card}>
              <Row k={t("الباقة")} v={t(tier.label)} />
              <Row k={t("تشمل")} v={tier.kinds.map((k) => t(AD_KIND_LABELS[k])).join(" + ")} />
              <Row k={t("عدد الإعلانات")} v={fmt(order.qty)} />
              <Row k={t("مدة كل إعلان")} v={isOpeningTier(order.tier) ? t(adDurationLabel(order.tier, order.days)) : `${fmt(order.days)} ${t("يومًا")}`} />
              {order.discountPercent > 0 && order.originalPriceEgp != null && (
                <>
                  <Row k={t("السعر قبل الخصم")} v={`${fmt(order.originalPriceEgp)} ${t("جنيه")}`} />
                  <Row k={t("خصم عرض الإطلاق")} v={`${fmt(order.discountPercent)}%`} />
                </>
              )}
              <Row k={t("المبلغ المطلوب")} v={`${fmt(order.priceEgp)} ${t("جنيه")}`} strong />
              <Row k={t("حالة الطلب")} v={t(STATUS[order.status] ?? order.status)} />
              {!!order.expiresAt && order.status === "active" && <Row k={t("رصيد الباقة صالح حتى")} v={formatCompanyDate(order.expiresAt, locale)} />}
              <Text style={styles.small}>{t("لا تبدأ مدة الباقة إلا بعد مراجعة الإدارة لطلبك وتفعيله رسميًا، وتُحسب لكل إعلان من لحظة تفعيله.")}</Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>{t("الإعلانات")}</Text>
              {order.items.length === 0 ? <Text style={styles.small}>—</Text> : order.items.map((it) => (
                <View key={it.id} style={{ gap: 2 }}>
                  <Text style={styles.paragraph} numberOfLines={1}>{it.title || t("إعلان")}</Text>
                  <Text style={styles.small}>
                    {it.location || it.province} · {t(adItemStatusLabel(it.status, it.wantStart))}
                    {it.wantStart ? ` · ${t("يبدأ من")} ${formatCompanyDate(`${it.wantStart}T12:00:00Z`, locale)}` : ""}
                    {it.status === "active" && it.endsAt ? ` · ${t("حتى")} ${formatCompanyDate(it.endsAt, locale)}` : ""}
                  </Text>
                </View>
              ))}
            </View>

            {order.status === "active" && (
              <View style={[styles.card, styles.okCard]}>
                <Text style={styles.okTitle}>✅ {t("تم اعتماد الباقة")}</Text>
                <Text style={styles.paragraph}>{t("تُفعَّل إعلاناتك حسب توفر مكان في حيّها وموعد البدء الذي اخترته. تابع حالتها من «محفظة الباقات».")}</Text>
              </View>
            )}
            {order.status === "rejected" && (
              <View style={[styles.card, styles.badCard]}>
                <Text style={styles.badTitle}>{t("تم رفض الطلب")}</Text>
                {!!order.adminNote && <Text style={styles.paragraph}>{order.adminNote}</Text>}
                <Text style={styles.paragraph}>{t("يمكنك تصحيح بيانات السداد وإعادة إرسالها.")}</Text>
              </View>
            )}
            {(order.status === "expired" || order.status === "cancelled") && (
              <View style={styles.card}><Text style={styles.paragraph}>{order.status === "expired" ? t("انتهت هذه الباقة.") : t("تم إلغاء هذا الطلب.")}</Text></View>
            )}

            {canPay && (
              <PaymentSection
                key={`${order.id}:${order.status}`}
                submitting={confirm.isPending}
                onSubmit={onSubmitPayment}
                initialPhone={profile?.phoneE164}
                submitted={order.status === "submitted" ? { method: order.paymentMethod, senderName: order.paymentSenderName, contactPhone: order.paymentContactPhone } : null}
                footnote={t("بعد الإرسال تراجع الإدارة التحويل ثم تفعّل الباقة. تُحفظ هذه البيانات لمراجعة السداد فقط (سياسة الخصوصية).")}
              />
            )}
            {order.status === "pending_payment" && (
              <Pressable style={styles.linkBtn} onPress={onCancelOrder} disabled={cancel.isPending}>
                <Text style={styles.dangerLink}>{t("إلغاء الطلب")}</Text>
              </Pressable>
            )}
          </>
        )}
        <Pressable style={styles.linkBtn} onPress={() => router.push("/policy/sales" as Href)}>
          <Text style={styles.link}>{t("سياسة البيع والرسوم")}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
