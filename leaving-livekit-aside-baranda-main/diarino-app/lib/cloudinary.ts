import { Platform } from "react-native";
import { supabase } from "./supabase";
import { computeFingerprint, runDeduped } from "./mediaDedup";
import { bunnyPlaybackUri, bunnyThumbnailUrl } from "./bunny";
import { bunnyCropUrl, bunnyImageVariant, isBunnyImageUrl } from "./bunnyImage";

// ↔ K3: رفع موقَّع عبر edge function (cloudinary-sign): توقيع قصير العمر لكل رفع بعد التحقق من جلسة غير مجهولة وحد يومى لكل مستخدم.
//   مُعطَّل افتراضيًا (EXPO_PUBLIC_SIGNED_UPLOADS=1 لتفعيله)؛ ما دام الدالة/الأسرار غير مُهيّأة (501) أو تعذّر الاتصال نرجع للمسار القديم (preset عام)
//   أثناء الانتقال، إلا مع EXPO_PUBLIC_SIGNED_UPLOADS_STRICT=1 (لا رجوع للمسار غير الموقَّع). **تجاوز الحد اليومى لا يرجع للمسار القديم أبدًا.**
const SIGNED_UPLOADS = process.env.EXPO_PUBLIC_SIGNED_UPLOADS === "1";
const SIGNED_UPLOADS_STRICT = process.env.EXPO_PUBLIC_SIGNED_UPLOADS_STRICT === "1";

export class UploadQuotaError extends Error {
  constructor() {
    super("upload_quota_reached");
    this.name = "UploadQuotaError";
  }
}

type SignedUploadParams = { signature: string; timestamp: number; api_key: string; cloud_name: string; folder: string; upload_preset: string };

async function fetchUploadSignature(kind: "image" | "video" | "audio"): Promise<SignedUploadParams> {
  const { data, error } = await supabase.functions.invoke<SignedUploadParams>("cloudinary-sign", { body: { resourceType: kind } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 429) throw new UploadQuotaError();
    throw error;
  }
  if (!data?.signature || !data.upload_preset) throw new Error("cloudinary-sign returned an incomplete response");
  return data;
}

// ↔ Direct-from-device uploads to Cloudinary using the app's unsigned
// upload preset. Unsigned uploads only ever need the cloud name + the
// preset name — never the API key or (especially) the API secret, which
// must never be shipped inside client code. That's the whole point of
// configuring an upload preset on the Cloudinary dashboard: it lets the
// preset itself define what's allowed (folder, formats, size caps, auto
// moderation, etc.) so the app never has to hold real credentials.
//
// ↔ NOTE (Diarino → Baranda rename): left as "Diarino_uploads" on purpose
// — this string must match the preset name actually configured on the
// Cloudinary dashboard byte-for-byte, or every upload in the app breaks.
// Rename the preset on Cloudinary first, then update this constant to match.
const CLOUD_NAME = "ufz5snhv";

// ↔ preset منفصل لكل نوع (مهم جدًا): الـ preset "Diarino_uploads" عليه Incoming transformation للفيديو
// (c_limit,w_1280,h_1280,q_auto:good,vc_h264,f_mp4 — شوف docs/video-pipeline.md). التحويل ده بيسري على
// *أى* رفع بنفس الـ preset، فأى صورة بتترفع بيه بتتحوّل لملف .mp4 تالف بنوع "image" (رابط
// …/image/upload/….mp4 بيرجّع 400 وطوله 0) — وده سبب إعلانات/صور بتظهر سودا أو فاضية. فالصور بقت بتترفع
// بـ preset تاني بدون أى تحويل فيديو: "Diarino_images" (أنشئه Unsigned — docs/cloudinary-image-preset.md).
// الأسماء قابلة للتغيير من متغيرات البيئة: EXPO_PUBLIC_CLOUDINARY_IMAGE_PRESET / _VIDEO_PRESET.
const VIDEO_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_VIDEO_PRESET || "Diarino_uploads";
const IMAGE_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_IMAGE_PRESET || "Diarino_images";
// presets بديلة للصور لو الأساسى مش موجود (بتتجرّب بالترتيب)
const IMAGE_FALLBACK_PRESETS = ["ml_default"];
// ↔ مقاطع المكتبة الموسيقية (صوت فقط): preset خاص Unsigned وبدون Incoming transformation للفيديو (720p) —
// لو مش موجود بنرجع لـ preset الفيديو. الإعداد فى docs/cloudinary-music-preset.md.
const MUSIC_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_MUSIC_PRESET || "Diarino_music";

// ↔ أخطاء رفع معروفة بمعنى واضح للمستخدم/الأدمن (الواجهات بتعرض message كما هى).
export class CloudinaryUploadError extends Error {
  code: "image_preset_missing" | "image_preset_converts_to_video" | "video_as_image";
  constructor(code: CloudinaryUploadError["code"], message: string) {
    super(message);
    this.name = "CloudinaryUploadError";
    this.code = code;
  }
}

export type CloudinaryUploadResult = {
  url: string;
  publicId: string;
  width: number | null;
  height: number | null;
  duration: number | null; // seconds — videos only
  thumbnailUrl: string | null; // videos only, auto-derived
  format: string;
  bytes: number;
  // ↔ true = أُعيد استخدام رفع سابق لنفس الملف (لم يُرفع شيء جديد) — راجع lib/mediaDedup.ts. لا تسجّله فى سجل media ثانيةً.
  reused?: boolean;
};

export const VIDEO_AS_IMAGE_MESSAGE = "الملف المختار فيديو وليس صورة — اختر صورة (JPG أو PNG).";
const IMAGE_PRESET_MISSING_MESSAGE = `preset رفع الصور «${IMAGE_PRESET}» غير موجود على Cloudinary. أنشئه (Unsigned وبدون أى Incoming transformation للفيديو) كما فى docs/cloudinary-image-preset.md ثم أعد المحاولة.`;
const IMAGE_PRESET_CONVERTS_MESSAGE = `الـ preset المستخدم لرفع الصور «${IMAGE_PRESET}» بيحوّل الصور إلى فيديو (mp4) — شيل منه الـ Incoming transformation الخاص بالفيديو (f_mp4/vc_h264) أو استخدم preset للصور بدونه (docs/cloudinary-image-preset.md).`;
const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "avi", "mkv", "3gp"];

// ↔ رابط ملف فيديو (حسب الامتداد) — بنستخدمه عشان نعرف إعلانات اتخزّنت بالغلط بفيديو بدل صورة.
export function isVideoUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const path = url.split("?")[0].toLowerCase();
  return VIDEO_EXTENSIONS.some((e) => path.endsWith("." + e));
}

// ↔ إصلاح أخطاء 400 Bad Request للفيديو (الويب/أندرويد/آيفون/APK): Cloudinary له مساران مختلفان —
//   /image/upload/ للصور و/video/upload/ للفيديو — وتحويلات الصور (w_800,q_auto,f_auto…) لا تصلح لمسار الفيديو
//   ولا لملف .mp4 على مسار الصور (يرجّع 400). فكل رابط بامتداد فيديو يمرّ من هنا:
//     • cldIsCloudinary: هل الرابط من res.cloudinary.com ومعه /upload/؟
//     • cldVideoSource(url): رابط التشغيل الصحيح للفيديو = مسار /video/upload/ وبدون أى تحويلات صور (بيشيل
//       أى segments قبل رقم النسخة v123).
//     • cldVideoPosterUrl(url, transform): صورة (jpg) من أول إطار للفيديو على مسار /video/upload/ بتحويل
//       مناسب للصور (f_auto بيتحوّل لـ f_jpg لأن الامتداد .jpg).
//   الدوال المخصّصة للصور (cldOptimized / cldThumbnail / cldCrop / cldImageCandidates) بتستخدمهم تلقائيًا لو اللى وصلها
//   رابط فيديو، فمفيش مكان فى التطبيق يطلب «image/upload/…mp4» تانى.
export function cldIsCloudinary(url: string | null | undefined): boolean {
  return !!url && url.includes("res.cloudinary.com") && url.includes("/upload/");
}

function splitUpload(url: string): { head: string; segs: string[]; query: string } {
  const [noQuery, ...q] = url.split("?");
  const marker = "/upload/";
  const i = noQuery.indexOf(marker) + marker.length;
  return { head: noQuery.slice(0, i - marker.length), segs: noQuery.slice(i).split("/"), query: q.length ? "?" + q.join("?") : "" };
}

// ↔ مصدر تشغيل الريل: فيديو Bunny ← HLS التكيفى على أندرويد/آيفون وMP4 fallback على الويب؛ أى رابط آخر (Cloudinary القديم) ← cldVideoSource كما كان.
export function reelPlaybackUri(url: string | null | undefined): string {
  return bunnyPlaybackUri(url, Platform.OS) ?? cldVideoSource(url);
}

export function cldVideoSource(url: string | null | undefined): string {
  if (!url) return "";
  if (!cldIsCloudinary(url) || !isVideoUrl(url)) return url;
  const { head, segs, query } = splitUpload(url);
  const v = segs.findIndex((s) => /^v\d+$/.test(s));
  const rest = v > 0 ? segs.slice(v) : segs; // نحذف تحويلات الصور المخزّنة قبل رقم النسخة
  const base = head.replace(/\/(image|video|raw)$/, "");
  return `${base}/video/upload/${rest.join("/")}${query}`;
}

export function cldVideoPosterUrl(url: string | null | undefined, transform = "w_800,q_auto,f_auto"): string {
  if (!url) return "";
  const bunnyThumb = bunnyThumbnailUrl(url);
  if (bunnyThumb) return bunnyThumb;
  if (!cldIsCloudinary(url)) return url;
  const src = cldVideoSource(url);
  const t = ["so_0", ...transform.split(",").filter((x) => x && !/^so_/.test(x)).map((x) => (x === "f_auto" ? "f_jpg" : x))];
  if (!t.some((x) => x.startsWith("f_"))) t.push("f_jpg");
  const { head, segs, query } = splitUpload(src);
  return `${head}/upload/${t.join(",")}/${segs.join("/")}${query}`.replace(/\.[a-z0-9]+(\?.*)?$/i, ".jpg$1");
}

// ↔ uploadToCloudinary() — picks a local file:// URI (from
// expo-image-picker) straight up to Cloudinary and returns duration +
// dimensions in the same response, so there's no separate "processing"
// step to poll for on the client.
//
// ⚠ Cloudinary لا بيضغط الفيديو تلقائيًا: الملف بيتخزّن (ويتعرض فى الريلز
// عبر secure_url) *بحجمه الأصلي* إلا لو الـ upload preset نفسه (Dashboard →
// Settings → Upload → Upload presets) فيه "Incoming transformation" للفيديو.
// الرفع غير الموقّع (unsigned) مينفعش يبعت transformation/eager من التطبيق،
// عشان كده الضبط ده لازم يتعمل على الـ preset. التفاصيل والقيم المقترحة فى
// docs/video-pipeline.md.
//
// onProgress (اختياري): نسبة الرفع 0..1 — بنستخدمه لمؤشر "رفع الفيديو". لما يتبعت
// بنرفع بـ XMLHttpRequest (الوحيد اللي بيدّي upload progress فى React Native
// والويب)؛ ولما مايتبعتش بنفضل على fetch زي الأول — فباقي الاستخدامات (صور
// البروفايل/الشات/الأدمن) متأثرتش.
//
// ↔ منع التكرار (lib/mediaDedup.ts): الدالة العامة uploadToCloudinary تحسب بصمة الملف وتعيد استخدام رفع سابق لنفس الملف من نفس المستخدم
// بدل رفعه مرة أخرى (يوفّر Storage وBandwidth). options.fingerprintUri: الملف الأصلى الذى تُحسب بصمته لو الذى يُرفع نسخة مضغوطة/مُعدَّلة
// (فيُطابَق الأصل عند إعادة المحاولة رغم اختلاف بايتات الناتج المضغوط). options.skipDedup: رفع فعلى دائمًا.
// ⚠ لا overwrite=true ولا public_id من العميل هنا إطلاقًا — حتى لا يُستبدل ملف موجود بالخطأ.
export async function uploadToCloudinary(
  uri: string,
  rawType: "image" | "video" | "audio",
  onProgress?: (ratio: number) => void,
  options?: { fingerprintUri?: string; skipDedup?: boolean }
): Promise<CloudinaryUploadResult> {
  if (options?.skipDedup) return uploadToCloudinaryRaw(uri, rawType, onProgress);
  let ownerId: string | null = null;
  try {
    ownerId = (await supabase.auth.getSession()).data.session?.user?.id ?? null;
  } catch {
    ownerId = null;
  }
  const fp = ownerId ? await computeFingerprint(options?.fingerprintUri ?? uri, rawType) : null;
  if (!ownerId || !fp) return uploadToCloudinaryRaw(uri, rawType, onProgress);
  const result = await runDeduped(ownerId, fp, () => uploadToCloudinaryRaw(uri, rawType, onProgress));
  if (result.reused) onProgress?.(1);
  return result;
}

async function uploadToCloudinaryRaw(
  uri: string,
  rawType: "image" | "video" | "audio",
  onProgress?: (ratio: number) => void
): Promise<CloudinaryUploadResult> {
  // ↔ الصوت بيترفع على Cloudinary كـ resource_type "video" (Cloudinary مفيهاش نوع audio منفصل).
  const type: "image" | "video" = rawType === "image" ? "image" : "video";
  const isAudio = rawType === "audio";
  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${type}/upload`;

  const filename = uri.split("/").pop() || `upload.${type === "video" ? "mp4" : "jpg"}`;
  const ext = (filename.split(".").pop() || (type === "video" ? "mp4" : "jpg")).toLowerCase();
  const mime = isAudio ? `audio/${ext === "mp3" ? "mpeg" : ext}` : type === "video" ? `video/${ext}` : `image/${ext === "jpg" ? "jpeg" : ext}`;

  // ↔ بنجهّز الملف مرة واحدة، وبنبنى FormData جديد لكل محاولة preset (الملف على الويب Blob، وعلى الموبايل
  //   {uri,type,name} بيتبعت من الـ URI نفسه فى كل محاولة).
  let webBlob: Blob | null = null;
  let webName = "";
  if (Platform.OS === "web") {
    // ↔ إصلاح "Unsupported source URL: [object Object]" على الويب: صيغة {uri,type,name} خاصة بـ React Native فقط
    // — على الويب FormData بتحوّلها لنص "[object Object]" فكان Cloudinary يرفض *كل* رفع من الويب (صور الإعلانات،
    // الصور الشخصية، الشات، الفيديو...). على الويب لازم نبعت الملف نفسه كـ Blob: بنجيبه من blob:/data: URI
    // اللى بيرجّعه الـ picker، ونسمّيه بامتداد صحيح من نوعه الفعلى (الـ URI على الويب مالوش امتداد).
    webBlob = await (await fetch(uri)).blob();
    if (type === "image" && webBlob.type.startsWith("video/")) throw new CloudinaryUploadError("video_as_image", VIDEO_AS_IMAGE_MESSAGE);
    const blobExt = ((webBlob.type.split("/")[1] || (type === "video" ? "mp4" : "jpg")).split(";")[0] || "jpg").replace("jpeg", "jpg");
    webName = `upload-${Date.now()}.${blobExt}`;
  } else if (type === "image" && VIDEO_EXTENSIONS.includes(ext)) {
    // ↔ ملف فيديو اتختار كـ "صورة" (بعض المعارض بتسمح بده): بنرفضه بدل ما يتخزّن بامتداد mp4 ورابط
    // image/upload — ورابط زي ده Cloudinary بيرجّع 400 عند عرضه كصورة (إعلان بصورة سوداء).
    throw new CloudinaryUploadError("video_as_image", VIDEO_AS_IMAGE_MESSAGE);
  }

  let signed: SignedUploadParams | null = null;
  if (SIGNED_UPLOADS) {
    try {
      signed = await fetchUploadSignature(isAudio ? "audio" : type);
    } catch (err) {
      if (err instanceof UploadQuotaError || SIGNED_UPLOADS_STRICT) throw err;
      console.warn("signed upload unavailable; falling back to the legacy preset:", err);
    }
  }

  const makeForm = (preset: string) => {
    const form = new FormData();
    if (webBlob) {
      form.append("file", webBlob, webName);
    } else {
      // React Native's fetch/FormData accepts this {uri,type,name} shape for
      // file fields — it streams the file instead of loading it into memory
      // as a blob first, which matters for multi-minute property videos.
      // (كانت @ts-ignore) — الشكل {uri,type,name} خاص بـ React Native؛ نحوّله بنوع صريح بدل تعطيل فحص الأنواع للسطر كله.
      form.append("file", { uri, type: mime, name: filename } as unknown as Blob);
    }
    form.append("upload_preset", preset);
    if (signed) {
      form.append("api_key", signed.api_key);
      form.append("timestamp", String(signed.timestamp));
      form.append("signature", signed.signature);
      form.append("folder", signed.folder);
    }
    return form;
  };

  const send = async (preset: string) => {
    const form = makeForm(preset);
    if (onProgress) return await postFormWithProgress(endpoint, form, onProgress);
    const res = await fetch(endpoint, { method: "POST", body: form as unknown as BodyInit });
    return { ok: res.ok, json: await res.json() };
  };

  const isPresetMissing = (json: { error?: { message?: string } }) => {
    const msg = json?.error?.message || "";
    return /preset/i.test(msg) && /(not found|unknown|invalid|disabled)/i.test(msg);
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const isConvertedToVideo = (json: any) =>
    String(json?.format).toLowerCase() === "mp4" || /\.mp4(\?|$)/i.test(String(json?.secure_url));

  // ↔ الصور: preset الصور أولًا، ولو مش موجود أو بيحوّل الصور لفيديو نجرّب "ml_default" (preset Unsigned
  // افتراضى بيتعمل مع أى حساب Cloudinary) قبل ما نفشل برسالة واضحة. الفيديو: preset الفيديو بس.
  // ↔ K3: مع التوقيع يكون الـ preset هو ما يحدّده الخادم فقط (لا مسار احتياطى بين presets).
  const presets = signed
    ? [signed.upload_preset]
    : type === "image" ? [IMAGE_PRESET, ...IMAGE_FALLBACK_PRESETS.filter((p) => p !== IMAGE_PRESET)] : isAudio ? [MUSIC_PRESET, VIDEO_PRESET] : [VIDEO_PRESET];

  let ok = false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any = null;
  let lastFailure: "missing" | "converted" | "other" = "other";
  for (let i = 0; i < presets.length; i++) {
    ({ ok, json } = await send(presets[i]));
    const last = i === presets.length - 1;
    if (!ok) {
      if ((type === "image" || isAudio) && isPresetMissing(json)) { lastFailure = "missing"; if (!last) continue; }
      else lastFailure = "other";
      break;
    }
    if (type === "image" && isConvertedToVideo(json)) {
      // ↔ صورة اتحوّلت لـ mp4 (preset عليه f_mp4) = ملف تالف مش هيتعرض أبدًا — منحفظش رابطه.
      lastFailure = "converted"; ok = false;
      if (!last) continue;
      break;
    }
    break;
  }
  if (!ok) {
    if (lastFailure === "missing" && !isAudio) throw new CloudinaryUploadError("image_preset_missing", IMAGE_PRESET_MISSING_MESSAGE);
    if (lastFailure === "converted") throw new CloudinaryUploadError("image_preset_converts_to_video", IMAGE_PRESET_CONVERTS_MESSAGE);
    throw new Error(json?.error?.message || "تعذر الرفع إلى Cloudinary");
  }

  return {
    url: json.secure_url,
    publicId: json.public_id,
    width: json.width ?? null,
    height: json.height ?? null,
    duration: json.duration ?? null,
    thumbnailUrl: type === "video" && !isAudio ? cldVideoThumbnail(json.secure_url) : null,
    format: json.format,
    bytes: json.bytes,
  };
}

// ↔ POST لـ FormData مع تقدم الرفع (XHR). بيحل على أي status (بيرجّع ok + json) وبيرفض
// بس لو الاتصال نفسه اتقطع — نفس عقد fetch+res.json() اللي فوق.
function postFormWithProgress(
  endpoint: string,
  form: FormData,
  onProgress: (ratio: number) => void
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ ok: boolean; json: any }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", endpoint);
    if (xhr.upload) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total));
      };
    }
    xhr.onload = () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let json: any = null;
      try { json = JSON.parse(xhr.responseText); } catch { /* رد مش JSON */ }
      const ok = xhr.status >= 200 && xhr.status < 300;
      if (ok) onProgress(1);
      resolve({ ok, json });
    };
    xhr.onerror = () => reject(new Error("انقطع الاتصال أثناء الرفع"));
    xhr.ontimeout = () => reject(new Error("انتهت مهلة الرفع"));
    xhr.onabort = () => reject(new Error("تم إلغاء الرفع"));
    xhr.send(form as unknown as XMLHttpRequestBodyInit);
  });
}

// ↔ "عند عرض صورة: استخدم w_800,q_auto,f_auto" — inserts a Cloudinary
// delivery transformation right after /upload/ in a secure_url so the
// CDN serves an already-compressed, format-optimized version sized for
// how it's actually displayed, instead of the original upload. Only
// touches real Cloudinary URLs; anything else (older Supabase Storage
// URLs from before this, local file:// previews) passes through as-is.
export function cldOptimized(url: string | null | undefined, transform = "w_800,q_auto,f_auto"): string {
  if (!url) return "";
  if (isBunnyImageUrl(url)) return bunnyImageVariant(url, transform); // ↔ صور ريلز الصور على Bunny: width/height عبر Optimizer (lib/bunnyImage.ts)
  if (!url.includes("res.cloudinary.com") || !url.includes("/upload/")) return url;
  // ↔ رابط فيديو (.mp4…) يُعرض كصورة: نرجّع لقطة الإطار الأول من مسار /video/upload/ (لا نمرّر تحويلات الصور على مسار الصور).
  if (isVideoUrl(url)) return cldVideoPosterUrl(url, transform);
  // ↔ لو الرابط فيه تحويل مخزّن قبل كده (مثلاً قص الإعلان c_crop,... من لوحة الأدمن)،
  // تحويل العرض لازم يتحط *بعده* مش قبله — تحويلات Cloudinary بتتنفّذ بالترتيب
  // (قص إحداثيات الصورة الأصلية الأول، وبعدين تصغير). التحويلات المخزّنة بتكون قبل
  // جزء النسخة v123. من غير تحويلات مخزّنة السلوك زي الأول بالظبط.
  const marker = "/upload/";
  const i = url.indexOf(marker) + marker.length;
  const head = url.slice(0, i);
  const segs = url.slice(i).split("/");
  const v = segs.findIndex((s) => /^v\d+$/.test(s));
  segs.splice(v > 0 ? v : 0, 0, transform);
  return head + segs.join("/");
}

// ↔ قص صورة Cloudinary بإحداثيات نسبية (0..1 من عرض/ارتفاع الصورة): بنحوّلها لبكسلات
// على أبعاد الصورة المرفوعة ونخزّن رابط فيه تحويل c_crop — فالقص بيتطبّق عند العرض
// على كل المنصات (أندرويد/آيفون/ويب/APK) من غير أي مكتبة native، والصورة الأصلية
// كاملة فاضلة على Cloudinary. بيرجّع الرابط + أبعاد المقصوص بالبكسل.
export function cldCrop(
  url: string,
  rect: { x: number; y: number; w: number; h: number; padAspect?: number },
  srcW: number,
  srcH: number
): { url: string; width: number; height: number } {
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  // ↔ «احتواء كامل (Fit)»: لو الصورة أُظهرت أصغر من الإطار (rect.padAspect = نسبة الإطار) نقصّ الجزء الظاهر ثم نملأ الفراغ
  //   بخلفية ضبابية (c_pad + b_blurred) لتطابق المعاينة. الاتجاه الذى لا يغطّى الإطار يكون متمركزًا (لا سحب فيه) فيصحّ التوسيط.
  const padAspect = rect.padAspect && rect.padAspect > 0 ? rect.padAspect : 0;
  // ↔ لو القص بيغطّى الصورة كلها تقريبًا (الصورة أصلًا بنسبة المساحة ومن غير تكبير) مفيش داعى
  // لتحويل c_crop خالص — بنستخدم رابط الصورة الأصلى زي ما هو (أضمن وأخف، وما بيعتمدش على
  // السماح بتحويلات مخصّصة فى حساب Cloudinary).
  if (!padAspect && rect.w >= 0.995 && rect.h >= 0.995) return { url, width: srcW, height: srcH };
  if (isVideoUrl(url)) return { url, width: srcW, height: srcH }; // لا قص لروابط الفيديو
  const w = clamp(Math.round(rect.w * srcW), 1, srcW);
  const h = clamp(Math.round(rect.h * srcH), 1, srcH);
  const x = clamp(Math.round(rect.x * srcW), 0, srcW - w);
  const y = clamp(Math.round(rect.y * srcH), 0, srcH - h);
  // مقاس اللوحة النهائية عند الـ Fit: تغطّى الجزء المقصوص بدقته الأصلية (عرض 480..1600).
  const canvasW = padAspect ? clamp(Math.round(Math.max(w, h * padAspect)), 480, 1600) : w;
  const canvasH = padAspect ? Math.round(canvasW / padAspect) : h;
  // ↔ صور Bunny: القص يُحفظ فى الرابط ويُطبَّق عند العرض (AdImage) — الأصل كامل على Bunny.
  if (isBunnyImageUrl(url)) return { url: bunnyCropUrl(url, rect, srcW, srcH, padAspect > 0), width: padAspect ? canvasW : w, height: padAspect ? canvasH : h };
  if (!url.includes("res.cloudinary.com") || !url.includes("/upload/")) return { url, width: padAspect ? canvasW : w, height: padAspect ? canvasH : h };
  const full = rect.w >= 0.995 && rect.h >= 0.995;
  const segs: string[] = [];
  if (!full) segs.push(`c_crop,g_north_west,x_${x},y_${y},w_${w},h_${h}`);
  if (padAspect) segs.push(`c_pad,w_${canvasW},h_${canvasH},b_blurred:400:15`);
  return {
    url: url.replace("/upload/", `/upload/${segs.join("/")}/`),
    width: padAspect ? canvasW : w,
    height: padAspect ? canvasH : h,
  };
}

// ↔ a thumbnail transformation for grids/lists, where 800px is overkill.
export function cldThumbnail(url: string | null | undefined): string {
  return cldOptimized(url, "w_400,h_400,c_fill,q_auto,f_auto");
}

// ↔ derives a poster-frame JPEG from a Cloudinary video URL (frame at
// 0s) — used both for the upload-result thumbnail below and, since it's
// a pure URL transform with no extra network round-trip, to show a
// static poster for reel cards that aren't near the active one instead
// of mounting a real <Video> player for every item (see ReelCard.tsx).
export function cldVideoThumbnail(videoUrl: string): string {
  const bunnyThumb = bunnyThumbnailUrl(videoUrl);
  if (bunnyThumb) return bunnyThumb; // Bunny: الصورة المصغّرة التلقائية (thumbnail.jpg)
  if (!cldIsCloudinary(videoUrl)) return videoUrl.replace(/\.\w+$/, ".jpg");
  const src = cldVideoSource(videoUrl); // يصحّح /image/upload/…mp4 إلى /video/upload/ ويشيل تحويلات الصور
  return src.replace("/video/upload/", "/video/upload/so_0/").replace(/\.\w+$/, ".jpg");
}

// ↔ صورة "بوستر" الريل (أول إطار) بحجم وجودة مناسبين للعرض فقط: w_720 +
// q_auto بدل الإطار الكامل بدقة الفيديو الأصلية (ممكن يبقى مئات الكيلوبايت)،
// فبتتحمّل وتتخزّن أسرع بكتير. بتتعرض فوق الفيديو لحد ما أول إطار يشتغل
// فعليًا (ReelCard.tsx) وبتتحمّل مسبقًا للريلز الجاية (lib/reelPrefetch.ts)
// — فالتنقل بين الريلز مفيهوش شاشة سوداء ولا انتظار.
export function cldReelPoster(videoUrl: string): string {
  const bunnyThumb = bunnyThumbnailUrl(videoUrl);
  if (bunnyThumb) return bunnyThumb; // Bunny: الصورة المصغّرة التلقائية (thumbnail.jpg)
  if (!cldIsCloudinary(videoUrl)) return videoUrl.replace(/\.\w+$/, ".jpg");
  const src = cldVideoSource(videoUrl);
  return src.replace("/video/upload/", "/video/upload/so_0,w_720,c_limit,q_auto/").replace(/\.\w+$/, ".jpg");
}

// ↔ إصلاح "كروت العقارات (نتائج البحث، وقايمة إعلانات صفحة المعلن) بتعرض
// تدرّج لوني بدل صورة حقيقية": ترتيب أولويات لاختيار صورة فعلية للكارت
// — صورة الغلاف اللي رفعها المعلن، وإلا أول صورة فعلية من الوسائط، وإلا
// لقطة حقيقية من الريل نفسه (نفس طريقة بوستر الريل فى ReelCard.tsx).
// التدرّج اللوني (ReelBackground) بيفضل بس كبديل احتياطي للحالة النادرة
// إن الإعلان من غير أي صورة أو فيديو خالص. مركزّة هنا (مش مكررة فى كل
// شاشة) عشان أي كارت عقار جديد فى المستقبل ياخد نفس السلوك تلقائيًا.
export function cardThumbnailUrl(item: { coverImage: string | null; media: { type: string; url: string }[] }): string | null {
  if (item.coverImage) return cldThumbnail(item.coverImage);
  const firstImage = item.media?.find((m) => m.type === "image");
  if (firstImage) return cldThumbnail(firstImage.url);
  const firstVideo = item.media?.find((m) => m.type === "video");
  // ↔ لقطة الإطار الأول بحجم الكارت (400×400) بدل الإطار بدقة الفيديو الأصلية — توفير باندويث فى شبكات البحث/المعلن/إعلاناتى. لا يُحمَّل فيديو.
  if (firstVideo) return cldVideoPosterUrl(firstVideo.url, "w_400,h_400,c_fill,q_auto,f_auto") || cldVideoThumbnail(firstVideo.url);
  return null;
}

// ↔ صورة غلاف مصغّرة لكارت «إعلانات مميزة» (أعرض من كارت الشبكة): نفس ترتيب أولويات cardThumbnailUrl (الغلاف ← أول صورة ← لقطة من الفيديو)
//   لكن بأبعاد الكارت العريض (w_640,h_440). هى نفس روابط Cloudinary المخزّنة فى Supabase مع تحويل عرض فقط — لا إعادة رفع ولا تحميل فيديو.
export function featuredCardThumbnailUrl(item: { coverImage: string | null; media: { type: string; url: string }[] }): string | null {
  const T = "w_640,h_440,c_fill,q_auto,f_auto";
  if (item.coverImage) return cldOptimized(item.coverImage, T);
  const firstImage = item.media?.find((m) => m.type === "image");
  if (firstImage) return cldOptimized(firstImage.url, T);
  const firstVideo = item.media?.find((m) => m.type === "video");
  if (firstVideo) return cldVideoPosterUrl(firstVideo.url, T) || cldVideoThumbnail(firstVideo.url);
  return null;
}

// ↔ بيشيل تحويل القص (c_crop,...) المخزّن فى رابط الإعلان ويرجّع رابط الصورة الأصلية المرفوعة —
// بنستخدمه كخط رجوع لو تحميل نسخة المقصوصة فشل لأى سبب (قيود Cloudinary مثلًا).
export function cldStripCrop(url: string | null | undefined): string {
  if (!url) return "";
  return url.replace(/\/upload\/c_crop,[^/]+\//, "/upload/");
}

// ↔ روابط مرشّحة لعرض صورة إعلان بترتيب الأفضلية (يتجرّب واحد واحد لحد ما يشتغل — شوف
// components/shared/CascadeImage.tsx): النسخة المقصوصة بعرض مناسب، بالتحويل المعتاد w_800، الرابط كما هو،
// وبعدها الأصل بدون قص. ولو الرابط لملف فيديو اتخزّن بالغلط (…/image/upload/….mp4 — Cloudinary بيرجّع 400)
// بنجرّب الأول لقطة poster من الفيديو (…/video/upload/so_0,…/….jpg).
export function cldImageCandidates(url: string | null | undefined, width = 1200): string[] {
  if (!url) return [];
  const base = cldStripCrop(url);
  const list: string[] = [];
  if (isVideoUrl(url)) {
    // ↔ رابط فيديو اتخزّن كصورة: لقطة الإطار الأول من /video/upload/ (وبدون أى تحويل صور على الملف نفسه).
    return [cldVideoPosterUrl(url, `w_${width},q_auto,f_jpg`)].filter((v) => !!v);
  }
  list.push(
    cldOptimized(url, `w_${width},q_auto,f_auto`),
    cldOptimized(url, "w_800,q_auto,f_auto"),
    url,
    cldOptimized(base, "w_800,q_auto,f_auto"),
    base
  );
  return list.filter((v, i) => !!v && list.indexOf(v) === i);
}
