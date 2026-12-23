import { useEffect, useRef, useState } from "react";
import { useHideOnScroll } from "../../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../../components/shared/HideOnScrollHeader";
import { KeyboardAvoid } from "../../components/shared/KeyboardAvoid";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Alert } from "react-native";
import Svg, { Path } from "react-native-svg";
import { FormLabel, FormError, FormInput, ChipRow, HelpBox } from "../../components/publish/FormControls";
import { LocationFields } from "../../components/publish/LocationFields";
import { PropertyTypeField } from "../../components/publish/PropertyTypeField";
import { isKnownDistrict } from "../../data/locations";
import { useCreateRequest, useUpdateRequest, useRequestById } from "../../lib/hooks/useRequests";
import { requestWindow } from "../../lib/adWindow";
import { showToast } from "../../components/shared/Toast";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useDraftById, useDraftMutations } from "../../lib/hooks/useDrafts";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { signOut } from "../../lib/hooks/useAuth";


const FIELD_LABELS: Record<string, string> = {
  purpose: "الغرض (بيع/إيجار)", type: "نوع العقار", province: "المحافظة", location: "الحي",
  description: "الوصف", name: "الاسم",
};

export default function CreateRequestScreen() {
  const hide = useHideOnScroll();
  const { user } = useCurrentUser();
  const { t } = useLanguage();
  const { draftId, editId } = useLocalSearchParams<{ draftId?: string; editId?: string }>();
  // ↔ وضع التعديل (من «إدارة الحساب ← طلباتي»): نفس النموذج بقيم الطلب الحالية، ويُحفظ على نفس الطلب خلال 24 ساعة من عرضه فقط.
  const isEdit = !!editId;
  const { data: editing, isLoading: editLoading } = useRequestById(editId);
  const updateRequest = useUpdateRequest();
  const { data: draft } = useDraftById(draftId);
  const { save: saveDraft, remove: removeDraft } = useDraftMutations();
  const createRequest = useCreateRequest();

  // معرف المسودة الحالي (يتحدث تلقائيًا فور الحفظ الأول)
  const [currentDraftId, setCurrentDraftId] = useState<string | undefined>(draftId);

  const [purpose, setPurpose] = useState<"sale" | "rent" | "">("");
  const [type, setType] = useState("");
  const [province, setProvince] = useState("");
  const [location, setLocation] = useState(""); // الحى (من القائمة المعتمدة)
  const [subArea, setSubArea] = useState(""); // المنطقة (نص حر اختيارى)
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [area, setArea] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);

  // تحميل بيانات المسودة عند فتح الشاشة
  useEffect(() => {
    if (!draft) return;
    const d = draft.data as Record<string, unknown>;
    if (d.purpose !== undefined) setPurpose(d.purpose as "sale" | "rent" | "");
    if (d.type !== undefined) setType(d.type as string);
    if (d.province !== undefined) setProvince(d.province as string);
    if (d.location !== undefined) setLocation(d.location as string);
    if (d.subArea !== undefined) setSubArea(d.subArea as string);
    if (d.description !== undefined) setDescription(d.description as string);
    if (d.price !== undefined) setPrice(d.price as string);
    if (d.area !== undefined) setArea(d.area as string);
    if (d.name !== undefined) setName(d.name as string);
    setCurrentDraftId(draft.id);
  }, [draft?.id]);

  useEffect(() => {
    if (!editing) return;
    setPurpose(editing.purpose);
    setType(editing.type);
    setProvince(editing.province);
    setLocation(editing.location);
    setSubArea(editing.subArea ?? "");
    setDescription(editing.description);
    setPrice(editing.priceMax ? String(editing.priceMax) : "");
    setArea(editing.area ?? "");
    setName(editing.requesterName);
  }, [editing?.id]);
  const editClosed = isEdit && !!editing && !requestWindow(editing.createdAt).editable;
  const notOwner = isEdit && !!editing && editing.requesterId !== user?.id; // التعديل لصاحب الطلب فقط

  function validate(): boolean {
    const errs = new Set<string>();
    if (!purpose) errs.add("purpose");
    if (!type) errs.add("type");
    if (!province) errs.add("province");
    // ↔ الحى إجبارى ومن القائمة المعتمدة (استثناء: تعديل طلب قديم لم يغيّر حيّه).
    const legacyUnchanged = !!editing && editing.province === province && editing.location === location.trim();
    if (!location.trim() || (!isKnownDistrict(province, location.trim()) && !legacyUnchanged)) errs.add("location");
    if (!description.trim()) errs.add("description");
    if (!name.trim()) errs.add("name");
    setErrors(errs);
    if (errs.size > 0) {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      const missing = Array.from(errs).map((k) => FIELD_LABELS[k] || k).join("، ");
      Alert.alert(t("أكمل البيانات الناقصة"), missing);
    }
    return errs.size === 0;
  }

  async function handleSaveDraft() {
    setSavingDraft(true);
    try {
      const savedId = await saveDraft.mutateAsync({
        id: currentDraftId,
        draftType: "request",
        title: description.trim().slice(0, 40) || null,
        data: { purpose, type, province, location, subArea, description, price, area, name },
      });
      setCurrentDraftId(savedId);
      Alert.alert(t("تم الحفظ"), t("اتحفظت المسودة، تقدر تكمل تعديلها في أي وقت من صفحة حسابي."));
      router.back();
    } catch (err) {
      Alert.alert(t("حدث خطأ"), t("تعذر حفظ المسودة، حاول مرة أخرى."));
    } finally {
      setSavingDraft(false);
    }
  }

  async function submit() {
    if (!validate()) return;
    if (!user) return;

    setSubmitting(true);
    if (isEdit && editing) {
      try {
        await updateRequest.mutateAsync({
          id: editing.id,
          input: {
            purpose: purpose as "sale" | "rent",
            type,
            province,
            location: location.trim(),
            subArea: subArea.trim() !== (editing.subArea ?? "") ? subArea.trim() : undefined,
            priceMax: price ? Number(price) : 0,
            area: area || "",
            rooms: editing.rooms ?? "",
            baths: editing.baths ?? "",
            description: description.trim(),
            requesterName: name.trim(),
          },
        });
        showToast(t("تم حفظ تعديل الطلب"));
        router.replace("/(tabs)/account?tab=requests");
      } catch (err) {
        const closed = err instanceof Error && err.message === "edit_window_closed";
        Alert.alert(closed ? t("انتهت مدة تعديل الطلب (24 ساعة من عرضه)") : t("تعذر حفظ التعديلات، حاول مرة أخرى"));
      } finally {
        setSubmitting(false);
      }
      return;
    }
    try {
      await createRequest.mutateAsync({
        purpose: purpose as "sale" | "rent",
        type,
        province,
        location: location.trim(),
        subArea: subArea.trim() || undefined,
        priceMax: price ? Number(price) : 0,
        area: area || "",
        rooms: "",
        baths: "",
        description: description.trim(),
        requesterName: name.trim(),
        requesterId: user.id,
      });

      if (currentDraftId) {
        removeDraft.mutate(currentDraftId);
      }

      router.replace("/(tabs)/account?tab=requests");
    } catch (err) {
      Alert.alert(t("تعذر نشر الطلب"), t("حاول مرة أخرى."));
    } finally {
      setSubmitting(false);
    }
  }

  if (!user) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable style={styles.closeBtn} onPress={() => router.back()} hitSlop={8}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={themeColors.text} strokeWidth={2}><Path d="M18 6L6 18M6 6l12 12" /></Svg>
          </Pressable>
          <Text style={styles.headerTitle}>{t("اطلب عقارك")}</Text>
          <View style={{ width: 34 }} />
        </View>
        <View style={styles.authRequiredBox}>
          <Text style={styles.authRequiredTitle}>{t("يجب تسجيل الدخول لنشر طلب")}</Text>
          <Text style={styles.authRequiredSubtitle}>{t("سجّل الدخول من أجل إتمام النشر ومشاركة طلبك مع البائعين.")}</Text>
          <Pressable style={styles.authRequiredBtn} onPress={async () => { await signOut(); router.replace("/login"); }}>
            <Text style={styles.authRequiredBtnText}>{t("تسجيل الدخول")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoid style={styles.container} iosPadding={false}>
      <HideOnScrollHeader hide={hide}><View style={styles.header}>
        <Pressable style={styles.closeBtn} onPress={() => router.back()} hitSlop={8}>
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={themeColors.text} strokeWidth={2}><Path d="M18 6L6 18M6 6l12 12" /></Svg>
        </Pressable>
        <Text style={styles.headerTitle}>{isEdit ? t("تعديل الطلب") : t("اطلب عقارك")}</Text>
        <View style={{ width: 34 }} />
      </View></HideOnScrollHeader>

      {isEdit && (editLoading || editClosed || notOwner || !editing) ? (
        <View style={styles.authRequiredBox}>
          {editLoading ? <ActivityIndicator color="#4338CA" /> : (
            <Text style={styles.authRequiredTitle}>{editClosed && !notOwner ? t("انتهت مدة تعديل الطلب (24 ساعة من عرضه)") : t("الطلب غير متاح")}</Text>
          )}
        </View>
      ) : (
      <>
      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[{ padding: 16, paddingBottom: 30 }, hide.contentStyle]} showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
        <HelpBox title="كيف تعمل صفحة الطلبات؟">
          اكتب وصف ما تبحث عنه، وسيتواصل معك البائعون بعروضهم عبر الشات.
        </HelpBox>

        <FormLabel text="الغرض" required />
        <ChipRow options={["sale", "rent"]} value={purpose} onChange={setPurpose} labels={{ sale: "أريد الشراء", rent: "أريد الإيجار" }} />
        <FormError text="من فضلك اختر الغرض" show={errors.has("purpose")} />

        {/* ↔ الأزرار المعتمدة + «أخرى» (حقل نصى إجبارى يُخزَّن كنوع العقار) — components/publish/PropertyTypeField.tsx */}
        <PropertyTypeField value={type} onChange={setType} showError={errors.has("type")} />

        {/* ↔ المحافظة ← الحي (قائمتان منسدلتان من الدليل المعتمد) ← المنطقة (نص حر اختياري) */}
        <LocationFields
          value={{ province, district: location, subArea }}
          onChange={(v) => { setProvince(v.province); setLocation(v.district); setSubArea(v.subArea); }}
          errors={{ province: errors.has("province"), district: errors.has("location") }}
        />

        <FormLabel text="الوصف" required />
        <FormInput value={description} onChangeText={setDescription} placeholder="اكتب تفاصيل ما تبحث عنه ..." multiline numberOfLines={4} style={{ minHeight: 90, textAlignVertical: "top" }} error={errors.has("description")} />
        <FormError text="من فضلك أدخل الوصف" show={errors.has("description")} />

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <FormLabel text="السعر حتى (ج.م)" optional />
            <FormInput value={price} onChangeText={setPrice} placeholder="4000000" keyboardType="number-pad" />
          </View>
          <View style={{ flex: 1 }}>
            <FormLabel text="المساحة (م²)" optional />
            <FormInput value={area} onChangeText={setArea} placeholder="150" keyboardType="number-pad" />
          </View>
        </View>

        <FormLabel text="اسمك" required />
        <FormInput value={name} onChangeText={setName} placeholder="مثال: محمود علي" error={errors.has("name")} />
        <FormError text="من فضلك أدخل اسمك" show={errors.has("name")} />
      </ScrollView>

      {/* ↔ الشريط السفلي (نشر/مسودة) لازم يقف *فوق* شريط تنقّل النظام (أزرار أو
          إيماءات أندرويد، ومؤشر الهوم فى آيفون). قبل كده كان paddingBottom
          ثابت (26) فبيتغطّى على أي جهاز التطبيق بيترسم فيه خلف شريط النظام.
          الحل: حافة الأمان السفلية الفعلية (insets.bottom، من
          react-native-safe-area-context — بتشتغل على أندرويد/آيفون/APK،
          وعلى الويب قيمتها 0 فبيفضل الحد الأدنى 26 زي الأول). */}
      <View style={[styles.submitBar, { paddingBottom: Math.max(26, insets.bottom + 14) }]}>
        {!isEdit && (
          <Pressable style={[styles.draftBtn, (savingDraft || submitting) && styles.submitBtnDisabled]} onPress={handleSaveDraft} disabled={savingDraft || submitting}>
            {savingDraft ? <ActivityIndicator color="#4338CA" size="small" /> : <Text style={styles.draftBtnText}>{t("حفظ كمسودة")}</Text>}
          </Pressable>
        )}
        <Pressable style={[styles.submitBtn, { flex: 1 }, (submitting || savingDraft) && styles.submitBtnDisabled]} onPress={submit} disabled={submitting || savingDraft}>
          {submitting ? (
            <ActivityIndicator color="white" size="small" />
          ) : (
            <Text style={styles.submitBtnText}>{isEdit ? t("حفظ التعديلات") : t("نشر الطلب")}</Text>
          )}
        </Pressable>
      </View>
      </>
      )}
    </KeyboardAvoid>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: themeColors.background },
    header: { paddingTop: 50, paddingBottom: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: themeColors.border },
    closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: themeColors.surface, alignItems: "center", justifyContent: "center" },
    headerTitle: { fontSize: 14, fontWeight: "900", color: themeColors.text },
    row2: { flexDirection: "row", gap: 12 },
    submitBar: { flexDirection: "row", gap: 10, padding: 14, paddingBottom: 26, borderTopWidth: 1, borderTopColor: themeColors.border, backgroundColor: themeColors.background },
    submitBtn: { backgroundColor: "#4338CA", borderRadius: 14, paddingVertical: 15, alignItems: "center" },
    submitBtnText: { color: "white", fontWeight: "900", fontSize: 14 },
    submitBtnDisabled: { backgroundColor: "#A5B4FC" },
    draftBtn: { flex: 1, borderWidth: 1.5, borderColor: "#4338CA", borderRadius: 14, paddingVertical: 15, alignItems: "center" },
    draftBtnText: { color: "#4338CA", fontWeight: "900", fontSize: 13 },
    authRequiredBox: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
    authRequiredTitle: { fontSize: 18, fontWeight: "900", color: themeColors.text, textAlign: "center", marginBottom: 8 },
    authRequiredSubtitle: { fontSize: 14, color: themeColors.textSubtle, textAlign: "center", marginBottom: 24 },
    authRequiredBtn: { backgroundColor: "#22A652", borderRadius: 14, paddingVertical: 14, paddingHorizontal: 28 },
    authRequiredBtnText: { color: "white", fontSize: 14, fontWeight: "900" },
  });
}