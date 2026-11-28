import type { CsvCell } from "./csv";
import { pctChange } from "./analyticsFormat";
import type { AnalyticsDataMap } from "./hooks/useAdminAnalytics";

// ↔ ملخص الإحصائيات كصفوف CSV (القسم | المؤشر | القيمة | الفترة السابقة | التغيير ٪) من نفس بيانات اللوحة (بلا استعلامات إضافية). صرفة ومختبَرة.
export const SUMMARY_HEADER: CsvCell[] = ["القسم", "المؤشر", "القيمة", "الفترة السابقة", "التغيير ٪"];

const PURPOSE: Record<string, string> = { sale: "بيع", rent: "إيجار" };
const SRC: Record<string, string> = { promotions: "تمييز الإعلانات", reels: "باقات الريلز", companies: "دليل الشركات", spaces: "البانرات والمساحات", deals: "رسوم الصفقات" };

export function buildSummaryRows(rangeLabel: string, data: Partial<AnalyticsDataMap>): CsvCell[][] {
  const rows: CsvCell[][] = [["الفترة", rangeLabel, "", "", ""], SUMMARY_HEADER];
  const kv = (section: string, label: string, cur: CsvCell, prev?: number | null) => {
    const ch = typeof cur === "number" ? pctChange(cur, prev ?? null) : null;
    rows.push([section, label, cur ?? "", prev ?? "", ch ?? ""]);
  };

  const g = data.growth;
  if (g) {
    const S = "النمو والتفاعل";
    kv(S, "متوسط المستخدمين النشطين يوميًا (DAU)", g.dau_avg, g.dau_prev);
    kv(S, "نشطون اليوم", g.dau_today);
    kv(S, "المستخدمون النشطون شهريًا (MAU)", g.mau, g.mau_prev);
    kv(S, "  منهم مسجلون", g.mau_registered);
    kv(S, "  منهم زوار", g.mau_guests);
    kv(S, "تسجيلات جديدة", g.signups, g.signups_prev);
    kv(S, "زوار جدد", g.new_guests, g.new_guests_prev);
    kv(S, "نسبة التسجيل من الداخلين الجدد ٪", g.conversion_pct);
    kv(S, "تسجيلات جديدة عبر Google", g.new_google);
    kv(S, "تسجيلات جديدة عبر البريد", g.new_email);
    kv(S, "إجمالى الحسابات المسجلة", g.total_registered);
    kv(S, "إجمالى الزوار", g.total_guests);
    kv(S, "حسابات فرد", g.account_types.individual);
    kv(S, "حسابات مطور عقارى", g.account_types.developer);
    kv(S, "حسابات بروكر", g.account_types.broker);
    kv(S, "لم يحدد نوع الحساب", g.account_types.unset);
    kv(S, "أصحاب شركات (الدليل)", g.account_types.company_owners);
  }
  const e = data.engagement;
  if (e) {
    const S = "التفاعل داخل الريلز";
    kv(S, "المشاهدات", e.views, e.views_prev);
    kv(S, "المشاهدون (فريدون)", e.unique_viewers);
    kv(S, "الإعجابات", e.likes, e.likes_prev);
    kv(S, "التعليقات", e.comments, e.comments_prev);
    kv(S, "الحفظ فى المفضلة", e.saves, e.saves_prev);
    e.top_by_score.forEach((t, i) => kv(S, `أعلى تفاعلًا #${i + 1}: ${t.title}`, t.score));
    e.top_by_views.forEach((t, i) => kv(S, `أعلى مشاهدة #${i + 1}: ${t.title}`, t.views));
  }
  const m = data.market;
  if (m) {
    const S = "العرض والطلب";
    m.provinces.forEach((p) => kv(S, `${p.province} — الطلب`, p.demand));
    m.provinces.forEach((p) => kv(S, `${p.province} — العرض`, p.supply));
    m.missing_regions.forEach((x) => kv(S, `منطقة مبحوث عنها وغير موجودة: ${x.name}`, x.searches));
    m.prices.forEach((p) => kv(S, `متوسط السعر — ${PURPOSE[p.purpose] ?? p.purpose} — ${p.type}`, p.avg_price));
    kv(S, "إعلانات راكدة", m.stale_count);
    kv(S, "متوسط زمن الاعتماد (ساعة)", m.avg_approval_hours);
  }
  const c = data.conversion;
  if (c) {
    const S = "كفاءة التحويل";
    kv(S, "نقرات واتساب", c.whatsapp, c.whatsapp_prev);
    kv(S, "محادثات داخلية بدأت", c.chats, c.chats_prev);
    kv(S, "عروض الأسعار", c.offers, c.offers_prev);
    kv(S, "نسبة قبول العروض ٪", c.offer_acceptance_pct);
    kv(S, "متوسط زمن رد المعلن على العروض (ساعة)", c.offer_avg_response_hours);
    kv(S, "الصفقات المُبلَّغ عنها", c.deals, c.deals_prev);
    kv(S, "مسار: مشاهدون", c.funnel.viewers);
    kv(S, "مسار: متفاعلون", c.funnel.engaged);
    kv(S, "مسار: متواصلون", c.funnel.contacted);
    kv(S, "مسار: صفقات", c.funnel.deals);
    c.top_listings.forEach((t, i) => kv(S, `أعلى تواصلًا #${i + 1}: ${t.title}`, t.total));
  }
  const r = data.revenue;
  if (r) {
    const S = "الإيرادات";
    kv(S, "إجمالى الإيراد المحقق (ج.م)", r.total, r.total_prev);
    Object.keys(SRC).forEach((k) => kv(S, `${SRC[k]} (ج.م)`, r.sources[k]?.amount ?? 0, r.sources_prev ? r.sources_prev[k]?.amount ?? 0 : null));
    kv(S, "عدد الدافعين", r.payers);
    kv(S, "متوسط الإيراد لكل دافع (ج.م)", r.arppu);
    kv(S, "معدل التجديد ٪ (خلال 14 يومًا)", r.renewal_rate_pct);
    kv(S, "اشتراكات تنتهى خلال 7 أيام (ج.م)", r.expiring_7d_value);
    kv(S, "إيراد التجديد المتوقع (ج.م)", r.expected_renewal_value);
    kv(S, "إعلانات مميزة نشطة", r.promotions_state.active);
    kv(S, "إعلانات مميزة منتهية", r.promotions_state.expired);
    kv(S, "مشتركو ريلز نشطون", r.reel_state.active);
    kv(S, "مشتركو ريلز فى فترة السماح", r.reel_state.grace);
  }
  const co = data.companies;
  if (co) {
    const S = "دليل الشركات";
    co.categories.forEach((k) => kv(S, `${k.label} — معتمدة`, k.approved));
    kv(S, "شركات جديدة", co.new, co.new_prev);
    kv(S, "فترة مجانية سارية", co.trial_active);
    kv(S, "فترتها المجانية توشك على الانتهاء (7 أيام)", co.trial_ending_count);
    kv(S, "انتهت فترتها المجانية ولم تشترك", co.trial_ended_unsubscribed_count);
  }
  const tr = data.tracking;
  if (tr) {
    const S = "التتبع الجديد";
    kv(S, "متوسط مدة مشاهدة الريل (ثانية)", tr.watch.avg_seconds, tr.watch_avg_prev);
    kv(S, "نسبة إكمال الريل ٪", tr.watch.completion_pct);
    kv(S, "المشاركات", tr.shares.total, tr.shares.prev);
    Object.entries(tr.shares.by_platform).forEach(([k, v]) => kv(S, `مشاركات — ${k}`, v));
    kv(S, "اتصال مباشر بالإعلانات", tr.calls.total, tr.calls.prev);
    Object.entries(tr.companies).forEach(([k, v]) => { kv(S, `شركات ${k} — زيارات`, v.visits); kv(S, `شركات ${k} — نقرات هاتف`, v.phone_clicks); });
    tr.searches.provinces.forEach((p) => kv(S, `بحث — ${p.province} (العرض ${p.supply})`, p.searches));
    tr.searches.regions.forEach((p) => kv(S, `بحث — ${p.region}`, p.searches));
    kv(S, "احتفاظ اليوم التالى ٪", tr.retention.d1_pct);
    kv(S, "احتفاظ 7 أيام ٪", tr.retention.d7_pct);
    kv(S, "احتفاظ 30 يومًا ٪", tr.retention.d30_pct);
  }
  const mo = data.moderation;
  if (mo) {
    const S = "الجودة والرقابة";
    kv(S, "بلاغات الفترة", mo.reports.total);
    kv(S, "بلاغات مفتوحة حاليًا", mo.reports.open_now);
    kv(S, "متوسط زمن الرد على البلاغات (ساعة)", mo.reports.avg_response_hours);
    mo.reports.top_reasons.forEach((x) => kv(S, `سبب بلاغ: ${x.reason}`, x.count));
    kv(S, "ملفات مرفوعة فى الفترة", mo.media.uploaded);
    kv(S, "حجم الملفات المرفوعة فى الفترة (ميجابايت)", Math.round(mo.media.bytes / 1048576));
    kv(S, "طابور التنظيف — معلّق", mo.cleanup_queue.pending);
    kv(S, "طابور التنظيف — متعثر", mo.cleanup_queue.failing);
  }
  return rows;
}
