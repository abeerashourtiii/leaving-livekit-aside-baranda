import { useState } from "react";
import { useFeatureFlags } from "../lib/hooks/useFeatureFlags";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, Alert } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import { describeUploadError } from "../lib/uploadErrors";

import { router, useLocalSearchParams, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useProfile } from "../lib/hooks/useProfile";
import { useMyProperties } from "../lib/hooks/useProperties";
import { useLogMedia } from "../lib/hooks/useMedia";
import {
  SponsoredAd, useCancelSponsoredAd, useConfirmSponsoredPayment, useCreateSponsoredAd, useMySponsoredAds, useSponsoredPrices,
} from "../lib/hooks/useSponsoredAds";
import {
  CTA_LABELS, CtaKind, CtaLabelKey, SPONSORED_DAYS, SPONSORED_DAY_LABELS, SPONSORED_TYPE_LABELS,
  SponsoredType, ctaChoices, normalizeAdUrl, sponsoredPriceKey,
} from "../lib/sponsoredAds";
import { cardThumbnailUrl, uploadToCloudinary } from "../lib/cloudinary";
import { BUNNY_ENABLED, BUNNY_STRICT, BunnyUnavailableError, VideoTooLongError, uploadVideoToBunny, verifyBunnyVideo } from "../lib/bunnyStream";
import { videoTooLong } from "../lib/mediaLimits";
import { CLOUDINARY_FALLBACK, uploadImage } from "../lib/mediaUpload";
import { normalizeWhatsappPhone } from "../lib/whatsapp";
import { SponsoredSearchCard } from "../components/sponsored/SponsoredSearchCard";
import { PaymentSection } from "../components/payments/PaymentSection";
import { showToast } from "../components/shared/Toast";
import { KeyboardAvoid } from "../components/shared/KeyboardAvoid";
import { createCompanyStyles } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";
import { BuildingIcon, Capsule, CardTitle, CheckCircle, ChevronIcon, DocIcon, EMERALD, ImageIcon, LabeledField, LinkIcon, NoteBox, PhoneIcon, SaveBadge, Segmented, StepBar, UploadIcon, VideoIcon, WhatsappIcon, useAdUi } from "../components/ads/AdFlowUi";

// ↔ v62: تصميم أبيض هادئ (شريط خطوات، مفاتيح تبديل، كبسولات بأيقونات، صناديق تنبيه، زر زمردى). المنطق/الأسعار/رفع الفيديو على Bunny/التحقق من المدة بلا تغيير.
// ↔ «إعلان ممول» (v59): ١) نوع المحتوى والمدة (فيديو حتى 3 دقائق / بوست صورة — التسعير بالنوع) ← ٢) المحتوى (فيديو: من إعلاناتى المنشورة أو رفع جديد؛ صورة: رفع + وصف)
//   ← ٣) وجهة زر الإجراء (رابط / واتساب / اتصال) ← معاينة ← فاتورة ← مراجعة الأدمن ← تفعيل. يظهر فى الرئيسية (البحث) لكل مصر بلا فلترة.
//   ‎?orderId=…‎ = فاتورة طلب قائم.
const ACCENT = "#D97706";
const STATUS: Record<string, string> = {
  pending_payment: "بانتظار السداد", submitted: "قيد مراجعة الإدارة", active: "مفعّل", rejected: "مرفوض", cancelled: "ملغى", expired: "منتهٍ",
};
const ERRORS: Record<string, string> = {
  not_authenticated: "سجّل الدخول بحسابك أولًا", property_unavailable: "أحد الإعلانات غير متاح للترقية (غير منشور أو مغلق)",
  bad_media: "تعذر استخدام الملف، ارفع صورة أو فيديو آخر", bad_caption: "اكتب وصف الإعلان (حتى 500 حرف)",
  bad_whatsapp: "رقم الواتساب غير صحيح", bad_phone: "رقم الهاتف غير صحيح",
  video_required: "هذا الإعلان لا يحتوي على فيديو على Bunny", video_unverified: "تعذّر التحقق من مدة الفيديو، حاول بعد قليل",
  video_too_long: "الحد الأقصى لمدة الفيديو ٣ دقائق.", bad_link: "الرابط غير صحيح — مثال: https://example.com",
  sponsored_disabled: "الإعلانات الممولة غير متاحة مؤقتاً",
  too_many_open_orders: "لديك طلبات غير مسدّدة كثيرة، أكمل أو ألغِ بعضها أولًا", order_closed: "هذا الطلب مغلق بالفعل",
  bad_sender_name: "اكتب اسم الراسل ثلاثيًا", bad_contact_phone: "اكتب رقمًا صحيحًا للتواصل", bad_method: "اختر طريقة السداد",
};

export default function SponsoredAdScreen() {
  const hide = useHideOnScroll();
  const { orderId: raw } = useLocalSearchParams<{ orderId?: string }>();
  const orderId = Array.isArray(raw) ? raw[0] : raw;
  const flags = useFeatureFlags();
  const sponsoredOn = flags.data?.sponsored_ads_enabled === true;
  const { t, language } = useLanguage();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { profile } = useProfile();
  const { prices } = useSponsoredPrices();
  const { data: orders = [], isLoading } = useMySponsoredAds(isGuest ? undefined : user?.id);
  const { data: myAds = [] } = useMyProperties(isGuest ? undefined : user?.id);
  const create = useCreateSponsoredAd();
  const confirm = useConfirmSponsoredPayment();
  const cancel = useCancelSponsoredAd();
  const logMedia = useLogMedia();

  const [type, setType] = useState<SponsoredType>("video");
  const [days, setDays] = useState<number>(1);
  const [source, setSource] = useState<"listing" | "custom">("listing");
  const [propertyId, setPropertyId] = useState<string | null>(null);
  const [media, setMedia] = useState<{ type: "image" | "video"; url: string; thumb: string | null; localUri?: string; localThumb?: string | null } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [checking, setChecking] = useState(false);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [kind, setKind] = useState<CtaKind>("whatsapp");
  const [phone, setPhone] = useState("");
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState<CtaLabelKey>("contact");

  const ui = useAdUi();
  const fmt = (n: number) => n.toLocaleString(locale);
  // ↔ v62: شارات التوفير تُحسب من أسعار الخادم (مقارنة بسعر «يوم واحد» × عدد الأيام لنفس النوع) — لا أرقام ثابتة.
  const savingFor = (d: number) => {
    const unit = prices[sponsoredPriceKey(type, 1)] ?? 0;
    const p = prices[sponsoredPriceKey(type, d)] ?? 0;
    return unit > 0 && p > 0 ? Math.max(0, Math.floor((1 - p / (unit * d)) * 100)) : 0;
  };
  const bestSaving = Math.max(0, ...SPONSORED_DAYS.map((d) => savingFor(d)));
  const price = prices[sponsoredPriceKey(type, days)] ?? 0;
  // من إعلاناتى المنشورة: فيديو فقط وعلى Bunny (مدة موثّقة ≤ 3 دقائق على الخادم)؛ بوست الصورة يُرفع مخصّصًا.
  const eligible = myAds.filter((a) => a.moderationStatus === "approved" && a.isActive !== false && !a.closedType && !!a.bunnyVideoId);
  const listing = eligible.find((a) => a.id === propertyId);
  const order = orders.find((o) => o.id === orderId);
  const canPay = order?.status === "pending_payment" || order?.status === "submitted" || order?.status === "rejected";
  const err = (e: unknown) => showToast(t(ERRORS[e instanceof Error ? e.message : ""] ?? "تعذر تنفيذ الطلب، حاول مرة أخرى"));

  const kinds: CtaKind[] = source === "listing" ? ["whatsapp", "phone", "url", "property"] : ["whatsapp", "phone", "url"];
  const chooseKind = (k: CtaKind) => { setKind(k); setLabel(ctaChoices(k)[0]); };
  const chooseSource = (s: "listing" | "custom") => { setSource(s); if (s === "custom" && kind === "property") chooseKind("whatsapp"); };
  const chooseType = (ty: SponsoredType) => {
    setType(ty);
    if (media && media.type !== ty) setMedia(null);
    if (ty === "image") chooseSource("custom"); // بوست الصورة يُرفع مخصّصًا دائمًا
  };

  async function pickMedia() {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [type === "video" ? "videos" : "images"], quality: 0.8 }); // ↔ v68: 0.8 يضغط الصورة كـ JPEG (يحوّل HEIC ويُنزل الحجم تحت حد 8MB)
    if (r.canceled) return;
    const asset = r.assets[0];
    const kindPicked: "image" | "video" = type; // نوع الإعلان المحجوز هو من يحدّد نوع الملف
    if (kindPicked === "video" && videoTooLong(asset.duration)) { showToast(t("الحد الأقصى لمدة الفيديو ٣ دقائق.")); return; }
    setUploading(true);
    setUploadPct(0);
    try {
      // ↔ v65: غلاف محلى من جهاز المعلن للمعاينة الفورية (قبل انتهاء ترميز Bunny الذى يستغرق 3–5 دقائق).
      const local: { localUri: string; localThumb: string | null } = { localUri: asset.uri, localThumb: null };
      if (kindPicked === "video") {
        try { local.localThumb = (await VideoThumbnails.getThumbnailAsync(asset.uri, { time: 800 })).uri; } catch { /* المعاينة تعرض الفيديو المحلى نفسه */ }
      } else {
        local.localThumb = asset.uri;
      }
      let videoDone = false;
      if (kindPicked === "video" && BUNNY_ENABLED) {
        // ↔ الفيديو الجديد على Bunny Stream (ترميز + HLS/MP4 + صورة مصغّرة تلقائيًا). الرجوع لـ Cloudinary طارئ فقط
        //   (EXPO_PUBLIC_CLOUDINARY_FALLBACK=1) وعند تعذّر *إنشاء* الفيديو على Bunny (غير مهيّأ/اتصال) — لا عند فشل الرفع نفسه ولا الحد اليومى.
        try {
          const v = await uploadVideoToBunny(asset.uri, setUploadPct, { durationMs: asset.duration });
          setMedia({ type: kindPicked, url: v.mp4Url, thumb: v.thumbnailUrl, ...local });
          videoDone = true;
        } catch (err) {
          if (!(err instanceof BunnyUnavailableError) || BUNNY_STRICT || !CLOUDINARY_FALLBACK) throw err;
          console.warn("Bunny video upload unavailable; falling back to Cloudinary:", err);
        }
      }
      if (videoDone) {
        // تم على Bunny
      } else if (kindPicked === "video") {
        const up = await uploadToCloudinary(asset.uri, "video"); // Bunny Stream مُعطَّل صراحةً (EXPO_PUBLIC_BUNNY_STREAM=0) أو رجوع طارئ
        if (user?.id) logMedia.mutate({ ownerId: user.id, type: kindPicked, context: "other", result: up });
        setMedia({ type: kindPicked, url: up.url, thumb: up.thumbnailUrl, ...local });
      } else {
        const up = await uploadImage(asset.uri); // الصورة على Bunny Storage
        if (up.provider === "cloudinary" && user?.id) logMedia.mutate({ ownerId: user.id, type: kindPicked, context: "other", result: up });
        setMedia({ type: kindPicked, url: up.url, thumb: null, ...local });
      }
    } catch (e) {
      if (e instanceof VideoTooLongError) { showToast(t("الحد الأقصى لمدة الفيديو ٣ دقائق.")); return; }
      // ↔ v68: السبب الدقيق + الكود (HTTP/داخلى) بدل «حاول مرة أخرى» العامة.
      console.warn("sponsored media upload failed:", e);
      Alert.alert(t("تعذر رفع الملف"), describeUploadError(e, t));
    } finally {
      setUploading(false);
    }
  }

  // المعاينة قبل الإصدار (نفس بطاقة صفحة البحث).
  const listingMedia = listing?.media.find((m) => m.type === "video") ?? listing?.media.find((m) => m.type === "image");
  const listingThumb = listing ? cardThumbnailUrl(listing) : null;
  const previewUrl = source === "custom" ? media?.url : listingMedia?.url;
  const preview: SponsoredAd | null = previewUrl ? {
    id: "preview", placement: "search", days, source, propertyId: listing?.id ?? null,
    title: title.trim() || (source === "listing" ? listing?.title ?? "" : ""), caption: caption.trim(),
    mediaType: source === "custom" ? media!.type : listingMedia?.type === "video" ? "video" : "image",
    mediaUrl: previewUrl, thumbUrl: source === "custom" ? media!.thumb : listingThumb,
    ctaKind: kind, ctaUrl: null, ctaPhone: null, ctaLabel: label,
    advertiserName: profile?.fullName ?? "", advertiserAvatar: profile?.avatarUrl ?? null,
    ...(source === "custom" ? { localUri: media?.localUri ?? null, localThumb: media?.localThumb ?? null } : {}),
  } : null;

  async function submit() {
    if (create.isPending || checking) return;
    if (source === "listing" && !listing) return showToast(t("اضغط لاختيار الإعلان"));
    if (source === "custom" && !media) return showToast(t(type === "video" ? "ارفع الفيديو أولًا" : "ارفع صورة البوست أولًا"));
    if (source === "custom" && !caption.trim()) return showToast(t("اكتب وصف الإعلان (حتى 500 حرف)"));
    const wa = normalizeWhatsappPhone(phone);
    const link = normalizeAdUrl(url);
    if ((kind === "whatsapp" || kind === "phone") && (!wa.ok || !wa.digits)) return showToast(t(kind === "phone" ? "رقم الهاتف غير صحيح" : "رقم الواتساب غير صحيح"));
    if (kind === "url" && !link) return showToast(t("الرابط غير صحيح — مثال: https://example.com"));
    if (source === "listing" && listing?.bunnyVideoId) {
      // ↔ مدة فيديو الإعلان المنشور تُوثَّق على الخادم (≤ 3 دقائق) قبل الحجز.
      setChecking(true);
      const v = await verifyBunnyVideo(listing.bunnyVideoId, false);
      setChecking(false);
      if (v.known && !v.ok) return showToast(t("الحد الأقصى لمدة الفيديو ٣ دقائق."));
    }
    create.mutate({
      content_type: type, days, source, title: title.trim(), caption: caption.trim(), cta_kind: kind, cta_label: label,
      ...(source === "listing" ? { property_id: listing!.id } : { media_type: media!.type, media_url: media!.url, thumb_url: media!.thumb ?? undefined }),
      ...((kind === "whatsapp" || kind === "phone") && wa.ok ? { cta_phone: wa.digits } : {}),
      ...(kind === "url" ? { cta_url: link! } : {}),
    }, { onSuccess: (r) => router.replace({ pathname: "/sponsored-ad", params: { orderId: r.id } } as Href), onError: err });
  }

  const input = { borderWidth: 1, borderColor: ui.fieldBorder, backgroundColor: colors.surface, color: colors.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, textAlign: "left" } as const;
  const row = { flexDirection: "row", gap: 8, flexWrap: "wrap" } as const;

  return (
    <KeyboardAvoid style={{ flex: 1 }}>
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <HideOnScrollHeader hide={hide}><CompanyScreenHeader title={t("إعلان ممول")} color={colors.text} styles={styles} fallback="/ad-packages" /></HideOnScrollHeader>
        <ScrollView contentContainerStyle={[[styles.content, { paddingBottom: insets.bottom + 60, alignSelf: "center", width: "100%", maxWidth: 760 }], hide.contentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
          {isGuest ? (
            <View style={styles.card}>
              <Text style={styles.paragraph}>{t("سجّل الدخول بحسابك أولًا.")}</Text>
              <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login" as Href)}><Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text></Pressable>
            </View>
          ) : !orderId && !sponsoredOn ? (
            // ↔ v75: الإنشاء موقوف من لوحة الأدمن (يشمل الروابط المباشرة). الطلبات السابقة تبقى قابلة للعرض.
            flags.isLoading ? <ActivityIndicator color={ACCENT} style={{ marginTop: 40 }} /> : (
              <>
                <View style={[styles.card, styles.warnCard]}><Text style={styles.paragraph}>{t("الإعلانات الممولة غير متاحة مؤقتاً")}</Text></View>
                {orders.length > 0 && (
                  <View style={styles.card}>
                    <Text style={styles.sectionTitle}>{t("طلباتي السابقة")}</Text>
                    {orders.map((o) => (
                      <Pressable key={o.id} onPress={() => router.push({ pathname: "/sponsored-ad", params: { orderId: o.id } } as Href)} style={{ paddingVertical: 6 }}>
                        <Text style={styles.paragraph} numberOfLines={1}>{o.title || t("إعلان ممول")} — {fmt(o.priceEgp)} {t("جنيه")} — {t(STATUS[o.status])}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </>
            )
          ) : orderId ? (
            !order ? (isLoading ? <ActivityIndicator color={ACCENT} style={{ marginTop: 40 }} /> : <View style={styles.card}><Text style={styles.paragraph}>{t("لم يتم العثور على الطلب.")}</Text></View>) : (
              <>
                <SponsoredSearchCard ad={order} preview />
                <View style={styles.card}>
                  <Text style={styles.paragraph}>{t(SPONSORED_TYPE_LABELS[order.mediaType])} — {t(SPONSORED_DAY_LABELS[order.days])}</Text>
                  <Text style={styles.sectionTitle}>{t("المبلغ")}: {fmt(order.priceEgp)} {t("جنيه")}</Text>
                  <Text style={styles.paragraph}>{t("حالة الطلب")}: {t(STATUS[order.status])}</Text>
                  {!!order.endsAt && order.status === "active" && <Text style={styles.small}>{t("مفعّل حتى")} {new Date(order.endsAt).toLocaleString(locale)}</Text>}
                  {(order.status === "active" || order.status === "expired") && <Text style={styles.small}>{t("المشاهدات")}: {fmt(order.impressions)} — {t("النقرات")}: {fmt(order.clicks)}</Text>}
                  {order.status === "rejected" && !!order.adminNote && <Text style={styles.paragraph}>{order.adminNote}</Text>}
                </View>
                {canPay && (
                  <PaymentSection
                    key={`${order.id}:${order.status}`}
                    submitting={confirm.isPending}
                    onSubmit={(v) => confirm.mutate({ id: order.id, ...v }, { onSuccess: () => showToast(t("تم إرسال تأكيد السداد وقيد المراجعة")), onError: err })}
                    initialPhone={profile?.phoneE164}
                    submitted={order.status === "submitted" ? { method: order.paymentMethod, senderName: order.paymentSenderName, contactPhone: order.paymentContactPhone } : null}
                    footnote={t("بعد الإرسال تراجع الإدارة التحويل والمحتوى ثم تفعّل الإعلان. تبدأ المدة من لحظة التفعيل.")}
                  />
                )}
                {order.status === "pending_payment" && (
                  <Pressable style={styles.linkBtn} disabled={cancel.isPending}
                    onPress={() => cancel.mutate(order.id, { onSuccess: () => router.replace("/sponsored-ad" as Href), onError: err })}>
                    <Text style={styles.dangerLink}>{t("إلغاء الطلب")}</Text>
                  </Pressable>
                )}
              </>
            )
          ) : (
            <>
              <StepBar step={1} total={3} text={t("الخطوة 1 من 3")} />
              {/* ١) نوع الإعلان والمدة (v62): مفتاح تبديل فيديو/بوست صورة + 3 بطاقات مدد للنوع المختار فقط + شارات توفير محسوبة من أسعار الخادم */}
              <View style={ui.cardBox}>
                <CardTitle text={t("١) نوع الإعلان والمدة")} />
                <Segmented value={type} onChange={chooseType} options={[
                  { key: "video", label: t(SPONSORED_TYPE_LABELS.video), icon: VideoIcon },
                  { key: "image", label: t(SPONSORED_TYPE_LABELS.image), icon: ImageIcon },
                ]} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {SPONSORED_DAYS.map((d) => {
                    const on = days === d;
                    const sv = savingFor(d);
                    return (
                      <Pressable key={d} onPress={() => setDays(d)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                        style={{ flex: 1, minWidth: 0, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? ui.emerald : ui.fieldBorder, backgroundColor: on ? ui.tint : colors.surface, paddingVertical: 10, paddingHorizontal: 4, alignItems: "center", gap: 5, minHeight: 104 }}>
                        {on ? <CheckCircle color={ui.emerald} size={20} /> : <View style={{ height: 20 }} />}
                        <Text style={{ color: colors.text, fontSize: 12.5, fontWeight: "900", textAlign: "center" }}>{t(SPONSORED_DAY_LABELS[d])}</Text>
                        <Text style={{ color: ui.emerald, fontSize: 13.5, fontWeight: "900" }}>{fmt(prices[sponsoredPriceKey(type, d)])} {t("جنيه")}</Text>
                        {sv > 0 && <SaveBadge best={sv === bestSaving} text={sv === bestSaving ? t("الأكثر توفيراً") : `${t("وفر")} ${fmt(sv)}%`} />}
                      </Pressable>
                    );
                  })}
                </View>
                <NoteBox>{t("يظهر الإعلان الممول في الصفحة الرئيسية لكل المستخدمين في جميع محافظات ومناطق مصر، ويُكرَّر بالتناوب بين الإعلانات النشطة.")}</NoteBox>
              </View>

              {/* ٢) محتوى الإعلان */}
              <View style={ui.cardBox}>
                <CardTitle text={t("٢) محتوى الإعلان")} />
                {type === "video" && (
                  <Segmented value={source} onChange={chooseSource} options={[
                    { key: "listing", label: t("من إعلاناتي المنشورة"), icon: DocIcon },
                    { key: "custom", label: t("رفع فيديو جديد"), icon: UploadIcon },
                  ]} />
                )}
                {type === "video" && source === "listing" ? (
                  eligible.length === 0 ? <NoteBox tone="warn">{t("لا توجد لديك إعلانات فيديو منشورة ومعتمدة قابلة للترقية حاليًا.")}</NoteBox> : eligible.map((a) => {
                    const thumb = cardThumbnailUrl(a);
                    const on = a.id === propertyId;
                    return (
                      <Pressable key={a.id} onPress={() => setPropertyId(a.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                        style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: on ? 2 : 1, borderRadius: 12, padding: 6, borderColor: on ? ui.emerald : ui.fieldBorder, backgroundColor: on ? ui.tint : "transparent" }}>
                        <View style={{ width: 52, height: 52, borderRadius: 8, overflow: "hidden", backgroundColor: colors.surface }}>
                          {thumb ? <Image source={{ uri: thumb }} style={{ width: 52, height: 52 }} contentFit="cover" /> : null}
                        </View>
                        <Text style={{ flex: 1, color: colors.text, fontWeight: "800", fontSize: 13, textAlign: "left" }} numberOfLines={2}>{a.title}</Text>
                        {on && <CheckCircle color={ui.emerald} size={20} />}
                      </Pressable>
                    );
                  })
                ) : (
                  <Pressable onPress={pickMedia} disabled={uploading} accessibilityRole="button"
                    style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1.5, borderColor: ui.emerald, borderRadius: 12, paddingVertical: 13, backgroundColor: colors.surface }}>
                    {uploading ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator color={ui.emerald} />{uploadPct > 0 && uploadPct < 1 && <Text style={{ color: ui.emerald, fontWeight: "900" }}>{Math.round(uploadPct * 100)}%</Text>}</View> : (
                      <>
                        <UploadIcon color={ui.emerald} size={19} />
                        <Text style={{ color: ui.emerald, fontSize: 14, fontWeight: "900" }}>{media ? t("تغيير الملف") : t(type === "video" ? "رفع فيديو (حتى 3 دقائق)" : "رفع صورة البوست")}</Text>
                      </>
                    )}
                  </Pressable>
                )}
                <LabeledField label={t("عنوان الإعلان")}>
                  <TextInput style={input} value={title} onChangeText={setTitle} maxLength={80} placeholder={t("عنوان قصير (اختياري)")} placeholderTextColor={colors.textSubtle} />
                </LabeledField>
                <LabeledField label={t("وصف الإعلان")}>
                  <TextInput style={[input, { minHeight: 80, textAlignVertical: "top" }]} value={caption} onChangeText={setCaption} maxLength={500} multiline
                    placeholder={source === "custom" ? t("وصف الإعلان") : t("وصف الإعلان (اختياري)")} placeholderTextColor={colors.textSubtle} />
                </LabeledField>
              </View>

              {/* ٣) زر الإجراء: كبسولات بأيقونات + حقل بتسمية واضحة */}
              <View style={ui.cardBox}>
                <CardTitle text={t("٣) زر الإجراء")} />
                <View style={row}>
                  {kinds.map((k) => (
                    <Capsule key={k} on={kind === k} onPress={() => chooseKind(k)}
                      icon={k === "whatsapp" ? WhatsappIcon : k === "phone" ? PhoneIcon : k === "url" ? LinkIcon : BuildingIcon}
                      label={k === "whatsapp" ? t("واتساب") : k === "phone" ? t("اتصال هاتفي") : k === "url" ? t("رابط موقع خارجي") : t("تفاصيل العقار")} />
                  ))}
                </View>
                {(kind === "whatsapp" || kind === "phone") && (
                  <LabeledField label={t("رقم التواصل")}>
                    <TextInput style={input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={20} placeholder="010xxxxxxxx" placeholderTextColor={colors.textSubtle} />
                  </LabeledField>
                )}
                {kind === "url" && (
                  <LabeledField label={t("رابط الموقع")}>
                    <TextInput style={input} value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://example.com" placeholderTextColor={colors.textSubtle} />
                  </LabeledField>
                )}
                <View style={row}>{ctaChoices(kind).map((c) => <Capsule key={c} on={label === c} onPress={() => setLabel(c)} label={t(CTA_LABELS[c])} />)}</View>
              </View>

              {preview && (
                <>
                  <Text style={styles.sectionTitle}>{t("معاينة")}</Text>
                  <SponsoredSearchCard ad={preview} preview />
                </>
              )}

              <Pressable style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 12, paddingVertical: 15, paddingHorizontal: 14, backgroundColor: EMERALD, opacity: (create.isPending || uploading || checking) ? 0.5 : 1 }}
                onPress={submit} disabled={create.isPending || uploading || checking} accessibilityRole="button">
                {create.isPending || checking ? <ActivityIndicator color="white" /> : (
                  <>
                    <Text style={{ color: "white", fontSize: 15, fontWeight: "900", flexShrink: 1, textAlign: "center" }}>{t("إصدار الفاتورة والمتابعة للسداد")} — {fmt(price)} {t("جنيه")}</Text>
                    <ChevronIcon color="white" ltr={language !== "ar"} />
                  </>
                )}
              </Pressable>

              {orders.length > 0 && (
                <View style={ui.cardBox}>
                  <Text style={styles.sectionTitle}>{t("طلباتي السابقة")}</Text>
                  {orders.map((o) => (
                    <Pressable key={o.id} onPress={() => router.push({ pathname: "/sponsored-ad", params: { orderId: o.id } } as Href)} style={{ paddingVertical: 6 }}>
                      <Text style={styles.paragraph} numberOfLines={1}>{o.title || t("إعلان ممول")} — {fmt(o.priceEgp)} {t("جنيه")} — {t(STATUS[o.status])}</Text>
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
