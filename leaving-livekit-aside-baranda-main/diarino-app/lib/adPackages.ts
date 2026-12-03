// ↔ منطق صرف (بلا استيرادات) لباقات الإعلانات — قابل للاختبار فى scripts/test-units.mjs. (migration 20261202000000_ad_packages.sql)
export type AdTierKey = "pro" | "super" | "elite";
export type AdKind = "featured" | "repeated" | "reel";

// أنواع الترقية فى كل باقة: برو = مميز، سوبر = مميز + مكرر، إيليت = مميز + مكرر + ريلز ممول.
export const AD_TIERS: { key: AdTierKey; label: string; kinds: AdKind[]; badge?: string }[] = [
  { key: "pro", label: "باقة برو (Pro)", kinds: ["featured"] },
  { key: "super", label: "باقة سوبر (Super)", kinds: ["featured", "repeated"] },
  { key: "elite", label: "باقة إيليت (Elite)", kinds: ["featured", "repeated", "reel"] },
];
export const AD_KIND_LABELS: Record<AdKind, string> = { featured: "إعلان مميز", repeated: "إعلان مكرر", reel: "إعلان ريلز (ممول)" };
export const AD_KIND_HINTS: Record<AdKind, string> = {
  featured: "يظهر في قسم «إعلانات مميزة» في مختلف أماكنه بالتطبيق",
  repeated: "يظهر مرة كل 15 كارت إعلان في صفحة البحث فقط (ولا يظهر في الريلز)",
  reel: "يظهر بشكل مدعوم وبارز أثناء تصفح صفحة الريلز الرئيسية",
};
// ↔ نصوص مختصرة لعرض مزايا الباقة داخل أعمدة صفحة «باقات الإعلانات» (النصوص الكاملة أعلاه تبقى كما هى).
export const AD_KIND_SHORT: Record<AdKind, string> = {
  featured: "يظهر في قسم «إعلانات مميزة»",
  repeated: "في صفحة البحث فقط مرة كل 15 كارت (ولا يظهر في الريلز)",
  reel: "إعلان ريلز ممول في صفحة الريلز الرئيسية",
};
export type AdOrderStatusKey = "pending_payment" | "submitted" | "active" | "rejected" | "cancelled";
export const AD_QTYS = [1, 3] as const;
export const AD_DAYS = [7, 30] as const;

export const adPriceKey = (tier: string, qty: number, days: number) => `${tier}:${qty}:${days}`;
// الأسعار الافتراضية (تُعدَّل من الأدمن فى ad_package_prices؛ هذه نسخة احتياطية للعرض فقط — الخادم هو الحَكَم).
export const DEFAULT_AD_PRICES: Record<string, number> = {
  [adPriceKey("pro", 1, 7)]: 100, [adPriceKey("pro", 1, 30)]: 350, [adPriceKey("pro", 3, 7)]: 250, [adPriceKey("pro", 3, 30)]: 900,
  [adPriceKey("super", 1, 7)]: 200, [adPriceKey("super", 1, 30)]: 700, [adPriceKey("super", 3, 7)]: 500, [adPriceKey("super", 3, 30)]: 1800,
  [adPriceKey("elite", 1, 7)]: 600, [adPriceKey("elite", 1, 30)]: 2200, [adPriceKey("elite", 3, 7)]: 1500, [adPriceKey("elite", 3, 30)]: 4000,
};
export function adPriceFor(prices: Record<string, number> | undefined, tier: string, qty: number, days: number): number {
  const k = adPriceKey(tier, qty, days);
  return prices?.[k] ?? DEFAULT_AD_PRICES[k] ?? 0;
}

// ───────── التواريخ (توقيت القاهرة، كما يحسبها الخادم) ─────────
export function cairoToday(nowMs: number): string {
  // en-CA يعطى YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
}
export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export type ScheduleChoice = { date: string | null };
// خيارات بدء التفعيل لإعلان: الحى متاح ← «فورًا بعد موافقة الإدارة» + مواعيد قادمة؛ الحى مكتمل ← لا فورى: أقرب موعد متاح ثم مواعيد بعده.
export function scheduleChoices(todayYmd: string, isFull: boolean, nearestIso: string | null): ScheduleChoice[] {
  const tomorrow = addDaysYmd(todayYmd, 1);
  if (!isFull) {
    return [{ date: null }, ...[3, 7, 14, 30].map((n) => ({ date: addDaysYmd(todayYmd, n) }))];
  }
  let first = tomorrow;
  if (nearestIso) {
    const nearest = cairoToday(new Date(nearestIso).getTime());
    first = nearest > tomorrow ? nearest : tomorrow;
  }
  return [0, 3, 7, 14].map((n) => ({ date: addDaysYmd(first, n) }));
}

// ───────── الإعلان المكرر فى صفحة البحث: مرة كل 15 كارت (لا يُستخدم أبدًا فى الريلز) ─────────
export const REPEAT_EVERY = 15;
export type WithRepeat<T> = T & { repeatKey?: string };
// يُدخل إعلانًا مكررًا بعد كل `every` كارت حقيقى (فقط لو بقى بعده كروت، فلا يظهر إعلان فى نهاية القائمة)، بالتناوب على المتاح.
export function insertRepeatedAds<T extends { id: string }>(items: T[], repeated: T[], every = REPEAT_EVERY): WithRepeat<T>[] {
  if (!repeated.length || items.length <= every) return items;
  const out: WithRepeat<T>[] = [];
  let n = 0;
  items.forEach((it, i) => {
    out.push(it);
    if ((i + 1) % every === 0 && i + 1 < items.length) {
      const r = repeated[n % repeated.length];
      out.push({ ...r, repeatKey: `repeat-${r.id}-${n}` });
      n += 1;
    }
  });
  return out;
}

// ───────── عرض حالة الإعلان داخل الباقة ─────────
export type AdItemStatus = "pending" | "scheduled" | "active" | "expired" | "cancelled";
export function adItemStatusLabel(s: AdItemStatus, wantStart: string | null): string {
  if (s === "active") return "نشط";
  if (s === "scheduled") return wantStart ? "مجدول بتاريخ مستقبلي" : "بانتظار توفر مكان في الحي";
  if (s === "pending") return "بانتظار موافقة الأدمن";
  if (s === "expired") return "انتهت مدته";
  return "ملغى";
}
export function adRemaining(qty: number, used: number): number {
  return Math.max(qty - used, 0);
}
