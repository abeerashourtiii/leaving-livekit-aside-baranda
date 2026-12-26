import { ReelLimitModal } from "../../components/account/ReelLimitModal";
import { useHideOnScroll } from "../../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../../components/shared/HideOnScrollHeader";
import { isReelLimitError, useReelQuota } from "../../lib/hooks/useReelPlans";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoid } from "../../components/shared/KeyboardAvoid";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams, type Href } from "expo-router";
import {
  View, Text, ScrollView, Pressable, StyleSheet, Alert, ActivityIndicator, Platform,
} from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as VideoThumbnails from "expo-video-thumbnails";
import Svg, { Path } from "react-native-svg";
import { FormLabel, FormError, FormInput, ChipRow, MultiChipRow, HelpBox } from "../../components/publish/FormControls";
import { LocationFields } from "../../components/publish/LocationFields";
import { PropertyTypeField } from "../../components/publish/PropertyTypeField";
import { isKnownDistrict } from "../../data/locations";
import { SocialShareSection } from "../../components/publish/SocialShareSection";
import { PhoneInput, PhoneInputValue } from "../../components/shared/PhoneInput";
import { SocialPlatform } from "../../lib/hooks/useSocialShareLinks";
import { MAX_TITLE_WORDS, MediaItem, Purpose } from "../../lib/types";
import { usePropertyById, useCreateProperty, useUpdateProperty, useMyProperties } from "../../lib/hooks/useProperties";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useDealSettings } from "../../lib/hooks/useDeals";
import { supabase } from "../../lib/supabase";
import { uploadToCloudinary } from "../../lib/cloudinary";
import { uploadImage, CLOUDINARY_FALLBACK } from "../../lib/mediaUpload";
import { isBunnyImageUrl } from "../../lib/bunnyImage";
import { BUNNY_ENABLED, BUNNY_STRICT, BunnyUnavailableError, VideoTooLongError, uploadVideoToBunny } from "../../lib/bunnyStream";
import { videoTooLong } from "../../lib/mediaLimits";
import { bunnyHlsUrl, bunnyThumbnailUrl, bunnyVideoId, isBunnyUrl } from "../../lib/bunny";
import { useMusicLibrary, resolveMusicSource } from "../../lib/musicLibrary";
import { startMusicPreview, stopMusicPreview } from "../../lib/musicPlayer";
import { safeDelete, sweepAppCache } from "../../lib/mediaHygiene";
import { compressVideoForUpload, willCompressVideo, clearCompressedVideoCache, VideoMeta } from "../../lib/videoCompress";
import { acquireKeepAwake, releaseKeepAwake } from "../../lib/keepAwake";
import { UploadProgressModal, UploadPhase } from "../../components/publish/UploadProgressModal";
import { showToast } from "../../components/shared/Toast";
import { validateAndFormatPhone, splitE164 } from "../../lib/phone";
import { findCountry } from "../../lib/countries";
import { useLogMedia } from "../../lib/hooks/useMedia";
import { intFieldText, decimalFieldText, parseNonNegInt, parsePositive } from "../../lib/numberInput";
import { isLocalMedia, localMediaExists, persistLocalMedia, deleteDraftCopy } from "../../lib/draftMedia";
import { geocodeAddress, geocodeOnWeb, getLocationAccess, requestLocationAccess } from "../../lib/geocode";
import { confirmDialog } from "../../lib/dialog";
import { useDraftById, useDraftMutations } from "../../lib/hooks/useDrafts";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { signOut } from "../../lib/hooks/useAuth";

const FINISH_TYPES = ["بدون تشطيب", "نصف تشطيب", "تشطيب كامل", "لوكس", "سوبر لوكس", "الترا لوكس"];
const FEATURES = [
  "حديقة", "جراج", "أمن وحراسة", "مطبخ مجهز", "مصعد", "حمام سباحة", "تراس",
  "مفروش", "مكيف", "خط أرضي", "عداد كهرباء", "عداد مياه", "عداد غاز طبيعي",
];
// ↔ حدود الفيديو (قرار المنتج): 300 ثانية (٥ دقائق) كحد أقصى للمدة، و600MB كحد أقصى
// للحجم قبل الرفع (أندرويد/آيفون). ⚠ لازم يكون سقف فيديو خطة Cloudinary عندك
// (وسقف الطلب الواحد فى الـ upload API) >= الرقم ده، وإلا الرفع هيفشل من
// Cloudinary بعد وقت الرفع — لو حصل ده قلّل الثابت أو انقل الرفع لـ chunked
// upload (شوف docs/video-pipeline.md). أي فيديو بيعدّي عبر الـ Incoming
// transformation على الـ preset (720p H.264) فالحجم الفعلي بعد الرفع أصغر بكتير.
// ↔ مسارا الوسائط (يختار المستخدم واحد منهم): فيديو (+ غلاف اختياري/لقطة عشوائية) أو حتى MAX_PHOTOS صورة بتتعرض فى
// الريل تلقائيًا بشكل تتابعى (slideshow) مع صورة رئيسية هى واجهة كارت الريل وأول صورة فى العرض.
const MAX_PHOTOS = 15;
let locationPromptSkipped = false; // تخطّى المستخدم شرح إذن الموقع فى هذه الجلسة
// ↔ الحد الأقصى لمدة أى فيديو/ريل = 3 دقائق (lib/mediaLimits.ts) — موحّد مع الإعلان الممول.
const MAX_VIDEO_BYTES = 600 * 1024 * 1024;

export default function CreateListingScreen() {
  const hide = useHideOnScroll();
  const { user } = useCurrentUser();
  const { t } = useLanguage();
  const { editId, draftId, returnTo } = useLocalSearchParams<{ editId?: string; draftId?: string; returnTo?: string }>();
  // ↔ الإعلان المراد تعديله بييجى من «إعلاناتي» (useMyProperties) الأول — قبل كده كان
  // من قائمة عامة محدودة (300 إعلان) فإعلان قديم/غير معتمد ممكن ما يلاقيهوش
  // وشاشة التعديل تفتح فاضية.
  const { data: myAdsForEdit } = useMyProperties(editId ? user?.id : undefined);
  const editingFallback = usePropertyById(editId);
  const editingAd = (editId ? myAdsForEdit?.find((p) => p.id === editId) : undefined) ?? editingFallback;
  const { data: draft } = useDraftById(draftId);
  const { save: saveDraft, remove: removeDraft } = useDraftMutations();
  const createProperty = useCreateProperty();
  // ↔ الحد الأقصى للريلز (20 مجانًا أو حد الباقة): نتحقق قبل أى ضغط/رفع كى لا يُرفع ملف ثم يُرفض النشر، والخادم هو الحاكم النهائى (reel_limit_reached).
  const quotaQuery = useReelQuota(user?.id);
  const [limitOpen, setLimitOpen] = useState(false);
  const updateProperty = useUpdateProperty();
  const logMedia = useLogMedia();
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const insets = useSafeAreaInsets();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);

  // معرف المسودة الحالي (يتحدث إذا قمنا بحفظ مسودة جديدة أثناء التتواجد بالشاشة)
  const [currentDraftId, setCurrentDraftId] = useState<string | undefined>(draftId);

  const [purpose, setPurpose] = useState<Purpose | "">("");
  const [type, setType] = useState("");
  const [province, setProvince] = useState("");
  const [location, setLocation] = useState(""); // الحى (من القائمة المعتمدة)
  const [subArea, setSubArea] = useState(""); // المنطقة (نص حر اختيارى)
  const [price, setPrice] = useState("");
  const [area, setArea] = useState("");
  const [rooms, setRooms] = useState("");
  const [baths, setBaths] = useState("");
  const [reception, setReception] = useState("");
  const [floor, setFloor] = useState("");
  const [payment, setPayment] = useState<"cash" | "installment" | "">("");
  const [negotiable, setNegotiable] = useState<"yes" | "no" | "">("");
  const [features, setFeatures] = useState<Set<string>>(new Set());
  const [finishType, setFinishType] = useState("");
  const [finishTypeOpen, setFinishTypeOpen] = useState(false);
  const [status, setStatus] = useState<"ready" | "building" | "">("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [shortTitle, setShortTitle] = useState("");
  const [description, setDescription] = useState("");
  const [videoItem, setVideoItem] = useState<MediaItem | null>(null);
  const [videoDurationMs, setVideoDurationMs] = useState<number | null>(null);
  // بيانات الفيديو من الـ picker (أبعاد/مدة/حجم) — بنقرر منها هل نضغط الفيديو قبل الرفع (أندرويد).
  const [videoMeta, setVideoMeta] = useState<VideoMeta | null>(null);
  // حالة مؤشر الضغط/الرفع (null = مفيش عملية شغالة).
  const [uploadUi, setUploadUi] = useState<{ phase: UploadPhase; value: number; withCompression: boolean } | null>(null);
  const [coverItem, setCoverItem] = useState<MediaItem | null>(null);
  const [mediaMode, setMediaMode] = useState<"video" | "photos">("video");
  const [photoItems, setPhotoItems] = useState<MediaItem[]>([]);
  const [mainPhotoUrl, setMainPhotoUrl] = useState<string | null>(null);
  const [music, setMusic] = useState("");
  // ↔ مكتبة الموسيقى مخفية لحد ما المستخدم يضغط عليها، وكل مقطع له زر معاينة (▶) قبل الاختيار.
  const { tracks: musicTracks } = useMusicLibrary();
  const [musicOpen, setMusicOpen] = useState(false);
  const [previewingTitle, setPreviewingTitle] = useState<string | null>(null);
  const [phone, setPhone] = useState<PhoneInputValue>({ countryIso2: "", localNumber: "" });
  const [sharePlatforms, setSharePlatforms] = useState<Set<SocialPlatform>>(new Set());
  const [errors, setErrors] = useState<Set<string>>(new Set());
  // ↔ لا يوجد إقرار منفصل لملكية الحقوق هنا: الموافقة على الشروط والأحكام وسياسات الاستخدام (حقوق النشر / نشر الصور والفيديو) تغطيه.
  // وقت النشر بيتسجّل فى properties.rights_declared_at كأثر لهذه الموافقة (rightsDeclaredAt تحت).
  const { settings: dealSettings, known: dealFeeKnown } = useDealSettings();
  // ↔ إقرار ملكية الحقوق صار خانة صريحة (إلزامية عند أول نشر). التاريخ يُسجَّل مرة واحدة بوقت الخادم ولا يُمحى بالتعديل؛ لو
  //   الإعلان له إقرار سابق لا نعيد طلبه (alreadyDeclared).
  // ↔ رفع الوسائط مرة واحدة: لو فشل الإدراج بعد الرفع (أو حاول المستخدم النشر ثانية) نعيد استخدام الروابط المرفوعة بدل رفعها
  //   كلها من جديد (فيديو حتى 600MB). المفتاح = نوع + مسار الملف المحلى.
  const uploadCacheRef = useRef<Map<string, MediaItem>>(new Map());
  const coverCacheRef = useRef<Map<string, MediaItem | null>>(new Map());
  const scrollRef = useRef<ScrollView>(null);

  // وقف معاينة الموسيقى عند الخروج من الصفحة.
  useEffect(() => () => { void stopMusicPreview(); }, []);

  async function togglePreview(title: string) {
    if (previewingTitle === title) {
      await stopMusicPreview();
      setPreviewingTitle(null);
      return;
    }
    const source = resolveMusicSource(title, musicTracks);
    if (!source) return;
    setPreviewingTitle(title);
    const ok = await startMusicPreview(source, () => setPreviewingTitle((cur) => (cur === title ? null : cur)));
    if (!ok) {
      setPreviewingTitle((cur) => (cur === title ? null : cur));
      showToast(t("تعذر تشغيل المقطع الموسيقي."));
    }
  }

  function toggleMusicOpen() {
    if (musicOpen) {
      void stopMusicPreview();
      setPreviewingTitle(null);
    }
    setMusicOpen((o) => !o);
  }

  // تحميل بيانات الإعلان عند التعديل
  useEffect(() => {
    if (!editingAd) return;
    setPurpose(editingAd.purpose);
    setType(editingAd.type);
    setProvince(editingAd.province);
    setLocation(editingAd.location);
    setSubArea(editingAd.subArea ?? "");
    setPrice(editingAd.price > 0 ? String(editingAd.price) : ""); // السعر اختيارى: 0/NULL = فارغ
    setArea(String(editingAd.area));
    setRooms(String(editingAd.rooms));
    setBaths(String(editingAd.baths));
    setReception(String(editingAd.reception));
    setFeatures(new Set(editingAd.features));
    setFinishType(editingAd.finishType || "");
    setStatus(editingAd.status || "");
    setDeliveryDate(editingAd.deliveryDate || "");
    setFloor(editingAd.floor != null ? String(editingAd.floor) : "");
    setPayment(editingAd.payment || "");
    setNegotiable(editingAd.negotiable === undefined ? "" : editingAd.negotiable ? "yes" : "no");
    setShortTitle(editingAd.shortTitle || editingAd.title);
    setDescription(editingAd.description);
    const editVideo = editingAd.media.find((m) => m.type === "video") ?? null;
    const editImages = editingAd.media.filter((m) => m.type === "image");
    setVideoItem(editVideo);
    setCoverItem(editImages[0] ?? null);
    if (!editVideo && editImages.length > 0) {
      // ↔ إعلان بالصور: نرجّع مسار الصور بنفس الترتيب والصورة الرئيسية (الغلاف المحفوظ).
      setMediaMode("photos");
      setPhotoItems(editImages.slice(0, MAX_PHOTOS));
      setMainPhotoUrl(editingAd.coverImage && editImages.some((m) => m.url === editingAd.coverImage) ? editingAd.coverImage : editImages[0].url);
    }
    setMusic(editingAd.music || "");
    const split = editingAd.seller.phone ? splitE164(editingAd.seller.phone) : null;
    setPhone(split ? { countryIso2: split.countryIso2, localNumber: split.localNumber } : { countryIso2: "", localNumber: "" });
    setSharePlatforms(new Set((editingAd.sharePlatforms || []) as SocialPlatform[]));
  }, [editingAd?.id]);

  // تحميل بيانات المسودة
  useEffect(() => {
    if (!draft) return;
    const d = draft.data as Record<string, any>;
    if (d.purpose !== undefined) setPurpose(d.purpose);
    if (d.type !== undefined) setType(d.type);
    if (d.province !== undefined) setProvince(d.province);
    if (d.location !== undefined) setLocation(d.location);
    if (d.subArea !== undefined) setSubArea(d.subArea);
    if (d.price !== undefined) setPrice(decimalFieldText(String(d.price)));
    if (d.area !== undefined) setArea(decimalFieldText(String(d.area), 9));
    if (d.rooms !== undefined) setRooms(intFieldText(String(d.rooms), 2));
    if (d.baths !== undefined) setBaths(intFieldText(String(d.baths), 2));
    if (d.reception !== undefined) setReception(intFieldText(String(d.reception), 2));
    if (d.floor !== undefined) setFloor(intFieldText(String(d.floor), 3));
    if (d.payment !== undefined) setPayment(d.payment);
    if (d.negotiable !== undefined) setNegotiable(d.negotiable);
    if (d.features && Array.isArray(d.features)) setFeatures(new Set(d.features));
    if (d.finishType !== undefined) setFinishType(d.finishType);
    if (d.status !== undefined) setStatus(d.status);
    if (d.deliveryDate !== undefined) setDeliveryDate(d.deliveryDate);
    if (d.shortTitle !== undefined) setShortTitle(d.shortTitle);
    if (d.description !== undefined) setDescription(d.description);
    if (d.videoItem !== undefined) setVideoItem(d.videoItem);
    if (d.coverItem !== undefined) setCoverItem(d.coverItem);
    if (d.mediaMode === "video" || d.mediaMode === "photos") setMediaMode(d.mediaMode);
    if (Array.isArray(d.photoItems)) setPhotoItems(d.photoItems.slice(0, MAX_PHOTOS));
    if (d.mainPhotoUrl !== undefined) setMainPhotoUrl(d.mainPhotoUrl);
    if (d.music !== undefined) setMusic(d.music);
    if (d.phone !== undefined) setPhone(d.phone);
    if (d.sharePlatforms && Array.isArray(d.sharePlatforms)) setSharePlatforms(new Set(d.sharePlatforms));
    setCurrentDraftId(draft.id);
    void sanitizeDraftMedia(d);
  }, [draft?.id]);

  // ↔ وسائط المسودة المحلية قد تكون اتمسحت (كاش النظام) أو المسودة اتفتحت من جهاز تانى/بعد إعادة تحميل الويب: نتحقق من كل ملف
  //   ونشيل المفقود ونقول للمستخدم يعيد اختياره (بدل ما النشر يفشل بخطأ عام).
  async function sanitizeDraftMedia(d: Record<string, any>) {
    const dropped: string[] = [];
    const checkItem = async (it: MediaItem | null | undefined): Promise<MediaItem | null> => {
      if (!it?.url) return null;
      if (!isLocalMedia(it.url)) return it;
      if (await localMediaExists(it.url)) return it;
      dropped.push(it.url);
      return null;
    };
    const nextVideo = await checkItem(d.videoItem);
    const nextCover = await checkItem(d.coverItem);
    const nextPhotos: MediaItem[] = [];
    for (const ph of Array.isArray(d.photoItems) ? (d.photoItems as MediaItem[]).slice(0, MAX_PHOTOS) : []) {
      const ok = await checkItem(ph);
      if (ok) nextPhotos.push(ok);
    }
    if (dropped.length === 0) return;
    setVideoItem(nextVideo);
    setCoverItem(nextCover);
    setPhotoItems(nextPhotos);
    if (d.mainPhotoUrl && !nextPhotos.some((p) => p.url === d.mainPhotoUrl)) setMainPhotoUrl(nextPhotos[0]?.url ?? null);
    Alert.alert(
      t("بعض الملفات لم تعد متاحة"),
      t("بعض الصور أو الفيديو المحفوظة فى المسودة لم تعد موجودة على هذا الجهاز (ربما حذفها النظام أو فُتحت المسودة من جهاز آخر). اختر الوسائط من جديد قبل النشر."),
    );
  }

  function currentFormAsDraftData() {
    return {
      purpose, type, province, location, subArea, price, area, rooms, baths, reception, floor,
      payment, negotiable, features: Array.from(features), finishType, status, deliveryDate,
      shortTitle, description, videoItem, coverItem, mediaMode, photoItems, mainPhotoUrl, music, phone, sharePlatforms: Array.from(sharePlatforms),
    };
  }

  async function handleSaveDraft() {
    setSavingDraft(true);
    try {
      // ↔ ننسخ الوسائط المحلية لمجلد التطبيق الدائم (أندرويد/آيفون) حتى لا يمسحها كاش النظام، ونحدّث الحالة بالمسارات الجديدة.
      const keptVideo = videoItem ? await persistLocalMedia(videoItem) : null;
      const keptCover = coverItem ? await persistLocalMedia(coverItem) : null;
      const keptPhotos = await Promise.all(photoItems.map((p) => persistLocalMedia(p)));
      const mainIdx = photoItems.findIndex((p) => p.url === mainPhotoUrl);
      const keptMain = mainIdx >= 0 ? keptPhotos[mainIdx].url : mainPhotoUrl;
      const data = { ...currentFormAsDraftData(), videoItem: keptVideo, coverItem: keptCover, photoItems: keptPhotos, mainPhotoUrl: keptMain };
      const savedId = await saveDraft.mutateAsync({
        id: currentDraftId,
        draftType: "listing",
        title: shortTitle.trim() || null,
        data,
      });
      setCurrentDraftId(savedId);
      setVideoItem(keptVideo);
      setCoverItem(keptCover);
      setPhotoItems(keptPhotos);
      setMainPhotoUrl(keptMain);
      const hasLocal = [keptVideo, keptCover, ...keptPhotos].some((m) => m && isLocalMedia(m.url));
      Alert.alert(
        t("تم الحفظ"),
        t("اتحفظت المسودة، تقدر تكمل تعديلها في أي وقت من صفحة حسابي.") +
          (hasLocal ? "\n" + t("ملاحظة: الصور والفيديو تُحفظ على هذا الجهاز فقط، فإن فتحت المسودة من جهاز آخر ستحتاج لاختيارها من جديد.") : ""),
      );
      router.back();
    } catch (err) {
      Alert.alert(t("حدث خطأ"), t("تعذر حفظ المسودة، حاول مرة أخرى."));
    } finally {
      setSavingDraft(false);
    }
  }

  function onShortTitleChange(v: string) {
    const words = v.split(/\s+/).filter(Boolean);
    if (words.length > MAX_TITLE_WORDS) return;
    setShortTitle(v);
  }

  function toggleSharePlatform(platform: SocialPlatform) {
    setSharePlatforms((prev) => {
      const next = new Set(prev);
      next.has(platform) ? next.delete(platform) : next.add(platform);
      return next;
    });
  }

  async function pickVideo() {
    // ↔ ضغط الفيديو قبل الرفع: `quality` بيأثر على الصور بس (مش الفيديو)،
    // فقبل كده الفيديو كان بيترفع بحجمه الأصلي من الكاميرا (ممكن 1080p/4K
    // بعشرات الميجابت/ثانية). videoExportPreset بيعيد ترميز الفيديو على iOS
    // لـ H.264 بدقة 720p وقت الاختيار — أصغر بكتير وبيبدأ تشغيله أسرع فى
    // الريلز. أندرويد والويب مالهمش نظير فى الـ picker (الخيار بيتجاهل)،
    // فضغطهم لازم يتم من إعدادات الـ upload preset على Cloudinary أو بمكتبة
    // ضغط أصلية — شوف docs/video-pipeline.md.
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Videos,
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (videoTooLong(asset.duration)) {
      Alert.alert(t("الفيديو طويل جدًا"), t("الحد الأقصى لمدة الفيديو ٣ دقائق."));
      return;
    }
    // fileSize بيرجع على أندرويد/آيفون؛ على الويب ممكن يبقى undefined فبنتخطى الفحص.
    if (typeof asset.fileSize === "number" && asset.fileSize > MAX_VIDEO_BYTES) {
      Alert.alert(t("الفيديو كبير جدًا"), t("الحد الأقصى لحجم الفيديو ٦٠٠ ميجابايت. اختر فيديو أصغر أو أقصر."));
      return;
    }
    setVideoItem({ type: "video", url: asset.uri });
    setVideoDurationMs(asset.duration ?? null);
    setVideoMeta({ width: asset.width, height: asset.height, durationMs: asset.duration ?? null, fileSize: asset.fileSize ?? null });
  }

  async function pickCoverImage() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    setCoverItem({ type: "image", url: result.assets[0].uri });
  }

  // ↔ اختيار صور الإعلان (حتى MAX_PHOTOS): اختيار متعدد من المعرض (أندرويد/آيفون/الويب). الزيادة عن الحد بتتقصّ مع تنبيه.
  async function pickPhotos() {
    const remaining = MAX_PHOTOS - photoItems.length;
    if (remaining <= 0) {
      showToast(t("وصلت للحد الأقصى: ١٥ صورة."));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: remaining,
      quality: 0.8,
    });
    if (result.canceled || result.assets.length === 0) return;
    const existing = new Set(photoItems.map((p) => p.url));
    const fresh = result.assets.filter((a) => !existing.has(a.uri)).map<MediaItem>((a) => ({ type: "image", url: a.uri }));
    const accepted = fresh.slice(0, remaining);
    if (fresh.length > remaining) showToast(t("الحد الأقصى ١٥ صورة، تمت إضافة الصور المتاحة فقط."));
    if (accepted.length === 0) return;
    setPhotoItems((prev) => [...prev, ...accepted]);
    setMainPhotoUrl((prev) => prev ?? accepted[0].url);
    setErrors((e) => { const n = new Set(e); n.delete("media"); return n; });
  }

  function removePhoto(url: string) {
    const next = photoItems.filter((p) => p.url !== url);
    setPhotoItems(next);
    if (mainPhotoUrl === url) setMainPhotoUrl(next[0]?.url ?? null);
  }

  async function generateCoverFromVideo(videoUri: string): Promise<MediaItem | null> {
    try {
      const duration = videoDurationMs && videoDurationMs > 0 ? videoDurationMs : 6000;
      const randomTimeMs = Math.floor(duration * 0.1 + Math.random() * duration * 0.7);
      const { uri } = await VideoThumbnails.getThumbnailAsync(videoUri, { time: randomTimeMs, quality: 0.8 });
      return { type: "image", url: uri };
    } catch (err) {
      console.warn("Failed to generate a cover frame from the video:", err);
      return null;
    }
  }

  // ↔ رفع الوسائط المحلية. الفيديو: (أندرويد) ضغط محلي لـ 720p ← رفع بتقدّم فعلي.
  // الصور: رفع عادي (صغيرة). كل خطوة بتحدّث مؤشر التقدّم (uploadUi) عشان المستخدم
  // يشوف حالة الضغط والرفع ومايقفلش التطبيق. أي فشل فى الضغط بيرجع للملف الأصلي.
  function setPhaseProgress(phase: UploadPhase, value: number, withCompression: boolean) {
    setUploadUi((prev) =>
      prev && prev.phase === phase && prev.withCompression === withCompression && Math.abs(prev.value - value) < 0.01 && value < 1
        ? prev
        : { phase, value, withCompression }
    );
  }

  async function uploadLocalMedia(sellerId: string, items: MediaItem[], withCompression: boolean): Promise<MediaItem[]> {
    const uploaded: MediaItem[] = [];
    for (const item of items) {
      if (/^https?:\/\//.test(item.url)) {
        uploaded.push(item);
        continue;
      }
      const cacheKey = `${item.type}:${item.url}`;
      const already = uploadCacheRef.current.get(cacheKey);
      if (already) { uploaded.push(already); continue; } // رُفع فى محاولة سابقة
      let uri = item.url;
      if (item.type === "video" && withCompression) {
        setPhaseProgress("compress", 0, true);
        const compressed = await compressVideoForUpload(uri, videoMeta ?? {}, (p) => setPhaseProgress("compress", p, true));
        if (compressed.failed) showToast(t("تعذر ضغط الفيديو، سيتم رفعه بحجمه الأصلي."));
        uri = compressed.uri;
      }
      if (item.type === "video") setPhaseProgress("upload", 0, withCompression); // الصور (الغلاف) صغيرة: مبنصفّرش المؤشر
      // ↔ الفيديو الجديد → Bunny Stream (ضغط/HDR/HLS/MP4/صورة مصغّرة تلقائيًا على Bunny). لو غير مهيّأ أو تعذّر إنشاؤه نرجع لـ Cloudinary (إلا فى الوضع الصارم).
      if (item.type === "video" && BUNNY_ENABLED) {
        try {
          const bunny = await uploadVideoToBunny(uri, (p) => setPhaseProgress("upload", p, withCompression), { durationMs: videoMeta?.durationMs ?? videoDurationMs });
          if (uri !== item.url) void safeDelete(uri);
          const doneBunny: MediaItem = { type: "video", url: bunny.mp4Url, hlsUrl: bunny.hlsUrl, bunnyId: bunny.videoId };
          uploadCacheRef.current.set(cacheKey, doneBunny);
          uploaded.push(doneBunny);
          continue;
        } catch (err) {
          if (!(err instanceof BunnyUnavailableError) || BUNNY_STRICT || !CLOUDINARY_FALLBACK) throw err; // Bunny حصريًا؛ الرجوع لـ Cloudinary طارئ فقط (EXPO_PUBLIC_CLOUDINARY_FALLBACK=1)
          console.warn("Bunny unavailable; falling back to Cloudinary:", err);
          setPhaseProgress("upload", 0, withCompression);
        }
      }
      if (item.type === "image") {
        // ↔ صورة الغلاف المخصّصة لإعلان الفيديو → Bunny أيضًا (حصريًا).
        const up = await uploadImage(uri);
        if (up.provider === "cloudinary") logMedia.mutate({ ownerId: sellerId, type: "image", context: "property", result: up });
        const doneImg: MediaItem = { type: "image", url: up.url };
        uploadCacheRef.current.set(cacheKey, doneImg);
        uploaded.push(doneImg);
        continue;
      }
      // فيديو على Cloudinary: فقط لو Bunny Stream مُعطَّل صراحةً (EXPO_PUBLIC_BUNNY_STREAM=0) أو رجوع طارئ (EXPO_PUBLIC_CLOUDINARY_FALLBACK=1).
      const result = await uploadToCloudinary(
        uri,
        item.type,
        item.type === "video" ? (p) => setPhaseProgress("upload", p, withCompression) : undefined,
        { fingerprintUri: item.url } // ↔ بصمة الأصل (لا الناتج المضغوط) فتُطابَق عند إعادة المحاولة فلا يُرفع الفيديو ثانيةً
      );
      logMedia.mutate({ ownerId: sellerId, type: item.type, context: "property", result });
      // ↔ الناتج المضغوط ملف مؤقت فى الكاش: يُحذف بعد رفعه بنجاح (الأصل يبقى كما اختاره المستخدم).
      if (uri !== item.url) void safeDelete(uri);
      const done: MediaItem = { type: item.type, url: result.url };
      uploadCacheRef.current.set(cacheKey, done);
      uploaded.push(done);
    }
    return uploaded;
  }

  // ↔ رفع صور الإعلان: 3 فى نفس الوقت (بنفس ترتيب القائمة، الرئيسية أولًا) مع مؤشر تقدّم بعدد الصور المرفوعة.
  async function uploadPhotos(sellerId: string, items: MediaItem[]): Promise<MediaItem[]> {
    const out: MediaItem[] = new Array(items.length);
    let done = 0;
    const CONCURRENCY = 3;
    for (let i = 0; i < items.length; i += CONCURRENCY) {
      await Promise.all(
        items.slice(i, i + CONCURRENCY).map(async (item, k) => {
          if (/^https?:\/\//.test(item.url)) {
            out[i + k] = item;
          } else if (uploadCacheRef.current.has(`image:${item.url}`)) {
            out[i + k] = uploadCacheRef.current.get(`image:${item.url}`)!; // رُفعت فى محاولة سابقة
          } else {
            // ↔ كل الصور الجديدة → Bunny (Edge Storage + CDN) حصريًا عبر bunny-image-upload (lib/mediaUpload.ts). الصور المرفوعة سابقًا (روابط http) تبقى كما هى.
            const up = await uploadImage(item.url);
            if (up.provider === "cloudinary") logMedia.mutate({ ownerId: sellerId, type: "image", context: "property", result: up }); // رجوع طارئ فقط
            const photo: MediaItem = { type: "image", url: up.url };
            out[i + k] = photo;
            uploadCacheRef.current.set(`image:${item.url}`, out[i + k]);
          }
          done += 1;
          setPhaseProgress("upload", done / items.length, false);
        })
      );
    }
    return out;
  }

  const FIELD_LABELS: Record<string, string> = {
    purpose: "الغرض (بيع/إيجار)", type: "نوع العقار", province: "المحافظة", location: "الحي",
    price: "السعر", area: "المساحة", rooms: "عدد الغرف", baths: "عدد الحمامات", reception: "الريسبشن",
    floor: "الدور", payment: "طريقة الدفع", negotiable: "قابل للتفاوض", status: "حالة العقار",
    shortTitle: "العنوان المختصر", description: "الوصف", media: mediaMode === "video" ? "فيديو العقار" : "صور العقار", cover: "صورة الغلاف", music: "موسيقى الإعلان", phone: "رقم الهاتف", rights: "إقرار ملكية الحقوق",
  };

  function validate(): boolean {
    const errs = new Set<string>();
    if (!purpose) errs.add("purpose");
    if (!type) errs.add("type");
    if (!province) errs.add("province");
    // ↔ الحى إجبارى ومن القائمة المعتمدة للمحافظة (حتى يعمل حد الإعلانات فى الحى بدقة). استثناء: تعديل إعلان قديم لم يغيّر حيّه (قيمة حرة قديمة) لا يُرفض.
    const legacyUnchanged = !!editingAd && editingAd.province === province && editingAd.location === location.trim();
    if (!location.trim() || (!isKnownDistrict(province, location.trim()) && !legacyUnchanged)) errs.add("location");
    // ↔ تحقق صارم (lib/numberInput.ts): أرقام هندية/لاتينية، الأعداد صحيحة غير سالبة، السعر/المساحة موجبة — كان isNaN فقط فيمرّ -2 و1.5.
    const priceNum = parsePositive(price);
    const areaNum = parsePositive(area);
    // ↔ السعر والطابق اختياريان: الفارغ مقبول، وإن كُتب قيمة تُفحص صيغتها فقط (فلا تُحفظ قيمة سالبة/غير رقمية).
    if (price.trim() !== "" && (priceNum === null || priceNum > 100_000_000_000)) errs.add("price");
    if (areaNum === null || areaNum > 10_000_000) errs.add("area");
    const roomsNum = parseNonNegInt(rooms);
    const bathsNum = parseNonNegInt(baths);
    const receptionNum = parseNonNegInt(reception);
    const floorNum = parseNonNegInt(floor);
    if (roomsNum === null || roomsNum > 50) errs.add("rooms");
    if (bathsNum === null || bathsNum > 50) errs.add("baths");
    if (receptionNum === null || receptionNum > 20) errs.add("reception");
    if (floor.trim() !== "" && (floorNum === null || floorNum > 200)) errs.add("floor");
    if (!payment) errs.add("payment");
    if (!negotiable) errs.add("negotiable");
    if (!status) errs.add("status");
    if (!shortTitle.trim() || shortTitle.trim().split(/\s+/).length > MAX_TITLE_WORDS) errs.add("shortTitle");
    if (!description.trim()) errs.add("description");
    if (mediaMode === "video" ? !videoItem : photoItems.length === 0) errs.add("media");
    // ↔ v69: صورة الغلاف إجبارية لإعلان الفيديو (نشر وتعديل) — بدونها كان يُلتقط إطار عشوائى غير واضح يشوّه كروت الصفحة الرئيسية.
    if (mediaMode === "video" && !coverItem) errs.add("cover");
    if (!phone.countryIso2 || !validateAndFormatPhone(phone.localNumber, phone.countryIso2).valid) errs.add("phone");
    setErrors(errs);
    if (errs.size > 0) {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      const missing = Array.from(errs).map((k) => t(FIELD_LABELS[k] || k)).join("، ");
      const coverMsg = t("يرجى اختيار صورة غلاف للإعلان لتظهر بشكل واضح على الصفحة الرئيسية");
      Alert.alert(t("أكمل البيانات الناقصة"), errs.has("cover") ? (errs.size === 1 ? coverMsg : `${missing}\n\n${coverMsg}`) : missing);
    }
    return errs.size === 0;
  }

  // ↔ إذن الموقع كان بيتطلب وقت النشر بدون أى شرح. دلوقتى (أندرويد/آيفون): شرح السبب أولًا وإمكانية التخطي، ولا يُسأل ثانية فى نفس
  //   الجلسة بعد التخطي؛ والرفض لا يمنع النشر (الإعلان بدون دبوس دقيق).
  async function resolveCoordinates(): Promise<{ lat?: number; lng?: number }> {
    const query = `${[subArea.trim(), location.trim()].filter(Boolean).join("، ")}, ${province}, مصر`;
    if (Platform.OS !== "web") {
      let access = await getLocationAccess();
      if (access === "undetermined") {
        // ↔ لو تخطّى المستخدم/رفض إذن الموقع نحاول ترميز العنوان المكتوب بخدمة OpenStreetMap (عنوان فقط) فيظهر الإعلان فى «البحث بالموقع».
        if (locationPromptSkipped) { const c0 = await geocodeOnWeb(query); return c0 ? { lat: c0.lat, lng: c0.lng } : {}; }
        const proceed = await confirmDialog(
          t("تحديد موقع العقار على الخريطة"),
          t("لعرض إعلانك على الخريطة وفى نتائج البحث حسب المنطقة نحوّل العنوان الذى كتبته إلى إحداثيات بخدمة النظام، ويطلب جهازك إذن الموقع لذلك. لا نتتبّع موقعك ولا نخزّنه. يمكنك التخطى فيُنشر إعلانك بدون دبوس دقيق على الخريطة."),
          { confirmText: t("متابعة"), cancelText: t("تخطى") },
        );
        if (!proceed) { locationPromptSkipped = true; const c1 = await geocodeOnWeb(query); return c1 ? { lat: c1.lat, lng: c1.lng } : {}; }
        access = (await requestLocationAccess()) ? "granted" : "denied";
      }
      if (access !== "granted") { const c2 = await geocodeOnWeb(query); return c2 ? { lat: c2.lat, lng: c2.lng } : {}; }
    }
    const c = await geocodeAddress(query);
    return c ? { lat: c.lat, lng: c.lng } : {};
  }

  async function submit() {
    if (!validate()) return;
    if (mediaMode === "video" && !videoItem) return;
    if (!user) return;

    // ↔ بلوغ حد الريلز (إعلان جديد فقط؛ التعديل لا يزيد العدد): نافذة تخيّر المعلن بين حذف إعلان قديم أو الترقية بباقة شهرية.
    if (!editingAd) {
      const fresh = (await quotaQuery.refetch()).data ?? quotaQuery.data;
      if (fresh && !fresh.unavailable && !fresh.canPublish) {
        setLimitOpen(true);
        return;
      }
    }

    // ↔ قبل أى ضغط/رفع: نتأكد إن كل ملف محلى لسه موجود. لو اتمسح (مسودة قديمة/كاش النظام) نقول أى ملف بالتحديد ونوقف بدل خطأ عام.
    const localItems = [videoItem, coverItem, ...photoItems].filter((m): m is MediaItem => !!m && isLocalMedia(m.url));
    const missing: MediaItem[] = [];
    for (const m of localItems) {
      if (!(await localMediaExists(m.url))) missing.push(m);
    }
    if (missing.length > 0) {
      const gone = new Set(missing.map((m) => m.url));
      if (videoItem && gone.has(videoItem.url)) setVideoItem(null);
      if (coverItem && gone.has(coverItem.url)) setCoverItem(null);
      const remaining = photoItems.filter((p) => !gone.has(p.url));
      if (remaining.length !== photoItems.length) {
        setPhotoItems(remaining);
        if (mainPhotoUrl !== null && gone.has(mainPhotoUrl)) setMainPhotoUrl(remaining[0]?.url ?? null);
      }
      Alert.alert(
        t("ملفات غير متاحة"),
        t("بعض الصور أو الفيديو لم تعد موجودة على هذا الجهاز، وأزلناها من الإعلان. اختر الوسائط من جديد ثم انشر."),
      );
      return;
    }

    setSubmitting(true);
    acquireKeepAwake(); // الشاشة ماتنطفيش أثناء الضغط/الرفع الطويل
    try {
      let uploadedMedia: MediaItem[];
      if (mediaMode === "video" && videoItem) {
        let cover = coverItem ?? coverCacheRef.current.get(videoItem.url);
        // ↔ Bunny يولّد صورة الغلاف تلقائيًا (thumbnail.jpg) فلا نولّد/نرفع غلافًا لو المعلن ما اختار غلافًا مخصصًا.
        if (cover === undefined && BUNNY_ENABLED && !/^https?:\/\//.test(videoItem.url)) cover = null;
        if (cover === undefined) {
          cover = await generateCoverFromVideo(videoItem.url);
          coverCacheRef.current.set(videoItem.url, cover ?? null);
        }
        const rawMedia: MediaItem[] = [
          videoItem,
          ...(cover ? [cover] : []),
        ];
        // مرحلة "ضغط الفيديو" بتظهر فى المؤشر بس لو هتحصل فعلًا (أندرويد + فيديو محتاج ضغط).
        const withCompression = !/^https?:\/\//.test(videoItem.url) && willCompressVideo(videoMeta ?? {});
        setPhaseProgress(withCompression ? "compress" : "upload", 0, withCompression);
        uploadedMedia = await uploadLocalMedia(user.id, rawMedia, withCompression);
        setUploadUi((prev) => ({ phase: "publish", value: 1, withCompression: prev?.withCompression ?? withCompression }));
      } else {
        // ↔ مسار الصور: الرئيسية أولًا (هى coverImage وواجهة الكارت وأول صورة فى عرض الريل)، وباقى الصور بترتيب اختيارها.
        const main = photoItems.find((p) => p.url === mainPhotoUrl) ?? photoItems[0];
        const ordered = [main, ...photoItems.filter((p) => p !== main)];
        setPhaseProgress("upload", 0, false);
        uploadedMedia = await uploadPhotos(user.id, ordered);
        setUploadUi({ phase: "publish", value: 1, withCompression: false });
      }

      // ↔ الإحداثيات: لا نعيد ترميز العنوان فى التعديل لو العنوان لم يتغيّر وله إحداثيات؛ وإلا (resolveCoordinates) شرح قبل طلب الإذن
      //   على الموبايل، وعلى الويب Nominatim (كانت الإحداثيات لا تُحفظ أبدًا على الويب). أى فشل لا يمنع النشر.
      let lat: number | undefined;
      let lng: number | undefined;
      const unchangedAddress =
        !!editingAd && editingAd.lat != null && editingAd.lng != null &&
        editingAd.location === location.trim() && editingAd.province === province && (editingAd.subArea ?? "") === subArea.trim();
      if (!unchangedAddress) {
        const coords = await resolveCoordinates();
        lat = coords.lat;
        lng = coords.lng;
      }

      const adFields = {
        purpose: purpose as Purpose,
        type,
        title: shortTitle.trim(),
        shortTitle: shortTitle.trim(),
        province,
        location: location.trim(),
        subArea: subArea.trim(), // ← فارغ = بلا منطقة (يمسح القيمة القديمة عند التعديل)
        lat, lng,
        price: parsePositive(price) ?? 0,
        area: parsePositive(area) ?? 0,
        rooms: parseNonNegInt(rooms) ?? 0,
        baths: parseNonNegInt(baths) ?? 0,
        reception: parseNonNegInt(reception) ?? 0,
        floor: parseNonNegInt(floor), // فارغ = null (غير محدَّد) — كان 0 (أرضى) خطأ
        payment: payment as "cash" | "installment",
        negotiable: negotiable === "yes",
        finishType: finishType.trim() || undefined,
        status: status as "ready" | "building",
        deliveryDate: status === "building" ? deliveryDate.trim() || undefined : undefined,
        features: Array.from(features),
        description: description.trim(),
        media: uploadedMedia,
        coverImage: uploadedMedia.find((m) => m.type === "image")?.url ?? null,
        // ↔ أعمدة Bunny (properties.bunny_*): تُشتقّ من رابط الفيديو النهائى؛ لو الفيديو الحالى ليس Bunny (Cloudinary/صور) تُمسح (null) فيُحذف أى فيديو Bunny قديم تلقائيًا.
        ...(() => {
          const v = uploadedMedia.find((m) => m.type === "video");
          const bid = v && isBunnyUrl(v.url) ? bunnyVideoId(v.url) : null;
          return bid && v
            ? { bunnyVideoId: bid, bunnyHlsUrl: bunnyHlsUrl(v.url), bunnyMp4Url: v.url, bunnyThumbnailUrl: bunnyThumbnailUrl(v.url) }
            : { bunnyVideoId: null, bunnyHlsUrl: null, bunnyMp4Url: null, bunnyThumbnailUrl: null };
        })(),
        music: music || null,
        sharePlatforms: Array.from(sharePlatforms),
      };

      if (phone.localNumber.trim() && phone.countryIso2) {
        const result = validateAndFormatPhone(phone.localNumber, phone.countryIso2);
        if (result.valid) {
          const country = findCountry(phone.countryIso2);
          const { error } = await supabase.from("profiles").upsert({
            id: user.id,
            phone_e164: result.e164,
            phone_country_code: country?.callingCode ?? null,
            phone_country_name: country?.nameAr ?? null,
          }, { onConflict: "id" });
          if (error) throw error;
        }
      }

      // ↔ الإعلان ممكن يتحط «قيد المراجعة» (الموافقة المسبقة من الأدمن مفعَّلة): نعرف ده من الصف اللى رجع من الخادم ونقول للمعلن.
      let underReview = false;
      let savedPropertyId: string | undefined;
      // وقت الإقرار يُرسَل فقط لو لم يكن مسجّلًا من قبل (والخادم يثبّته مرة واحدة بوقته).
      const rightsPatch = editingAd?.rightsDeclaredAt ? {} : { rightsDeclaredAt: new Date().toISOString() };
      if (editingAd) {
        const res = await updateProperty.mutateAsync({ id: editingAd.id, patch: { ...adFields, subArea: subArea.trim() !== (editingAd.subArea ?? "") ? subArea.trim() : undefined, ...rightsPatch } });
        underReview = res.moderationStatus === "pending" && editingAd.moderationStatus !== "pending";
        savedPropertyId = editingAd.id;
      } else {
        const created = await createProperty.mutateAsync({ ...adFields, sellerId: user.id, ...rightsPatch });
        underReview = (created as { moderation_status?: string }).moderation_status === "pending";
        savedPropertyId = (created as { id?: string }).id;
      }
      // ↔ نربط الوسائط المرفوعة بالإعلان (media.context_id) فيبقى اليتيم فقط ما لم يُنشر (admin_list_orphan_media) — best-effort.
      if (savedPropertyId) {
        const urls = adFields.media.map((m) => m.url).filter((u) => /^https?:\/\//.test(u) && !isBunnyUrl(u) && !isBunnyImageUrl(u)); // روابط Bunny (فيديو/صور) ليست ضمن سجل Cloudinary
        void supabase.rpc("link_media_to_property", { p_property_id: savedPropertyId, p_urls: urls }).then(({ error }) => {
          if (error) console.warn("link media failed:", error.message);
        });
      }
      uploadCacheRef.current.clear();
      coverCacheRef.current.clear();
      if (underReview) {
        showToast(t("تم استلام إعلانك وهو قيد المراجعة. سيظهر للجميع بعد موافقة الإدارة وسنُشعرك بالقرار."));
      }

      // حذف المسودة إن وجدت فور النجاح في النشر
      if (currentDraftId) {
        removeDraft.mutate(currentDraftId);
      }
      // نمسح النسخ الدائمة للوسائط التى كانت محفوظة للمسودة (best-effort).
      for (const m of [videoItem, coverItem, ...photoItems]) void deleteDraftCopy(m?.url);

      // ↔ v74: لو جاء من «باقات الإعلانات المميزة» يعود إليها (الإعلان يُختار بعد اعتماده).
      if (returnTo === "featured_packages") router.replace({ pathname: "/ad-package-featured", params: { listingId: savedPropertyId ?? "" } } as Href);
      else router.replace("/(tabs)/account?tab=ads");
    } catch (err) {
      console.warn("Publish listing failed:", err);
      // ↔ الخادم رفض النشر لبلوغ حد الريلز (حالة سباق أو عدّاد قديم): نفس النافذة.
      if (isReelLimitError(err)) {
        void quotaQuery.refetch();
        setLimitOpen(true);
        return;
      }
      // ↔ فيديو تجاوز 3 دقائق (رفضه الخادم أو التحقق بعد الرفع): رسالة واضحة.
      if (err instanceof VideoTooLongError) {
        showToast(t("الحد الأقصى لمدة الفيديو ٣ دقائق."));
        return;
      }
      // ↔ انتهت نافذة الـ 24 ساعة من النشر: الخادم رفض التعديل (migration 20261021000000).
      if (String((err as { message?: string })?.message ?? "").includes("edit_window_closed")) {
        showToast(t("انتهت مدة التعديل (24 ساعة من نشر الإعلان)"));
        return;
      }
      // Alert.alert مبيظهرش على الويب — Toast بيشتغل على كل المنصات.
      showToast(`${t("تعذر نشر الإعلان")} — ${t("حاول مرة أخرى.")}`);
    } finally {
      releaseKeepAwake();
      clearCompressedVideoCache();
      void sweepAppCache(true); // حذف أى ملف مؤقت فارغ/فاشل خلّفه الضغط أو الرفع المقطوع
      setUploadUi(null);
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
          <Text style={styles.headerTitle}>{t("انشر عقارك")}</Text>
          <View style={{ width: 34 }} />
        </View>
        <View style={styles.authRequiredBox}>
          <Text style={styles.authRequiredTitle}>{t("يجب تسجيل الدخول لنشر إعلان")}</Text>
          <Text style={styles.authRequiredSubtitle}>{t("سجّل الدخول من أجل مشاركة الإعلان مع المشترين والبائعين.")}</Text>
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
        <Text style={styles.headerTitle}>{editingAd ? t("تعديل الإعلان") : t("انشر عقارك")}</Text>
        <View style={{ width: 34 }} />
      </View></HideOnScrollHeader>

      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[{ padding: 16, paddingBottom: 30 }, hide.contentStyle]} showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
        <HelpBox title="🎥 وسائط الإعلان">
          اختر أحد مسارين لعرض إعلانك في الريلز: تحميل فيديو (حتى ٣ دقائق، مع صورة غلاف اختيارية أو لقطة عشوائية منه)، أو تحميل حتى ١٥ صورة تُعرض تلقائيًا بشكل تتابعي مع صورة رئيسية تكون واجهة الكارت في صفحة المعلن والبحث وإدارة الحساب.
        </HelpBox>

        <FormLabel text="الغرض من الإعلان" required />
        <ChipRow options={["sale", "rent"]} value={purpose} onChange={setPurpose} labels={{ sale: "للبيع", rent: "للإيجار" }} />
        <FormError text="من فضلك اختر الغرض" show={errors.has("purpose")} />

        {/* ↔ الأزرار المعتمدة + «أخرى» (حقل نصى إجبارى يُخزَّن كنوع العقار) — components/publish/PropertyTypeField.tsx */}
        <PropertyTypeField value={type} onChange={setType} showError={errors.has("type")} />

        {/* ↔ المحافظة ← الحي (قائمتان منسدلتان من الدليل المعتمد) ← المنطقة (نص حر اختياري) */}
        <LocationFields
          value={{ province, district: location, subArea }}
          onChange={(v) => { setProvince(v.province); setLocation(v.district); setSubArea(v.subArea); }}
          errors={{ province: errors.has("province"), district: errors.has("location") }}
        />

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <FormLabel text="السعر (ج.م) — اختيارى" />
            <FormInput value={price} onChangeText={(v) => setPrice(decimalFieldText(v))} placeholder="3500000" keyboardType="decimal-pad" error={errors.has("price")} />
            <FormError text="أدخل سعرًا صحيحًا أو اترك الخانة فارغة" show={errors.has("price")} />
          </View>
          <View style={{ flex: 1 }}>
            <FormLabel text="المساحة (م²)" required />
            <FormInput value={area} onChangeText={(v) => setArea(decimalFieldText(v, 9))} placeholder="180" keyboardType="decimal-pad" error={errors.has("area")} />
            <FormError text="من فضلك أدخل المساحة" show={errors.has("area")} />
          </View>
        </View>

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <FormLabel text="عدد الغرف" required />
            <FormInput value={rooms} onChangeText={(v) => setRooms(intFieldText(v, 2))} placeholder="3" keyboardType="number-pad" error={errors.has("rooms")} />
          </View>
          <View style={{ flex: 1 }}>
            <FormLabel text="عدد الحمامات" required />
            <FormInput value={baths} onChangeText={(v) => setBaths(intFieldText(v, 2))} placeholder="2" keyboardType="number-pad" error={errors.has("baths")} />
          </View>
        </View>

        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <FormLabel text="الريسبشن" required />
            <FormInput value={reception} onChangeText={(v) => setReception(intFieldText(v, 2))} placeholder="2" keyboardType="number-pad" error={errors.has("reception")} />
          </View>
          <View style={{ flex: 1 }}>
            <FormLabel text="رقم الطابق — اختيارى" />
            <FormInput value={floor} onChangeText={(v) => setFloor(intFieldText(v, 3))} placeholder="3" keyboardType="number-pad" error={errors.has("floor")} />
          </View>
        </View>
        <Text style={styles.hint}>{t("💡 رقم الطابق (0 = أرضي)")}</Text>

        <FormLabel text="طريقة الدفع" required />
        <ChipRow options={["cash", "installment"]} value={payment} onChange={setPayment} labels={{ cash: "كاش", installment: "قسط" }} />
        <FormError text="من فضلك اختر طريقة الدفع" show={errors.has("payment")} />

        <FormLabel text="السعر قابل للتفاوض" required />
        <ChipRow options={["yes", "no"]} value={negotiable} onChange={setNegotiable} labels={{ yes: "نعم", no: "لا" }} />
        <FormError text="من فضلك اختر" show={errors.has("negotiable")} />

        <FormLabel text="الكماليات والمرافق" />
        <MultiChipRow
          options={FEATURES.map((f) => ({ key: f, label: f }))}
          values={features}
          onToggle={(k) => setFeatures((prev) => { const next = new Set(prev); next.has(k) ? next.delete(k) : next.add(k); return next; })}
        />

        <FormLabel text="نوع التشطيب" optional />
        <Pressable
          style={styles.finishSelector}
          onPress={() => setFinishTypeOpen((open) => !open)}
        >
          <Text style={finishType ? styles.finishSelectorText : styles.finishSelectorPlaceholder}>
            {finishType || t("اختر نوع التشطيب")}
          </Text>
        </Pressable>
        {finishTypeOpen && (
          <View style={styles.finishOptions}>
            {FINISH_TYPES.map((option) => (
              <Pressable
                key={option}
                style={[styles.finishOption, finishType === option && styles.finishOptionActive]}
                onPress={() => { setFinishType(option); setFinishTypeOpen(false); }}
              >
                <Text style={finishType === option ? styles.finishOptionActiveText : styles.finishOptionText}>
                  {t(option)}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        <FormLabel text="حالة العقار" required />
        <ChipRow options={["ready", "building"]} value={status} onChange={setStatus} labels={{ ready: "جاهز للتسليم", building: "قيد الإنشاء" }} />
        <FormError text="من فضلك اختر حالة العقار" show={errors.has("status")} />

        {status === "building" && (
          <>
            <FormLabel text="تاريخ التسليم المتوقع" optional />
            <FormInput value={deliveryDate} onChangeText={setDeliveryDate} placeholder="2027-06-30" />
          </>
        )}

        <FormLabel text="عنوان الإعلان (بحد أقصى 12 كلمة)" required />
        <FormInput value={shortTitle} onChangeText={onShortTitleChange} placeholder="مثال: شقة فاخرة بموقع مميز" maxLength={160} error={errors.has("shortTitle")} />
        <FormError text="أدخل عنوان مختصر (حتى 12 كلمة)" show={errors.has("shortTitle")} />

        <FormLabel text="الوصف" required />
        <FormInput value={description} onChangeText={setDescription} placeholder="اكتب وصف تفصيلي ..." multiline numberOfLines={4} style={{ minHeight: 90, textAlignVertical: "top" }} error={errors.has("description")} />
        <FormError text="من فضلك أدخل الوصف" show={errors.has("description")} />

        <SocialShareSection selected={sharePlatforms} onToggle={toggleSharePlatform} />

        <FormLabel text={t("وسائط الإعلان")} required />
        <ChipRow
          options={["video", "photos"] as const}
          value={mediaMode}
          onChange={(v) => { setMediaMode(v); setErrors((e) => { const n = new Set(e); n.delete("media"); return n; }); }}
          labels={{ video: "🎬 فيديو", photos: "🖼️ صور (حتى ١٥)" }}
        />

        {mediaMode === "video" ? (
          <>
            <FormLabel text={t("فيديو العقار (مطلوب، حتى ٣ دقائق)")} required />
            <View style={styles.mediaGrid}>
              {videoItem ? (
                <View style={styles.mediaCell}>
                  <View style={[StyleSheet.absoluteFill, styles.videoCell]}>
                    <Text style={styles.videoCellText}>🎬</Text>
                  </View>
                  <Pressable style={styles.mediaRemove} onPress={() => { setVideoItem(null); setVideoDurationMs(null); setVideoMeta(null); }}>
                    <Text style={styles.mediaRemoveText}>×</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable style={styles.mediaAdd} onPress={pickVideo}>
                  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#22A652" strokeWidth={2}><Path d="M12 5v14M5 12h14" /></Svg>
                </Pressable>
              )}
            </View>
            <FormError text={t("يجب رفع فيديو للإعلان (بحد أقصى ٣ دقائق)")} show={errors.has("media")} />

            <FormLabel text={t("صورة الغلاف")} required />
            <HelpBox title="صورة الغلاف">
              صورة الغلاف إجبارية لإعلان الفيديو: هي الصورة التي تظهر على الصفحة الرئيسية وفي كروت «إعلانات مميزة» و«أحدث الإعلانات» وحسابي قبل بدء المعاينة، فاختر صورة واضحة للعقار.
            </HelpBox>
            <View style={styles.mediaGrid}>
              {coverItem ? (
                <View style={styles.mediaCell}>
                  <Image source={{ uri: coverItem.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                  <Pressable style={styles.mediaRemove} onPress={() => setCoverItem(null)}>
                    <Text style={styles.mediaRemoveText}>×</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable style={styles.mediaAdd} onPress={pickCoverImage}>
                  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#22A652" strokeWidth={2}><Path d="M12 5v14M5 12h14" /></Svg>
                </Pressable>
              )}
            </View>
            <FormError text={t("يرجى اختيار صورة غلاف للإعلان لتظهر بشكل واضح على الصفحة الرئيسية")} show={errors.has("cover")} />
          </>
        ) : (
          <>
            <FormLabel text={t("صور العقار (مطلوب، حتى ١٥ صورة)")} required />
            <HelpBox title="الصورة الرئيسية">
              اضغط ☆ على أي صورة لتكون الصورة الرئيسية: هي واجهة كارت الريل في صفحة المعلن والبحث وإدارة الحساب وأول صورة في العرض التلقائي. باقي الصور تُعرض بترتيب اختيارك.
            </HelpBox>
            <Text style={styles.photoCounter}>{photoItems.length} / {MAX_PHOTOS}</Text>
            <View style={styles.mediaGrid}>
              {photoItems.map((p) => {
                const isMain = p.url === mainPhotoUrl;
                return (
                  <View key={p.url} style={[styles.mediaCell, isMain && styles.mediaCellMain]}>
                    <Image source={{ uri: p.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                    <Pressable style={styles.mediaRemove} onPress={() => removePhoto(p.url)} hitSlop={6}>
                      <Text style={styles.mediaRemoveText}>×</Text>
                    </Pressable>
                    <Pressable style={styles.mainStar} onPress={() => setMainPhotoUrl(p.url)} hitSlop={6} accessibilityLabel={t("اجعلها الصورة الرئيسية")}>
                      <Text style={[styles.mainStarText, isMain && { color: "#FACC15" }]}>{isMain ? "★" : "☆"}</Text>
                    </Pressable>
                    {isMain && (
                      <View style={styles.mainBadge}>
                        <Text style={styles.mainBadgeText}>{t("الرئيسية")}</Text>
                      </View>
                    )}
                  </View>
                );
              })}
              {photoItems.length < MAX_PHOTOS && (
                <Pressable style={styles.mediaAdd} onPress={pickPhotos}>
                  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#22A652" strokeWidth={2}><Path d="M12 5v14M5 12h14" /></Svg>
                </Pressable>
              )}
            </View>
            <FormError text={t("يجب إضافة صورة واحدة على الأقل (حتى ١٥ صورة)")} show={errors.has("media")} />
          </>
        )}

        <FormLabel text="موسيقى الإعلان" optional />
        <Pressable style={styles.musicHeader} onPress={toggleMusicOpen} accessibilityRole="button">
          <Text style={styles.musicNote}>🎵</Text>
          <Text style={styles.musicHeaderValue} numberOfLines={1}>{music ? music : t("بدون موسيقى")}</Text>
          <Text style={styles.musicChevron}>{musicOpen ? "▴" : "▾"}</Text>
        </Pressable>
        {musicOpen && (
          <View style={{ gap: 8, marginTop: 8 }}>
            <HelpBox title="ضبط مدة الموسيقى">
              تُضبط مدة الموسيقى تلقائيًا مع مدة الفيديو (أو عرض الصور): إن كانت أقصر تُعاد حتى تملأه بالكامل، وإن كانت أطول تُقطع عند نهايته. اضغط ▶ للاستماع قبل الاختيار.
            </HelpBox>
            <Pressable style={[styles.musicItem, music === "" && styles.musicItemActive]} onPress={() => setMusic("")}>
              <Text style={styles.musicNote}>🔇</Text>
              <Text style={styles.musicText}>{t("بدون موسيقى")}</Text>
            </Pressable>
            {musicTracks.map((track) => {
              const playing = previewingTitle === track.title;
              return (
                <Pressable
                  key={track.id}
                  style={[styles.musicItem, music === track.title && styles.musicItemActive]}
                  onPress={() => setMusic(track.title)}
                >
                  <Pressable style={[styles.previewBtn, playing && styles.previewBtnOn]} onPress={() => togglePreview(track.title)} hitSlop={8} accessibilityLabel={playing ? t("إيقاف المعاينة") : t("استماع")}>
                    <Text style={styles.previewBtnText}>{playing ? "⏸" : "▶"}</Text>
                  </Pressable>
                  <Text style={[styles.musicText, { flex: 1 }]} numberOfLines={2}>
                    {track.title}{track.description ? ` — ${t(track.description)}` : ""}
                    {track.durationSec ? `  (${Math.floor(track.durationSec / 60)}:${String(Math.round(track.durationSec % 60)).padStart(2, "0")})` : ""}
                  </Text>
                  {music === track.title && <Text style={styles.musicCheck}>✓</Text>}
                </Pressable>
              );
            })}
          </View>
        )}

        <FormLabel text="رقم التواصل (واتساب)" required />
        <PhoneInput value={phone} onChange={setPhone} error={errors.has("phone")} />
        <FormError text="من فضلك أدخل رقم صحيح" show={errors.has("phone")} />

        {/* ↔ رسوم التطبيق + إقرار ملكية الحقوق (سياسة البيع والرسوم / حقوق النشر). */}
        <View style={styles.legalBox}>
          <Text style={styles.legalTitle}>{t("رسوم التطبيق")}</Text>
          <Text style={styles.legalText}>
            {dealFeeKnown && !dealSettings.feesEnabled
              ? t("نشر الإعلان مجاني، وخدمة «تم البيع / تم الإيجار» مجانية حاليًا دون أي رسوم. وإن فُعِّلت رسوم لاحقًا فيُخطر بها الناشرون قبل سريانها بـ 30 يومًا وفق سياسة البيع والرسوم.")
              : dealFeeKnown
              ? `${t("نشر الإعلان مجاني. يُستحق رسم")} ${dealSettings.feeEgp.toLocaleString("en-US")} ${t("جنيه عند إتمام البيع أو التأجير فقط، ويتحمله البائع/المؤجّر أو الوسيط وحده، ولا يتحمل المشتري أو المستأجر أي رسم.")}`
              : `${t("نشر الإعلان مجاني. يُستحق رسم خدمة")} ${t("عند إتمام البيع أو التأجير فقط، ويتحمله البائع/المؤجّر أو الوسيط وحده، ولا يتحمل المشتري أو المستأجر أي رسم.")}`}
          </Text>
          {/* ↔ الإقرار الصريح المتكرر (مربع اختيار) أُلغى: موافقتك على شروط الاستخدام وسياسة حقوق النشر عند إنشاء الحساب/تسجيل الدخول تشمل إقرار ملكية الصور
              والفيديو وتحمّل المسؤولية (بند «الإقرار الشامل» فى الشروط). نكتفى بملاحظة هادئة غير إجبارية؛ ووقت النشر يبقى مسجّلًا فى rights_declared_at كأثر. */}
          <Pressable onPress={() => router.push("/policy/terms" as Href)} hitSlop={6} accessibilityRole="link">
            <Text style={[styles.legalText, { marginTop: 10 }]}>
              {t("بنشر إعلانك، فإنك توافق على شروط الاستخدام وسياسة المحتوى الخاصة بالتطبيق.")}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* ↔ الشريط السفلي (نشر/مسودة) لازم يقف *فوق* شريط تنقّل النظام (أزرار أو
          إيماءات أندرويد، ومؤشر الهوم فى آيفون). قبل كده كان paddingBottom
          ثابت (26) فبيتغطّى على أي جهاز التطبيق بيترسم فيه خلف شريط النظام.
          الحل: حافة الأمان السفلية الفعلية (insets.bottom، من
          react-native-safe-area-context — بتشتغل على أندرويد/آيفون/APK،
          وعلى الويب قيمتها 0 فبيفضل الحد الأدنى 26 زي الأول). */}
      <View style={[styles.submitBar, { paddingBottom: Math.max(26, insets.bottom + 14) }]}>
        {!editingAd && (
          <Pressable style={[styles.draftBtn, savingDraft && styles.submitBtnDisabled]} onPress={handleSaveDraft} disabled={savingDraft}>
            {savingDraft ? <ActivityIndicator color="#22A652" size="small" /> : <Text style={styles.draftBtnText}>{t("حفظ كمسودة")}</Text>}
          </Pressable>
        )}
        <Pressable style={[styles.submitBtn, { flex: 1 }, submitting && styles.submitBtnDisabled]} onPress={submit} disabled={submitting}>
          {submitting ? (
            <ActivityIndicator color="white" size="small" />
          ) : (
            <Text style={styles.submitBtnText}>{editingAd ? t("حفظ") : t("نشر الإعلان")}</Text>
          )}
        </Pressable>
      </View>

      {/* ↔ مؤشر الضغط/الرفع: بيظهر طول ما عملية النشر شغالة ويمنع أي لمس أو رجوع بالغلط. */}
      <UploadProgressModal
        visible={submitting && uploadUi !== null}
        phase={uploadUi?.phase ?? "upload"}
        progress={uploadUi?.value ?? 0}
        withCompression={uploadUi?.withCompression ?? false}
      />
      <ReelLimitModal visible={limitOpen} onClose={() => setLimitOpen(false)} />
    </KeyboardAvoid>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    legalBox: { backgroundColor: themeColors.surface, borderRadius: 12, padding: 12, marginTop: 18, gap: 4 },
    legalTitle: { fontSize: 13, fontWeight: "900", color: themeColors.text },
    legalText: { fontSize: 12, color: themeColors.textMuted, lineHeight: 19 },
    rightsRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 },
    rightsBox: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: themeColors.textSubtle, alignItems: "center", justifyContent: "center", backgroundColor: themeColors.surface },
    rightsBoxOn: { backgroundColor: "#22A652", borderColor: "#22A652" },
    rightsBoxError: { borderColor: "#DC2626" },
    rightsMark: { color: "white", fontSize: 14, fontWeight: "900", lineHeight: 16 },
    rightsLabel: { flex: 1, fontSize: 12.5, fontWeight: "600", color: themeColors.text, lineHeight: 20 },
    container: { flex: 1, backgroundColor: themeColors.background },
    header: { paddingTop: 50, paddingBottom: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: themeColors.border },
    closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: themeColors.surface, alignItems: "center", justifyContent: "center" },
    headerTitle: { fontSize: 14, fontWeight: "900", color: themeColors.text },
    authRequiredBox: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
    authRequiredTitle: { fontSize: 16, fontWeight: "900", color: themeColors.text, marginBottom: 8, textAlign: "center" },
    authRequiredSubtitle: { fontSize: 13, color: themeColors.textSubtle, textAlign: "center", marginBottom: 20 },
    authRequiredBtn: { backgroundColor: "#22A652", paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
    authRequiredBtnText: { color: "white", fontWeight: "700", fontSize: 14 },
    row2: { flexDirection: "row", gap: 12 },
    hint: { fontSize: 10.5, color: themeColors.textSubtle, marginTop: 4 },
    mediaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    mediaCell: { width: 84, height: 84, borderRadius: 10, overflow: "hidden", backgroundColor: themeColors.surface },
    videoCell: { alignItems: "center", justifyContent: "center", backgroundColor: "#111827" },
    videoCellText: { fontSize: 22 },
    mediaRemove: { position: "absolute", top: 4, right: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
    mediaRemoveText: { color: "white", fontSize: 13, fontWeight: "900", marginTop: -1 },
    musicHeader: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: themeColors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 14 },
    musicHeaderValue: { flex: 1, fontSize: 13.5, fontWeight: "700", color: themeColors.text },
    musicChevron: { color: themeColors.textSubtle, fontSize: 14 },
    previewBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: themeColors.card, borderWidth: 1.5, borderColor: "#22A652", alignItems: "center", justifyContent: "center" },
    previewBtnOn: { backgroundColor: "#22A652" },
    previewBtnText: { fontSize: 13, color: "#22A652", fontWeight: "900" },
    musicCheck: { color: "#22A652", fontSize: 16, fontWeight: "900" },
    mediaCellMain: { borderWidth: 2, borderColor: "#22A652" },
    mainStar: { position: "absolute", bottom: 3, left: 3, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
    mainStarText: { color: "white", fontSize: 14, fontWeight: "900", marginTop: -1 },
    mainBadge: { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "rgba(34,166,82,0.92)", paddingVertical: 1, alignItems: "center" },
    mainBadgeText: { color: "white", fontSize: 9.5, fontWeight: "900" },
    photoCounter: { fontSize: 12, fontWeight: "800", color: themeColors.textSubtle, marginBottom: 6 },
    mediaAdd: { width: 84, height: 84, borderRadius: 10, borderWidth: 1.5, borderColor: "#22A652", borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
    musicItem: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: themeColors.surface, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: themeColors.border },
    musicItemActive: { borderColor: "#22A652", backgroundColor: themeColors.isDark ? "rgba(34,166,82,0.18)" : "#ECFDF5" },
    musicNote: { fontSize: 16 },
    musicText: { fontSize: 12.5, fontWeight: "700", color: themeColors.textMuted },
    finishSelector: { backgroundColor: themeColors.surface, borderWidth: 1, borderColor: themeColors.border, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
    finishSelectorText: { fontSize: 13.5, color: themeColors.text },
    finishSelectorPlaceholder: { fontSize: 13.5, color: themeColors.textSubtle },
    finishOptions: { backgroundColor: themeColors.card, borderWidth: 1, borderColor: themeColors.border, borderRadius: 10, marginTop: 4, overflow: "hidden" },
    finishOption: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: themeColors.border },
    finishOptionActive: { backgroundColor: themeColors.isDark ? "rgba(34,166,82,0.18)" : "#ECFDF5" },
    finishOptionText: { fontSize: 13, color: themeColors.textMuted, fontWeight: "700" },
    finishOptionActiveText: { fontSize: 13, color: themeColors.isDark ? "#6EE7B7" : "#047857", fontWeight: "800" },
    submitBar: { flexDirection: "row", gap: 10, padding: 14, paddingBottom: 26, borderTopWidth: 1, borderTopColor: themeColors.border, backgroundColor: themeColors.background },
    ackRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 12 },
    ackBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: themeColors.textSubtle, alignItems: "center", justifyContent: "center", marginTop: 1 },
    ackBoxOn: { backgroundColor: "#22A652", borderColor: "#22A652" },
    ackBoxError: { borderColor: "#ef4444" },
    ackTick: { color: "white", fontSize: 14, fontWeight: "900", lineHeight: 16 },
    ackText: { flex: 1, fontSize: 12.5, lineHeight: 20, color: themeColors.text, fontWeight: "600" },
    ackLink: { color: "#22A652", fontWeight: "800", textDecorationLine: "underline", fontSize: 12.5, marginTop: 6 },
    submitBtn: { backgroundColor: "#22A652", borderRadius: 14, paddingVertical: 15, alignItems: "center" },
    submitBtnDisabled: { backgroundColor: "#8fcaa6" },
    submitBtnText: { color: "white", fontWeight: "900", fontSize: 14 },
    draftBtn: { flex: 1, borderWidth: 1.5, borderColor: "#22A652", borderRadius: 14, paddingVertical: 15, alignItems: "center" },
    draftBtnText: { color: "#22A652", fontWeight: "900", fontSize: 13 },
  });
}