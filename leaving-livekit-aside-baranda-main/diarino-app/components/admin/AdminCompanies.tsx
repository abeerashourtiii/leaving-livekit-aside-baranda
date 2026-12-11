import { useState } from "react";
import { View, Text, Pressable, StyleSheet, TextInput, Alert, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { openExternalUrl } from "../../lib/linking";
import { useIsAdmin } from "../../lib/hooks/useIsAdmin";
import {
  AdminCompany, AdminCompanyOrder, CompanySettings, tierMaxPhotos, useAdminCompanies, useAdminCompanyOrders, useAdminDeleteCompany,
  useAdminDeleteCompanyImage, useAdminSetCompanyStatus, useAdminUpdateCompanyContent, useAdminUpdateCompanyOrder, useCompanySettings,
  useUpdateCompanySettings,
} from "../../lib/hooks/useCompanies";
import { useServiceCategories } from "../../lib/hooks/useServiceCategories";
import {
  COMPANY_PLAN_STATUS_LABELS, COMPANY_STATUS_LABELS, COMPANY_TIERS, CompanyPlanStatus, CompanyStatus, companyCategoryLabel, companyPlanLabel,
  companyWhatsappNumber, isValidCompanyPhone,
} from "../../lib/companies";
import { paymentMethodLabel } from "../../lib/paymentInfo";
import { cldOptimized } from "../../lib/cloudinary";
import { logAndGetSafeMessage } from "../../lib/errors";
import { showToast } from "../shared/Toast";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { formatLocationLine } from "../../lib/formatLocation";

// ↔ قسم «باقات الشركات» فى لوحة التحكم (شركات ومكاتب الاستشارات القانونية العقارية) — صلاحية «الصفقات والرسوم» (deals) للأدمن والمشرفين:
//   ١) الشركات والمكاتب: قائمة بكل المسجّل مع فلترة بالنشاط/المحافظة/الحالة وبحث بالاسم؛ قبول وتفعيل / رفض بسبب يصل لصاحبه / إيقاف مؤقت (إخفاء) / حذف نهائى؛
//      تعديل الاسم والوصف والعنوان والهاتفين؛ حذف أى صورة مخالفة من المعرض؛ «رفض بسبب الشعار» (الشعار حقل إلزامى فلا يُترك فارغًا — يرفعه صاحبه من جديد).
//   ٢) طلبات الاشتراك (برو/سوبر/إيليت): «قبول وتفعيل الباقة» أو «رفض الطلب» (بسبب اختيارى يصل للمالك). عند القبول تُفعَّل مزايا الباقة تلقائيًا فورًا
//      (admin_update_company_order): 30 يومًا من لحظة التفعيل + الهاتف + حدّ الصور + الترتيب (سوبر: مقدّمة المحافظة، إيليت: مقدّمة كل المحافظات).
//   ٣) الأسعار والمزايا (للمشرف الرئيسى فقط، مخفية حتى الضغط على تبويبها مثل «باقات الإعلانات»): أسعار الباقات الثلاث وحدّ الصور لكلٍّ منها.
type Tab = "companies" | "orders" | "settings";
const STATUS_COLORS: Record<CompanyStatus, string> = { pending: "#D97706", approved: "#15803D", rejected: "#DC2626", hidden: "#6B7280" };
const ORDER_COLORS: Record<CompanyPlanStatus, string> = {
  pending_payment: "#D97706", submitted: "#0EA5E9", active: "#15803D", rejected: "#DC2626", cancelled: "#6B7280", expired: "#6B7280",
};
const fmtMoney = (n: number) => `${n.toLocaleString("en-US")} ج.م`;
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" }) : "—");

export function AdminCompanies() {
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const { isSuperAdmin } = useIsAdmin();
  const [tab, setTab] = useState<Tab>("companies");
  const tabs: { key: Tab; label: string }[] = [
    { key: "companies", label: "الشركات والمكاتب" },
    { key: "orders", label: "طلبات الاشتراك" },
    ...(isSuperAdmin ? [{ key: "settings" as Tab, label: "الأسعار والمزايا" }] : []),
  ];
  return (
    <View style={{ gap: 14 }}>
      <View style={styles.filtersRow}>
        {tabs.map((tb) => (
          // ↔ «الأسعار والمزايا» (للسوبر أدمن فقط) زر تبديل: الضغط عليه يفتح قائمة التعديل، وبالضغط مرة أخرى (أو بالانتقال لتبويب آخر) تُطوى ونعود
          //   للتبويب الافتراضى «الشركات والمكاتب». الصلاحية: الزر وتبويبه لا يُرسمان لغير السوبر أدمن (isSuperAdmin).
          <Pressable
            key={tb.key}
            style={[styles.filterChip, tab === tb.key && styles.filterChipOn]}
            onPress={() => setTab(tb.key === "settings" && tab === "settings" ? "companies" : tb.key)}
            accessibilityRole="button"
            accessibilityState={tb.key === "settings" ? { expanded: tab === "settings" } : undefined}
          >
            <Text style={[styles.filterText, tab === tb.key && styles.filterTextOn]}>{tb.label}{tb.key === "settings" ? (tab === "settings" ? " ▴" : " ▾") : ""}</Text>
          </Pressable>
        ))}
      </View>
      {tab === "companies" && <CompaniesTab styles={styles} themeColors={themeColors} />}
      {tab === "orders" && <OrdersTab styles={styles} themeColors={themeColors} />}
      {tab === "settings" && isSuperAdmin && <SettingsTab styles={styles} themeColors={themeColors} />}
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

// ↔ فلتر منسدل مدمج (النشاط / المحافظة): مطوى افتراضيًا ويعرض الاختيار الحالى؛ يُفتح بالضغط، وبمجرد الاختيار يُطبَّق الفلتر ويُغلق تلقائيًا
//   فتظهر الشركات والمكاتب مباشرة فى أعلى الشاشة بدل أن تستهلك الأزرار المفرودة نصف الشاشة.
function DropdownFilter<T extends string>({ styles, label, options, value, onChange }: { styles: Styles; label: string; options: { key: T; label: string }[]; value: T; onChange: (k: T) => void }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.key === value)?.label ?? "";
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        style={[styles.filterChip, { alignSelf: "stretch", flexDirection: "row", justifyContent: "space-between", alignItems: "center" }]}
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.filterText}>{label}: {current}</Text>
        <Text style={styles.filterText}>{open ? "▴" : "▾"}</Text>
      </Pressable>
      {open && <ChipsRow styles={styles} options={options} value={value} onChange={(k) => { onChange(k); setOpen(false); }} />}
    </View>
  );
}

// شرائح فلترة مختصرة (نفس شكل filterChip فى الأدمن).
function ChipsRow<T extends string>({ styles, options, value, onChange }: { styles: Styles; options: { key: T; label: string }[]; value: T; onChange: (k: T) => void }) {
  return (
    <View style={styles.filtersRow}>
      {options.map((f) => (
        <Pressable key={f.key} style={[styles.filterChip, value === f.key && styles.filterChipOn]} onPress={() => onChange(f.key)}>
          <Text style={[styles.filterText, value === f.key && styles.filterTextOn]}>{f.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

type EditDraft = { id: string; name: string; description: string; street: string; buildingNo: string; floorNo: string; unitNo: string; phone: string; phone2: string };
const LOGO_REJECT_REASON = "الشعار مخالف لشروط الاستخدام — يرجى رفع شعار آخر وإعادة الإرسال.";

function CompaniesTab({ styles, themeColors }: { styles: Styles; themeColors: ThemeColors }) {
  const { data: companies = [], isLoading, isError, error, refetch } = useAdminCompanies(true);
  const setStatus = useAdminSetCompanyStatus();
  const del = useAdminDeleteCompany();
  const updateContent = useAdminUpdateCompanyContent();
  const deleteImage = useAdminDeleteCompanyImage();
  const { all: categories } = useServiceCategories();
  const [filter, setFilter] = useState<CompanyStatus | "all">("pending");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [provFilter, setProvFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<EditDraft | null>(null);

  const filters: { key: CompanyStatus | "all"; label: string }[] = [
    { key: "pending", label: "قيد المراجعة" }, { key: "approved", label: "المعتمدة" }, { key: "rejected", label: "المرفوضة" },
    { key: "hidden", label: "الموقوفة مؤقتًا" }, { key: "all", label: "الكل" },
  ];
  const catOptions = [{ key: "all", label: "كل الأنشطة" }, ...categories.map((c) => ({ key: c.key, label: c.label }))];
  const provinces = Array.from(new Set(companies.map((c) => c.province).filter(Boolean))).sort((x, y) => x.localeCompare(y, "ar"));
  const provOptions = [{ key: "all", label: "كل المحافظات" }, ...provinces.map((p) => ({ key: p, label: p }))];
  const q = search.trim().toLowerCase();
  const visible = companies.filter((c) =>
    (filter === "all" || c.status === filter) && (catFilter === "all" || c.category === catFilter) && (provFilter === "all" || c.province === provFilter) &&
    (!q || c.name.toLowerCase().includes(q))
  );

  function act(c: AdminCompany, status: CompanyStatus, reasonOverride?: string) {
    const reason = reasonOverride ?? reasons[c.id];
    if (status === "rejected" && !(reason ?? "").trim()) {
      Alert.alert("سبب الرفض", "اكتب سبب الرفض ليصل لصاحب الشركة أو المكتب.");
      return;
    }
    setStatus.mutate(
      { id: c.id, status, reason, note: notes[c.id] },
      {
        onSuccess: () => showToast(status === "approved" ? "تم القبول والتفعيل — بدأت الفترة المجانية" : "تم تحديث حالة الشركة"),
        onError: (e) => Alert.alert("تعذر التحديث", logAndGetSafeMessage("company status failed", e, "تأكد من صلاحية قسم الصفقات وحاول مرة أخرى.")),
      }
    );
  }

  function rejectForLogo(c: AdminCompany) {
    Alert.alert("رفض بسبب الشعار", "سيُرفض الطلب بسبب الشعار المخالف ويصل السبب لصاحبه ليرفع شعارًا آخر. متأكد؟", [
      { text: "إلغاء", style: "cancel" },
      { text: "رفض", style: "destructive", onPress: () => act(c, "rejected", (reasons[c.id] ?? "").trim() || LOGO_REJECT_REASON) },
    ]);
  }

  function remove(c: AdminCompany) {
    Alert.alert("حذف نهائي", `سيتم حذف «${c.name}» وصورها نهائيًا. متأكد؟`, [
      { text: "إلغاء", style: "cancel" },
      {
        text: "حذف", style: "destructive",
        onPress: () => del.mutate(c.id, {
          onSuccess: () => showToast("تم الحذف"),
          onError: (e) => Alert.alert("تعذر الحذف", logAndGetSafeMessage("company delete failed", e, "حاول مرة أخرى.")),
        }),
      },
    ]);
  }

  function removeImage(imageId: string) {
    Alert.alert("حذف الصورة", "سيتم حذف هذه الصورة من معرض الأعمال نهائيًا. متأكد؟", [
      { text: "إلغاء", style: "cancel" },
      {
        text: "حذف", style: "destructive",
        onPress: () => deleteImage.mutate(imageId, {
          onSuccess: () => showToast("تم حذف الصورة"),
          onError: (e) => Alert.alert("تعذر حذف الصورة", logAndGetSafeMessage("company image delete failed", e, "حاول مرة أخرى.")),
        }),
      },
    ]);
  }

  function startEdit(c: AdminCompany) {
    setEdit({
      id: c.id, name: c.name, description: c.description, street: c.street ?? "", buildingNo: c.buildingNo ?? "", floorNo: c.floorNo ?? "",
      unitNo: c.unitNo ?? "", phone: c.phone, phone2: c.phone2 ?? "",
    });
  }

  function saveEdit() {
    if (!edit) return;
    const name = edit.name.trim().replace(/\s+/g, " ");
    const description = edit.description.trim();
    if (name.length < 2 || name.length > 120) { Alert.alert("بيانات غير صحيحة", "الاسم من 2 إلى 120 حرفًا."); return; }
    if (description.length < 10 || description.length > 2000) { Alert.alert("بيانات غير صحيحة", "الوصف من 10 إلى 2000 حرف."); return; }
    if (!isValidCompanyPhone(edit.phone)) { Alert.alert("بيانات غير صحيحة", "رقم الهاتف غير صحيح (7 إلى 15 رقمًا)."); return; }
    if (edit.phone2.trim() && !isValidCompanyPhone(edit.phone2)) { Alert.alert("بيانات غير صحيحة", "رقم الهاتف الآخر غير صحيح (7 إلى 15 رقمًا)."); return; }
    updateContent.mutate(
      { ...edit, name, description },
      {
        onSuccess: () => { setEdit(null); showToast("تم حفظ بيانات الشركة / المكتب"); },
        onError: (e) => Alert.alert("تعذر الحفظ", logAndGetSafeMessage("company content update failed", e, "راجع البيانات وتأكد من صلاحية قسم الصفقات.")),
      }
    );
  }

  const setField = (k: keyof EditDraft, v: string) => setEdit((d) => (d ? { ...d, [k]: v } : d));

  if (isLoading) return <ActivityIndicator color="#6366f1" style={{ marginTop: 20 }} />;
  if (isError) {
    return (
      <Pressable style={styles.card} onPress={() => refetch()}>
        <Text style={styles.errorText}>تعذر تحميل الشركات (تأكد من تطبيق migration 20261123000000). اضغط لإعادة المحاولة.{error instanceof Error && error.message ? `\n${error.message}` : ""}</Text>
      </Pressable>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <ChipsRow styles={styles} options={filters} value={filter} onChange={setFilter} />
      <DropdownFilter styles={styles} label="النشاط" options={catOptions} value={catFilter} onChange={setCatFilter} />
      <DropdownFilter styles={styles} label="المحافظة" options={provOptions} value={provFilter} onChange={setProvFilter} />
      <TextInput style={styles.input} value={search} onChangeText={setSearch} placeholder="بحث باسم الشركة أو المكتب" placeholderTextColor={themeColors.textSubtle} />
      <Text style={styles.hint}>{visible.length} نتيجة</Text>
      {visible.length === 0 ? (
        <Text style={styles.empty}>لا توجد شركات أو مكاتب في هذا التصنيف.</Text>
      ) : (
        visible.map((c) => {
          const expanded = open === c.id;
          const editing = edit?.id === c.id;
          return (
            <View key={c.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Image source={{ uri: cldOptimized(c.logoUrl, "w_160,q_auto,f_auto") }} style={styles.logo} contentFit="cover" />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.title} numberOfLines={2}>{c.name}</Text>
                  <Text style={styles.hint} numberOfLines={2}>{companyCategoryLabel(c.category)} · {formatLocationLine(c.province, c.region, (x) => x, " - ", c.subArea)}</Text>
                </View>
                <View style={[styles.badge, { backgroundColor: STATUS_COLORS[c.status] }]}><Text style={styles.badgeText}>{c.status === "hidden" ? "موقوفة مؤقتًا" : COMPANY_STATUS_LABELS[c.status]}</Text></View>
              </View>

              <Text style={styles.hint}>أُنشئت: {fmtDate(c.createdAt)}{c.approvedAt ? ` · اعتُمدت: ${fmtDate(c.approvedAt)}` : ""}</Text>
              {c.status === "approved" && (
                <Text style={styles.hint}>
                  الباقة السارية: {c.tier ? `${c.tier === "elite" ? "إيليت" : c.tier === "super" ? "سوبر" : "برو"}${c.tierSource === "free" ? " (فترة مجانية)" : ""}` : "لا توجد (المزايا مخفية)"} · الفترة المجانية حتى {fmtDate(c.freeUntil)} · تنتهي المزايا {fmtDate(c.phoneUntil)}
                </Text>
              )}
              {c.rejectReason ? <Text style={styles.hint}>سبب الرفض: {c.rejectReason}</Text> : null}

              <Pressable onPress={() => setOpen(expanded ? null : c.id)}>
                <Text style={styles.link}>{expanded ? "إخفاء التفاصيل ▴" : "عرض التفاصيل والتعديل ▾"}</Text>
              </Pressable>

              {expanded && !editing && (
                <View style={styles.confirmBox}>
                  <Text style={styles.hint} selectable>الوصف: {c.description}</Text>
                  <Text style={styles.hint} selectable>
                    العنوان: {formatLocationLine(c.province, c.region, (x) => x, " - ", c.subArea)}{c.street ? ` - ${c.street}` : ""}
                    {c.buildingNo ? ` · مبنى ${c.buildingNo}` : ""}{c.floorNo ? ` · دور ${c.floorNo}` : ""}{c.unitNo ? ` · وحدة ${c.unitNo}` : ""}
                  </Text>
                  <Text style={styles.hint} selectable>المسؤول: {c.managerName}</Text>
                  <View style={styles.contactRow}>
                    <Pressable onPress={() => openExternalUrl(`tel:${c.phone.replace(/[^\d+]/g, "")}`)}><Text style={styles.link}>📞 {c.phone}</Text></Pressable>
                    <Pressable onPress={() => openExternalUrl(`https://wa.me/${companyWhatsappNumber(c.phone)}`)}><Text style={styles.link}>واتساب</Text></Pressable>
                  </View>
                  {c.phone2 ? <Text style={styles.hint} selectable>هاتف آخر: {c.phone2}</Text> : null}
                  {c.taxCardNo ? <Text style={styles.hint} selectable>البطاقة الضريبية: {c.taxCardNo}</Text> : null}
                  {c.commercialRegisterNo ? <Text style={styles.hint} selectable>السجل التجاري: {c.commercialRegisterNo}</Text> : null}
                  <Text style={styles.hint} selectable>
                    صاحب الحساب: {c.ownerName || "—"} · {c.ownerPhone || "—"} · {c.ownerEmail || "—"}
                  </Text>
                  <Text style={styles.confirmTitle}>الشعار</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                    <Image source={{ uri: cldOptimized(c.logoUrl, "w_240,q_auto,f_auto") }} style={styles.thumb} contentFit="cover" />
                    <Pressable style={[styles.actionBtn, { backgroundColor: "#B45309" }]} onPress={() => rejectForLogo(c)} disabled={setStatus.isPending}>
                      <Text style={styles.actionText}>رفض بسبب الشعار</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.confirmTitle}>معرض الأعمال ({c.images.length})</Text>
                  {c.images.length === 0 ? <Text style={styles.hint}>لا توجد صور في المعرض.</Text> : (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {c.images.map((i) => (
                        <View key={i.id || i.url} style={styles.thumbWrap}>
                          <Image source={{ uri: cldOptimized(i.url, "w_240,q_auto,f_auto") }} style={styles.thumb} contentFit="cover" />
                          {!!i.id && (
                            <Pressable style={styles.thumbDel} onPress={() => removeImage(i.id)} disabled={deleteImage.isPending} accessibilityRole="button" accessibilityLabel="حذف الصورة" hitSlop={6}>
                              <Text style={styles.thumbDelText}>✕</Text>
                            </Pressable>
                          )}
                        </View>
                      ))}
                    </View>
                  )}
                  <Pressable style={[styles.actionBtn, { backgroundColor: "#6366f1", alignSelf: "flex-start" }]} onPress={() => startEdit(c)}>
                    <Text style={styles.actionText}>✏️ تعديل البيانات</Text>
                  </Pressable>
                </View>
              )}

              {expanded && editing && edit && (
                <View style={styles.confirmBox}>
                  <Text style={styles.confirmTitle}>تعديل بيانات الشركة / المكتب</Text>
                  <TextInput style={styles.input} value={edit.name} onChangeText={(v) => setField("name", v)} placeholder="الاسم" placeholderTextColor={themeColors.textSubtle} maxLength={120} />
                  <TextInput style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]} value={edit.description} onChangeText={(v) => setField("description", v)} placeholder="الوصف" placeholderTextColor={themeColors.textSubtle} multiline maxLength={2000} />
                  <TextInput style={styles.input} value={edit.street} onChangeText={(v) => setField("street", v)} placeholder="الشارع" placeholderTextColor={themeColors.textSubtle} maxLength={120} />
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TextInput style={[styles.input, { flex: 1 }]} value={edit.buildingNo} onChangeText={(v) => setField("buildingNo", v)} placeholder="رقم المبنى" placeholderTextColor={themeColors.textSubtle} maxLength={30} />
                    <TextInput style={[styles.input, { flex: 1 }]} value={edit.floorNo} onChangeText={(v) => setField("floorNo", v)} placeholder="الدور" placeholderTextColor={themeColors.textSubtle} maxLength={30} />
                    <TextInput style={[styles.input, { flex: 1 }]} value={edit.unitNo} onChangeText={(v) => setField("unitNo", v)} placeholder="الوحدة" placeholderTextColor={themeColors.textSubtle} maxLength={30} />
                  </View>
                  <TextInput style={styles.input} value={edit.phone} onChangeText={(v) => setField("phone", v)} placeholder="رقم الهاتف" placeholderTextColor={themeColors.textSubtle} keyboardType="phone-pad" maxLength={30} />
                  <TextInput style={styles.input} value={edit.phone2} onChangeText={(v) => setField("phone2", v)} placeholder="هاتف آخر (اختياري)" placeholderTextColor={themeColors.textSubtle} keyboardType="phone-pad" maxLength={30} />
                  <Text style={styles.hint}>المحافظة والحى والنشاط وصاحب الحساب لا تُعدَّل من هنا.</Text>
                  <View style={styles.actionsRow}>
                    <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={saveEdit} disabled={updateContent.isPending}>
                      <Text style={styles.actionText}>{updateContent.isPending ? "جارٍ الحفظ…" : "حفظ"}</Text>
                    </Pressable>
                    <Pressable style={[styles.actionBtn, { backgroundColor: "#6B7280" }]} onPress={() => setEdit(null)}>
                      <Text style={styles.actionText}>إلغاء</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              <TextInput style={styles.input} value={reasons[c.id] ?? ""} onChangeText={(v) => setReasons((r) => ({ ...r, [c.id]: v }))} placeholder="سبب الرفض (يصل لصاحب الشركة أو المكتب)" placeholderTextColor={themeColors.textSubtle} />
              <TextInput style={styles.input} value={notes[c.id] ?? ""} onChangeText={(v) => setNotes((r) => ({ ...r, [c.id]: v }))} placeholder="ملاحظة داخلية (اختياري)" placeholderTextColor={themeColors.textSubtle} />
              {c.adminNote ? <Text style={styles.hint}>ملاحظة سابقة: {c.adminNote}</Text> : null}

              <View style={styles.actionsRow}>
                {c.status !== "approved" && (
                  <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={() => act(c, "approved")} disabled={setStatus.isPending}>
                    <Text style={styles.actionText}>{c.status === "hidden" ? "إعادة التفعيل" : "قبول وتفعيل"}</Text>
                  </Pressable>
                )}
                {c.status !== "rejected" && (
                  <Pressable style={[styles.actionBtn, { backgroundColor: "#DC2626" }]} onPress={() => act(c, "rejected")} disabled={setStatus.isPending}>
                    <Text style={styles.actionText}>رفض</Text>
                  </Pressable>
                )}
                {c.status === "approved" && (
                  <Pressable style={[styles.actionBtn, { backgroundColor: "#6B7280" }]} onPress={() => act(c, "hidden")} disabled={setStatus.isPending}>
                    <Text style={styles.actionText}>إيقاف مؤقت</Text>
                  </Pressable>
                )}
                <Pressable style={[styles.actionBtn, { backgroundColor: "#111827" }]} onPress={() => remove(c)} disabled={del.isPending}>
                  <Text style={styles.actionText}>حذف نهائي</Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

function OrdersTab({ styles, themeColors }: { styles: Styles; themeColors: ThemeColors }) {
  const { data: orders = [], isLoading, isError, error, refetch } = useAdminCompanyOrders(true);
  const update = useAdminUpdateCompanyOrder();
  const { settings } = useCompanySettings();
  const { all: categories } = useServiceCategories();
  const [filter, setFilter] = useState<CompanyPlanStatus | "all">("submitted");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});

  const filters: { key: CompanyPlanStatus | "all"; label: string }[] = [
    { key: "submitted", label: "بانتظار المراجعة" }, { key: "pending_payment", label: "بانتظار السداد" }, { key: "active", label: "المفعّلة" },
    { key: "rejected", label: "المرفوضة" }, { key: "all", label: "الكل" },
  ];
  const catOptions = [{ key: "all", label: "كل الأنشطة" }, ...categories.map((c) => ({ key: c.key, label: c.label }))];
  const visible = orders.filter((o) => (filter === "all" || o.status === filter) && (catFilter === "all" || o.companyCategory === catFilter));

  function setStatus(o: AdminCompanyOrder, status: "pending_payment" | "submitted" | "active" | "rejected" | "cancelled") {
    update.mutate(
      { id: o.id, status, paymentRef: refs[o.id], adminNote: notes[o.id] },
      {
        onSuccess: () => showToast(status === "active" ? "تم تفعيل الاشتراك" : "تم تحديث الطلب"),
        onError: (e) => {
          const code = e instanceof Error ? e.message : "";
          if (code === "company_not_approved" || code === "company_unavailable") Alert.alert("تعذر التفعيل", "الشركة غير معتمدة أو محذوفة.");
          else Alert.alert("تعذر التحديث", logAndGetSafeMessage("company order update failed", e, "تأكد من صلاحية قسم الصفقات وحاول مرة أخرى."));
        },
      }
    );
  }

  if (isLoading) return <ActivityIndicator color="#6366f1" style={{ marginTop: 20 }} />;
  if (isError) {
    return (
      <Pressable style={styles.card} onPress={() => refetch()}>
        <Text style={styles.errorText}>تعذر تحميل اشتراكات الشركات. اضغط لإعادة المحاولة.{error instanceof Error && error.message ? `\n${error.message}` : ""}</Text>
      </Pressable>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      <ChipsRow styles={styles} options={filters} value={filter} onChange={setFilter} />
      <ChipsRow styles={styles} options={catOptions} value={catFilter} onChange={setCatFilter} />
      {visible.length === 0 ? (
        <Text style={styles.empty}>لا توجد طلبات اشتراك في هذا التصنيف.</Text>
      ) : (
        visible.map((o) => (
          <View key={o.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.title} numberOfLines={2}>{o.companyName || "—"}</Text>
              <View style={[styles.badge, { backgroundColor: ORDER_COLORS[o.status] }]}><Text style={styles.badgeText}>{COMPANY_PLAN_STATUS_LABELS[o.status]}</Text></View>
            </View>
            <Text style={styles.hint}>
              {companyPlanLabel(o.plan)} · {o.periodDays} يومًا · {fmtMoney(o.priceEgp)} · أُنشئ: {fmtDate(o.createdAt)}
              {o.startsAt ? ` · بدأ: ${fmtDate(o.startsAt)}` : ""}{o.endsAt ? ` · ينتهي: ${fmtDate(o.endsAt)}` : ""}
            </Text>
            {(o.companyCategory || o.companyProvince) ? (
              <Text style={styles.hint}>{companyCategoryLabel(o.companyCategory)}{o.companyCategory && o.companyProvince ? " · " : ""}{o.companyProvince ?? ""}</Text>
            ) : null}
            {(() => {
              // ↔ ما سيُفعَّل تلقائيًا عند «قبول وتفعيل الباقة» (من حدود الصور الحالية فى الإعدادات + مزايا الترتيب للباقة).
              const t = COMPANY_TIERS.find((x) => x.key === o.plan);
              if (!t || o.status === "active" || o.status === "cancelled" || o.status === "expired") return null;
              return (
                <Text style={styles.hint}>
                  عند القبول تُفعَّل تلقائيًا فورًا لمدة {o.periodDays} يومًا: إظهار الهاتف · معرض حتى {tierMaxPhotos(settings, t.key)} صورة
                  {t.provinceFirst ? " · مقدّمة الترتيب داخل المحافظة" : ""}{t.allProvincesFirst ? " · مقدّمة الترتيب على مستوى كل المحافظات" : ""}
                </Text>
              );
            })()}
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
                <Text style={styles.confirmTitle}>تأكيد السداد من صاحب الشركة{o.paymentSubmittedAt ? ` · ${fmtDate(o.paymentSubmittedAt)}` : ""}</Text>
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
            {o.paymentRef ? <Text style={styles.hint}>مرجع السداد: {o.paymentRef}</Text> : null}
            {o.adminNote ? <Text style={styles.hint}>ملاحظة: {o.adminNote}</Text> : null}

            {(o.status === "submitted" || o.status === "pending_payment" || o.status === "rejected") && (
              <>
                <TextInput style={styles.input} value={refs[o.id] ?? ""} onChangeText={(v) => setRefs((r) => ({ ...r, [o.id]: v }))} placeholder="مرجع التحويل / ملاحظة السداد" placeholderTextColor={themeColors.textSubtle} />
                <TextInput style={styles.input} value={notes[o.id] ?? ""} onChangeText={(v) => setNotes((r) => ({ ...r, [o.id]: v }))} placeholder="سبب الرفض (اختياري — يصل لصاحب الشركة أو المكتب)" placeholderTextColor={themeColors.textSubtle} />
              </>
            )}
            <View style={styles.actionsRow}>
              {(o.status === "submitted" || o.status === "pending_payment" || o.status === "rejected") && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D" }]} onPress={() => setStatus(o, "active")} disabled={update.isPending}>
                  <Text style={styles.actionText}>قبول وتفعيل الباقة</Text>
                </Pressable>
              )}
              {(o.status === "submitted" || o.status === "pending_payment") && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#DC2626" }]} onPress={() => setStatus(o, "rejected")} disabled={update.isPending}>
                  <Text style={styles.actionText}>رفض الطلب</Text>
                </Pressable>
              )}
              {o.status === "active" && (
                <Pressable style={[styles.actionBtn, { backgroundColor: "#6B7280" }]} onPress={() => setStatus(o, "cancelled")} disabled={update.isPending}>
                  <Text style={styles.actionText}>إيقاف الاشتراك</Text>
                </Pressable>
              )}
            </View>
          </View>
        ))
      )}
    </View>
  );
}

function SettingsTab({ styles, themeColors }: { styles: Styles; themeColors: ThemeColors }) {
  const { settings, isLoading } = useCompanySettings();
  const update = useUpdateCompanySettings();
  const [draft, setDraft] = useState<Record<keyof CompanySettings, string> | null>(null);

  const fields: { key: keyof CompanySettings; label: string }[] = [
    { key: "freeDays", label: "الفترة المجانية (أيام من الموافقة)" },
    { key: "periodDays", label: "مدة الاشتراك (أيام)" },
    { key: "proPriceEgp", label: "سعر باقة برو الشهرى (ج.م)" },
    { key: "proMaxPhotos", label: "أقصى عدد صور — برو" },
    { key: "superPriceEgp", label: "سعر باقة سوبر الشهرى (ج.م)" },
    { key: "superMaxPhotos", label: "أقصى عدد صور — سوبر" },
    { key: "elitePriceEgp", label: "سعر باقة إيليت الشهرى (ج.م)" },
    { key: "eliteMaxPhotos", label: "أقصى عدد صور — إيليت" },
  ];

  if (isLoading) return <ActivityIndicator color="#6366f1" style={{ marginTop: 20 }} />;
  const values = draft ?? (Object.fromEntries(fields.map((f) => [f.key, String(settings[f.key])])) as Record<keyof CompanySettings, string>);

  function save() {
    const next: CompanySettings = {
      ...settings, // الحقول القديمة (هاتف/صور/الاثنان) تبقى كما هى — لم تعد مستخدمة
      freeDays: Math.round(Number(values.freeDays)), periodDays: Math.round(Number(values.periodDays)),
      proPriceEgp: Number(values.proPriceEgp), superPriceEgp: Number(values.superPriceEgp), elitePriceEgp: Number(values.elitePriceEgp),
      proMaxPhotos: Math.round(Number(values.proMaxPhotos)), superMaxPhotos: Math.round(Number(values.superMaxPhotos)), eliteMaxPhotos: Math.round(Number(values.eliteMaxPhotos)),
    };
    const checked = [next.freeDays, next.periodDays, next.proPriceEgp, next.superPriceEgp, next.elitePriceEgp, next.proMaxPhotos, next.superMaxPhotos, next.eliteMaxPhotos];
    if (checked.some((n) => !Number.isFinite(n) || n < 0) || next.periodDays < 1 || next.proMaxPhotos > 50 || next.superMaxPhotos > 50 || next.eliteMaxPhotos > 50) {
      Alert.alert("قيم غير صحيحة", "راجع الأرقام المدخلة.");
      return;
    }
    update.mutate(next, {
      onSuccess: () => { setDraft(null); showToast("تم حفظ الإعدادات (تسري على الطلبات الجديدة)"); },
      onError: (e) => Alert.alert("تعذر الحفظ", logAndGetSafeMessage("company settings failed", e, "للمشرف الرئيسى فقط.")),
    });
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>أسعار ومزايا باقات الشركات والمكاتب</Text>
      <Text style={styles.hint}>القيم الافتراضية: برو 250 ج.م (6 صور)، سوبر 500 ج.م (12 صورة)، إيليت 700 ج.م (18 صورة)، اشتراك 30 يومًا يبدأ من تفعيلك للطلب، وفترة مجانية 60 يومًا بمزايا برو (اجعلها 0 لإلغائها). التعديل يسري على الطلبات الجديدة؛ حدود الصور تسري فورًا.</Text>
      {fields.map((f) => (
        <View key={f.key} style={{ gap: 4 }}>
          <Text style={styles.hint}>{f.label}</Text>
          <TextInput
            style={styles.input}
            value={values[f.key]}
            onChangeText={(v) => setDraft({ ...values, [f.key]: v })}
            keyboardType="numeric"
            placeholderTextColor={themeColors.textSubtle}
          />
        </View>
      ))}
      <Pressable style={[styles.actionBtn, { backgroundColor: "#15803D", alignSelf: "flex-start" }]} onPress={save} disabled={update.isPending}>
        <Text style={styles.actionText}>حفظ</Text>
      </Pressable>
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
    badge: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, maxWidth: "40%" },
    badgeText: { color: "#fff", fontSize: 11, fontWeight: "800", textAlign: "center" },
    logo: { width: 52, height: 52, borderRadius: 12, backgroundColor: themeColors.surface },
    thumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: themeColors.surface },
    thumbWrap: { width: 72, height: 72 },
    thumbDel: { position: "absolute", top: -6, right: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff" },
    thumbDelText: { color: "#fff", fontSize: 12, fontWeight: "900", lineHeight: 14 },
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

// ↔ يُعاد استخدامها فى components/admin/AdminAdPackages.tsx لتوحيد شكل بطاقات الأدمن.
export { createStyles as createAdminCompanyStyles };
