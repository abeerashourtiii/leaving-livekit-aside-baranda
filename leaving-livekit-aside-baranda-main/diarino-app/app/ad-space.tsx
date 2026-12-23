import { useEffect, useState } from "react";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { KeyboardAvoid } from "../components/shared/KeyboardAvoid";
import { View, Text, Pressable, ScrollView, StyleSheet, ActivityIndicator, Alert } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors, ThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useProfile } from "../lib/hooks/useProfile";
import { useLogMedia } from "../lib/hooks/useMedia";
import { usePromoSettings, PROMO_STATUS_LABELS } from "../lib/hooks/usePromotions";
import {
  AD_SPACE_DURATIONS, AdSpaceDuration, EXCLUSIVE_AD_WHATSAPP_URL, adSpacePrice,
  useCancelAdSpaceOrder, useConfirmAdSpacePayment, useCreateAdSpaceOrder, useMyAdSpaceOrders,
} from "../lib/hooks/useAdSpaceOrders";
import { cldCrop, cldOptimized, isVideoUrl, VIDEO_AS_IMAGE_MESSAGE, CloudinaryUploadError } from "../lib/cloudinary";
import { uploadImage } from "../lib/mediaUpload";
import { AD_BANNER_ASPECT, AD_BANNER_SPEC_TEXT, localizeAdSpecText } from "../lib/adBannerSpec";
import { AD_SLOT_BESIDE_ACCOUNT, AD_SLOT_TOP, AD_BANNER2_SPEC_TEXT, adSlotAspect } from "../lib/adSlots";
import { openExternalUrl } from "../lib/linking";
import { AdDestinationFields, EMPTY_DESTINATION, AdDestination, destinationFromOrder, resolveDestination } from "../components/menu/AdDestinationFields";
import { CalendarPicker } from "../components/shared/CalendarPicker";
import { addDaysYmd, cairoToday } from "../lib/adPackages";
import { ImageCropModal, CropRect } from "../components/admin/ImageCropModal";
import { PaymentSection } from "../components/payments/PaymentSection";
import { showToast } from "../components/shared/Toast";
import { AdImage } from "../components/shared/AdImage";
import { describeUploadError } from "../lib/uploadErrors";
import { ArrowIcon, CalendarClockIcon, CalendarIcon, CardIcon, CardTitle, CheckCircle, ImageIcon, SaveBadge, SparkleIcon, StepBar, WhatsappIcon, useAdUi } from "../components/ads/AdFlowUi";

// ↔ حجز «المساحة الإعلانية» (بدل التحويل لواتساب): بتتفتح من الضغط على صورة «ضع إعلانك هنا» فى صفحة القائمة.
//   ١) صورة الإعلان (بإطار قص بمقاس المساحة)  ٢) المدة: 7 أيام 1500 ج / 14 يومًا 2500 ج / 30 يومًا 4000 ج
//   ٣) إصدار الفاتورة ← السداد بفودافون كاش / اتصالات كاش / إنستاباي (PaymentSection) + اسم الراسل ثلاثيًا + رقم التواصل
//   ٤) مراجعة الأدمن للسداد والصورة ← التفعيل: يظهر الإعلان فى صفحة القائمة وفى صفحة البحث مع كل الفلاتر.
//   الإعلان الحصرى: التواصل عبر واتساب. الشاشة عادية (مش Modal) فتشتغل على أندرويد وآيفون والويب وAPK.
function formatDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
  } catch {
    return "";
  }
}

export default function AdSpaceScreen() {
  const hide = useHideOnScroll();
  const { orderId: rawId, slot: rawSlot, renewFrom: rawRenew } = useLocalSearchParams<{ orderId?: string; slot?: string; renewFrom?: string }>();
  const renewFrom = Array.isArray(rawRenew) ? rawRenew[0] : rawRenew;
  const orderId = Array.isArray(rawId) ? rawId[0] : rawId;
  // ↔ الخانة المطلوب حجزها: ?slot=menu_beside_account = «المساحة الإعلانية الثانية» (بجانب إدارة الحساب)، والافتراضى العلوية. طلب قائم يحمل خانته بنفسه.
  void rawSlot; // ↔ المساحة الثانية أُلغيت: أى ?slot=… قديم يُتجاهل ويُحجز فى المساحة الأولى
  const paramSlot = AD_SLOT_TOP;
  const { t, language } = useLanguage();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const { profile } = useProfile();
  const { settings } = usePromoSettings();
  const { data: orders, isLoading } = useMyAdSpaceOrders(user?.id);
  const create = useCreateAdSpaceOrder();
  const confirm = useConfirmAdSpacePayment();
  const cancel = useCancelAdSpaceOrder();
  const logMedia = useLogMedia();

  const [imageUrl, setImageUrl] = useState("");
  const [imageInfo, setImageInfo] = useState("");
  const [uploading, setUploading] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);
  // ↔ رقم واتساب المعلن (اختيارى): يولّد التطبيق منه رابط wa.me تلقائيًا ويفتحه الزائر بالضغط على صورة الإعلان (المساحتان).
  const [dest, setDest] = useState<AdDestination>(EMPTY_DESTINATION);
  const [days, setDays] = useState<AdSpaceDuration>(7);
  // ↔ تاريخ البدء: null = فور موافقة الإدارة، أو تاريخ يُختار من التقويم (حتى 120 يومًا قدّام). تبدأ المدة من البدء الفعلى.
  const todayYmd = cairoToday(Date.now());
  const [startDate, setStartDate] = useState<string | null>(null);
  const [scheduleOn, setScheduleOn] = useState(false);

  const isGuest = !user || !!user.is_anonymous;
  const order = orderId ? orders?.find((o) => o.id === orderId) : undefined;
  const slot = order ? order.slot : paramSlot;
  const isSlot2 = slot === AD_SLOT_BESIDE_ACCOUNT;
  const slotAspect = adSlotAspect(slot, AD_BANNER_ASPECT);
  const slotSpecText = localizeAdSpecText(isSlot2 ? AD_BANNER2_SPEC_TEXT : AD_BANNER_SPEC_TEXT, language === "en");
  const fmt = (n: number) => n.toLocaleString(locale);
  // ↔ v62: شارات التوفير تُحسب من أسعار الإعدادات نفسها (مقارنة بسعر 7 أيام مُوزَّعًا على عدد الأيام) — لا أرقام ثابتة.
  const ui = useAdUi();
  const price7 = adSpacePrice(settings, 7, slot);
  const savingFor = (d: number) => {
    const base = (price7 / 7) * d;
    return base > 0 ? Math.max(0, Math.floor((1 - adSpacePrice(settings, d as AdSpaceDuration, slot) / base) * 100)) : 0;
  };
  const bestSaving = Math.max(0, ...AD_SPACE_DURATIONS.map((d) => savingFor(d)));

  // ↔ تجديد/استئناف إعلان منتهى: يُفتح الحجز بصورة الإعلان القديم جاهزة لاختيار مدة وتاريخ بدء جديدين (يُنشأ طلب جديد بنفس منطق الفاتورة).
  useEffect(() => {
    if (!renewFrom || imageUrl || !orders) return;
    const src = orders.find((o) => o.id === renewFrom);
    if (src?.imageUrl) { setImageUrl(src.imageUrl); setImageInfo(t("صورة الإعلان السابق — يمكنك تغييرها")); }
    if (src && (src.whatsappPhone || src.linkUrl)) setDest(destinationFromOrder(src));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renewFrom, orders]);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/menu" as Href);
  }

  async function pickImage() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 0.9 }); // ↔ v68: JPEG مضغوط (HEIC/الأحجام الكبيرة تتجاوز 8MB بدونه)
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.type === "video" || asset.mimeType?.startsWith("video/") || isVideoUrl(asset.uri)) {
      Alert.alert(t("اختر صورة"), VIDEO_AS_IMAGE_MESSAGE);
      return;
    }
    setCropSource(asset.uri);
  }

  // بعد ✅ فى نافذة القص: نرفع الأصل على Cloudinary ونخزّن رابطًا فيه تحويل القص (نفس مسار صورة الأدمن بالظبط).
  async function onCropConfirmed(rect: CropRect, natural: { width: number; height: number }) {
    const uri = cropSource;
    setCropSource(null);
    if (!uri) return;
    setUploading(true);
    try {
      const up = await uploadImage(uri);
      if (user?.id) logMedia.mutate({ ownerId: user.id, type: "image", context: "other", result: up });
      let sw = up.width ?? natural.width;
      let sh = up.height ?? natural.height;
      const viewAspect = natural.width / natural.height;
      if (Math.abs(sw / sh - viewAspect) > 0.05 && Math.abs(sh / sw - viewAspect) < 0.05) [sw, sh] = [sh, sw];
      const cropped = cldCrop(up.url, rect, sw, sh);
      let finalUrl = cropped.url;
      if (cropped.url !== up.url) {
        let loads = true;
        try { loads = await Image.prefetch(cldOptimized(cropped.url, "w_700,q_auto,f_auto")); } catch { loads = true; }
        if (!loads) finalUrl = up.url; // لو تحويل القص مرفوض نحتفظ بالأصل (يُعرض مضبوطًا من المركز)
      }
      setImageUrl(finalUrl);
      setImageInfo(`${cropped.width} × ${cropped.height} px`);
    } catch (e) {
      console.warn("ad-space image upload failed:", e);
      Alert.alert(t("تعذر رفع الصورة"), describeUploadError(e, t));
    } finally {
      setUploading(false);
    }
  }

  function issueInvoice() {
    if (create.isPending) return;
    if (!imageUrl) { showToast(t("اختر صورة الإعلان أولًا")); return; }
    const d = resolveDestination(dest);
    if (d.error === "bad_whatsapp") { showToast(t("رقم الواتساب غير صحيح — اكتب رقمك مثل 010xxxxxxxx أو مع كود الدولة، أو اتركه فارغًا")); return; }
    if (d.error === "bad_link") { showToast(t("الرابط غير صحيح — مثال: https://example.com")); return; }
    create.mutate(
      { imageUrl, durationDays: days, slot, startDate: scheduleOn ? startDate : null, whatsappPhone: d.whatsapp || undefined, linkUrl: d.link || undefined, ctaLabel: d.cta, contactKind: d.contactKind === "call" ? "call" : undefined },
      {
        onSuccess: (row) => {
          showToast(t("تم إصدار الفاتورة"));
          setImageUrl(""); setImageInfo(""); setDest(EMPTY_DESTINATION);
          if (row?.id) router.replace({ pathname: "/ad-space", params: { orderId: row.id } } as Href);
        },
        onError: (err) => {
          const code = err instanceof Error ? err.message : "";
          if (code === "bad_whatsapp") showToast(t("رقم الواتساب غير صحيح"));
          else if (code === "bad_link") showToast(t("الرابط غير صحيح — مثال: https://example.com"));
          else if (code === "bad_slot") showToast(t("تعذر تحديد المساحة الإعلانية، حاول مرة أخرى"));
          else if (code === "too_many_open_orders") showToast(t("لديك طلبات غير مسدّدة كثيرة، أكمل أو ألغِ بعضها أولًا"));
          else if (code === "not_authenticated") showToast(t("سجّل الدخول بحسابك أولًا"));
          else showToast(t("تعذر إصدار الفاتورة، حاول مرة أخرى"));
        },
      }
    );
  }

  function onSubmitPayment(v: { method: string; senderName: string; contactPhone: string }) {
    if (!order) return;
    confirm.mutate(
      { id: order.id, method: v.method, senderName: v.senderName, contactPhone: v.contactPhone },
      {
        onSuccess: () => showToast(t("تم إرسال تأكيد السداد وقيد المراجعة")),
        onError: (err) => {
          const code = err instanceof Error ? err.message : "";
          if (code === "order_closed") showToast(t("هذا الطلب مغلق بالفعل"));
          else if (code === "bad_sender_name") showToast(t("اكتب اسم الراسل ثلاثيًا"));
          else if (code === "bad_contact_phone") showToast(t("اكتب رقمًا صحيحًا للتواصل"));
          else if (code === "bad_method") showToast(t("اختر طريقة السداد"));
          else showToast(t("تعذر إرسال تأكيد السداد، حاول مرة أخرى"));
        },
      }
    );
  }

  function onCancelOrder() {
    if (!order) return;
    cancel.mutate(order.id, {
      onSuccess: () => { showToast(t("تم إلغاء الطلب")); router.replace({ pathname: "/ad-space", params: { slot } } as Href); },
      onError: () => showToast(t("تعذر إلغاء الطلب")),
    });
  }

  const canPay = order?.status === "pending_payment" || order?.status === "submitted" || order?.status === "rejected";

  return (
    <KeyboardAvoid style={{ flex: 1 }}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <ImageCropModal
          visible={!!cropSource}
          uri={cropSource}
          aspect={slotAspect}
          specText={slotSpecText}
          onCancel={() => setCropSource(null)}
          onConfirm={onCropConfirmed}
        />
        <HideOnScrollHeader hide={hide}><View style={styles.header}>
          <Pressable style={styles.closeBtn} onPress={close} hitSlop={8} accessibilityRole="button">
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={themeColors.text} strokeWidth={2}>
              <Path d="M18 6L6 18M6 6l12 12" />
            </Svg>
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>{orderId ? (isSlot2 ? t("فاتورة المساحة الإعلانية الثانية") : t("فاتورة المساحة الإعلانية")) : (isSlot2 ? t("احجز المساحة الإعلانية الثانية") : t("احجز مساحة إعلانية"))}</Text>
          <View style={{ width: 34 }} />
        </View></HideOnScrollHeader>

        <ScrollView contentContainerStyle={[[styles.content, { paddingBottom: insets.bottom + 40 }], hide.contentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
          {isGuest ? (
            <View style={styles.card}>
              <Text style={styles.paragraph}>{t("حجز المساحة الإعلانية يتطلب حسابًا مسجّلًا. سجّل الدخول ثم أعد المحاولة.")}</Text>
              <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login" as Href)}>
                <Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text>
              </Pressable>
            </View>
          ) : orderId ? (
            isLoading && !order ? (
              <ActivityIndicator color="#22A652" style={{ marginTop: 40 }} />
            ) : !order ? (
              <View style={styles.card}><Text style={styles.paragraph}>{t("لم يتم العثور على الطلب.")}</Text></View>
            ) : (
              <>
                <View style={styles.card}>
                  <View style={[styles.previewBox, { aspectRatio: slotAspect }]}>
                    <AdImage url={order.imageUrl} transform="w_700,q_auto,f_auto" style={styles.preview} contentFit="cover" />
                  </View>
                  <Row styles={styles} k={t("المدة")} v={`${order.durationDays} ${t("يومًا")}`} />
                  <Row styles={styles} k={t("المبلغ المطلوب")} v={`${fmt(order.priceEgp)} ${t("جنيه")}`} strong />
                  <Row styles={styles} k={t("حالة الطلب")} v={t(PROMO_STATUS_LABELS[order.status])} />
                  {!!order.whatsappPhone && <Row styles={styles} k={order.contactKind === "call" ? t("رقم الاتصال بالإعلان") : t("رقم واتساب الإعلان")} v={`+${order.whatsappPhone}`} />}
                  {!order.whatsappPhone && !!order.linkUrl && <Row styles={styles} k={t("رابط الإعلان")} v={order.linkUrl} />}
                  {!!order.ctaLabel && <Row styles={styles} k={t("زر الإجراء")} v={t(order.ctaLabel === "signup" ? "سجّل الآن" : "تواصل معنا")} />}
                  {!!order.wantStart && <Row styles={styles} k={t("تاريخ البدء المطلوب")} v={formatDate(`${order.wantStart}T12:00:00+02:00`, locale)} />}
                  {order.status === "active" && !!order.endsAt && <Row styles={styles} k={t("مفعّل حتى")} v={formatDate(order.endsAt, locale)} />}
                </View>

                {order.status === "active" && (
                  <View style={[styles.card, styles.okCard]}>
                    <Text style={styles.okTitle}>✅ {t("تم تفعيل إعلانك")}</Text>
                    <Text style={styles.paragraph}>{isSlot2 ? t("يظهر الآن في المساحة الإعلانية الثانية بصفحة القائمة (بجانب إدارة الحساب) حتى انتهاء المدة.") : t("يظهر الآن في المساحة الإعلانية بصفحة القائمة وفي صفحة البحث حتى انتهاء المدة.")}</Text>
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
                  <View style={styles.card}>
                    <Text style={styles.paragraph}>{order.status === "expired" ? t("انتهت مدة هذا الإعلان.") : t("تم إلغاء هذا الطلب.")}</Text>
                  </View>
                )}

                {canPay && (
                  <PaymentSection
                    key={`${order.id}:${order.status}`}
                    submitting={confirm.isPending}
                    onSubmit={onSubmitPayment}
                    initialPhone={profile?.phoneE164}
                    submitted={order.status === "submitted" ? { method: order.paymentMethod, senderName: order.paymentSenderName, contactPhone: order.paymentContactPhone } : null}
                    footnote={t("بعد الإرسال يراجع التطبيق التحويل والصورة ثم يفعّل إعلانك. تُحفظ هذه البيانات لمراجعة السداد فقط (سياسة الخصوصية).")}
                  />
                )}
                {order.status === "pending_payment" && (
                  <Pressable style={styles.linkBtn} onPress={onCancelOrder} disabled={cancel.isPending}>
                    <Text style={styles.dangerLink}>{t("إلغاء الطلب")}</Text>
                  </Pressable>
                )}
              </>
            )
          ) : (
            <>
              <StepBar step={1} total={3} text={t("الخطوة 1 من 3 — إعداد مساحتك الإعلانية")} />
              {/* ١) صورة إعلانك + وجهة التحويل (v62: شريط مقاس رمادى، مربع اختيار بحدود متقطعة، كبسولات بأيقونات) */}
              <View style={ui.cardBox}>
                <CardTitle text={t("١) صورة إعلانك")} icon={<ImageIcon color={ui.emerald} size={20} />} />
                <View style={{ alignSelf: "flex-start", backgroundColor: themeColors.isDark ? themeColors.surface : "#EFF2F1", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
                  <Text style={{ color: themeColors.textMuted, fontSize: 11.5, fontWeight: "700", textAlign: "left" }}>{t("مقاس الصورة المطلوب:")} {slotSpecText.replace(/\s*[≈~][^)]*\)/, ")").replace(/\.$/, "")}</Text>
                </View>
                <Pressable style={[styles.imagePicker, (imageUrl || uploading) ? { aspectRatio: slotAspect } : { aspectRatio: undefined, minHeight: 92, paddingVertical: 16 }]} onPress={pickImage} disabled={uploading} accessibilityRole="button">
                  {uploading ? (
                    <ActivityIndicator color={ui.emerald} />
                  ) : imageUrl ? (
                    <AdImage url={imageUrl} transform="w_700,q_auto,f_auto" style={styles.preview} contentFit="cover" />
                  ) : (
                    <View style={{ alignItems: "center", gap: 4 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <ImageIcon color={ui.emerald} size={22} />
                        <Text style={styles.imagePickerText}>{t("اضغط لاختيار صورة الإعلان")}</Text>
                      </View>
                      <Text style={styles.small}>{t("ستُضبط داخل إطار بنفس النسبة قبل الرفع.")}</Text>
                    </View>
                  )}
                </Pressable>
                {!!imageInfo && <Text style={styles.small}>{imageInfo}</Text>}
                <Text style={[styles.sectionTitle, { marginTop: 4 }]}>{t("وجهة التحويل عند الضغط على الإعلان (اختياري)")}</Text>
                <AdDestinationFields value={dest} onChange={setDest} />
              </View>

              {/* ٢) مدة الإعلان وتاريخ البدء */}
              <View style={ui.cardBox}>
                <CardTitle text={t("٢) مدة الإعلان وتاريخ البدء")} icon={<CalendarClockIcon color={ui.emerald} size={20} />} />
                <View style={styles.durationsRow}>
                  {AD_SPACE_DURATIONS.map((d) => {
                    const on = days === d;
                    const sv = savingFor(d);
                    return (
                      <Pressable key={d} style={[styles.durationBtn, on && styles.durationBtnOn]} onPress={() => setDays(d)} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          {on && <CheckCircle color={ui.emerald} size={19} />}
                          <Text style={[styles.durationDays, on && styles.durationDaysOn]}>{d} {t("يومًا")}</Text>
                        </View>
                        <Text style={[styles.durationPrice, on && { color: ui.emerald }]}>{fmt(adSpacePrice(settings, d, slot))} {t("جنيه")}</Text>
                        {sv > 0 && <SaveBadge best={sv === bestSaving} text={sv === bestSaving ? t("الأكثر توفيراً") : `${t("وفر")} ${fmt(sv)}%`} />}
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={[styles.sectionTitle, { marginTop: 4 }]}>{t("تاريخ بدء الإعلان")}</Text>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  <Pressable style={[styles.startBtn, !scheduleOn && styles.startBtnOn]} onPress={() => { setScheduleOn(false); setStartDate(null); }} accessibilityRole="radio" accessibilityState={{ selected: !scheduleOn }}>
                    {!scheduleOn && <CheckCircle color={ui.emerald} size={19} />}
                    <Text style={[styles.startBtnText, !scheduleOn && { color: ui.emerald }]}>{t("فور موافقة الإدارة")}</Text>
                  </Pressable>
                  <Pressable style={[styles.startBtn, scheduleOn && styles.startBtnOn]} onPress={() => { setScheduleOn(true); setStartDate((d) => d ?? addDaysYmd(todayYmd, 1)); }} accessibilityRole="radio" accessibilityState={{ selected: scheduleOn }}>
                    <CalendarIcon color={scheduleOn ? ui.emerald : themeColors.textMuted} size={18} />
                    <Text style={[styles.startBtnText, scheduleOn && { color: ui.emerald }]}>{t("تاريخ محدد (من التقويم)")}</Text>
                  </Pressable>
                </View>
                {scheduleOn && (
                  <CalendarPicker value={startDate} min={todayYmd} max={addDaysYmd(todayYmd, 120)} onChange={(v) => setStartDate(v ?? startDate)} locale={locale} rtl={language === "ar"} accent={ui.emerald} />
                )}
                {scheduleOn && !!startDate && <Text style={styles.small}>{t("يبدأ عرض إعلانك يوم")} {formatDate(`${startDate}T12:00:00+02:00`, locale)} {t("بعد موافقة الإدارة، وتُحسب المدة من هذا اليوم.")}</Text>}
                <Text style={styles.small}>{scheduleOn ? t("لو تأخرت الموافقة عن التاريخ المختار يبدأ الإعلان فور التفعيل.") : t("تبدأ المدة من لحظة تفعيل الإدارة بعد مراجعة السداد.")}</Text>
              </View>

              {/* ٣) السداد */}
              <View style={ui.cardBox}>
                <CardTitle text={t("٣) السداد")} icon={<CardIcon color={ui.emerald} size={20} />} />
                <Text style={[styles.small, { fontSize: 12.5, lineHeight: 20 }]}>{t("بعد الضغط على «إصدار الفاتورة» تختار طريقة السداد (فودافون كاش أو اتصالات كاش أو إنستاباي) وتكتب اسم الراسل ثلاثيًا ورقم التواصل، ثم يراجع التطبيق السداد ويفعّل إعلانك.")}</Text>
                <Pressable style={[styles.primaryBtn, (!imageUrl || create.isPending) && styles.btnDisabled]} onPress={issueInvoice} disabled={create.isPending} accessibilityRole="button">
                  {create.isPending ? <ActivityIndicator color="white" size="small" /> : (
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
                      <ArrowIcon color="white" ltr={language !== "ar"} />
                      <Text style={styles.primaryBtnText}>{t("إصدار الفاتورة")} — {fmt(adSpacePrice(settings, days, slot))} {t("جنيه")}</Text>
                    </View>
                  )}
                </Pressable>
              </View>

              {/* إعلان حصرى: زر أبيض بإطار ناعم وأيقونة واتساب (بدل الأخضر المصمت) */}
              <View style={ui.cardBox}>
                <CardTitle text={t("إعلان حصري في المساحة الإعلانية؟")} icon={<SparkleIcon color={ui.emerald} size={20} />} />
                <Text style={styles.small}>{t("للإعلان الحصري تواصل معنا عبر واتساب.")}</Text>
                <Pressable style={styles.whatsBtn} onPress={() => openExternalUrl(EXCLUSIVE_AD_WHATSAPP_URL)} accessibilityRole="button">
                  <WhatsappIcon color={ui.emerald} size={19} />
                  <Text style={styles.whatsBtnText}>{t("تواصل عبر واتساب")}</Text>
                </Pressable>
              </View>

              {(orders?.length ?? 0) > 0 && (
                <View style={ui.cardBox}>
                  <Text style={styles.sectionTitle}>{t("طلباتي السابقة")}</Text>
                  {orders!.map((o) => (
                    <Pressable key={o.id} style={styles.orderRow} onPress={() => router.push({ pathname: "/ad-space", params: { orderId: o.id } } as Href)} accessibilityRole="button">
                      <Text style={styles.orderText} numberOfLines={2}>
                        {o.slot === AD_SLOT_BESIDE_ACCOUNT ? `${t("المساحة الثانية")} · ` : ""}{o.durationDays} {t("يومًا")} · {fmt(o.priceEgp)} {t("جنيه")} — <Text style={{ color: o.status === "active" ? ui.emerald : themeColors.textSubtle, fontWeight: "900" }}>{t(PROMO_STATUS_LABELS[o.status])}</Text>
                      </Text>
                      <Text style={styles.link}>{t("عرض")}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          )}

          <Pressable style={styles.linkBtn} onPress={() => router.push("/policy/sales" as Href)}>
            <Text style={styles.link}>{t("سياسة البيع والرسوم")}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </KeyboardAvoid>
  );
}

function Row({ styles, k, v, strong }: { styles: ReturnType<typeof createStyles>; k: string; v: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowKey}>{k}</Text>
      {/* ↔ إصلاح «سطر الحالة بيتقصّ نصفه» (الجملة بتلتف لسطرين والارتفاع بيفضل سطر واحد): القيمة جوّه View بياخد عرض
          باقى الصف (flex:1) فالنص بيتقاس بعرض معروف ويلتف صح؛ alignItems:"flex-end" بيحافظ على مكان القيمة (آخر الصف) فى العربى والإنجليزى. */}
      <View style={styles.rowValWrap}>
        <Text style={[styles.rowVal, strong && styles.rowValStrong]}>{v}</Text>
      </View>
    </View>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: themeColors.background },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: themeColors.border },
    closeBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: themeColors.surface },
    headerTitle: { flex: 1, textAlign: "center", fontSize: 15, fontWeight: "800", color: themeColors.text },
    content: { padding: 16, gap: 14 },
    card: { backgroundColor: themeColors.card, borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: themeColors.isDark ? themeColors.border : "#E3E8EE" },
    okCard: { borderColor: "#22A652" },
    badCard: { borderColor: "#DC2626" },
    sectionTitle: { fontSize: 14.5, fontWeight: "900", color: themeColors.text },
    paragraph: { fontSize: 13.5, lineHeight: 22, color: themeColors.text, fontWeight: "500" },
    small: { fontSize: 11.5, color: themeColors.textSubtle, lineHeight: 18 },
    imagePicker: { aspectRatio: AD_BANNER_ASPECT, borderRadius: 14, borderWidth: 1.5, borderStyle: "dashed", borderColor: themeColors.isDark ? themeColors.textSubtle : "#B8D3C8", backgroundColor: themeColors.isDark ? themeColors.surface : "#F4FAF7", alignItems: "center", justifyContent: "center", overflow: "hidden" },
    imagePickerText: { fontSize: 13, fontWeight: "800", color: themeColors.textMuted },
    previewBox: { aspectRatio: AD_BANNER_ASPECT, borderRadius: 14, overflow: "hidden", backgroundColor: themeColors.surface },
    preview: { width: "100%", height: "100%" },
    durationsRow: { flexDirection: "row", gap: 8 },
    durationBtn: { flex: 1, minWidth: 0, borderRadius: 12, borderWidth: 1, borderColor: themeColors.isDark ? themeColors.border : "#D9DEE5", paddingVertical: 12, paddingHorizontal: 4, alignItems: "center", gap: 5, backgroundColor: themeColors.surface },
    durationBtnOn: { borderWidth: 2, borderColor: "#1B6B58", backgroundColor: themeColors.isDark ? "rgba(93,201,166,0.14)" : "#EAF5F0" },
    durationDays: { fontSize: 13, fontWeight: "900", color: themeColors.textMuted },
    durationDaysOn: { color: themeColors.isDark ? "#E5E7EB" : "#111827" },
    startBtn: { flexGrow: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 999, borderWidth: 1, borderColor: themeColors.isDark ? themeColors.border : "#D9DEE5", paddingVertical: 12, paddingHorizontal: 14, backgroundColor: themeColors.surface },
    startBtnOn: { borderWidth: 1.5, borderColor: "#1B6B58", backgroundColor: themeColors.isDark ? "rgba(93,201,166,0.14)" : "#EAF5F0" },
    startBtnText: { fontSize: 13, fontWeight: "900", color: themeColors.text },
    durationPrice: { fontSize: 12.5, fontWeight: "700", color: themeColors.textSubtle },
    checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
    checkbox: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: themeColors.textSubtle, alignItems: "center", justifyContent: "center", backgroundColor: themeColors.surface, marginTop: 1 },
    checkboxOn: { backgroundColor: "#22A652", borderColor: "#22A652" },
    checkMark: { color: "white", fontSize: 14, fontWeight: "900", lineHeight: 16 },
    checkLabel: { flex: 1, fontSize: 12, lineHeight: 19, color: themeColors.text, fontWeight: "600" },
    primaryBtn: { borderRadius: 12, paddingVertical: 15, alignItems: "center", backgroundColor: "#1B6B58" },
    primaryBtnText: { color: "white", fontSize: 14, fontWeight: "900", textAlign: "center" },
    btnDisabled: { opacity: 0.5 },
    input: { borderWidth: 1, borderColor: themeColors.border, backgroundColor: themeColors.surface, color: themeColors.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, textAlign: "left" },
    whatsBtn: { flexDirection: "row", gap: 9, borderRadius: 12, borderWidth: 1, borderColor: themeColors.isDark ? themeColors.border : "#CFE0D8", paddingVertical: 12, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" },
    whatsBtnText: { color: themeColors.isDark ? "#5DC9A6" : "#1B6B58", fontSize: 14, fontWeight: "900" },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
    rowKey: { fontSize: 12.5, color: themeColors.textSubtle, fontWeight: "700" },
    rowValWrap: { flex: 1, alignItems: "flex-end" },
    rowVal: { fontSize: 12.5, color: themeColors.text, fontWeight: "800", textAlign: "right" },
    rowValStrong: { color: "#22A652", fontSize: 16 },
    okTitle: { fontSize: 14.5, fontWeight: "900", color: "#15803D" },
    badTitle: { fontSize: 14.5, fontWeight: "900", color: "#DC2626" },
    orderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 6 },
    orderText: { flex: 1, fontSize: 12.5, fontWeight: "700", color: themeColors.textMuted },
    linkBtn: { alignItems: "center", paddingVertical: 6 },
    link: { color: "#1B6B58", fontWeight: "800", textDecorationLine: "underline", fontSize: 13 },
    dangerLink: { color: "#DC2626", fontWeight: "800", textDecorationLine: "underline", fontSize: 13 },
  });
}
