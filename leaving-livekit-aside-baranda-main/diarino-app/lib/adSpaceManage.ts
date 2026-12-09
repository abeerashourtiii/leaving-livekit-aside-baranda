// ↔ منطق «إدارة المساحة الإعلانية» لصاحب الإعلان (دوال نقية قابلة للاختبار): مرحلة كل حجز، الأيام المتبقية، وما يُسمح به (تعديل / تجديد).
//   المراحل: awaiting_payment (بانتظار السداد) · in_review (قيد مراجعة الإدارة) · scheduled (مجدول بتاريخ مستقبلى) · active (نشط الآن)
//   · ended (منتهٍ) · rejected (مرفوض) · cancelled (ملغى). «مجدول» = طلب مفعّل starts_at فى المستقبل (تفعيل الأدمن مع تاريخ بدء مطلوب لاحق).
export type AdSpacePhase = "awaiting_payment" | "in_review" | "scheduled" | "active" | "ended" | "rejected" | "cancelled";

export function adSpacePhase(o: { status: string; startsAt: string | null; endsAt: string | null }, nowMs: number): AdSpacePhase {
  switch (o.status) {
    case "pending_payment": return "awaiting_payment";
    case "submitted": return "in_review";
    case "rejected": return "rejected";
    case "cancelled": return "cancelled";
    case "expired": return "ended";
    case "active": {
      const end = o.endsAt ? Date.parse(o.endsAt) : NaN;
      const start = o.startsAt ? Date.parse(o.startsAt) : NaN;
      if (Number.isFinite(end) && end <= nowMs) return "ended";
      if (Number.isFinite(start) && start > nowMs) return "scheduled";
      return "active";
    }
    default: return "in_review";
  }
}

export const AD_SPACE_PHASE_LABELS: Record<AdSpacePhase, string> = {
  awaiting_payment: "بانتظار السداد",
  in_review: "قيد مراجعة الإدارة",
  scheduled: "مجدول بتاريخ مستقبلي",
  active: "نشط حاليًا",
  ended: "منتهي",
  rejected: "مرفوض",
  cancelled: "ملغى",
};

// الأيام المتبقية على الانتهاء (تقريب لأعلى؛ 0 لو انتهى). المجدول: كامل المدة تُحسب من البدء، فنعدّ من بدايته.
export function adSpaceDaysRemaining(o: { startsAt: string | null; endsAt: string | null }, nowMs: number): number {
  if (!o.endsAt) return 0;
  const end = Date.parse(o.endsAt);
  if (!Number.isFinite(end) || end <= nowMs) return 0;
  return Math.max(0, Math.ceil((end - nowMs) / 86_400_000));
}

// التعديل متاح قبل الانتهاء (الطلب غير المفعّل يُعدَّل مباشرة، والمفعّل/المجدول بطلب مراجعة). التجديد/الحجز من جديد للمنتهى والمرفوض والملغى.
export function adSpaceCanEdit(p: AdSpacePhase): boolean { return p === "awaiting_payment" || p === "in_review" || p === "scheduled" || p === "active"; }
export function adSpaceCanRenew(p: AdSpacePhase): boolean { return p === "ended" || p === "rejected" || p === "cancelled"; }
export function adSpaceIsCurrent(p: AdSpacePhase): boolean { return adSpaceCanEdit(p); }

// ترتيب العرض: الحالية أولًا (نشط ← مجدول ← قيد المراجعة ← بانتظار السداد) ثم السابقة (الأحدث أولًا).
const PHASE_RANK: Record<AdSpacePhase, number> = { active: 0, scheduled: 1, in_review: 2, awaiting_payment: 3, ended: 4, rejected: 5, cancelled: 6 };
export function sortAdSpaceOrders<T extends { status: string; startsAt: string | null; endsAt: string | null; createdAt: string }>(orders: T[], nowMs: number): T[] {
  return orders.slice().sort((a, b) => {
    const ra = PHASE_RANK[adSpacePhase(a, nowMs)], rb = PHASE_RANK[adSpacePhase(b, nowMs)];
    return ra - rb || Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}

// أول وآخر يوم عرض (YYYY-MM-DD بتوقيت القاهرة) لنص «من ... إلى ...»: النهاية = آخر يوم كامل قبل ends_at.
export function cairoYmd(iso: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
