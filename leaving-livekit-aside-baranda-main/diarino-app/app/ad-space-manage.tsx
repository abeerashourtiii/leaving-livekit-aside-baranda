import { useMemo, useState } from "react";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { KeyboardAvoid } from "../components/shared/KeyboardAvoid";
import { View, Text, Pressable, ScrollView, StyleSheet, ActivityIndicator, TextInput } from "react-native";
import { router, type Href } from "expo-router";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors, ThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { AdSpaceOrder, AdSpaceEditRequest, useMyAdSpaceEdits, useMyAdSpaceOrders, useRequestAdSpaceEdit } from "../lib/hooks/useAdSpaceOrders";
import { useAdImagePicker } from "../lib/hooks/useAdImagePicker";
import { AdDestinationFields, EMPTY_DESTINATION, AdDestination, destinationFromOrder, resolveDestination } from "../components/menu/AdDestinationFields";
import { AD_BANNER_ASPECT, AD_BANNER_SPEC_TEXT } from "../lib/adBannerSpec";
import { AD_SLOT_BESIDE_ACCOUNT, AD_SLOT_TOP, AD_BANNER2_SPEC_TEXT, adSlotAspect, type AdSlot } from "../lib/adSlots";
import {
  AD_SPACE_PHASE_LABELS, AdSpacePhase, adSpaceCanEdit, adSpaceCanRenew, adSpaceDaysRemaining, adSpacePhase, sortAdSpaceOrders,
} from "../lib/adSpaceManage";
import { ImageCropModal } from "../components/admin/ImageCropModal";
import { showToast } from "../components/shared/Toast";
import { AdImage } from "../components/shared/AdImage";
import { CalendarIcon, EMERALD, PencilIcon, PlusIcon, TagIcon, TimerIcon } from "../components/ads/AdFlowUi";

// ↔ v62: تصميم أبيض هادئ (حذف كلمة «الأولى» من كل النصوص، نقطة خضراء بجانب «الإعلانات الحالية»، شارات الحالة الفاتحة، فاصل رفيع + أيقونات السعر/التاريخ، شارة «متبقي»، زر التعديل بإطار زمردى وقلم). المنطق كما هو.
// ↔ «إدارة المساحة الإعلانية» لصاحب الإعلان — للمساحتين: الأولى (العلوية فى القائمة والبحث) والثانية (بجانب «إدارة الحساب» فى القائمة).
//   لكل حجز بطاقة: معاينة البانر + المساحة + الحالة (نشط حاليًا / قيد مراجعة الإدارة / مجدول / منتهٍ…) + تاريخ البداية والنهاية + عدّاد الأيام المتبقية.
//   «تعديل الإعلان»: الصورة/العنوان/الرابط — غير المفعّل يُعدَّل مباشرة، والمفعّل/المجدول يُرسل طلب تعديل للمراجعة ويستمر الحالى ظاهرًا (لا فقد لأيام المدة).
//   «تجديد / استئناف»: يفتح الحجز بصورة الإعلان المنتهى لاختيار مدة وتاريخ بدء جديدين. وزر «احجز إعلان فى المساحة الإعلانية» يفتح شاشة الحجز (/ad-space) بالتقويم.
const PHASE_COLORS: Record<AdSpacePhase, string> = {
  active: "#1B7F4C", scheduled: "#2563EB", in_review: "#D97706", awaiting_payment: "#7C3AED", ended: "#6B7280", rejected: "#DC2626", cancelled: "#6B7280",
};

function fmtDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  try { return new Date(iso).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric", timeZone: "Africa/Cairo" }); } catch { return "—"; }
}

// «متبقي ٣ أيام»: صيغة الجمع العربية/الإنجليزية للعدّاد.
function daysWord(n: number, t: (k: string) => string): string {
  if (n === 1) return t("يوم");
  if (n === 2) return t("يومان");
  return n >= 3 && n <= 10 ? t("أيام") : t("يومًا");
}

export default function AdSpaceManageScreen() {
  const hide = useHideOnScroll();
  const { t, language } = useLanguage();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: orders = [], isLoading } = useMyAdSpaceOrders(user?.id);
  const { data: edits = [] } = useMyAdSpaceEdits(user?.id);
  const requestEdit = useRequestAdSpaceEdit();
  const picker = useAdImagePicker();

  const [editing, setEditing] = useState<AdSpaceOrder | null>(null);
  const [title, setTitle] = useState("");
  const [dest, setDest] = useState<AdDestination>(EMPTY_DESTINATION); // وجهة التحويل: واتساب (يولّد التطبيق رابط wa.me) أو رابط خارجى + عبارة الزر
  const now = Date.now();
  const fmtN = (n: number) => n.toLocaleString(locale);

  const bySlot = useMemo(() => {
    const sorted = sortAdSpaceOrders(orders, now);
    const pick = (s: AdSlot) => sorted.filter((o) => o.slot === s);
    return { [AD_SLOT_TOP]: pick(AD_SLOT_TOP), [AD_SLOT_BESIDE_ACCOUNT]: pick(AD_SLOT_BESIDE_ACCOUNT) } as Record<AdSlot, AdSpaceOrder[]>;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders]);

  const pendingEditFor = (orderId: string): AdSpaceEditRequest | undefined => edits.find((e) => e.orderId === orderId && e.status === "pending");
  const lastRejectedEditFor = (orderId: string): AdSpaceEditRequest | undefined => {
    const latest = edits.find((e) => e.orderId === orderId);
    return latest && latest.status === "rejected" ? latest : undefined;
  };

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/account" as Href);
  }
  function book(slot: AdSlot) { router.push({ pathname: "/ad-space", params: { slot } } as Href); }
  function openInvoice(o: AdSpaceOrder) { router.push({ pathname: "/ad-space", params: { orderId: o.id } } as Href); }
  function renew(o: AdSpaceOrder) { router.push({ pathname: "/ad-space", params: { slot: AD_SLOT_TOP, renewFrom: o.id } } as Href); }

  function startEdit(o: AdSpaceOrder) {
    picker.setImageUrl(""); picker.setImageInfo("");
    setTitle(o.title); setDest(destinationFromOrder(o));
    setEditing(o);
  }

  function submitEdit() {
    if (!editing || requestEdit.isPending) return;
    const newTitle = title.trim();
    if (newTitle.length > 120) { showToast(t("العنوان أطول من 120 حرفًا")); return; }
    const d = resolveDestination(dest);
    if (d.error === "bad_whatsapp") { showToast(t("رقم الواتساب غير صحيح — اكتب رقمك مثل 010xxxxxxxx أو مع كود الدولة، أو اتركه فارغًا")); return; }
    if (d.error === "bad_link") { showToast(t("الرابط غير صحيح — مثال: https://example.com")); return; }
    const payload: { orderId: string; imageUrl?: string; title?: string; whatsappPhone?: string; linkUrl?: string; ctaLabel?: "contact" | "signup"; contactKind?: "whatsapp" | "call" } = { orderId: editing.id };
    if (picker.imageUrl) payload.imageUrl = picker.imageUrl;
    if (newTitle && newTitle !== editing.title) payload.title = newTitle;
    if (d.whatsapp !== (editing.whatsappPhone ?? "")) payload.whatsappPhone = d.whatsapp; // '' = إزالة الرقم (لا تحويل عند الضغط)
    if (d.link !== (editing.linkUrl ?? "")) payload.linkUrl = d.link; // '' = إزالة الرابط
    if (d.cta && d.cta !== editing.ctaLabel) payload.ctaLabel = d.cta;
    // ↔ v63: تغيير نوع الاتصال (واتساب ↔ اتصال هاتفى) — يُرسل فقط عند التغيير الفعلى مع وجود رقم.
    if (d.whatsapp && d.contactKind !== editing.contactKind) payload.contactKind = d.contactKind;
    if (!d.whatsapp && editing.contactKind === "call" && payload.whatsappPhone !== undefined) payload.contactKind = "whatsapp";
    if (!payload.imageUrl && payload.title === undefined && payload.whatsappPhone === undefined && payload.linkUrl === undefined && payload.ctaLabel === undefined && payload.contactKind === undefined) { showToast(t("لم تُغيّر شيئًا")); return; }
    requestEdit.mutate(payload, {
      onSuccess: (r) => {
        showToast(r.pending ? t("أُرسل طلب التعديل للمراجعة — يستمر عرض إعلانك الحالي حتى الموافقة") : t("تم حفظ التعديل"));
        setEditing(null);
      },
      onError: (err) => {
        const code = err instanceof Error ? err.message : "";
        if (code === "bad_whatsapp") showToast(t("رقم الواتساب غير صحيح"));
        else if (code === "bad_link") showToast(t("الرابط يجب أن يبدأ بـ https://"));
        else if (code === "bad_contact_kind") showToast(t("تعذر تحديد نوع التواصل"));
        else if (code === "bad_cta") showToast(t("تعذر تحديد نص زر الإجراء"));
        else if (code === "bad_title") showToast(t("العنوان أطول من 120 حرفًا"));
        else if (code === "bad_image") showToast(t("تعذر استخدام الصورة، اختر صورة أخرى"));
        else if (code === "no_change") showToast(t("لم تُغيّر شيئًا"));
        else if (code === "order_closed") showToast(t("انتهى هذا الإعلان — استخدم «تجديد / استئناف»"));
        else showToast(t("تعذر حفظ التعديل، حاول مرة أخرى"));
      },
    });
  }

  function OrderCard({ o }: { o: AdSpaceOrder }) {
    const phase = adSpacePhase(o, now);
    const live = phase === "active" || phase === "scheduled";
    const remaining = adSpaceDaysRemaining(o, now);
    const aspect = adSlotAspect(o.slot, AD_BANNER_ASPECT);
    const pendingEdit = pendingEditFor(o.id);
    const rejectedEdit = lastRejectedEditFor(o.id);
    const endShown = o.endsAt ? new Date(Date.parse(o.endsAt) - 1000).toISOString() : null;
    const retired = o.slot === AD_SLOT_BESIDE_ACCOUNT; // ↔ المساحة الثانية أُلغيت: السجلات القديمة للاطلاع فقط (لا تعديل/تجديد/سداد)
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={[styles.thumbBox, { aspectRatio: aspect }]}>
            <AdImage url={o.imageUrl} transform="w_400,q_auto,f_auto" style={styles.thumb} contentFit="cover" />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.cardTitle} numberOfLines={2}>{o.title || t("إعلان")}</Text>
            <Text style={styles.small}>{o.slot === AD_SLOT_BESIDE_ACCOUNT ? t("المساحة الإعلانية الثانية") : t("المساحة الإعلانية")}</Text>
            <View style={[styles.badge, { backgroundColor: `${PHASE_COLORS[phase]}${colors.isDark ? "33" : "1A"}` }]}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: PHASE_COLORS[phase] }} />
              <Text style={[styles.badgeText, { color: colors.isDark ? "#E5E7EB" : PHASE_COLORS[phase] }]}>{t(AD_SPACE_PHASE_LABELS[phase])}</Text>
            </View>
          </View>
        </View>

        <View style={styles.divider} />
        <View style={styles.metaRow}>
          <TagIcon color={colors.textSubtle} size={20} />
          <Text style={styles.metaPrice}>{o.durationDays} {t("يومًا")} · {fmtN(o.priceEgp)} {t("جنيه")}</Text>
        </View>
        {live && (
          <View style={styles.metaRow}>
            <CalendarIcon color={colors.textSubtle} size={20} />
            <Text style={styles.small}>{t("من")} {fmtDate(o.startsAt, locale)} {t("إلى")} {fmtDate(endShown, locale)}</Text>
          </View>
        )}
        {live && (
          <View style={styles.counter}>
            <TimerIcon color={colors.textMuted} size={17} />
            <Text style={styles.counterLabel}>{phase === "scheduled" ? `${fmtN(remaining)} ${t("يوم مدة الإعلان")}` : `${t("متبقي")} ${fmtN(remaining)} ${daysWord(remaining, t)}`}</Text>
          </View>
        )}
        {(phase === "awaiting_payment" || phase === "in_review") && !!o.wantStart && (
          <Text style={styles.small}>{t("تاريخ البدء المطلوب")}: {fmtDate(`${o.wantStart}T12:00:00+02:00`, locale)}</Text>
        )}
        {phase === "ended" && <Text style={styles.small}>{t("انتهى فى")} {fmtDate(o.endsAt, locale)}</Text>}
        {phase === "rejected" && !!o.adminNote && <Text style={styles.warn}>{o.adminNote}</Text>}
        {!!pendingEdit && <Text style={styles.info}>⏳ {t("طلب تعديل قيد مراجعة الإدارة — يستمر عرض إعلانك الحالى حتى الموافقة")}</Text>}
        {!pendingEdit && !!rejectedEdit && <Text style={styles.warn}>{t("رُفض آخر طلب تعديل")}{rejectedEdit.adminNote ? `: ${rejectedEdit.adminNote}` : ""}</Text>}

        {retired && <Text style={styles.small}>{t("المساحة الإعلانية الثانية أُلغيت — سجل قديم للاطلاع فقط.")}</Text>}
        <View style={styles.actions}>
          {!retired && adSpaceCanEdit(phase) && (
            <Pressable style={[styles.btn, styles.btnOutline]} onPress={() => startEdit(o)} accessibilityRole="button">
              <PencilIcon color={EMERALD} size={17} /><Text style={styles.btnOutlineText}>{t("تعديل الإعلان")}</Text>
            </Pressable>
          )}
          {!retired && (phase === "awaiting_payment" || phase === "in_review") && (
            <Pressable style={[styles.btn, styles.btnOutline]} onPress={() => openInvoice(o)} accessibilityRole="button">
              <Text style={styles.btnOutlineText}>{phase === "awaiting_payment" ? t("متابعة السداد") : t("عرض الفاتورة")}</Text>
            </Pressable>
          )}
          {!retired && adSpaceCanRenew(phase) && (
            <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => renew(o)} accessibilityRole="button">
              <Text style={styles.btnPrimaryText}>🔄 {t("تجديد / استئناف")}</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  }

  function SlotSection({ slot }: { slot: AdSlot }) {
    const list = bySlot[slot];
    const current = list.filter((o) => adSpaceCanEdit(adSpacePhase(o, now)));
    const past = list.filter((o) => !adSpaceCanEdit(adSpacePhase(o, now)));
    const isSlot2 = slot === AD_SLOT_BESIDE_ACCOUNT; // سجلات قديمة فقط (المساحة الثانية أُلغيت)
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{isSlot2 ? t("المساحة الإعلانية الثانية (ملغاة — سجلات قديمة)") : t("المساحة الإعلانية (أعلى القائمة والبحث)")}</Text>
        {!isSlot2 && (
          <Pressable style={[styles.btn, styles.btnPrimary, { alignSelf: "stretch" }]} onPress={() => book(slot)} accessibilityRole="button">
            <PlusIcon color="white" size={18} /><Text style={styles.btnPrimaryText}>{t("احجز إعلان في المساحة الإعلانية")}</Text>
          </Pressable>
        )}
        {list.length === 0 && <Text style={styles.small}>{t("لا توجد حجوزات في هذه المساحة بعد.")}</Text>}
        {current.length > 0 && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: "#22A06B" }} />
            <Text style={[styles.groupTitle, { color: colors.text, fontSize: 15, marginTop: 0 }]}>{t("الإعلانات الحالية")}</Text>
          </View>
        )}
        {current.map((o) => <OrderCard key={o.id} o={o} />)}
        {past.length > 0 && <Text style={styles.groupTitle}>{t("الإعلانات السابقة")}</Text>}
        {past.map((o) => <OrderCard key={o.id} o={o} />)}
      </View>
    );
  }

  const editAspect = editing ? adSlotAspect(editing.slot, AD_BANNER_ASPECT) : AD_BANNER_ASPECT;
  const editSpec = editing?.slot === AD_SLOT_BESIDE_ACCOUNT ? AD_BANNER2_SPEC_TEXT : AD_BANNER_SPEC_TEXT;
  const editIsLive = !!editing && (adSpacePhase(editing, now) === "active" || adSpacePhase(editing, now) === "scheduled");

  return (
    <KeyboardAvoid style={{ flex: 1 }}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <ImageCropModal visible={!!picker.cropSource} uri={picker.cropSource} aspect={editAspect} specText={editSpec} onCancel={picker.cancelCrop} onConfirm={picker.onCropConfirmed} />
        <HideOnScrollHeader hide={hide}><View style={styles.header}>
          <Pressable style={styles.closeBtn} onPress={editing ? () => setEditing(null) : close} hitSlop={8} accessibilityRole="button">
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.text} strokeWidth={2}><Path d="M18 6L6 18M6 6l12 12" /></Svg>
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>{editing ? t("تعديل الإعلان") : t("إدارة المساحة الإعلانية")}</Text>
          <View style={{ width: 34 }} />
        </View></HideOnScrollHeader>

        <ScrollView contentContainerStyle={[[styles.content, { paddingBottom: insets.bottom + 40 }], hide.contentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
          {isGuest ? (
            <View style={styles.card}>
              <Text style={styles.paragraph}>{t("إدارة المساحة الإعلانية تتطلب حسابًا مسجّلًا. سجّل الدخول ثم أعد المحاولة.")}</Text>
              <Pressable style={[styles.btn, styles.btnPrimary]} onPress={() => router.replace("/login" as Href)}><Text style={styles.btnPrimaryText}>{t("تسجيل الدخول")}</Text></Pressable>
            </View>
          ) : editing ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{editing.slot === AD_SLOT_BESIDE_ACCOUNT ? t("المساحة الإعلانية الثانية") : t("المساحة الإعلانية")}</Text>
              <Text style={styles.small}>{t("مقاس الصورة المطلوب:")} {editSpec}</Text>
              <Pressable style={[styles.editPicker, { aspectRatio: editAspect }]} onPress={picker.pickImage} disabled={picker.uploading}>
                {picker.uploading ? <ActivityIndicator color="#22A652" /> : (
                  <AdImage url={picker.imageUrl || editing.imageUrl} transform="w_700,q_auto,f_auto" style={styles.thumb} contentFit="cover" />
                )}
              </Pressable>
              <Pressable style={[styles.btn, styles.btnOutline]} onPress={picker.pickImage} disabled={picker.uploading}><Text style={styles.btnOutlineText}>{t("تغيير الصورة")}</Text></Pressable>
              {!!picker.imageInfo && <Text style={styles.small}>{picker.imageInfo}</Text>}
              <Text style={styles.label}>{t("عنوان الإعلان")}</Text>
              <TextInput style={styles.input} value={title} onChangeText={setTitle} maxLength={120} placeholder={t("عنوان الإعلان")} placeholderTextColor={colors.textSubtle} />
              <Text style={styles.label}>{t("وجهة التحويل عند الضغط على الإعلان (اختياري)")}</Text>
              <AdDestinationFields value={dest} onChange={setDest} />
              <Text style={styles.info}>{editIsLive || adSpacePhase(editing, now) === "scheduled"
                ? t("تعديل الإعلان المفعّل أو المجدول يُرسل لمراجعة الإدارة، ويستمر عرض إعلانك الحالي بدون فقد أي يوم من مدته حتى الموافقة.")
                : t("إعلانك لم يُفعَّل بعد، فيُحفظ التعديل مباشرة قبل مراجعة الإدارة.")}</Text>
              <Pressable style={[styles.btn, styles.btnPrimary, requestEdit.isPending && { opacity: 0.6 }]} onPress={submitEdit} disabled={requestEdit.isPending}>
                {requestEdit.isPending ? <ActivityIndicator color="white" size="small" /> : <Text style={styles.btnPrimaryText}>{editIsLive ? t("إرسال التعديل للمراجعة") : t("حفظ التعديل")}</Text>}
              </Pressable>
              <Pressable style={styles.linkBtn} onPress={() => setEditing(null)}><Text style={styles.linkText}>{t("إلغاء")}</Text></Pressable>
            </View>
          ) : isLoading ? (
            <ActivityIndicator color="#22A652" style={{ marginTop: 40 }} />
          ) : (
            <>
              <SlotSection slot={AD_SLOT_TOP} />
              {bySlot[AD_SLOT_BESIDE_ACCOUNT].length > 0 && <SlotSection slot={AD_SLOT_BESIDE_ACCOUNT} />}
            </>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoid>
  );
}

function createStyles(c: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: c.background },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border },
    closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
    headerTitle: { flex: 1, textAlign: "center", fontSize: 16, fontWeight: "900", color: c.text },
    content: { padding: 16, gap: 16 },
    section: { gap: 10 },
    sectionTitle: { fontSize: 15.5, fontWeight: "900", color: c.text, textAlign: "left" },
    groupTitle: { fontSize: 13, fontWeight: "900", color: c.textSubtle, textAlign: "left", marginTop: 4 },
    card: { backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.isDark ? c.border : "#E3E8EE", padding: 14, gap: 10, shadowColor: "#000", shadowOpacity: c.isDark ? 0 : 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: c.isDark ? 0 : 1 },
    cardTop: { flexDirection: "row", gap: 10, alignItems: "center" },
    thumbBox: { width: 124, borderRadius: 12, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.isDark ? c.border : "#E3E8EE" },
    thumb: { width: "100%", height: "100%" },
    cardTitle: { fontSize: 14.5, fontWeight: "900", color: c.text, textAlign: "left" },
    small: { fontSize: 12.5, fontWeight: "600", color: c.textMuted, textAlign: "left", lineHeight: 18 },
    paragraph: { fontSize: 13.5, fontWeight: "600", color: c.textMuted, textAlign: "left", lineHeight: 20 },
    badge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5 },
    badgeText: { fontSize: 12, fontWeight: "900" },
    divider: { height: 1, backgroundColor: c.isDark ? c.border : "#E8ECF0", marginTop: 2 },
    metaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    metaPrice: { fontSize: 14, fontWeight: "900", color: c.text, textAlign: "left" },
    infoRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    counter: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: c.isDark ? c.surface : "#F1F3F5", borderRadius: 10, paddingHorizontal: 11, paddingVertical: 6 },
    counterNum: { fontSize: 18, fontWeight: "900", color: "#16A34A" },
    counterLabel: { fontSize: 12.5, fontWeight: "800", color: c.textMuted },
    info: { fontSize: 12.5, fontWeight: "700", color: "#1D4ED8", textAlign: "left", lineHeight: 18 },
    warn: { fontSize: 12.5, fontWeight: "700", color: "#B91C1C", textAlign: "left", lineHeight: 18 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
    btn: { borderRadius: 999, paddingVertical: 11, paddingHorizontal: 18, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", minHeight: 44 },
    btnPrimary: { backgroundColor: EMERALD, borderRadius: 14 },
    btnPrimaryText: { color: "#fff", fontSize: 13.5, fontWeight: "900", textAlign: "center" },
    btnOutline: { borderWidth: 1.5, borderColor: EMERALD, backgroundColor: c.card },
    btnOutlineText: { color: c.isDark ? "#5DC9A6" : EMERALD, fontSize: 13.5, fontWeight: "900", textAlign: "center" },
    editPicker: { width: "100%", borderRadius: 12, overflow: "hidden", backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
    label: { fontSize: 13, fontWeight: "900", color: c.text, textAlign: "left", marginTop: 4 },
    input: { borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, color: c.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, textAlign: "left" },
    linkBtn: { alignItems: "center", paddingVertical: 8 },
    linkText: { color: c.textMuted, fontSize: 13, fontWeight: "800" },
  });
}
