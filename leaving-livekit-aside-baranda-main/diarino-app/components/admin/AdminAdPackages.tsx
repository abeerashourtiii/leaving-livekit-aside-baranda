import { useState } from "react";
import { View, Text, Pressable, TextInput, Alert, ActivityIndicator } from "react-native";
import { openExternalUrl } from "../../lib/linking";
import { useIsAdmin } from "../../lib/hooks/useIsAdmin";
import {
  AdPackageSettings, AdminAdOrder, OpeningRequest, OpeningRequestStatus, useAdPackagePrices, useAdPackageSettings,
  useAdminAdPackageOrders, useAdminOpeningRequests, useAdminUpdateAdPackageOrder, useAdminUpdateOpeningRequest, useUpdateAdPackagePricing,
} from "../../lib/hooks/useAdPackages";
import { AD_DAYS, AD_KIND_LABELS, AD_QTYS, AD_TIERS, AdOrderStatusKey, adItemStatusLabel, adPriceKey } from "../../lib/adPackages";
import { paymentMethodLabel } from "../../lib/paymentInfo";
import { logAndGetSafeMessage } from "../../lib/errors";
import { showToast } from "../shared/Toast";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { createAdminCompanyStyles } from "./AdminCompanies";

// ↔ «باقات الإعلانات» فى لوحة الأدمن (صلاحية «الصفقات والرسوم»: deals):
//   ١) الطلبات: مراجعة تأكيد السداد ← «تأكيد السداد وتفعيل الباقة» (المدة تبدأ من هنا: تُفعَّل الإعلانات التى حيّها متاح فورًا ويُجدول الباقى تلقائيًا) / رفض / إيقاف،
//      مع حالة كل إعلان (نشط / بانتظار / مجدول بتاريخ).
//   ٢) طلبات الإعلان الافتتاحى: نماذج التواصل الواردة (تفاصيل + هاتف) للتواصل مع العميل وتفعيل الافتتاحى يدويًا من «الريلز الممولة».
//   ٣) الأسعار والحدود (للمشرف الرئيسى): أسعار الباقات الاثنتى عشرة + الحد الأقصى لكل حى (10) + صلاحية الرصيد (90 يومًا).
type Tab = "orders" | "opening" | "pricing";
type Styles = ReturnType<typeof createAdminCompanyStyles>;
const ORDER_COLORS: Record<string, string> = { pending_payment: "#D97706", submitted: "#0EA5E9", active: "#15803D", rejected: "#DC2626", cancelled: "#6B7280", expired: "#6B7280" };
const ORDER_LABELS: Record<string, string> = { pending_payment: "بانتظار السداد", submitted: "بانتظار المراجعة", active: "مفعّلة", rejected: "مرفوضة", cancelled: "ملغاة", expired: "منتهية" };
const fmtMoney = (n: number) => `${n.toLocaleString("en-US")} ج.م`;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" }) : "—");

export function AdminAdPackages() {
  const themeColors = useThemeColors();
  const styles = createAdminCompanyStyles(themeColors);
  const { isSuperAdmin } = useIsAdmin();
  const [tab, setTab] = useState<Tab>("orders");
  const tabs: { key: Tab; label: string }[] = [
    { key: "orders", label: "طلبات الباقات" },
    { key: "opening", label: "طلبات الإعلان الافتتاحي" },
    ...(isSuperAdmin ? [{ key: "pricing" as Tab, label: "الأسعار والحدود" }] : []),
  ];
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.filtersRow}>
        {tabs.map((tb) => (
          <Pressable key={tb.key} style={[styles.filterChip, tab === tb.key && styles.filterChipOn]} onPress={() => setTab(tb.key)}>
            <Text style={[styles.filterText, tab === tb.key && styles.filterTextOn]}>{tb.label}</Text>
          </Pressable>
        ))}
      </View>
      {tab === "orders" && <OrdersTab styles={styles} themeColors={themeColors} />}
      {tab === "opening" && <OpeningTab styles={styles} themeColors={themeColors} />}
      {tab === "pricing" && isSuperAdmin && <PricingTab styles={styles} themeColors={themeColors} />}
    </View>
  );
}

type Tc = ReturnType<typeof useThemeColors>;

function OrdersTab({ styles, themeColors }: { styles: Styles; themeColors: Tc }) {
  const { data: orders = [], isLoading, isError, error, refetch } = useAdminAdPackageOrders(true);
  const update = useAdminUpdateAdPackageOrder();
  const [filter, setFilter] = useState<string>("submitted");
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const filters = [{ key: "submitted", label: "بانتظار المراجعة" }, { key: "pending_payment", label: "بانتظار السداد" }, { key: "active", label: "المفعّلة" }, { key: "all", label: "الكل" }];
  const visible = filter === "all" ? orders : orders.filter((o) => o.status === filter);

  function setStatus(o: AdminAdOrder, status: AdOrderStatusKey) {
    update.mutate({ id: o.id, status, paymentRef: refs[o.id], adminNote: notes[o.id] }, {
      onSuccess: () => showToast(status === "active" ? "تم تفعيل الباقة" : "تم تحديث الطلب"),
      onError: (e) => Alert.alert("تعذر التحديث", logAndGetSafeMessage("ad package order update failed", e, "تأكد من صلاحية قسم الصفقات وحاول مرة أخرى.")),
    });
  }

  if (isLoading) return <ActivityIndicator color="#6366f1" style={{ marginTop: 20 }} />;
  if (isError) {
    return (
      <Pressable style={styles.card} onPress={() => refetch()}>
        <Text style={styles.errorText}>تعذر تحميل طلبات الباقات. اضغط لإعادة المحاولة.{error instanceof Error && error.message ? `\n${error.message}` : ""}</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.filtersRow}>
        {filters.map((f) => (
          <Pressable key={f.key} style={[styles.filterChip, filter === f.key && styles.filterChipOn]} onPress={() => setFilter(f.key)}>
            <Text style={[styles.filterText, filter === f.key && styles.filterTextOn]}>{f.label}</Text>
          </Pressable>
        ))}
      </View>
      {visible.length === 0 ? <Text style={styles.empty}>لا توجد طلبات في هذا التصنيف.</Text> : visible.map((o) => {
        const tier = AD_TIERS.find((x) => x.key === o.tier);
        const open = o.status === "submitted" || o.status === "pending_payment" || o.status === "rejected";
        return (
          <View key={o.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.title} numberOfLines={2}>{tier?.label} — {o.qty === 1 ? "إعلان واحد" : `${o.qty} إعلانات`} · {o.days} يومًا</Text>
              <View style={[styles.badge, { backgroundColor: ORDER_COLORS[o.status] }]}><Text style={styles.badgeText}>{ORDER_LABELS[o.status]}</Text></View>
            </View>
            <Text style={styles.hint}>
              تشمل: {tier?.kinds.map((k) => AD_KIND_LABELS[k]).join(" + ")} · {fmtMoney(o.priceEgp)} · أُنشئ: {fmtDate(o.createdAt)}
              {o.approvedAt ? ` · اعتُمد: ${fmtDate(o.approvedAt)}` : ""}{o.expiresAt ? ` · الرصيد صالح حتى: ${fmtDate(o.expiresAt)}` : ""}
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

            {o.items.length > 0 && (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmTitle}>الإعلانات المختارة ({o.items.filter((i) => i.status !== "cancelled").length}/{o.qty})</Text>
                {o.items.map((i) => (
                  <Text key={i.id} style={styles.hint} selectable>
                    • {i.title || "إعلان"} — {i.location || i.province || "—"} — {adItemStatusLabel(i.status, i.wantStart)}
                    {i.wantStart ? ` (من ${i.wantStart})` : ""}{i.status === "active" && i.endsAt ? ` حتى ${fmtDate(i.endsAt)}` : ""}
                  </Text>
                ))}
              </View>
            )}

            {(o.paymentSenderName || o.paymentContactPhone) ? (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmTitle}>تأكيد السداد من المعلن{o.paymentSubmittedAt ? ` · ${fmtDate(o.paymentSubmittedAt)}` : ""}</Text>
                <Text style={styles.hint} selectable>طريقة السداد: {paymentMethodLabel(o.paymentMethod) || "—"}</Text>
                <Text style={styles.hint} selectable>اسم الراسل: {o.paymentSenderName || "—"}</Text>
                <Text style={styles.hint} selectable>رقم التواصل: {o.paymentContactPhone || "—"}</Text>
              </View>
            ) : null}
            {o.paymentRef ? <Text style={styles.hint}>مرجع السداد: {o.paymentRef}</Text> : null}
            {o.adminNote ? <Text style={styles.hint}>ملاحظة: {o.adminNote}</Text> : null}

            {open && (
              <>
                <TextInput style={styles.input} value={refs[o.id] ?? ""} onChangeText={(v) => setRefs((r) => ({ ...r, [o.id]: v }))} placeholder="مرجع التحويل / ملاحظة السداد" placeholderTextColor={themeColors.textSubtle} />
                <TextInput style={styles.input} value={notes[o.id] ?? ""} onChangeText={(v) => setNotes((r) => ({ ...r, [o.id]: v }))} placeholder="ملاحظة للمعلن (تظهر عند الرفض)" placeholderTextColor={themeColors.textSubtle} />
              </>
            )}
            <View style={styles.actionsRow}>
              {open && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={() => setStatus(o, "active")} disabled={update.isPending}>
                  <Text style={styles.actionText}>تأكيد السداد وتفعيل الباقة</Text>
                </Pressable>
              )}
              {(o.status === "submitted" || o.status === "pending_payment") && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#DC2626" }]} onPress={() => setStatus(o, "rejected")} disabled={update.isPending}>
                  <Text style={styles.actionText}>رفض</Text>
                </Pressable>
              )}
              {o.status === "active" && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#6B7280" }]} onPress={() => setStatus(o, "cancelled")} disabled={update.isPending}>
                  <Text style={styles.actionText}>إيقاف الباقة وإعلاناتها</Text>
                </Pressable>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const OPEN_LABELS: Record<OpeningRequestStatus, string> = { new: "جديد", contacted: "تم التواصل", done: "تم التفعيل/الإنجاز", dismissed: "مرفوض/مُغلق" };
const OPEN_COLORS: Record<OpeningRequestStatus, string> = { new: "#D97706", contacted: "#0EA5E9", done: "#15803D", dismissed: "#6B7280" };

function OpeningTab({ styles, themeColors }: { styles: Styles; themeColors: Tc }) {
  const { data: rows = [], isLoading, isError, error, refetch } = useAdminOpeningRequests(true);
  const update = useAdminUpdateOpeningRequest();
  const [filter, setFilter] = useState<OpeningRequestStatus | "all">("new");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const visible = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  function setStatus(r: OpeningRequest, status: OpeningRequestStatus) {
    update.mutate({ id: r.id, status, adminNote: notes[r.id] }, {
      onSuccess: () => showToast("تم تحديث الطلب"),
      onError: (e) => Alert.alert("تعذر التحديث", logAndGetSafeMessage("opening request update failed", e, "تأكد من صلاحية قسم الصفقات وحاول مرة أخرى.")),
    });
  }

  if (isLoading) return <ActivityIndicator color="#6366f1" style={{ marginTop: 20 }} />;
  if (isError) {
    return (
      <Pressable style={styles.card} onPress={() => refetch()}>
        <Text style={styles.errorText}>تعذر تحميل الطلبات. اضغط لإعادة المحاولة.{error instanceof Error && error.message ? `\n${error.message}` : ""}</Text>
      </Pressable>
    );
  }
  const filters: { key: OpeningRequestStatus | "all"; label: string }[] = [{ key: "new", label: "جديدة" }, { key: "contacted", label: "تم التواصل" }, { key: "done", label: "منجزة" }, { key: "all", label: "الكل" }];
  return (
    <View style={{ gap: 12 }}>
      <Text style={styles.hint}>طلبات «الإعلان الافتتاحي» الواردة من المعلنين: تواصل مع العميل ثم فعّل الإعلان الافتتاحي يدويًا من قسم «الريلز الممولة» (النوع: افتتاحي).</Text>
      <View style={styles.filtersRow}>
        {filters.map((f) => (
          <Pressable key={f.key} style={[styles.filterChip, filter === f.key && styles.filterChipOn]} onPress={() => setFilter(f.key)}>
            <Text style={[styles.filterText, filter === f.key && styles.filterTextOn]}>{f.label}</Text>
          </Pressable>
        ))}
      </View>
      {visible.length === 0 ? <Text style={styles.empty}>لا توجد طلبات في هذا التصنيف.</Text> : visible.map((r) => (
        <View key={r.id} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.title} numberOfLines={1}>{r.name || "—"}</Text>
            <View style={[styles.badge, { backgroundColor: OPEN_COLORS[r.status] }]}><Text style={styles.badgeText}>{OPEN_LABELS[r.status]}</Text></View>
          </View>
          <Text style={styles.hint}>{fmtDate(r.createdAt)}</Text>
          <Text style={styles.payer} selectable>{r.details}</Text>
          <View style={styles.contactRow}>
            <Pressable onPress={() => openExternalUrl(`tel:${r.phone}`)}><Text style={styles.link}>📞 {r.phone}</Text></Pressable>
            <Pressable onPress={() => openExternalUrl(`https://wa.me/${r.phone.replace(/\D/g, "")}`)}><Text style={styles.link}>واتساب</Text></Pressable>
          </View>
          {r.adminNote ? <Text style={styles.hint}>ملاحظة: {r.adminNote}</Text> : null}
          <TextInput style={styles.input} value={notes[r.id] ?? ""} onChangeText={(v) => setNotes((n) => ({ ...n, [r.id]: v }))} placeholder="ملاحظة داخلية (اختياري)" placeholderTextColor={themeColors.textSubtle} />
          <View style={styles.actionsRow}>
            {r.status !== "contacted" && <Pressable style={[styles.actionBtn, { backgroundColor: "#0EA5E9" }]} onPress={() => setStatus(r, "contacted")} disabled={update.isPending}><Text style={styles.actionText}>تم التواصل</Text></Pressable>}
            {r.status !== "done" && <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={() => setStatus(r, "done")} disabled={update.isPending}><Text style={styles.actionText}>تم الإنجاز</Text></Pressable>}
            {r.status !== "dismissed" && <Pressable style={[styles.actionBtn, { backgroundColor: "#6B7280" }]} onPress={() => setStatus(r, "dismissed")} disabled={update.isPending}><Text style={styles.actionText}>إغلاق</Text></Pressable>}
          </View>
        </View>
      ))}
    </View>
  );
}

function PricingTab({ styles, themeColors }: { styles: Styles; themeColors: Tc }) {
  const { prices } = useAdPackagePrices();
  const { settings } = useAdPackageSettings();
  const save = useUpdateAdPackagePricing();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [cap, setCap] = useState<string>("");
  const [credit, setCredit] = useState<string>("");
  const val = (k: string) => draft[k] ?? String(prices[k] ?? "");

  function onSave() {
    const nextPrices: Record<string, number> = {};
    for (const t of AD_TIERS) for (const q of AD_QTYS) for (const d of AD_DAYS) {
      const k = adPriceKey(t.key, q, d);
      const n = Number(val(k));
      if (!Number.isFinite(n) || n < 0) return Alert.alert("قيمة غير صالحة", "أدخل أسعارًا رقمية صحيحة.");
      nextPrices[k] = n;
    }
    const next: AdPackageSettings = { districtCap: Math.round(Number(cap || settings.districtCap)), creditValidDays: Math.round(Number(credit || settings.creditValidDays)) };
    if (!(next.districtCap >= 1 && next.districtCap <= 1000) || !(next.creditValidDays >= 1 && next.creditValidDays <= 365)) return Alert.alert("قيمة غير صالحة", "الحد الأقصى للحي 1–1000 وصلاحية الرصيد 1–365 يومًا.");
    save.mutate({ prices: nextPrices, settings: next }, {
      onSuccess: () => { setDraft({}); showToast("تم حفظ الأسعار والحدود"); },
      onError: (e) => Alert.alert("تعذر الحفظ", logAndGetSafeMessage("ad package pricing update failed", e, "هذا القسم للمشرف الرئيسي فقط.")),
    });
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>أسعار وحدود باقات الإعلانات</Text>
      <Text style={styles.hint}>الأسعار بالجنيه لكل (باقة × عدد × مدة). الحد الأقصى للحي: عدد الإعلانات النشطة من كل نوع (مميز/مكرر/ريلز) في نفس الحي. التعديل يسري على الطلبات الجديدة.</Text>
      {AD_TIERS.map((t) => (
        <View key={t.key} style={{ gap: 6 }}>
          <Text style={styles.payer}>{t.label}</Text>
          {AD_QTYS.map((q) => AD_DAYS.map((d) => {
            const k = adPriceKey(t.key, q, d);
            return (
              <View key={k} style={styles.rowBetween}>
                <Text style={styles.hint}>{q === 1 ? "إعلان واحد" : `${q} إعلانات`} · {d} يومًا</Text>
                <TextInput style={[styles.input, { width: 110, textAlign: "center" }]} value={val(k)} onChangeText={(v) => setDraft((x) => ({ ...x, [k]: v }))} keyboardType="numeric" placeholderTextColor={themeColors.textSubtle} />
              </View>
            );
          }))}
        </View>
      ))}
      <View style={styles.rowBetween}>
        <Text style={styles.hint}>الحد الأقصى لكل نوع في الحي</Text>
        <TextInput style={[styles.input, { width: 110, textAlign: "center" }]} value={cap || String(settings.districtCap)} onChangeText={setCap} keyboardType="numeric" />
      </View>
      <View style={styles.rowBetween}>
        <Text style={styles.hint}>صلاحية الرصيد غير المستخدم (يوم)</Text>
        <TextInput style={[styles.input, { width: 110, textAlign: "center" }]} value={credit || String(settings.creditValidDays)} onChangeText={setCredit} keyboardType="numeric" />
      </View>
      <Pressable style={[styles.actionBtn, { backgroundColor: "#6366f1", alignSelf: "flex-start" }]} onPress={onSave} disabled={save.isPending}>
        <Text style={styles.actionText}>{save.isPending ? "جارٍ الحفظ..." : "حفظ"}</Text>
      </Pressable>
    </View>
  );
}
