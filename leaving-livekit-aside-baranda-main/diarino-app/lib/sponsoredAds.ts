// ↔ منطق صرف (بلا استيرادات) للإعلان الممول — قابل للاختبار فى scripts/test-units.mjs.
//   (migration 20261217000000_sponsored_ads_ad_space_cta_policy_55.sql)
// ↔ v59: التسعير بنوع المحتوى (فيديو ≤ 3 دقائق / بوست صورة) ويظهر فى الرئيسية (البحث) فقط. «placement» مفهوم قديم يبقى لعرض الإعلانات القديمة (search/both).
export type SponsoredPlacementKey = "search" | "both";
export type SponsoredType = "video" | "image";
export const SPONSORED_TYPES: SponsoredType[] = ["video", "image"];
export const SPONSORED_TYPE_LABELS: Record<SponsoredType, string> = { video: "فيديو (حتى 3 دقائق)", image: "بوست صورة" };
export const SPONSORED_DAYS = [1, 3, 7] as const;
export type SponsoredDays = (typeof SPONSORED_DAYS)[number];
export const SPONSORED_PLACEMENT_LABELS: Record<SponsoredPlacementKey, string> = {
  search: "في صفحة البحث فقط",
  both: "في صفحة البحث + صفحة الريلز معاً",
};
export const SPONSORED_DAY_LABELS: Record<number, string> = { 1: "يوم واحد (24 ساعة)", 3: "3 أيام", 7: "أسبوع (7 أيام)" };

export const sponsoredPriceKey = (type: string, days: number) => `${type}:${days}`;
// الأسعار الافتراضية للعرض فقط — الخادم هو الحَكَم (sponsored_ad_media_prices).
export const DEFAULT_SPONSORED_PRICES: Record<string, number> = {
  "video:1": 300, "video:3": 750, "video:7": 1400,
  "image:1": 200, "image:3": 500, "image:7": 1000,
};

export type CtaKind = "whatsapp" | "url" | "phone" | "property";
export type CtaLabelKey = "contact" | "signup" | "install" | "visit" | "details";
export const CTA_LABELS: Record<CtaLabelKey, string> = {
  contact: "تواصل معنا", signup: "سجّل الآن", install: "تثبيت", visit: "زيارة الموقع", details: "عرض التفاصيل",
};
export function parseCtaLabel(v: unknown): CtaLabelKey {
  return v === "signup" || v === "install" || v === "visit" || v === "details" ? v : "contact";
}
// الأزرار المتاحة حسب وجهة التحويل (أولها الافتراضى): واتساب/هاتف ← تواصل معنا؛ رابط خارجى ← سجّل الآن / تثبيت / زيارة الموقع / تواصل معنا.
export function ctaChoices(kind: CtaKind): CtaLabelKey[] {
  if (kind === "whatsapp" || kind === "phone") return ["contact"];
  if (kind === "url") return ["signup", "install", "visit", "contact"];
  return ["details"];
}

// رابط خارجى: نقبل «example.com» ونضيف https://؛ ونرفض أى مخطط آخر. null = غير صالح.
export function normalizeAdUrl(raw: string): string | null {
  let v = (raw ?? "").trim();
  if (!v || /\s/.test(v)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = `https://${v}`;
  if (!/^https:\/\/[^/@?#]+\.[^/@?#]+([/?#]|$)/i.test(v) || v.length > 1000) return null;
  return v;
}

// ───────── وتيرة الظهور فى الخلاصات ─────────
export const SPONSORED_FIRST_AFTER = 6;
// البحث: ثم كل 4 إلى 6 كروت (أعداد زوجية فيبقى صف الشبكة مكتملًا). الريلز: ثم كل 7 إلى 8 ريلز.
export const SEARCH_GAPS = [4, 6];
export const REEL_GAPS = [7, 8];

export type Slot<T, A> = { kind: "item"; item: T } | { kind: "ad"; ad: A; n: number };

/**
 * يُدرج إعلانًا بعد أول 6 عناصر ثم بعد كل gap عناصر، بالتناوب العادل بين الإعلانات (rotation = نقطة بداية الدور).
 * complete = لا توجد صفحات أخرى: لو القائمة أقصر من 6 يظهر إعلان واحد فى آخرها (الإعلان الممول غير مرتبط بالفلاتر).
 */
export function insertSponsored<T, A>(items: T[], ads: A[], gaps: number[], rotation = 0, complete = true): Slot<T, A>[] {
  const out: Slot<T, A>[] = [];
  const len = ads.length;
  let n = 0;
  let next = SPONSORED_FIRST_AFTER;
  const push = () => {
    out.push({ kind: "ad", ad: ads[(((Math.floor(rotation) + n) % len) + len) % len], n });
    n += 1;
  };
  items.forEach((item, i) => {
    out.push({ kind: "item", item });
    if (len && i + 1 === next) {
      push();
      next += gaps[(n - 1) % gaps.length];
    }
  });
  if (len && complete && items.length < SPONSORED_FIRST_AFTER) push();
  return out;
}

export type SearchRow<T, A> = { kind: "cards"; items: (T | null)[] } | { kind: "ad"; ad: A; n: number };
// صفوف صفحة البحث: كروت بأعمدة columns وبطاقة الإعلان بعرض الصفحة كله.
export function toRows<T, A>(slots: Slot<T, A>[], columns: number): SearchRow<T, A>[] {
  const rows: SearchRow<T, A>[] = [];
  let buf: (T | null)[] = [];
  const flush = () => {
    if (!buf.length) return;
    while (buf.length < columns) buf.push(null);
    rows.push({ kind: "cards", items: buf });
    buf = [];
  };
  for (const s of slots) {
    if (s.kind === "ad") { flush(); rows.push(s); continue; }
    buf.push(s.item);
    if (buf.length === columns) flush();
  }
  flush();
  return rows;
}
