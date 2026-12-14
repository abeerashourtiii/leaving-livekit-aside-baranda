// ↔ مساعدات معاينة «تنظيف ملفات Cloudinary» (لوحة الأدمن): روابط المصغّرات + مفاتيح التحديد + تنسيق البيانات. دوال صرفة بلا استيرادات (تُختبر فى scripts/test-units.mjs).
export type CleanupItem = {
  resource_type: string; // image | video | raw
  public_id: string;
  url?: string | null;
  bytes?: number | null;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  format?: string | null;
  uploaded_at?: string | null;
  owner_id?: string | null;
  owner_name?: string | null;
  context?: string | null;
  source?: string | null;
  source_table?: string | null;
  reason?: string | null;
  attempts?: number | null;
  last_error?: string | null;
  id?: number | string;
};

/** مفتاح التحديد = نفس صيغة `only` فى الدالة السحابية (cloudinary-cleanup): "<resource_type>/<public_id>". */
export const cleanupKey = (c: Pick<CleanupItem, "resource_type" | "public_id">) => `${c.resource_type}/${c.public_id}`;

/** يضيف تحويلًا بعد `/upload/` (أول تحويل). يرجّع null لو الرابط ليس رابط Cloudinary رفع. */
function withTransform(url: string, transform: string): string | null {
  const i = url.indexOf("/upload/");
  if (i < 0 || !/^https?:\/\//i.test(url)) return null;
  return `${url.slice(0, i + 8)}${transform}/${url.slice(i + 8)}`;
}

/** مصغّرة مربعة: صورة ← نسخة مصغّرة مضغوطة، فيديو ← إطار أول كصورة JPG، raw/غير معروف ← null (يُعرض رمز). */
export function cleanupThumbUrl(url: string | null | undefined, type: string, size = 160): string | null {
  if (!url) return null;
  if (type === "image") return withTransform(url, `c_fill,w_${size},h_${size},q_auto,f_auto`);
  if (type === "video") {
    const t = withTransform(url, `so_0,c_fill,w_${size},h_${size},q_auto,f_jpg`);
    if (!t) return null;
    const q = t.indexOf("?");
    const base = q < 0 ? t : t.slice(0, q);
    const query = q < 0 ? "" : t.slice(q);
    return `${base.replace(/\.[A-Za-z0-9]{2,5}$/, "")}.jpg${query}`; // امتداد الفيديو ← jpg (إطار أول)
  }
  return null;
}

export function formatBytesAr(b: number | null | undefined): string {
  if (b == null || !Number.isFinite(b) || b < 0) return "—";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDurationAr(sec: number | null | undefined): string | null {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return null;
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** أبعاد "1080×1920" أو null. */
export function formatDimensions(w: number | null | undefined, h: number | null | undefined): string | null {
  return w && h ? `${w}×${h}` : null;
}

/** مجموع أحجام المحدَّد (لتأكيد الإضافة). */
export function sumBytes(items: Pick<CleanupItem, "bytes">[]): number {
  return items.reduce((s, c) => s + (Number(c.bytes) || 0), 0);
}
