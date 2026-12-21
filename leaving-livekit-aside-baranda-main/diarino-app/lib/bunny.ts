// ↔ مساعدات Bunny Stream (فيديوهات الريلز الجديدة) — دوال صرفة بلا استيرادات (تُختبر فى scripts/test-units.mjs).
//   روابط Bunny كلها بالشكل https://<CDN_HOST>/<VIDEO_GUID>/<ملف> حيث الملف:
//     playlist.m3u8 (بث HLS التكيفى للموبايل) | play_720p.mp4 / play_480p.mp4 / play_360p.mp4 (نسخ MP4 fallback للويب) | thumbnail.jpg (صورة الغلاف التلقائية)
//   لذلك كل الروابط تُشتقّ من أى رابط واحد (المخزَّن فى media[].url = MP4) بلا حاجة لحقول إضافية، والتطبيق يميّزها عن Cloudinary من شكل المسار
//   (فيعمل أيضًا لو استُخدم نطاق مخصّص للـ CDN بدل *.b-cdn.net).
export type BunnyUrlInfo = { host: string; videoId: string; file: string };

const GUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const BUNNY_RE = new RegExp(`^https://([^/?#]+)/(${GUID})/(playlist\\.m3u8|play_\\d{3,4}p\\.mp4|thumbnail(?:_\\d+)?\\.jpg|original)(?:[?#].*)?$`);

export function parseBunnyUrl(url: string | null | undefined): BunnyUrlInfo | null {
  if (!url) return null;
  const m = BUNNY_RE.exec(url);
  return m ? { host: m[1], videoId: m[2], file: m[3] } : null;
}

export const isBunnyUrl = (url: string | null | undefined): boolean => parseBunnyUrl(url) !== null;
export const bunnyVideoId = (url: string | null | undefined): string | null => parseBunnyUrl(url)?.videoId ?? null;

const base = (i: BunnyUrlInfo) => `https://${i.host}/${i.videoId}`;
export function bunnyHlsUrl(url: string | null | undefined): string | null {
  const i = parseBunnyUrl(url);
  return i ? `${base(i)}/playlist.m3u8` : null;
}
export function bunnyMp4Url(url: string | null | undefined, resolution = 720): string | null {
  const i = parseBunnyUrl(url);
  return i ? `${base(i)}/play_${resolution}p.mp4` : null;
}
export function bunnyThumbnailUrl(url: string | null | undefined): string | null {
  const i = parseBunnyUrl(url);
  return i ? `${base(i)}/thumbnail.jpg` : null;
}

/** مصدر التشغيل: أندرويد/آيفون ← HLS التكيفى، الويب ← MP4 (المتصفحات لا تشغّل HLS بدون مكتبة). null = ليس رابط Bunny (يُستخدم مسار Cloudinary). */
export function bunnyPlaybackUri(url: string | null | undefined, platform: string): string | null {
  const i = parseBunnyUrl(url);
  if (!i) return null;
  return platform === "web" ? (i.file.startsWith("play_") ? `${base(i)}/${i.file}` : `${base(i)}/play_720p.mp4`) : `${base(i)}/playlist.m3u8`;
}

/** درجات MP4 التراجعية (لو الدرجة غير متاحة لفيديو مصدره أصغر/قياس عمودى) من الأعلى للأقل. */
export const BUNNY_MP4_STEPS = [720, 480, 360, 240] as const;
export function bunnyNextMp4Step(current: number): number | null {
  const idx = BUNNY_MP4_STEPS.indexOf(current as (typeof BUNNY_MP4_STEPS)[number]);
  return idx >= 0 && idx < BUNNY_MP4_STEPS.length - 1 ? BUNNY_MP4_STEPS[idx + 1] : null;
}

/**
 * مصدر التشغيل حسب «جودة الفيديو» التى اختارها المستخدم: "auto" ← نفس bunnyPlaybackUri (HLS تكيفى على الموبايل، MP4 على الويب)،
 * ورقم (720/480/360/240) ← ملف MP4 بهذه الدرجة (play_<n>p.mp4) على كل المنصات. null = ليس رابط Bunny.
 */
export function bunnyQualityUri(url: string | null | undefined, platform: string, quality: "auto" | number): string | null {
  if (quality === "auto") return bunnyPlaybackUri(url, platform);
  return bunnyMp4Url(url, quality);
}

// ───────── TUS (رفع مباشر لـ Bunny) ─────────
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function utf8Bytes(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
export function base64Utf8(s: string): string {
  const b = utf8Bytes(s);
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < b.length ? B64[n & 63] : "=");
  }
  return out;
}
/** ترويسة Upload-Metadata لبروتوكول TUS: "key base64(value),key base64(value)". */
export function tusMetadata(meta: Record<string, string>): string {
  return Object.entries(meta).map(([k, v]) => `${k} ${base64Utf8(v)}`).join(",");
}

export type BunnyUploadInfo = {
  videoId: string;
  libraryId: string;
  tusEndpoint: string;
  authorizationSignature: string;
  authorizationExpire: number;
  hlsUrl: string;
  mp4Url: string;
  thumbnailUrl: string;
};

/** ترويسات التفويض التى يشترطها Bunny فى *كل* طلب TUS (إنشاء ثم PATCH). */
export function bunnyAuthHeaders(info: Pick<BunnyUploadInfo, "authorizationSignature" | "authorizationExpire" | "videoId" | "libraryId">): Record<string, string> {
  return {
    AuthorizationSignature: info.authorizationSignature,
    AuthorizationExpire: String(info.authorizationExpire),
    VideoId: info.videoId,
    LibraryId: info.libraryId,
  };
}
