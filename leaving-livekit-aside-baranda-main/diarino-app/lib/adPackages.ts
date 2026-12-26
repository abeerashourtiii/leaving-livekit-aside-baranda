// ↔ منطق صرف (بلا استيرادات) لباقات الإعلانات — قابل للاختبار فى scripts/test-units.mjs. (migration 20261202000000_ad_packages.sql)
export type AdTierKey = "pro" | "super" | "elite" | "opening";
export type AdKind = "featured" | "repeated" | "reel" | "opening";

// أنواع الترقية فى كل باقة: برو = مميز، سوبر = مميز + مكرر، إيليت = مميز + مكرر + ريلز ممول، الافتتاحى = أول ريل فى صدارة صفحة الريلز الرئيسية.
export const AD_TIERS: { key: AdTierKey; label: string; kinds: AdKind[]; badge?: string; extras?: string[] }[] = [
  { key: "pro", label: "إعلان مميز", kinds: ["featured"] }, // ↔ بديل «باقة برو»؛ الباقى أدناه للطلبات القديمة السارية فقط (لا شراء جديد).
  { key: "super", label: "باقة سوبر (Super)", kinds: ["featured", "repeated"] },
  { key: "elite", label: "باقة إيليت (Elite)", kinds: ["featured", "repeated", "reel"] },
  // ↔ الباقة الرابعة (بعد إيليت): الإعلان الافتتاحى — إعلان واحد بمدد 24 ساعة / عطلة نهاية الأسبوع / أسبوع، والحد الأقصى لعدد الافتتاحيات النشطة معًا من ad_package_settings.opening_cap (3).
  { key: "opening", label: "باقة الإعلان الافتتاحي", kinds: ["opening"], extras: ["أعلى نسبة مشاهدة مضمونة (بحد أقصى 3 إعلانات متناوبة في الصدارة)"] },
];
export const AD_KIND_LABELS: Record<AdKind, string> = { featured: "إعلان مميز", repeated: "إعلان مكرر", reel: "إعلان ريلز (ممول)", opening: "إعلان افتتاحي" };
export const AD_KIND_HINTS: Record<AdKind, string> = {
  featured: "يظهر في قسم «إعلانات مميزة» في مختلف أماكنه بالتطبيق",
  repeated: "يظهر مرة كل 15 كارت إعلان في صفحة البحث فقط (ولا يظهر في الريلز)",
  reel: "يظهر بشكل مدعوم وبارز أثناء تصفح صفحة الريلز الرئيسية",
  opening: "يظهر في صدارة صفحة الريلز الرئيسية فور فتح التطبيق",
};
// ↔ نصوص مختصرة لعرض مزايا الباقة داخل أعمدة صفحة «باقات الإعلانات» (النصوص الكاملة أعلاه تبقى كما هى).
export const AD_KIND_SHORT: Record<AdKind, string> = {
  featured: "يظهر في قسم «إعلانات مميزة»",
  repeated: "في صفحة البحث فقط مرة كل 15 كارت (ولا يظهر في الريلز)",
  reel: "إعلان ريلز ممول في صفحة الريلز الرئيسية",
  opening: "يظهر في صدارة صفحة الريلز الرئيسية فور فتح التطبيق",
};
export type AdOrderStatusKey = "pending_payment" | "submitted" | "active" | "rejected" | "cancelled";
// ↔ v74: «إعلان مميز» لإعلان واحد فقط. (الطلبات القديمة بـ3 إعلانات يظل رصيدها صالحًا من المحفظة.)
export const AD_QTYS = [1] as const;
export const AD_DAYS = [7, 14, 30] as const;
export type AdPromo = { code: string; percent: number; endsAt: string | null };
// نفس تقريب الخادم (create_ad_package_order) — للعرض فقط؛ الخادم هو الحَكَم.
export function promoPrice(base: number, promo: AdPromo | null | undefined): number {
  return promo ? Math.round((base * (100 - promo.percent)) / 100) : base;
}

// ───────── الإعلان الافتتاحى: خيارات المدة (إعلان واحد فقط) ─────────
//   1 = اليوم الواحد (24 ساعة) · 3 = عطلة نهاية الأسبوع (الخميس + الجمعة + السبت، تبدأ يوم خميس) · 7 = الأسبوع (7 أيام كاملة).
export const AD_OPENING_DAYS = [1, 3, 7] as const;
export const AD_OPENING_WEEKEND_DAYS = 3;
export const AD_OPENING_DEFAULT_CAP = 3;
export function isOpeningTier(tier: string): boolean { return tier === "opening"; }
export const AD_OPENING_OPTION_LABELS: Record<number, string> = {
  1: "اليوم الواحد (24 ساعة)",
  3: "عرض عطلة نهاية الأسبوع (الخميس + الجمعة + السبت — 3 أيام)",
  7: "الأسبوع (7 أيام كاملة)",
};
// السعر «قبل الخصم» = سعر اليوم × عدد الأيام (750 / 1750 بالأسعار الافتراضية) — يتغيّر تلقائيًا لو غيّر الأدمن سعر اليوم. null = لا خصم يُعرض.
export function openingCompareAtPrice(dayPrice: number, optionDays: number, optionPrice: number): number | null {
  if (optionDays <= 1) return null;
  const full = dayPrice * optionDays;
  return full > optionPrice ? full : null;
}
// مدة الباقة بنص مناسب (الافتتاحى: 24 ساعة / 3 أيام عطلة / 7 أيام).
export function adDurationLabel(tier: string, days: number): string {
  if (isOpeningTier(tier)) return days === 1 ? "24 ساعة" : days === AD_OPENING_WEEKEND_DAYS ? "3 أيام (عطلة نهاية الأسبوع)" : `${days} أيام`;
  return `${days} يومًا`;
}
export const adPriceKey = (tier: string, qty: number, days: number) => `${tier}:${qty}:${days}`;
// الأسعار الافتراضية (تُعدَّل من الأدمن فى ad_package_prices؛ هذه نسخة احتياطية للعرض فقط — الخادم هو الحَكَم).
export const DEFAULT_AD_PRICES: Record<string, number> = {
  [adPriceKey("pro", 1, 7)]: 100, [adPriceKey("pro", 1, 14)]: 200, [adPriceKey("pro", 1, 30)]: 350,
  [adPriceKey("super", 1, 7)]: 200, [adPriceKey("super", 1, 30)]: 700,
  [adPriceKey("elite", 1, 7)]: 600, [adPriceKey("elite", 1, 30)]: 2200,
  // الإعلان الافتتاحى (إعلان واحد): يوم / عطلة نهاية الأسبوع (3 أيام) / أسبوع.
  [adPriceKey("opening", 1, 1)]: 250, [adPriceKey("opening", 1, 3)]: 650, [adPriceKey("opening", 1, 7)]: 1500,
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
// يوم الأسبوع (0=الأحد … 4=الخميس … 6=السبت) لتاريخ YYYY-MM-DD.
export function ymdWeekday(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
// خيارات بدء الإعلان الافتتاحى: عطلة نهاية الأسبوع (3 أيام) تبدأ دائمًا يوم خميس — لا خيار «فورًا» (الموافقة قد تأتى فى غير الخميس)
//   إلا لو اليوم خميس والحجز متاح؛ باقى المدد كالباقات الأخرى. isFull = اكتمل الحد (3 افتتاحيات نشطة) ← لا فورى + أقرب موعد.
export function openingScheduleChoices(todayYmd: string, optionDays: number, isFull: boolean, nearestIso: string | null): ScheduleChoice[] {
  if (optionDays !== AD_OPENING_WEEKEND_DAYS) return scheduleChoices(todayYmd, isFull, nearestIso);
  let first = todayYmd;
  if (isFull) {
    const tomorrow = addDaysYmd(todayYmd, 1);
    first = tomorrow;
    if (nearestIso) {
      const nearest = cairoToday(new Date(nearestIso).getTime());
      first = nearest > tomorrow ? nearest : tomorrow;
    }
  }
  while (ymdWeekday(first) !== 4) first = addDaysYmd(first, 1);
  const out: ScheduleChoice[] = [];
  if (!isFull && first === todayYmd) out.push({ date: null });
  for (let i = 0; i < 4; i++) out.push({ date: addDaysYmd(first, 7 * i) });
  return out;
}

// ───────── التناوب العادل بين الإعلانات الافتتاحية النشطة (Round-Robin) ─────────
//   items بترتيب ثابت (الأقدم تفعيلًا أولًا)؛ offset = عدّاد فتحات التطبيق/التحديث (من الخادم ليتساوى الجميع). كل فتحة جديدة تُدوّر القائمة خطوة
//   فيتصدّر كل إعلان بالتساوى (مع 3: أ ب ج ← ب ج أ ← ج أ ب …) ويبقى الجميع فى بداية الصفحة.
export function rotateIntro<T>(items: T[], offset: number): T[] {
  const n = items.length;
  if (n <= 1) return items.slice();
  const k = ((Math.floor(offset) % n) + n) % n;
  return [...items.slice(k), ...items.slice(0, k)];
}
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

// ───────── تفاصيل الإعلان الممول (قائمة ••• فى «إعلاناتي»: «عرض تفاصيل الإعلان الممول») ─────────
//   منطق صرف: يجمع حالة ترويج إعلان واحد (باقة نشطة/مجدولة/قيد المراجعة/منتهية) من طلبات «باقات الإعلانات» (get_my_ad_packages)، ولو مفيش
//   فنرجع للترويج القديم (sponsored_reels: افتتاحى/ريلز ممول) النشط. مفيش أى تغيير فى الأسعار أو السياسات — عرض وتنقل فقط.
export type SponsoredOrderLite = {
  id: string; tier: string; qty: number; days: number; status: string; expiresAt: string | null; used: number;
  items: { propertyId: string; status: string; wantStart: string | null; startsAt: string | null; endsAt: string | null }[];
};
export type SponsoredLegacyLite = { propertyId: string; placement: string; startDate: string; endDate: string | null; active: boolean };
export type SponsoredPhase = "active" | "scheduled" | "pending" | "expired";
export type SponsoredAdInfo = {
  phase: SponsoredPhase;
  source: "package" | "legacy";
  tier: AdTierKey | null;
  kinds: AdKind[];
  orderId: string | null;
  qty: number;
  days: number;
  used: number;
  remaining: number;
  startsAt: string | null;
  endsAt: string | null;
  wantStart: string | null;
  /** المدة المتبقية بالمللى ثانية (نشط فقط، وإلا null). */
  remainingMs: number | null;
  /** الأيام المتبقية (تقريب لأعلى، نشط فقط). */
  daysLeft: number | null;
  /** آخر تاريخ لاستخدام رصيد الباقة المتبقى (باقة 3 إعلانات). */
  creditUntil: string | null;
};
const isAdTier = (v: string): v is AdTierKey => v === "pro" || v === "super" || v === "elite" || v === "opening";
const PHASE_RANK: Record<SponsoredPhase, number> = { active: 0, scheduled: 1, pending: 2, expired: 3 };

export function sponsoredAdInfo(propertyId: string, orders: SponsoredOrderLite[] | undefined, legacy: SponsoredLegacyLite[] | undefined, nowMs: number): SponsoredAdInfo | null {
  type Cand = { phase: SponsoredPhase; order: SponsoredOrderLite; item: SponsoredOrderLite["items"][number] };
  const cands: Cand[] = [];
  for (const o of orders ?? []) {
    if (o.status === "rejected" || o.status === "cancelled") continue;
    for (const it of o.items) {
      if (it.propertyId !== propertyId || it.status === "cancelled") continue;
      let phase: SponsoredPhase;
      if (it.status === "pending") phase = "pending";
      else if (it.status === "expired") phase = "expired";
      else if (it.status === "scheduled") phase = "scheduled";
      else {
        const ends = it.endsAt ? new Date(it.endsAt).getTime() : null;
        const starts = it.startsAt ? new Date(it.startsAt).getTime() : null;
        phase = ends !== null && ends <= nowMs ? "expired" : starts !== null && starts > nowMs ? "scheduled" : "active";
      }
      cands.push({ phase, order: o, item: it });
    }
  }
  if (cands.length) {
    cands.sort((a, b) => PHASE_RANK[a.phase] - PHASE_RANK[b.phase] || (new Date(b.item.endsAt ?? 0).getTime() - new Date(a.item.endsAt ?? 0).getTime()));
    const { phase, order, item } = cands[0];
    const tier: AdTierKey | null = isAdTier(order.tier) ? order.tier : null;
    const ends = item.endsAt ? new Date(item.endsAt).getTime() : null;
    const remainingMs = phase === "active" && ends !== null ? Math.max(0, ends - nowMs) : null;
    const remaining = adRemaining(order.qty, order.used);
    return {
      phase, source: "package", tier, kinds: AD_TIERS.find((x) => x.key === tier)?.kinds ?? [], orderId: order.id,
      qty: order.qty, days: order.days, used: order.used, remaining,
      startsAt: item.startsAt, endsAt: item.endsAt, wantStart: item.wantStart,
      remainingMs, daysLeft: remainingMs === null ? null : Math.ceil(remainingMs / 86_400_000),
      creditUntil: order.qty > 1 && remaining > 0 ? order.expiresAt : null,
    };
  }
  // الترويج القديم (غير المرتبط بباقة): الافتتاحى = intro، الريلز الممول = in_feed. (pkg_* تأتى من الطلبات أعلاه.)
  const l = (legacy ?? []).find((x) => x.propertyId === propertyId && x.active && (x.placement === "intro" || x.placement === "in_feed")
    && (!x.endDate || new Date(x.endDate).getTime() > nowMs));
  if (!l) return null;
  const starts = new Date(l.startDate).getTime();
  const ends = l.endDate ? new Date(l.endDate).getTime() : null;
  const scheduled = Number.isFinite(starts) && starts > nowMs;
  const remainingMs = !scheduled && ends !== null ? Math.max(0, ends - nowMs) : null;
  const kind: AdKind = l.placement === "intro" ? "opening" : "reel";
  return {
    phase: scheduled ? "scheduled" : "active", source: "legacy", tier: kind === "opening" ? "opening" : null, kinds: [kind], orderId: null,
    qty: 1, days: ends !== null && Number.isFinite(starts) ? Math.max(1, Math.round((ends - starts) / 86_400_000)) : 0, used: 1, remaining: 0,
    startsAt: l.startDate, endsAt: l.endDate, wantStart: null, remainingMs, daysLeft: remainingMs === null ? null : Math.ceil(remainingMs / 86_400_000), creditUntil: null,
  };
}

// خيارات «تجديد الإعلان»: نفس الباقة/العدد/المدة بعد التحقق (قيم الروابط نصوص). null = غير صالح ← الشاشة تفتح بالافتراضيات.
export function normalizeRenewChoice(tier: string | undefined, qty: string | undefined, days: string | undefined): { tier: AdTierKey; qty: number; days: number } | null {
  if (!tier || !isAdTier(tier)) return null;
  const d = Number(days);
  if (isOpeningTier(tier)) return (AD_OPENING_DAYS as readonly number[]).includes(d) ? { tier, qty: 1, days: d } : null;
  const q = Number(qty);
  // تجديد باقة قديمة بـ3 إعلانات يصبح إعلانًا واحدًا.
  if ((q !== 1 && q !== 3) || !(AD_DAYS as readonly number[]).includes(d)) return null;
  return { tier, qty: 1, days: d };
}
