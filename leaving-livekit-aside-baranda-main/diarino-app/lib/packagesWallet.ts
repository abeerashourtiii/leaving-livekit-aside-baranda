// ↔ منطق صرف (بلا استيرادات) لعرض «محفظة الباقات» فى صفحة إدارة الحساب — قابل للاختبار فى scripts/test-units.mjs.
//   قاعدة المدة: لا تبدأ مدة أى باقة (شركات أو إعلانات) إلا بعد موافقة الأدمن وتفعيل الطلب رسميًا؛ لذلك «بانتظار السداد/المراجعة» لا تحمل تاريخ نهاية.

export type WalletOrderLite = { plan: string; status: string; startsAt: string | null; endsAt: string | null };
export type WalletCompanyInput = {
  status: string; // pending | approved | rejected | hidden
  tier: "pro" | "super" | "elite" | null;
  tierSource: "paid" | "free" | null;
  tierUntil: string | null;
  orders: WalletOrderLite[];
};

export type CompanyWalletPhase =
  | "pending_review" // الشركة نفسها قيد مراجعة الإدارة
  | "blocked" // مرفوضة أو مخفية
  | "paid" // اشتراك مدفوع ساري
  | "free" // الفترة المجانية (مزايا برو) سارية
  | "expired"; // معتمدة بلا باقة سارية (المزايا مخفية)

export type CompanyWalletState = {
  phase: CompanyWalletPhase;
  tier: "pro" | "super" | "elite" | null;
  until: string | null;
  daysLeft: number | null;
  expiringSoon: boolean;
  // أول طلب مفتوح: بانتظار السداد، أو «submitted» = بانتظار موافقة الأدمن (المدة لم تبدأ بعد).
  pendingOrder: { plan: string; status: "pending_payment" | "submitted" } | null;
  // تجديدات/ترقيات مفعّلة تبدأ فى المستقبل (طابور) — تظهر كمجدولة.
  queuedOrders: { plan: string; startsAt: string; endsAt: string | null }[];
};

export function daysLeftUntil(iso: string | null | undefined, nowMs: number): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - nowMs;
  return Number.isFinite(ms) ? Math.ceil(ms / 86_400_000) : null;
}

export function companyWalletState(c: WalletCompanyInput, nowMs: number): CompanyWalletState {
  const open = c.orders.find((o) => o.status === "pending_payment" || o.status === "submitted");
  const pendingOrder = open ? { plan: open.plan, status: open.status as "pending_payment" | "submitted" } : null;
  const queuedOrders = c.orders
    .filter((o) => o.status === "active" && !!o.startsAt && new Date(o.startsAt).getTime() > nowMs)
    .map((o) => ({ plan: o.plan, startsAt: o.startsAt as string, endsAt: o.endsAt }));

  let phase: CompanyWalletPhase;
  if (c.status === "pending") phase = "pending_review";
  else if (c.status !== "approved") phase = "blocked";
  else if (c.tier && c.tierSource === "paid") phase = "paid";
  else if (c.tier) phase = "free";
  else phase = "expired";

  const until = phase === "paid" || phase === "free" ? c.tierUntil : null;
  const daysLeft = daysLeftUntil(until, nowMs);
  return { phase, tier: phase === "paid" || phase === "free" ? c.tier : null, until, daysLeft, expiringSoon: daysLeft !== null && daysLeft <= 7, pendingOrder, queuedOrders };
}

// ───────── محفظة الإعلانات (الترويج المدفوع القائم) ─────────
//   (باقات الإعلانات بأرصدتها «متبقي X من Y» تأتى فى المرحلة الثانية؛ هنا حالة كل إعلان مُروَّج حاليًا.)
export type WalletPromoLite = {
  id: string; propertyId: string | null; propertyTitle: string; kind: string; status: string; startsAt: string | null; endsAt: string | null;
};
export type AdsWalletState = "active" | "scheduled" | "pending";
export type AdsWalletItem = { id: string; propertyId: string | null; title: string; kind: string; state: AdsWalletState; startsAt: string | null; endsAt: string | null };

export function adsWalletItems(promos: WalletPromoLite[] | undefined, nowMs: number): AdsWalletItem[] {
  const rank: Record<AdsWalletState, number> = { active: 0, scheduled: 1, pending: 2 };
  const out: AdsWalletItem[] = [];
  for (const p of promos ?? []) {
    let state: AdsWalletState | null = null;
    if (p.status === "active") {
      const ends = p.endsAt ? new Date(p.endsAt).getTime() : null;
      if (ends !== null && ends < nowMs) continue; // انتهى
      state = p.startsAt && new Date(p.startsAt).getTime() > nowMs ? "scheduled" : "active";
    } else if (p.status === "submitted" || p.status === "pending_payment") state = "pending";
    if (!state) continue; // مرفوض/ملغى/منتهٍ
    out.push({ id: p.id, propertyId: p.propertyId, title: p.propertyTitle, kind: p.kind, state, startsAt: p.startsAt, endsAt: p.endsAt });
  }
  return out.sort((a, b) => rank[a.state] - rank[b.state]);
}
