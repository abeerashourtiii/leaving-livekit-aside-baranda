import { useState } from "react";
import { View, Text, Pressable, TextInput, Alert } from "react-native";
import { openExternalUrl } from "../../lib/linking";
import { useAdminSponsoredAds, useAdminUpdateSponsoredAd, useSponsoredPrices, useUpdateSponsoredPrices, type SponsoredOrder } from "../../lib/hooks/useSponsoredAds";
import {
  CTA_LABELS, SPONSORED_DAYS, SPONSORED_DAY_LABELS, SPONSORED_PLACEMENT_LABELS, SPONSORED_TYPES, SPONSORED_TYPE_LABELS, sponsoredPriceKey,
} from "../../lib/sponsoredAds";
import { paymentMethodLabel } from "../../lib/paymentInfo";
import { logAndGetSafeMessage } from "../../lib/errors";
import { showToast } from "../shared/Toast";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { createAdminCompanyStyles } from "./AdminCompanies";
import { SponsoredSearchCard } from "../sponsored/SponsoredSearchCard";

// ↔ «الإعلانات الممولة» فى لوحة الأدمن (صلاحية deals): معاينة البوست/الفيديو + الوصف + وجهة التحويل + نص الزر + بيانات السداد
//   قبل «قبول وتفعيل» (تبدأ المدة من لحظة التفعيل)، وتحرير أسعارها (للمشرف الرئيسى) داخل «الأسعار والحدود».
type Styles = ReturnType<typeof createAdminCompanyStyles>;
const COLORS: Record<string, string> = { pending_payment: "#D97706", submitted: "#0EA5E9", active: "#15803D", rejected: "#DC2626", cancelled: "#6B7280", expired: "#6B7280" };
const LABELS: Record<string, string> = { pending_payment: "بانتظار السداد", submitted: "بانتظار المراجعة", active: "مفعّل", rejected: "مرفوض", cancelled: "ملغى", expired: "منتهٍ" };
const FILTERS: { key: string; label: string }[] = [
  { key: "submitted", label: "بانتظار المراجعة" }, { key: "active", label: "مفعّلة" }, { key: "pending_payment", label: "بانتظار السداد" }, { key: "all", label: "الكل" },
];
const fmtMoney = (n: number) => `${n.toLocaleString("en-US")} ج.م`;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ar-EG", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export function AdminSponsoredAdsTab({ styles }: { styles: Styles }) {
  const themeColors = useThemeColors();
  const { data: orders = [], isLoading, isError } = useAdminSponsoredAds(true);
  const update = useAdminUpdateSponsoredAd();
  const [filter, setFilter] = useState("submitted");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const visible = orders.filter((o) => filter === "all" || o.status === filter);

  function setStatus(o: SponsoredOrder, status: "active" | "rejected" | "cancelled") {
    const note = (notes[o.id] ?? "").trim();
    if (status === "rejected" && !note) return Alert.alert("سبب الرفض", "اكتب سبب الرفض ليصل لصاحب الإعلان.");
    update.mutate({ id: o.id, status, adminNote: note || undefined }, {
      onSuccess: () => showToast(status === "active" ? "تم تفعيل الإعلان الممول" : status === "rejected" ? "تم الرفض" : "تم الإيقاف"),
      onError: (e) => Alert.alert("تعذر التنفيذ", logAndGetSafeMessage("sponsored ad update failed", e, "تأكد من تطبيق migration 20261217000000 وصلاحية قسم الصفقات.")),
    });
  }

  const dest = (o: SponsoredOrder) =>
    o.ctaKind === "whatsapp" ? `واتساب: +${o.ctaPhone}` : o.ctaKind === "phone" ? `اتصال هاتفي: +${o.ctaPhone}` : o.ctaKind === "url" ? `رابط خارجي: ${o.ctaUrl}` : "تفاصيل العقار داخل التطبيق";

  return (
    <View style={{ gap: 12 }}>
      <View style={styles.filtersRow}>
        {FILTERS.map((f) => (
          <Pressable key={f.key} style={[styles.filterChip, filter === f.key && styles.filterChipOn]} onPress={() => setFilter(f.key)} accessibilityRole="button">
            <Text style={[styles.filterText, filter === f.key && styles.filterTextOn]}>{f.label}</Text>
          </Pressable>
        ))}
      </View>
      {isError ? <Text style={styles.empty}>تعذر تحميل الإعلانات الممولة — تأكد من تطبيق migration 20261217000000.</Text>
        : isLoading ? null
        : visible.length === 0 ? <Text style={styles.empty}>لا توجد إعلانات ممولة في هذا التصنيف.</Text>
        : visible.map((o) => (
          <View key={o.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.title} numberOfLines={2}>{SPONSORED_TYPE_LABELS[o.mediaType]} · {SPONSORED_DAY_LABELS[o.days]}{o.placement === "both" ? ` · (${SPONSORED_PLACEMENT_LABELS.both} — حجز قديم)` : ""} · {fmtMoney(o.priceEgp)}</Text>
              <View style={[styles.badge, { backgroundColor: COLORS[o.status] }]}><Text style={styles.badgeText}>{LABELS[o.status]}</Text></View>
            </View>
            <SponsoredSearchCard ad={o} preview />
            <Text style={styles.hint}>المصدر: {o.source === "custom" ? "محتوى مخصص جديد" : "إعلان منشور من حساب المعلن"} · الوسائط: {o.mediaType === "video" ? "فيديو" : "صورة"}</Text>
            <Text style={styles.hint} selectable>الوصف: {o.caption || "—"}</Text>
            <Text style={styles.hint} selectable>الوجهة: {dest(o)} · نص الزر: {CTA_LABELS[o.ctaLabel]}</Text>
            <Text style={styles.hint}>أُنشئ: {fmtDate(o.createdAt)}{o.startsAt ? ` · بدأ: ${fmtDate(o.startsAt)}` : ""}{o.endsAt ? ` · ينتهي: ${fmtDate(o.endsAt)}` : ""}</Text>
            {o.status === "active" || o.status === "expired" ? <Text style={styles.hint}>المشاهدات: {o.impressions} · النقرات: {o.clicks}</Text> : null}
            <Text style={styles.payer}>{o.payerName || o.advertiserName || "—"}</Text>
            <View style={styles.contactRow}>
              {o.payerPhone ? <Pressable onPress={() => openExternalUrl(`https://wa.me/${o.payerPhone!.replace(/\D/g, "")}`)}><Text style={styles.link}>📞 {o.payerPhone} · واتساب</Text></Pressable> : null}
              {o.payerEmail ? <Text style={styles.hint} selectable>{o.payerEmail}</Text> : null}
            </View>
            {(o.paymentSenderName || o.paymentContactPhone) ? (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmTitle}>تأكيد السداد من المعلن</Text>
                <Text style={styles.hint} selectable>طريقة السداد: {paymentMethodLabel(o.paymentMethod) || "—"}</Text>
                <Text style={styles.hint} selectable>اسم الراسل: {o.paymentSenderName || "—"} · رقم التواصل: {o.paymentContactPhone || "—"}</Text>
              </View>
            ) : null}
            {o.adminNote ? <Text style={styles.hint}>ملاحظة: {o.adminNote}</Text> : null}
            {(o.status === "submitted" || o.status === "pending_payment" || o.status === "rejected") && (
              <TextInput style={styles.input} value={notes[o.id] ?? ""} onChangeText={(v) => setNotes((r) => ({ ...r, [o.id]: v }))} placeholder="ملاحظة للمعلن (سبب الرفض)" placeholderTextColor={themeColors.textSubtle} />
            )}
            <View style={styles.actionsRow}>
              {(o.status === "submitted" || o.status === "pending_payment" || o.status === "rejected") && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={() => setStatus(o, "active")} disabled={update.isPending}><Text style={styles.actionText}>قبول وتفعيل</Text></Pressable>
              )}
              {(o.status === "submitted" || o.status === "pending_payment") && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#DC2626" }]} onPress={() => setStatus(o, "rejected")} disabled={update.isPending}><Text style={styles.actionText}>رفض</Text></Pressable>
              )}
              {o.status === "active" && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#6B7280" }]} onPress={() => setStatus(o, "cancelled")} disabled={update.isPending}><Text style={styles.actionText}>إيقاف الإعلان</Text></Pressable>
              )}
            </View>
          </View>
        ))}
    </View>
  );
}

// ↔ تحرير أسعار الإعلان الممول (للمشرف الرئيسى): فيديو (≤ 3 دقائق) 300/750/1400، بوست صورة 200/500/1000 افتراضيًا (يوم/3 أيام/أسبوع).
export function SponsoredPricesEditor({ styles }: { styles: Styles }) {
  const themeColors = useThemeColors();
  const { prices } = useSponsoredPrices();
  const save = useUpdateSponsoredPrices();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const val = (k: string) => draft[k] ?? String(prices[k] ?? "");
  function onSave() {
    const next: Record<string, number> = {};
    for (const p of SPONSORED_TYPES) for (const d of SPONSORED_DAYS) {
      const k = sponsoredPriceKey(p, d);
      const n = Number(val(k));
      if (!Number.isFinite(n) || n < 0) return Alert.alert("قيمة غير صالحة", "أدخل أسعارًا رقمية صحيحة.");
      next[k] = n;
    }
    save.mutate(next, {
      onSuccess: () => { setDraft({}); showToast("تم حفظ أسعار الإعلان الممول"); },
      onError: (e) => Alert.alert("تعذر الحفظ", logAndGetSafeMessage("sponsored prices update failed", e, "هذا القسم للمشرف الرئيسي فقط.")),
    });
  }
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.payer}>إعلان ممول — التسعير بنوع المحتوى (يظهر فى الرئيسية فقط)</Text>
      {SPONSORED_TYPES.map((p) => SPONSORED_DAYS.map((d) => {
        const k = sponsoredPriceKey(p, d);
        return (
          <View key={k} style={styles.rowBetween}>
            <Text style={styles.hint}>{SPONSORED_TYPE_LABELS[p]} · {SPONSORED_DAY_LABELS[d]}</Text>
            <TextInput style={[styles.input, { width: 110, textAlign: "center" }]} value={val(k)} onChangeText={(v) => setDraft((x) => ({ ...x, [k]: v }))} keyboardType="numeric" placeholderTextColor={themeColors.textSubtle} />
          </View>
        );
      }))}
      <Pressable style={[styles.actionBtn, { backgroundColor: "#6366f1", alignSelf: "flex-start" }]} onPress={onSave} disabled={save.isPending}>
        <Text style={styles.actionText}>{save.isPending ? "جارٍ الحفظ..." : "حفظ أسعار الإعلان الممول"}</Text>
      </Pressable>
    </View>
  );
}
