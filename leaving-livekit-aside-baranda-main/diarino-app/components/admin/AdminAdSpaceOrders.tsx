import { openExternalUrl } from "../../lib/linking";
import { useState } from "react";
import { View, Text, Pressable, StyleSheet, TextInput, Alert, ActivityIndicator } from "react-native";
import { PROMO_STATUS_LABELS, PromoStatus } from "../../lib/hooks/usePromotions";
import { AdminAdSpaceOrder, AdminAdSpaceEdit, useAdminAdSpaceCtas, useAdminAdSpaceEdits, useAdminAdSpaceOrders, useAdminReviewAdSpaceEdit, useAdminSetAdSpaceWhatsapp, useAdminUpdateAdSpaceOrder } from "../../lib/hooks/useAdSpaceOrders";
import { normalizeWhatsappPhone } from "../../lib/whatsapp";
import { paymentMethodLabel } from "../../lib/paymentInfo";
import { logAndGetSafeMessage } from "../../lib/errors";
import { showToast } from "../shared/Toast";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { AD_SLOT_SHORT_LABELS, AD_SLOT_BESIDE_ACCOUNT, AD_SLOT_TOP, type AdSlot } from "../../lib/adSlots";
import { AdImage } from "../shared/AdImage";

// ↔ حجوزات «المساحة الإعلانية» (من صفحة القائمة): الصورة + المدة + بيانات التحويل (طريقة السداد، اسم الراسل ثلاثيًا، رقم التواصل).
// راجع التحويل وصورة الإعلان (مطابقتها للشروط والسياسات) ثم «تأكيد السداد وتفعيل الإعلان»: بيُنشئ بانر فى «المساحة الإعلانية»
// (يظهر فى صفحة القائمة وفى صفحة البحث مع كل الفلاتر) بتاريخ نهاية حسب المدة. «رفض/إيقاف» بيوقف البانر لو كان شغالًا.
const STATUS_COLORS: Record<PromoStatus, string> = {
  pending_payment: "#D97706", submitted: "#0EA5E9", active: "#15803D", rejected: "#DC2626", cancelled: "#6B7280", expired: "#6B7280",
};
const FILTERS: { key: PromoStatus | "all"; label: string }[] = [
  { key: "submitted", label: "بانتظار المراجعة" },
  { key: "pending_payment", label: "بانتظار السداد" },
  { key: "active", label: "المفعّلة" },
  { key: "all", label: "الكل" },
];
const fmtMoney = (n: number) => `${n.toLocaleString("en-US")} ج.م`;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" }) : "—");

export function AdminAdSpaceOrders() {
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const { data: orders = [], isLoading, isError, error, refetch } = useAdminAdSpaceOrders(true);
  const update = useAdminUpdateAdSpaceOrder();
  const setWhatsapp = useAdminSetAdSpaceWhatsapp();
  const { data: ctas } = useAdminAdSpaceCtas(true);
  // ↔ رقم واتساب الإعلان (اختيارى): يعدّله الأدمن عند المراجعة؛ يُحفظ على الطلب والبانر معًا. القيمة المعروضة = ما كتبه الأدمن وإلا المخزّن.
  const [phones, setPhones] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<PromoStatus | "all">("submitted");
  // ↔ المساحتان مستقلتان: تبويب لطلبات «المساحة الإعلانية الثانية» (بجانب إدارة الحساب) وآخر للعلوية.
  const [slotFilter, setSlotFilter] = useState<AdSlot | "all">("all");
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});

  const visible = orders.filter((o) => (filter === "all" || o.status === filter) && (slotFilter === "all" || o.slot === slotFilter));
  const slotCount = (s: AdSlot) => orders.filter((o) => o.slot === s && o.status === "submitted").length;
  const SLOT_FILTERS: { key: AdSlot | "all"; label: string }[] = [
    { key: "all", label: "كل المساحات" },
    { key: AD_SLOT_TOP, label: `المساحة العلوية${slotCount(AD_SLOT_TOP) ? ` (${slotCount(AD_SLOT_TOP)})` : ""}` },
    // ↔ المساحة الثانية أُلغيت: تبويبها يظهر فقط إن وُجدت سجلات قديمة (للاطلاع/الأرشفة).
    ...(orders.some((o) => o.slot === AD_SLOT_BESIDE_ACCOUNT) ? [{ key: AD_SLOT_BESIDE_ACCOUNT as AdSlot, label: `المساحة الثانية (ملغاة — سجلات قديمة)${slotCount(AD_SLOT_BESIDE_ACCOUNT) ? ` (${slotCount(AD_SLOT_BESIDE_ACCOUNT)})` : ""}` }] : []),
  ];

  function setStatus(o: AdminAdSpaceOrder, status: "pending_payment" | "submitted" | "active" | "rejected" | "cancelled") {
    update.mutate(
      { id: o.id, status, paymentRef: refs[o.id], adminNote: notes[o.id] },
      {
        onSuccess: () => showToast(status === "active" ? "تم تفعيل الإعلان" : "تم تحديث الطلب"),
        onError: (e) => Alert.alert("تعذر التحديث", logAndGetSafeMessage("ad space update failed", e, "تأكد من صلاحية قسم الصفقات وحاول مرة أخرى.")),
      }
    );
  }

  function saveWhatsapp(o: AdminAdSpaceOrder) {
    const wa = normalizeWhatsappPhone(phones[o.id] ?? o.whatsappPhone ?? "");
    if (!wa.ok) { Alert.alert("رقم الواتساب غير صحيح", "اكتب الرقم مثل 010xxxxxxxx أو مع كود الدولة، أو اتركه فارغًا لإزالته."); return; }
    setWhatsapp.mutate(
      { id: o.id, phone: wa.digits },
      {
        onSuccess: () => { showToast(wa.digits ? "تم حفظ رقم الواتساب" : "تمت إزالة رقم الواتساب"); setPhones((r) => { const n = { ...r }; delete n[o.id]; return n; }); },
        onError: (e) => Alert.alert("تعذر الحفظ", logAndGetSafeMessage("ad space whatsapp save failed", e, "تأكد من تطبيق آخر migrations (20261206002200) وصلاحية قسم الصفقات.")),
      }
    );
  }

  if (isLoading) return <ActivityIndicator color="#6366f1" style={{ marginTop: 20 }} />;
  if (isError) {
    return (
      <Pressable style={styles.card} onPress={() => refetch()}>
        <Text style={styles.errorText}>تعذر تحميل حجوزات المساحة الإعلانية (تأكد من تطبيق آخر migrations — 20261027000000). اضغط لإعادة المحاولة.{error instanceof Error && error.message ? `\n(${error.message})` : ""}</Text>
      </Pressable>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <AdSpaceEditsPanel styles={styles} themeColors={themeColors} />
      <View style={styles.filtersRow}>
        {SLOT_FILTERS.map((f) => (
          <Pressable key={f.key} style={[styles.filterChip, slotFilter === f.key && styles.filterChipOn]} onPress={() => setSlotFilter(f.key)}>
            <Text style={[styles.filterText, slotFilter === f.key && styles.filterTextOn]}>{f.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.filtersRow}>
        {FILTERS.map((f) => (
          <Pressable key={f.key} style={[styles.filterChip, filter === f.key && styles.filterChipOn]} onPress={() => setFilter(f.key)}>
            <Text style={[styles.filterText, filter === f.key && styles.filterTextOn]}>{f.label}</Text>
          </Pressable>
        ))}
      </View>

      {visible.length === 0 ? (
        <Text style={styles.empty}>لا توجد حجوزات في هذا التصنيف. (أسعار الباقات تُعدَّل من تبويب «الترويج المدفوع».)</Text>
      ) : (
        visible.map((o) => (
          <View key={o.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.title} numberOfLines={1}>{o.title || "—"}</Text>
              <View style={[styles.badge, { backgroundColor: STATUS_COLORS[o.status] }]}>
                <Text style={styles.badgeText}>{PROMO_STATUS_LABELS[o.status]}</Text>
              </View>
            </View>
            <View style={styles.previewBox}>
              <AdImage url={o.imageUrl} transform="w_700,q_auto,f_auto" style={styles.preview} contentFit="cover" />
            </View>
            <Text style={styles.hint}>
              {AD_SLOT_SHORT_LABELS[o.slot]} · {o.durationDays} يومًا · {fmtMoney(o.priceEgp)} · أُنشئ: {fmtDate(o.createdAt)}{o.wantStart ? ` · البدء المطلوب: ${fmtDate(`${o.wantStart}T12:00:00+02:00`)}` : ""}
              {o.startsAt ? ` · بدأ: ${fmtDate(o.startsAt)}` : ""}{o.endsAt ? ` · ينتهي: ${fmtDate(o.endsAt)}` : ""}
            </Text>
            <Text style={styles.payer}>{o.payerName || "—"}</Text>
            <View style={styles.contactRow}>
              {o.payerPhone ? (
                <>
                  <Pressable onPress={() => openExternalUrl(`tel:${o.payerPhone}`)}><Text style={styles.link}>📞 {o.payerPhone}</Text></Pressable>
                  <Pressable onPress={() => openExternalUrl(`https://wa.me/${o.payerPhone!.replace(/\D/g, "")}`)}><Text style={styles.link}>واتساب</Text></Pressable>
                </>
              ) : null}
              {o.payerEmail ? <Text style={styles.hint} selectable>{o.payerEmail}</Text> : null}
            </View>

            {(o.paymentSenderName || o.paymentContactPhone) ? (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmTitle}>تأكيد السداد من المعلن{o.paymentSubmittedAt ? ` · ${fmtDate(o.paymentSubmittedAt)}` : ""}</Text>
                <Text style={styles.hint} selectable>طريقة السداد: {paymentMethodLabel(o.paymentMethod) || "—"}</Text>
                <Text style={styles.hint} selectable>اسم الراسل: {o.paymentSenderName || "—"}</Text>
                <View style={styles.contactRow}>
                  <Text style={styles.hint} selectable>رقم التواصل: {o.paymentContactPhone || "—"}</Text>
                  {o.paymentContactPhone ? (
                    <Pressable onPress={() => openExternalUrl(`https://wa.me/${o.paymentContactPhone!.replace(/\D/g, "")}`)}><Text style={styles.link}>واتساب</Text></Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}
            <View style={styles.confirmBox}>
              <Text style={styles.confirmTitle}>وجهة التحويل وزر الإجراء</Text>
              <Text style={styles.hint} selectable>
                {o.whatsappPhone ? `${ctas?.orderKinds[o.id] === "call" ? "اتصال هاتفي" : "واتساب"}: +${o.whatsappPhone}` : o.linkUrl ? `رابط خارجي: ${o.linkUrl}` : "بلا تحويل عند الضغط"}
                {(o.whatsappPhone || o.linkUrl) && ctas?.orders[o.id] ? ` · الزر: ${ctas.orders[o.id] === "signup" ? "سجّل الآن" : "تواصل معنا"}` : ""}
              </Text>
            </View>
            <View style={styles.confirmBox}>
              <Text style={styles.confirmTitle}>رقم واتساب الإعلان (اختياري)</Text>
              <TextInput
                style={styles.input}
                value={phones[o.id] ?? o.whatsappPhone ?? ""}
                onChangeText={(v) => setPhones((r) => ({ ...r, [o.id]: v }))}
                keyboardType="phone-pad"
                autoCapitalize="none"
                maxLength={20}
                placeholder="010xxxxxxxx — فارغ = لا تحويل عند الضغط على الإعلان"
                placeholderTextColor={themeColors.textSubtle}
              />
              {(phones[o.id] !== undefined && phones[o.id] !== (o.whatsappPhone ?? "")) ? (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#6366f1", alignSelf: "flex-start" }]} onPress={() => saveWhatsapp(o)} disabled={setWhatsapp.isPending}>
                  <Text style={styles.actionText}>حفظ الرقم</Text>
                </Pressable>
              ) : null}
            </View>
            {o.paymentRef ? <Text style={styles.hint}>مرجع السداد: {o.paymentRef}</Text> : null}
            {o.adminNote ? <Text style={styles.hint}>ملاحظة: {o.adminNote}</Text> : null}

            {(o.status === "submitted" || o.status === "pending_payment" || o.status === "rejected") && (
              <>
                <TextInput style={styles.input} value={refs[o.id] ?? ""} onChangeText={(v) => setRefs((r) => ({ ...r, [o.id]: v }))} placeholder="مرجع التحويل / ملاحظة السداد" placeholderTextColor={themeColors.textSubtle} />
                <TextInput style={styles.input} value={notes[o.id] ?? ""} onChangeText={(v) => setNotes((r) => ({ ...r, [o.id]: v }))} placeholder="ملاحظة للمعلن (تظهر عند الرفض)" placeholderTextColor={themeColors.textSubtle} />
              </>
            )}
            <View style={styles.actionsRow}>
              {(o.status === "submitted" || o.status === "pending_payment" || o.status === "rejected") && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={() => setStatus(o, "active")} disabled={update.isPending}>
                  <Text style={styles.actionText}>تأكيد السداد وتفعيل الإعلان</Text>
                </Pressable>
              )}
              {(o.status === "submitted" || o.status === "pending_payment") && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#DC2626" }]} onPress={() => setStatus(o, "rejected")} disabled={update.isPending}>
                  <Text style={styles.actionText}>رفض</Text>
                </Pressable>
              )}
              {o.status === "active" && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#6B7280" }]} onPress={() => setStatus(o, "cancelled")} disabled={update.isPending}>
                  <Text style={styles.actionText}>إيقاف الإعلان</Text>
                </Pressable>
              )}
            </View>
          </View>
        ))
      )}
    </View>
  );
}

// ↔ طلبات تعديل الإعلان المفعّل/المجدول (صورة/عنوان/رابط) من أصحاب الإعلانات: البانر الحالى يظل ظاهرًا إلى أن تقبل (فلا فقد لأيام المدة)؛
//   «قبول التعديل» يطبّق التعديل على الطلب والبانر معًا، و«رفض» بسبب يصل لصاحب الإعلان. تظهر المعلّقة أولًا.
function AdSpaceEditsPanel({ styles, themeColors }: { styles: ReturnType<typeof createStyles>; themeColors: ThemeColors }) {
  const { data: edits = [], isError } = useAdminAdSpaceEdits(true);
  const { data: ctas } = useAdminAdSpaceCtas(true);
  const review = useAdminReviewAdSpaceEdit();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const pending = edits.filter((e) => e.status === "pending");
  const recent = edits.filter((e) => e.status !== "pending").slice(0, 5);
  if (isError || edits.length === 0) return null;

  function act(e: AdminAdSpaceEdit, approve: boolean) {
    if (!approve && !(notes[e.id] ?? "").trim()) {
      Alert.alert("سبب الرفض", "اكتب سبب رفض التعديل ليصل لصاحب الإعلان.");
      return;
    }
    review.mutate(
      { id: e.id, approve, note: notes[e.id] },
      {
        onSuccess: () => showToast(approve ? "تم قبول التعديل وتطبيقه على الإعلان" : "تم رفض التعديل"),
        onError: (err) => Alert.alert("تعذر التنفيذ", logAndGetSafeMessage("ad space edit review failed", err, "حاول مرة أخرى.")),
      }
    );
  }

  const card = (e: AdminAdSpaceEdit) => (
    <View key={e.id} style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.title} numberOfLines={2}>✏️ تعديل إعلان — {AD_SLOT_SHORT_LABELS[e.slot]}</Text>
        <View style={[styles.badge, { backgroundColor: e.status === "pending" ? "#D97706" : e.status === "approved" ? "#15803D" : "#DC2626" }]}>
          <Text style={styles.badgeText}>{e.status === "pending" ? "قيد المراجعة" : e.status === "approved" ? "مقبول" : "مرفوض"}</Text>
        </View>
      </View>
      <Text style={styles.hint}>{e.payerName ?? "—"} · {e.payerPhone ?? "—"} · ينتهى الإعلان الحالى: {fmtDate(e.endsAt)}</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.hint}>الحالى</Text>
          <View style={styles.previewBox}><AdImage url={e.curImageUrl} transform="w_500,q_auto,f_auto" style={{ width: "100%", height: "100%" }} contentFit="cover" /></View>
        </View>
        {!!e.newImageUrl && (
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.hint}>الجديد</Text>
            <View style={styles.previewBox}><AdImage url={e.newImageUrl} transform="w_500,q_auto,f_auto" style={{ width: "100%", height: "100%" }} contentFit="cover" /></View>
          </View>
        )}
      </View>
      {e.newWhatsapp != null && (
        <Text style={styles.hint} selectable>واتساب: {e.curWhatsapp ? `+${e.curWhatsapp}` : "—"} ← {e.newWhatsapp === "" ? "(إزالة الرقم)" : `+${e.newWhatsapp}`}</Text>
      )}
      {ctas?.editKinds[e.id] ? <Text style={styles.hint} selectable>نوع التواصل الجديد: {ctas.editKinds[e.id] === "call" ? "اتصال هاتفي" : "واتساب"}</Text> : null}
      {ctas?.edits[e.id] ? <Text style={styles.hint} selectable>زر الإجراء الجديد: {ctas.edits[e.id] === "signup" ? "سجّل الآن" : "تواصل معنا"}</Text> : null}
      {e.newTitle != null && <Text style={styles.hint} selectable>العنوان: {e.curTitle || "—"} ← {e.newTitle}</Text>}
      {e.newLinkUrl != null && (
        <Text style={styles.hint} selectable>الرابط: {e.curLinkUrl || "—"} ← {e.newLinkUrl === "" ? "(إزالة الرابط)" : e.newLinkUrl}</Text>
      )}
      {e.status === "pending" ? (
        <>
          <TextInput style={styles.input} value={notes[e.id] ?? ""} onChangeText={(v) => setNotes((r) => ({ ...r, [e.id]: v }))} placeholder="سبب الرفض (يصل لصاحب الإعلان)" placeholderTextColor={themeColors.textSubtle} />
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={() => act(e, true)} disabled={review.isPending}><Text style={styles.actionText}>قبول التعديل</Text></Pressable>
            <Pressable style={[styles.actionBtn, { backgroundColor: "#DC2626" }]} onPress={() => act(e, false)} disabled={review.isPending}><Text style={styles.actionText}>رفض</Text></Pressable>
          </View>
        </>
      ) : !!e.adminNote ? <Text style={styles.hint}>ملاحظة: {e.adminNote}</Text> : null}
    </View>
  );

  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.title}>طلبات تعديل الإعلانات ({pending.length} معلّقة)</Text>
      {pending.map(card)}
      {recent.length > 0 && <Text style={styles.hint}>آخر ما تمت مراجعته</Text>}
      {recent.map(card)}
    </View>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    card: { backgroundColor: themeColors.card, borderRadius: 14, padding: 14, gap: 8, borderWidth: 1, borderColor: themeColors.border },
    hint: { fontSize: 12, color: themeColors.textSubtle, lineHeight: 19 },
    input: { backgroundColor: themeColors.surface, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5, color: themeColors.text, borderWidth: 1, borderColor: themeColors.border },
    filtersRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    filterChip: { borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: themeColors.surface, borderWidth: 1, borderColor: themeColors.border },
    filterChipOn: { backgroundColor: "#6366f1", borderColor: "#6366f1" },
    filterText: { fontSize: 12.5, fontWeight: "800", color: themeColors.textMuted },
    filterTextOn: { color: "#fff" },
    empty: { textAlign: "center", color: themeColors.textSubtle, marginTop: 20, fontSize: 13 },
    errorText: { color: "#DC2626", fontSize: 12.5, fontWeight: "800", textAlign: "center" },
    rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 },
    title: { flex: 1, fontSize: 14, fontWeight: "900", color: themeColors.text },
    badge: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, maxWidth: "50%" },
    badgeText: { color: "#fff", fontSize: 11, fontWeight: "800", textAlign: "center" },
    previewBox: { aspectRatio: 1400 / 620, borderRadius: 12, overflow: "hidden", backgroundColor: themeColors.surface },
    preview: { width: "100%", height: "100%" },
    payer: { fontSize: 13, fontWeight: "800", color: themeColors.text },
    contactRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
    link: { color: "#6366f1", fontWeight: "800", fontSize: 12.5 },
    confirmBox: { backgroundColor: themeColors.isDark ? "rgba(14,165,233,0.14)" : "#f0f9ff", borderRadius: 12, padding: 10, gap: 4, borderWidth: 1, borderColor: "#0EA5E9" },
    confirmTitle: { fontSize: 12.5, fontWeight: "900", color: "#0369A1" },
    actionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    actionBtn: { borderRadius: 999, paddingVertical: 9, paddingHorizontal: 14 },
    actionText: { color: "#fff", fontSize: 12.5, fontWeight: "900" },
  });
}
