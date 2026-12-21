// Field names match the mock `properties` array in app-viewer.html
// (line ~1252) so later screens (search/details/account) can reuse this
// without renaming. Fields unused by the reels feed are still included
// since search/details will need them next.

export type Seller = {
  id: string;
  name: string;
  initial: string;
  verified: boolean;
  listings: number;
  followers: number;
  bio: string;
  // ↔ صورة البروفايل (profiles_public.avatar_url) — الريلز/التفاصيل بتعرضها بدل الحرف الأول لو موجودة.
  avatarUrl?: string | null;
  // ↔ الميزة الدولية لإدخال رقم الهاتف — E.164 كامل (مثل +201012345678)،
  // مش صيغة محلية. راجع lib/phone.ts للتحقق/التنسيق و
  // docs/PHONE_FEATURE_INTEGRATION_NOTES.md لتفاصيل الانتقال من الصيغة
  // المحلية المصرية القديمة.
  phone: string;
};

export type MediaItem = {
  type: "video" | "image";
  url: string;
  // ↔ فيديو Bunny Stream الجديد: url = رابط MP4 fallback (يعمل على الويب وفى كل الأماكن القديمة التى تتوقع .mp4)، والباقى اختيارى ومشتقّ من الرابط
  //   نفسه (lib/bunny.ts) — الموبايل يشغّل HLS التكيفى. فيديوهات Cloudinary القديمة بلا هذه الحقول وتعمل كما كانت.
  hlsUrl?: string;
  bunnyId?: string;
};

export type Purpose = "sale" | "rent";

export type Property = {
  id: string;
  purpose: Purpose;
  type: string; // شقة / فيلا / بنتهاوس / تاون هاوس / تجاري / إداري / طبي / أرض
  title: string;
  shortTitle?: string;
  province: string;
  // ↔ «الحى» (كان يُسمّى «المنطقة»): من الدليل المعتمد data/locations.ts — نفس العمود القديم properties.location.
  location: string;
  // ↔ «المنطقة» (نص حر اختيارى داخل الحى — properties.sub_area، migration 20261203000000). غير موجودة فى الإعلانات القديمة.
  subArea?: string;
  lat?: number;
  lng?: number;
  price: number;
  area: number;
  rooms: number;
  baths: number;
  reception: number;
  floor?: number | null; // اختيارى (null/undefined = غير محدَّد)
  payment?: "cash" | "installment";
  negotiable?: boolean;
  finishType?: string;
  status?: "ready" | "building";
  deliveryDate?: string;
  features: string[];
  description: string;
  likes: number;
  saves: number;
  views: number;
  chats: number;
  // ↔ عدّاد التعليقات (تعليقات + ردود) — properties.comment_count (20261013000000_reel_comments.sql).
  comments?: number;
  createdAt: number;
  media: MediaItem[];
  coverImage: string | null;
  music: string | null;
  // ↔ الترجمة النصية (Captions) فى قايمة خيارات الريل — نص جاهز مُخزَّن
  // مسبقًا (مش مُترجَم تلقائيًا من التطبيق)، شوف الكومنت فى
  // supabase/migrations/20260904000000_reel_captions.sql. غالبية
  // الإعلانات لسه من غيرهم لحد ما يتضاف مصدر تفريغ صوتي/ترجمة حقيقي.
  captionsAr?: string | null;
  captionsEn?: string | null;
  likedByMe?: boolean;
  pinned?: boolean;
  pinnedAt?: number;
  // ↔ حالة مراجعة الأدمن (properties.moderation_status): الإعلان الجديد 'pending' صار الافتراضي approved (النشر فورى)؛ pending/rejected يظهران لصاحبه والأدمن فقط.
  moderationStatus?: "pending" | "approved" | "rejected";
  // ↔ سبب رفض الأدمن (يظهر للمعلن على كارت إعلانه).
  moderationReason?: string;
  // ↔ وقت أول نشر (ms) — بداية نافذة الـ 24 ساعة للتعديل والحذف (lib/adWindow.ts).
  publishedAt?: number;
  // ↔ الإعلان المُغلق بصفقة (تم البيع / تم الإيجار) — يظهر لصاحبه فقط، ويختفى عن الجميع بسياسة RLS.
  closedType?: "sold" | "rented";
  // ↔ false = الإعلان «غير نشط» (أوقفه صاحبه مؤقتًا من إدارة الحساب): لا يظهر فى البحث ولا صفحة المعلن ولا الريلز لغير صاحبه (RLS: migration 20261122000000)، ويبقى فى «إعلاناتي» ليُنشَّط ثانيةً. undefined/true = نشط.
  isActive?: boolean;
  // ↔ created_at الخام (ISO بالميكروثانية) — لمؤشر الترقيم (created_at, id) فى lib/hooks/useProperties.ts (createdAt بالمللى لا يكفى).
  createdAtRaw?: string;
  // ↔ وقت إقرار ملكية الحقوق (يُسجَّل مرة واحدة عند أول نشر بوقت الخادم — لا يتغيّر مع التعديلات).
  rightsDeclaredAt?: string;
  // ↔ Bunny Stream (فيديوهات الريلز الجديدة): معرّف الفيديو + رابط HLS (موبايل) + MP4 fallback (ويب) + الصورة المصغّرة التلقائية. null = لا فيديو Bunny (Cloudinary/صور).
  bunnyVideoId?: string | null;
  bunnyHlsUrl?: string | null;
  bunnyMp4Url?: string | null;
  bunnyThumbnailUrl?: string | null;
  // ↔ "وسّع انتشار إعلانك" — platforms the owner asked to also have this
  // listing reposted to (youtube/facebook/tiktok/instagram), reviewed
  // alongside the reel itself in the admin reels screen.
  sharePlatforms?: string[];
  seller: Seller;
};

export type ReelMode = "video" | "slideshow" | "none";

// ↔ getReelMode() in app-viewer.html
export function getReelMode(p: Property): ReelMode {
  if (!p.media || p.media.length === 0) return "none";
  const hasVideo = p.media.some((m) => m.type === "video");
  const hasImage = p.media.some((m) => m.type === "image");
  if (hasVideo) return "video";
  if (hasImage) return "slideshow";
  return "none";
}

// ↔ fmtPrice() in app-viewer.html
export function fmtPrice(n: number): string {
  return (n || 0).toLocaleString("en-US");
}

// ↔ السعر اختيارى: properties.price قد يكون NULL (يُقرأ 0 على العميل = غير محدَّد). فى كل العرض: بدل «0 ج.م» نكتب «السعر عند التواصل».
export const hasPrice = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** سطر السعر الكامل لكارت/ريل/تفاصيل: «2,280,000 ج.م / شهر» أو «السعر عند التواصل». */
export function priceText(price: number | null | undefined, purpose: string | null | undefined, t: (s: string) => string): string {
  if (!hasPrice(price)) return t("السعر عند التواصل");
  return `${fmtPrice(price)} ${t("ج.م")}${purpose === "rent" ? ` ${t("/ شهر")}` : ""}`;
}

/** جزء السعر فى رسائل المشاركة: « — 2,280,000 ج.م» أو فارغ بلا سعر. */
export const priceShareSuffix = (price: number | null | undefined): string => (hasPrice(price) ? ` — ${fmtPrice(price)} ج.م` : "");

/** أقصى عدد كلمات لعنوان الإعلان (كان 7). */
export const MAX_TITLE_WORDS = 12;

// ↔ AUDIT FIX (تاريخي): كان بيتحقق بس من الصيغة المحلية المصرية.
// @deprecated استُبدلت بالكامل بـ validateAndFormatPhone() في lib/phone.ts
// (تدعم كل الدول عبر libphonenumber-js). موجودة هنا بس علشان مفيش أي كود
// حالي بيستخدمها بعد الآن (صفر مستدعين — تم التأكد بفحص شامل)، فمحتفظ بيها
// كمرجع تاريخي بدل حذفها نهائيًا، تحسبًا لأي اعتماد خارجي مش ظاهر ليا.
export function isValidEgyptPhone(phone: string): boolean {
  return /^01[0125]\d{8}$/.test(phone.replace(/[\s-]/g, ""));
}
