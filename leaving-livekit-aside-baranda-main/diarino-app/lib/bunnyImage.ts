// ↔ صور «ريلز الصور» على Bunny (Edge Storage + CDN) — دوال صرفة بلا استيرادات (تُختبر فى scripts/test-units.mjs).
//   ⚠ Bunny Stream = فيديو فقط؛ الصور تُرفع بالدالة bunny-image-upload إلى Storage Zone وتُخدَّم من Pull Zone.
//   كل الروابط بالشكل https://<CDN_HOST>/ri/<userId>/<imageId>.<jpg|png|webp> — فيُميَّز الرابط من شكل المسار وحده (بلا متغير بيئة للنطاق،
//   ويعمل أيضًا مع نطاق مخصّص). التصغير عند العرض عبر Bunny Optimizer لو مفعّل على الـ Pull Zone (معاملات width/height)؛ بدونه تُعرض الصورة كما رُفعت.
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const BUNNY_IMAGE_RE = new RegExp(`^https://([^/?#]+)/ri/(${UUID})/(${UUID})\\.(jpg|png|webp)(?:[?#].*)?$`);

export type BunnyImageInfo = { host: string; ownerId: string; imageId: string; ext: string };

export function parseBunnyImageUrl(url: string | null | undefined): BunnyImageInfo | null {
  if (!url) return null;
  const m = BUNNY_IMAGE_RE.exec(url);
  return m ? { host: m[1], ownerId: m[2], imageId: m[3], ext: m[4] } : null;
}
export const isBunnyImageUrl = (url: string | null | undefined): boolean => parseBunnyImageUrl(url) !== null;
export const bunnyImageId = (url: string | null | undefined): string | null => parseBunnyImageUrl(url)?.imageId ?? null;

/**
 * رابط عرض مصغَّر عبر Bunny Optimizer. يقبل نفس نص التحويل المستخدم لـ Cloudinary ("w_800,q_auto,f_auto" / "w_400,h_400,c_fill,...")
 * فتعمل كل أماكن العرض الحالية (cldOptimized) بلا تغيير: w_ ← width، وh_ مع c_fill ← height + aspect_ratio، وq_ رقمية ← quality (الافتراضى 80).
 * ليس رابط صورة Bunny ← يرجّع الرابط كما هو.
 */
export function bunnyImageVariant(url: string, transform: string): string {
  const info = parseBunnyImageUrl(url);
  if (!info) return url;
  const base = url.split(/[?#]/)[0];
  const w = /(?:^|,)w_(\d{2,4})(?:,|$)/.exec(transform)?.[1];
  const h = /(?:^|,)h_(\d{2,4})(?:,|$)/.exec(transform)?.[1];
  const q = /(?:^|,)q_(\d{1,3})(?:,|$)/.exec(transform)?.[1];
  const params: string[] = [];
  if (w) params.push(`width=${w}`);
  if (w && h && /(?:^|,)c_fill(?:,|$)/.test(transform)) params.push(`height=${h}`, `aspect_ratio=${w}:${h}`);
  params.push(`quality=${q ?? 80}`);
  return `${base}?${params.join("&")}`;
}

/** نوع الصورة من أول بايتات الملف (نفس فحص الدالة bunny-image-upload). null = غير مدعوم. */
export function sniffImageMime(b: ArrayLike<number>): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

/** أقصى حجم لرفع صورة (يطابق الدالة). الأكبر يرجع لمسار Cloudinary الذى يصغّر عند العرض. */
export const BUNNY_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

// ───────── قص الصور (البانرات/المساحات الإعلانية) ─────────
// Bunny لا يقصّ بمستطيل حر عبر الرابط، فنحفظ مواصفات القص داخل الرابط نفسه (?cr=x,y,w,h,sw,sh[&pad=1]) والصورة الأصلية كاملة على Bunny،
// ويطبّقها مكوّن العرض AdImage (components/shared/AdImage.tsx) على كل المنصات بلا أى مكتبة native. Bunny يتجاهل المعامل غير المعروف.
// (x,y,w,h) نسب 0..1 من الصورة الأصلية، (sw,sh) أبعادها بالبكسل، pad=1 = «احتواء كامل» بخلفية ضبابية.
export type BunnyCrop = { x: number; y: number; w: number; h: number; sw: number; sh: number; pad: boolean };

export function bunnyCropUrl(url: string, rect: { x: number; y: number; w: number; h: number }, srcW: number, srcH: number, pad: boolean): string {
  if (!isBunnyImageUrl(url)) return url;
  const base = url.split(/[?#]/)[0];
  const n = (v: number) => String(Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000);
  return `${base}?cr=${n(rect.x)},${n(rect.y)},${n(rect.w)},${n(rect.h)},${Math.round(srcW)},${Math.round(srcH)}${pad ? "&pad=1" : ""}`;
}

export function parseBunnyCrop(url: string | null | undefined): BunnyCrop | null {
  if (!url || !isBunnyImageUrl(url)) return null;
  const q = url.split("?")[1]?.split("#")[0];
  if (!q) return null;
  const cr = /(?:^|&)cr=([^&]+)/.exec(q)?.[1]?.split(",").map(Number);
  if (!cr || cr.length !== 6 || cr.some((v) => !Number.isFinite(v))) return null;
  const [x, y, w, h, sw, sh] = cr;
  if (w <= 0 || h <= 0 || sw <= 0 || sh <= 0) return null;
  return { x, y, w, h, sw, sh, pad: /(?:^|&)pad=1(?:&|$)/.test(q) };
}

/** مقاسات رسم الصورة الأصلية داخل إطار cW×cH بحيث يظهر الجزء المقصوص: cover = يملأ الإطار، pad = يُحتوى كاملًا (والفراغ بخلفية ضبابية). */
export function cropLayout(c: BunnyCrop, cW: number, cH: number): { width: number; height: number; left: number; top: number } {
  const sx = cW / (c.w * c.sw);
  const sy = cH / (c.h * c.sh);
  const s = c.pad ? Math.min(sx, sy) : Math.max(sx, sy);
  const width = c.sw * s;
  const height = c.sh * s;
  return { width, height, left: cW / 2 - (c.x + c.w / 2) * width, top: cH / 2 - (c.y + c.h / 2) * height };
}
