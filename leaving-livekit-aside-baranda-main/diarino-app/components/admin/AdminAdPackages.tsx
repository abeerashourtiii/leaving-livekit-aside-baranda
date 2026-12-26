import { useState } from "react";
import { View, Text, Pressable, TextInput, Alert, ActivityIndicator } from "react-native";
import { supabase } from "../../lib/supabase";
import { useFeatureFlags } from "../../lib/hooks/useFeatureFlags";
import { openExternalUrl } from "../../lib/linking";
import { useIsAdmin } from "../../lib/hooks/useIsAdmin";
import {
  AdPackageSettings, AdminAdOrder, useAdPackagePrices, useAdPromoConfig, useUpdateAdPromo, useAdPackageSettings,
  useAdminAdPackageOrders, useAdminUpdateAdPackageOrder, useUpdateAdPackagePricing,
} from "../../lib/hooks/useAdPackages";
import { AD_DAYS, AD_KIND_LABELS, AD_QTYS, AD_TIERS, AdOrderStatusKey, adDurationLabel, adItemStatusLabel, adPriceKey, isOpeningTier } from "../../lib/adPackages";
import { paymentMethodLabel } from "../../lib/paymentInfo";
import { logAndGetSafeMessage } from "../../lib/errors";
import { showToast } from "../shared/Toast";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { createAdminCompanyStyles } from "./AdminCompanies";
import { Image } from "expo-image";
import { cldReelPoster, cldThumbnail } from "../../lib/cloudinary";
import { AdVideoPreviewModal, type AdVideoPreview } from "./AdVideoPreviewModal";
import { AdminSponsoredAdsTab, SponsoredPricesEditor } from "./AdminSponsoredAds";

// ↔ «باقات الإعلانات» فى لوحة الأدمن (صلاحية «الصفقات والرسوم»: deals):
//   ١) الطلبات: مراجعة تأكيد السداد ← «تأكيد السداد وتفعيل الباقة» (المدة تبدأ من هنا: تُفعَّل الإعلانات التى حيّها متاح فورًا ويُجدول الباقى تلقائيًا) / رفض / إيقاف،
//      مع حالة كل إعلان (نشط / بانتظار / مجدول بتاريخ).
//      «الإعلان الافتتاحى» باقة رابعة ضمن نفس الطلبات (شارة ★ إعلان افتتاحي): تُعاين الفيديو ثم «قبول وتفعيل» فيدخل صدارة الريلز فورًا (لو الحد 3 مكتمل يُجدول).
//      تبويب «طلبات الإعلان الافتتاحى» (نماذج التواصل اليدوية) أُلغى.
//   ٢) الأسعار والحدود (للمشرف الرئيسى): أسعار الباقات (ومنها الافتتاحى: يوم/عطلة/أسبوع) + الحد الأقصى لكل حى (10) + صلاحية الرصيد (90 يومًا) + الحد الأقصى للافتتاحيات المتناوبة (3).
type Tab = "orders" | "sponsored" | "pricing";
type Styles = ReturnType<typeof createAdminCompanyStyles>;
const ORDER_COLORS: Record<string, string> = { pending_payment: "#D97706", submitted: "#0EA5E9", active: "#15803D", rejected: "#DC2626", cancelled: "#6B7280", expired: "#6B7280" };
const ORDER_LABELS: Record<string, string> = { pending_payment: "بانتظار السداد", submitted: "بانتظار المراجعة", active: "مفعّلة", rejected: "مرفوضة", cancelled: "ملغاة", expired: "منتهية" };
const FEATURED_TIERS = AD_TIERS.filter((x) => x.key === "pro"); // «إعلان مميز» فقط للأسعار
const fmtMoney = (n: number) => `${n.toLocaleString("en-US")} ج.م`;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" }) : "—");

export function AdminAdPackages() {
  const themeColors = useThemeColors();
  const styles = createAdminCompanyStyles(themeColors);
  const { isSuperAdmin } = useIsAdmin();
  const [tab, setTab] = useState<Tab>("orders");
  const tabs: { key: Tab; label: string }[] = [
    { key: "orders", label: "طلبات الإعلان المميز والباقات" },
    { key: "sponsored", label: "الإعلانات الممولة" },
    ...(isSuperAdmin ? [{ key: "pricing" as Tab, label: "الأسعار والحدود" }] : []),
  ];
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.filtersRow}>
        {tabs.map((tb) => (
          // ↔ «الأسعار والحدود» (للسوبر أدمن فقط) زر تبديل: يفتح قائمة التعديل، وبالضغط مرة أخرى (أو الانتقال لتبويب آخر) تُطوى ونعود لـ«طلبات الباقات».
          <Pressable
            key={tb.key}
            style={[styles.filterChip, tab === tb.key && styles.filterChipOn]}
            onPress={() => setTab(tb.key === "pricing" && tab === "pricing" ? "orders" : tb.key)}
            accessibilityRole="button"
            accessibilityState={tb.key === "pricing" ? { expanded: tab === "pricing" } : undefined}
          >
            <Text style={[styles.filterText, tab === tb.key && styles.filterTextOn]}>{tb.label}{tb.key === "pricing" ? (tab === "pricing" ? " ▴" : " ▾") : ""}</Text>
          </Pressable>
        ))}
      </View>
      {tab === "orders" && <OrdersTab styles={styles} themeColors={themeColors} />}
      {tab === "sponsored" && <AdminSponsoredAdsTab styles={styles} />}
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
  const [preview, setPreview] = useState<AdVideoPreview | null>(null);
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
              <Text style={styles.title} numberOfLines={2}>{isOpeningTier(o.tier) ? "★ إعلان افتتاحي — " : ""}{tier?.label} — {o.qty === 1 ? "إعلان واحد" : `${o.qty} إعلانات`} · {adDurationLabel(o.tier, o.days)}</Text>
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
                {/* ↔ كارت معاينة لكل إعلان: صورة مصغّرة + العنوان + السعر + الحى/المحافظة + مشغّل فيديو الريل قبل القبول/الرفض. */}
                {o.items.map((i) => {
                  const thumb = i.thumbUrl ? cldThumbnail(i.thumbUrl) : i.videoUrl ? cldReelPoster(i.videoUrl) : null;
                  const place = [i.location, i.province].filter(Boolean).join(" - ");
                  return (
                    <View key={i.id} style={{ flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: themeColors.card, borderRadius: 12, padding: 8, borderWidth: 1, borderColor: themeColors.border }}>
                      <Pressable
                        onPress={() => i.videoUrl && setPreview({ title: i.title, videoUrl: i.videoUrl, posterUrl: i.thumbUrl, priceLabel: i.price != null ? fmtMoney(i.price) : "", placeLabel: place })}
                        disabled={!i.videoUrl}
                        accessibilityRole="button"
                        accessibilityLabel="مشاهدة الفيديو"
                        style={{ width: 72, height: 72, borderRadius: 10, overflow: "hidden", backgroundColor: themeColors.surface, alignItems: "center", justifyContent: "center" }}
                      >
                        {thumb ? <Image source={{ uri: thumb }} style={{ width: 72, height: 72 }} contentFit="cover" /> : <Text style={{ fontSize: 26 }}>🏠</Text>}
                        {!!i.videoUrl && <View style={{ position: "absolute", width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#fff", fontSize: 13 }}>▶</Text></View>}
                      </Pressable>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.payer} numberOfLines={2}>{i.title || "إعلان"}</Text>
                        <Text style={styles.hint} selectable>
                          {i.price != null ? `${fmtMoney(i.price)} · ` : ""}{place || "—"}
                        </Text>
                        <Text style={styles.hint}>
                          {adItemStatusLabel(i.status, i.wantStart)}{i.wantStart ? ` (من ${i.wantStart})` : ""}{i.status === "active" && i.endsAt ? ` حتى ${fmtDate(i.endsAt)}` : ""}
                        </Text>
                        {i.videoUrl ? (
                          <Pressable onPress={() => setPreview({ title: i.title, videoUrl: i.videoUrl!, posterUrl: i.thumbUrl, priceLabel: i.price != null ? fmtMoney(i.price) : "", placeLabel: place })} accessibilityRole="button">
                            <Text style={styles.link}>مشاهدة الفيديو / الريل 🎬</Text>
                          </Pressable>
                        ) : (
                          <Text style={styles.hint}>لا يوجد فيديو لهذا الإعلان (صور فقط).</Text>
                        )}
                      </View>
                    </View>
                  );
                })}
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
      <AdVideoPreviewModal preview={preview} onClose={() => setPreview(null)} />
    </View>
  );
}

// ↔ v74: إيقاف/تعديل عرض الإطلاق launch_50 بلا إصدار جديد. لا يغيّر الطلبات السابقة.
function PromoEditor({ styles }: { styles: Styles }) {
  const { data } = useAdPromoConfig();
  const save = useUpdateAdPromo();
  const [pct, setPct] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  if (!data) return null;
  const percentText = pct ?? String(data.percent);
  const endText = end ?? (data.endsAt ? data.endsAt.slice(0, 10) : "");

  function submit(enabled: boolean) {
    const percent = Math.round(Number(percentText));
    if (!(percent >= 1 && percent <= 90)) return Alert.alert("قيمة غير صالحة", "نسبة الخصم من 1 إلى 90.");
    // ينتهى العرض بنهاية اليوم المكتوب بتوقيت القاهرة (تقريبًا).
    const endsAt = endText.trim() ? new Date(`${endText.trim()}T23:59:59+02:00`) : null;
    if (endsAt && Number.isNaN(endsAt.getTime())) return Alert.alert("قيمة غير صالحة", "اكتب التاريخ بالشكل 2027-01-31 أو اتركه فارغًا.");
    save.mutate({ enabled, percent, endsAt: endsAt ? endsAt.toISOString() : null }, {
      onSuccess: () => { setPct(null); setEnd(null); showToast("تم حفظ العرض"); },
      onError: (e) => Alert.alert("تعذر الحفظ", logAndGetSafeMessage("ad promo update failed", e, "هذا القسم للمشرف الرئيسي فقط.")),
    });
  }

  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.payer}>عرض الإطلاق (launch_50) — {data.enabled ? "مفعّل" : "متوقف"}</Text>
      <View style={styles.rowBetween}>
        <Text style={styles.hint}>نسبة الخصم %</Text>
        <TextInput style={[styles.input, { width: 110, textAlign: "center" }]} value={percentText} onChangeText={setPct} keyboardType="numeric" />
      </View>
      <View style={styles.rowBetween}>
        <Text style={styles.hint}>ينتهي في (اختياري)</Text>
        <TextInput style={[styles.input, { width: 130, textAlign: "center" }]} value={endText} onChangeText={setEnd} placeholder="2027-01-31" />
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={() => submit(true)} disabled={save.isPending}><Text style={styles.actionText}>حفظ وتفعيل</Text></Pressable>
        <Pressable style={[styles.actionBtn, { backgroundColor: "#991B1B" }]} onPress={() => submit(false)} disabled={save.isPending}><Text style={styles.actionText}>إيقاف العرض</Text></Pressable>
      </View>
    </View>
  );
}

// ↔ v75: sponsored_ads_enabled — يُظهر/يُعلّق «الإعلان الممول» بلا تحديث للتطبيق.
function SponsoredToggle({ styles }: { styles: Styles }) {
  const flags = useFeatureFlags();
  const [saving, setSaving] = useState(false);
  const on = flags.data?.sponsored_ads_enabled === true;
  async function toggle() {
    setSaving(true);
    // select().single() يحوّل الرفض الصامت من RLS (صفر صفوف) إلى خطأ.
    const { error } = await supabase.from("feature_flags").update({ enabled: !on }).eq("key", "sponsored_ads_enabled").select("key").single();
    if (error) Alert.alert("تعذر الحفظ", logAndGetSafeMessage("sponsored toggle failed", error, "هذا الإجراء للأدمن فقط."));
    else { await flags.refetch(); showToast(on ? "تم تعليق الإعلان الممول" : "تم تفعيل الإعلان الممول"); }
    setSaving(false);
  }
  return (
    <View style={styles.rowBetween}>
      <Text style={styles.payer}>الإعلان الممول — {on ? "ظاهر للمستخدمين" : "معلّق"}</Text>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: on }} disabled={saving || flags.isLoading} onPress={toggle} style={[styles.actionBtn, { backgroundColor: on ? "#991B1B" : "#15803D" }]}>
        <Text style={styles.actionText}>{on ? "تعليق" : "تفعيل"}</Text>
      </Pressable>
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
    for (const t of FEATURED_TIERS) for (const q of AD_QTYS) for (const d of AD_DAYS) {
      const k = adPriceKey(t.key, q, d);
      const n = Number(val(k));
      if (!Number.isFinite(n) || n < 0) return Alert.alert("قيمة غير صالحة", "أدخل أسعارًا رقمية صحيحة.");
      nextPrices[k] = n;
    }
    const next: AdPackageSettings = { districtCap: Math.round(Number(cap || settings.districtCap)), creditValidDays: Math.round(Number(credit || settings.creditValidDays)), openingCap: settings.openingCap }; // حد الافتتاحى للطلبات القديمة السارية: يبقى كما هو
    if (!(next.districtCap >= 1 && next.districtCap <= 1000) || !(next.creditValidDays >= 1 && next.creditValidDays <= 365) || !(next.openingCap >= 1 && next.openingCap <= 20)) return Alert.alert("قيمة غير صالحة", "الحد الأقصى للحي 1–1000 وصلاحية الرصيد 1–365 يومًا وحد الإعلانات الافتتاحية 1–20.");
    save.mutate({ prices: nextPrices, settings: next }, {
      onSuccess: () => { setDraft({}); showToast("تم حفظ الأسعار والحدود"); },
      onError: (e) => Alert.alert("تعذر الحفظ", logAndGetSafeMessage("ad package pricing update failed", e, "هذا القسم للمشرف الرئيسي فقط.")),
    });
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>أسعار وحدود باقات الإعلانات</Text>
      <Text style={styles.hint}>الباقات القديمة (سوبر / إيليت / الافتتاحي) أُلغيت للطلبات الجديدة وتستمر الطلبات السارية حتى نهاية مدتها بأسعارها المحفوظة.</Text>
      <Text style={styles.hint}>الأسعار بالجنيه لكل (باقة × عدد × مدة) — والافتتاحي: إعلان واحد بمدة يوم / عطلة نهاية الأسبوع / أسبوع (السعر «بدلًا من» يُحسب تلقائيًا من سعر اليوم). الحد الأقصى للحي: عدد الإعلانات النشطة من كل نوع (مميز/مكرر/ريلز) في نفس الحي. التعديل يسري على الطلبات الجديدة.</Text>
      {FEATURED_TIERS.map((t) => (
        <View key={t.key} style={{ gap: 6 }}>
          <Text style={styles.payer}>{t.label}</Text>
          {AD_QTYS.map((q) => AD_DAYS.map((d) => {
            const k = adPriceKey(t.key, q, d);
            return (
              <View key={k} style={styles.rowBetween}>
                <Text style={styles.hint}>{`${q === 1 ? "إعلان واحد" : `${q} إعلانات`} · ${d} يومًا`}</Text>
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
      <PromoEditor styles={styles} />
      <SponsoredToggle styles={styles} />
      <SponsoredPricesEditor styles={styles} />
    </View>
  );
}
