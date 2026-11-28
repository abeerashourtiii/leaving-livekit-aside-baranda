import { ReactNode, useState } from "react";
import { View, Text, Pressable, Alert, ActivityIndicator, StyleSheet } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useIsAdmin } from "../../lib/hooks/useIsAdmin";
import {
  AnalyticsFn, AnalyticsRange, RANGE_OPTIONS, analyticsKey, fetchAnalytics, useAnalyticsSection, AnalyticsDataMap, TrackingData,
} from "../../lib/hooks/useAdminAnalytics";
import { companyPlanLabel } from "../../lib/companies";
import { buildSummaryRows } from "../../lib/analyticsExport";
import { toCsv } from "../../lib/csv";
import { exportCsv } from "../../lib/csvExport";
import { fmtNum, fmtMoney, fmtHours, fmtBytes, fmtPct, shortLabel } from "../../lib/analyticsFormat";
import { SimpleBarChart } from "./SimpleBarChart";
import { SimpleDonutChart } from "./SimpleDonutChart";
import { AdminAnalyticsLegacy } from "./AdminAnalyticsLegacy";
import { RangeBar, Kpi, KpiGrid, SectionCard, SubTitle, Note, HBarList, PairBars, StackedColumns, FunnelBars, RowList } from "./AnalyticsWidgets";

// ↔ لوحة القيادة (Comprehensive Dashboard): فلتر زمنى فى الأعلى (اليوم / 7 أيام / 30 يومًا / الكل) + سبعة أقسام تُحمَّل كل منها بدالة RPC مستقلة عند فتحها
//   (supabase/migrations/20261128000000_admin_analytics_phase1.sql) + تصدير CSV (UTF-8 BOM لـ Excel العربى). الحساب بتوقيت القاهرة،
//   والمقارنة بالفترة السابقة بنفس الطول (↑/↓)، وقسم الإيرادات لمن يملك صلاحية deals فقط. المؤشرات التى تحتاج تتبعًا جديدًا (المرحلة الثانية)
//   تظهر «—» مع توضيح إلى أن تُفعَّل.
const PURPOSE: Record<string, string> = { sale: "بيع", rent: "إيجار" };
const SRC_LABELS: Record<string, string> = { promotions: "تمييز الإعلانات", reels: "باقات الريلز الإضافية", companies: "دليل الشركات والخدمات", spaces: "البانرات والمساحات الإعلانية", deals: "رسوم الصفقات" };
const SRC_COLORS: Record<string, string> = { promotions: "#f59e0b", reels: "#6366f1", companies: "#25d366", spaces: "#0ea5e9", deals: "#ec4899" };
const KIND_LABELS: Record<string, string> = { featured: "إعلان مميز", intro: "إعلان افتتاحى" };
const REEL_PLAN_LABELS: Record<string, string> = { plan1: "باقة 30 ريل", plan2: "باقة 100 ريل" };
const MOD_LABELS: Record<string, string> = { pending: "قيد المراجعة", approved: "معتمد", rejected: "مرفوض" };
const CLOSED_LABELS: Record<string, string> = { sold: "تم البيع", rented: "تم التأجير" };
const MEDIA_LABELS: Record<string, string> = { image: "صور", video: "فيديو", audio: "صوت" };
const SALE_BANDS = ["أقل من 500 ألف", "500 ألف – 1 مليون", "1 – 2 مليون", "2 – 5 مليون", "أكثر من 5 مليون"];
const RENT_BANDS = ["أقل من 3,000", "3,000 – 6,000", "6,000 – 12,000", "أكثر من 12,000"];

type SectionDef = { fn: AnalyticsFn; title: string; subtitle: string; defaultOpen: boolean; revenue?: boolean };
const SECTIONS: SectionDef[] = [
  { fn: "growth", title: "١) نمو وتفاعل المستخدمين", subtitle: "النشطون، التسجيل، الزوار، أنواع الحسابات", defaultOpen: true },
  { fn: "engagement", title: "٢) التفاعل داخل الريلز", subtitle: "المشاهدات والإعجابات والتعليقات والحفظ وأعلى الريلز", defaultOpen: true },
  { fn: "market", title: "٣) العرض والطلب العقارى", subtitle: "الطلب مقابل العرض، المناطق الناقصة، الأسعار، الراكد", defaultOpen: false },
  { fn: "conversion", title: "٤) كفاءة التحويل", subtitle: "واتساب والمحادثات والعروض والصفقات ومسار التحويل", defaultOpen: false },
  { fn: "revenue", title: "٥) الإيرادات والباقات", subtitle: "الإيراد المحقق حسب المصدر، التجديد، المتوقع", defaultOpen: false, revenue: true },
  { fn: "companies", title: "٦) دليل الشركات والخدمات", subtitle: "الشركات لكل نشاط وتنبيهات الفترة المجانية", defaultOpen: false },
  { fn: "moderation", title: "٧) الجودة والرقابة وصحة الوسائط", subtitle: "البلاغات والوسائط وطابور التنظيف", defaultOpen: false },
];

export function AdminAnalytics() {
  const s = createStyles();
  const qc = useQueryClient();
  const { canAccess } = useIsAdmin();
  const canRevenue = canAccess("deals");
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(SECTIONS.map((x) => [x.fn, x.defaultOpen])));
  const [exporting, setExporting] = useState(false);
  const sections = SECTIONS.filter((x) => !x.revenue || canRevenue);
  // ↔ مؤشرات التتبع الجديد (المرحلة الثانية): استعلام واحد خفيف يغذّى أقسام النمو/التفاعل/العرض والطلب/التحويل/الشركات.
  const anyOpen = ["growth", "engagement", "market", "conversion", "companies"].some((k) => open[k]);
  const trackingQ = useAnalyticsSection("tracking", range, anyOpen);
  const tracking = trackingQ.data;

  async function onExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const data: Partial<AnalyticsDataMap> = {};
      const failed: string[] = [];
      try {
        data.tracking = await qc.fetchQuery({ queryKey: analyticsKey("tracking", range), queryFn: () => fetchAnalytics("tracking", range), staleTime: 60_000 });
      } catch { failed.push("مؤشرات التتبع"); }
      await Promise.all(sections.map(async (sec) => {
        try {
          (data as Record<string, unknown>)[sec.fn] = await qc.fetchQuery({ queryKey: analyticsKey(sec.fn, range), queryFn: () => fetchAnalytics(sec.fn, range), staleTime: 60_000 });
        } catch { failed.push(sec.title); }
      }));
      const label = RANGE_OPTIONS.find((o) => o.key === range)?.label ?? range;
      const day = new Date().toISOString().slice(0, 10);
      await exportCsv(`shahir-analytics-${range}-${day}.csv`, toCsv(buildSummaryRows(label, data)));
      if (failed.length) Alert.alert("تم التصدير جزئيًا", `تعذّر تحميل: ${failed.join("، ")}`);
    } catch {
      Alert.alert("تعذّر التصدير", "حاول مرة أخرى.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={s.top}>
        <RangeBar value={range} onChange={setRange} />
        <Pressable style={[s.exportBtn, exporting && { opacity: 0.6 }]} onPress={onExport} disabled={exporting} accessibilityRole="button">
          {exporting ? <ActivityIndicator color="white" /> : <Text style={s.exportText}>⬇︎ تصدير ملخص CSV (Excel)</Text>}
        </Pressable>
        <Note>الحساب بتوقيت القاهرة. نسبة ↑/↓ مقارنة بالفترة السابقة لها بنفس الطول (غير متاحة فى «الكل»). المؤشرات التى تعرض «—» تحتاج تتبعًا جديدًا وتبدأ بعد تحديث التطبيق.</Note>
      </View>

      {sections.map((sec) => (
        <SectionShell key={sec.fn} def={sec} range={range} tracking={tracking} open={!!open[sec.fn]} onToggle={() => setOpen((o) => ({ ...o, [sec.fn]: !o[sec.fn] }))} />
      ))}

      <LegacyBlock />
    </View>
  );
}

function LegacyBlock() {
  const [open, setOpen] = useState(false);
  return (
    <SectionCard title="مؤشرات الإعلانات التراكمية (العدادات)" subtitle="العرض السابق: إجمالى المشاهدات والواتساب وأعلى الإعلانات" open={open} onToggle={() => setOpen((v) => !v)}>
      {open ? <AdminAnalyticsLegacy /> : null}
    </SectionCard>
  );
}

function SectionShell({ def, range, open, onToggle, tracking }: { def: SectionDef; range: AnalyticsRange; open: boolean; onToggle: () => void; tracking?: TrackingData }) {
  const q = useAnalyticsSection(def.fn, range, open);
  return (
    <SectionCard title={def.title} subtitle={def.subtitle} open={open} onToggle={onToggle}
      loading={q.isLoading} error={q.isError ? (q.error as Error).message : null} onRetry={() => q.refetch()}>
      {q.data ? renderSection(def.fn, q.data, tracking) : null}
    </SectionCard>
  );
}

function renderSection(fn: AnalyticsFn, data: AnalyticsDataMap[AnalyticsFn], t?: TrackingData): ReactNode {
  switch (fn) {
    case "growth": return <GrowthView d={data as AnalyticsDataMap["growth"]} t={t} />;
    case "engagement": return <EngagementView d={data as AnalyticsDataMap["engagement"]} t={t} />;
    case "market": return <MarketView d={data as AnalyticsDataMap["market"]} t={t} />;
    case "conversion": return <ConversionView d={data as AnalyticsDataMap["conversion"]} t={t} />;
    case "revenue": return <RevenueView d={data as AnalyticsDataMap["revenue"]} />;
    case "companies": return <CompaniesView d={data as AnalyticsDataMap["companies"]} t={t} />;
    case "moderation": return <ModerationView d={data as AnalyticsDataMap["moderation"]} />;
    case "tracking": return null;
  }
}

// «منذ تاريخ كذا» أو «يبدأ بعد نشر التحديث» لمؤشرات التتبع الجديد.
function sinceText(since: string | null | undefined): string {
  return since ? `التتبع منذ ${since}` : "يبدأ بعد نشر التحديث";
}

function Block({ children }: { children: ReactNode }) {
  const c = useThemeColors();
  return <View style={{ backgroundColor: c.isDark ? "#1F2226" : "#fafafa", borderRadius: 12, padding: 12 }}>{children}</View>;
}

function GrowthView({ d, t }: { d: AnalyticsDataMap["growth"]; t?: TrackingData }) {
  const regTotal = d.total_registered || 0;
  const all = d.total_registered + d.total_guests || 1;
  const pct = (n: number) => Math.round((n / all) * 100);
  const other = Math.max(d.total_registered - d.total_google - d.total_email, 0);
  const slices = [
    { label: "زوار (Guests)", value: pct(d.total_guests), color: "#9ca3af" },
    { label: "Google", value: pct(d.total_google), color: "#ef4444" },
    { label: "بريد إلكترونى", value: pct(d.total_email), color: "#6366f1" },
    { label: "أخرى", value: pct(other), color: "#f59e0b" },
  ].filter((x) => x.value > 0);
  return (
    <>
      <KpiGrid>
        <Kpi label="متوسط النشطين يوميًا (DAU)" value={fmtNum(d.dau_avg)} cur={d.dau_avg} prev={d.dau_prev} />
        <Kpi label="النشطون اليوم" value={fmtNum(d.dau_today)} />
        <Kpi label="النشطون شهريًا (MAU — آخر 30 يومًا)" value={fmtNum(d.mau)} cur={d.mau} prev={d.mau_prev} hint={`مسجلون ${fmtNum(d.mau_registered)} · زوار ${fmtNum(d.mau_guests)}`} />
        <Kpi label="تسجيلات جديدة" value={fmtNum(d.signups)} cur={d.signups} prev={d.signups_prev} />
        <Kpi label="زوار جدد" value={fmtNum(d.new_guests)} cur={d.new_guests} prev={d.new_guests_prev} />
        <Kpi label="نسبة التسجيل من الداخلين الجدد" value={fmtPct(d.conversion_pct)} hint="التسجيلات ÷ (التسجيلات + الزوار الجدد)" />
      </KpiGrid>
      <Note>«نشط» = قام بفعل مسجَّل (مشاهدة ريل، إعجاب، تعليق، حفظ، رسالة، عرض سعر، طلب، واتساب، بحث). بعد تحديث التطبيق (المرحلة الثانية) يصير بفتح التطبيق.</Note>
      <Block>
        <SubTitle>النشطون يوميًا</SubTitle>
        <SimpleBarChart values={d.series.map((x) => x.active)} labels={d.series.map((x) => shortLabel(x.label))} color="#6366f1" />
        <View style={{ height: 14 }} />
        <SubTitle>التسجيلات الجديدة</SubTitle>
        <SimpleBarChart values={d.series.map((x) => x.signups)} labels={d.series.map((x) => shortLabel(x.label))} color="#25d366" />
      </Block>
      <Block>
        <SubTitle>الاحتفاظ بالمستخدمين الجدد (Retention)</SubTitle>
        <KpiGrid>
          <Kpi label="عاد فى اليوم التالى" value={fmtPct(t?.retention.d1_pct)} />
          <Kpi label="عاد خلال 7 أيام" value={fmtPct(t?.retention.d7_pct)} />
          <Kpi label="عاد خلال 30 يومًا" value={fmtPct(t?.retention.d30_pct)} />
          <Kpi label="حجم الدفعة" value={fmtNum(t?.retention.cohort)} hint="مسجلون جدد فى الفترة" />
        </KpiGrid>
        <Note>{`النشاط اليومى بفتح التطبيق: ${sinceText(t?.since.dau)}. الدفعة = مسجلون جدد بعد بدء التتبع فقط.`}</Note>
      </Block>
      <Block>
        <SubTitle>مصادر الحسابات (الإجمالى)</SubTitle>
        <SimpleDonutChart slices={slices.length ? slices : [{ label: "لا بيانات", value: 100, color: "#e5e7eb" }]} />
        <Note>إجمالى المسجلين {fmtNum(regTotal)} · إجمالى الزوار {fmtNum(d.total_guests)}</Note>
      </Block>
      <Block>
        <SubTitle>توزيع المسجّلين</SubTitle>
        <HBarList color="#8b5cf6" items={[
          { label: "فرد", value: d.account_types.individual },
          { label: "مطور عقارى", value: d.account_types.developer },
          { label: "بروكر", value: d.account_types.broker },
          { label: "لم يحدد نوع الحساب", value: d.account_types.unset },
          { label: "أصحاب شركات (دليل الخدمات)", value: d.account_types.company_owners },
        ]} />
      </Block>
    </>
  );
}

function EngagementView({ d, t }: { d: AnalyticsDataMap["engagement"]; t?: TrackingData }) {
  const rows = (arr: AnalyticsDataMap["engagement"]["top_by_score"], key: "score" | "views") => arr.map((t) => ({
    title: t.title, sub: `${t.province ?? ""} · 👁 ${fmtNum(t.views)} · ❤ ${fmtNum(t.likes)} · 💬 ${fmtNum(t.comments)} · 🔖 ${fmtNum(t.saves)}`, right: fmtNum(t[key]),
  }));
  return (
    <>
      <KpiGrid>
        <Kpi label="إجمالى المشاهدات" value={fmtNum(d.views)} cur={d.views} prev={d.views_prev} hint={`مشاهدون فريدون ${fmtNum(d.unique_viewers)}`} />
        <Kpi label="الإعجابات" value={fmtNum(d.likes)} cur={d.likes} prev={d.likes_prev} />
        <Kpi label="التعليقات" value={fmtNum(d.comments)} cur={d.comments} prev={d.comments_prev} />
        <Kpi label="الحفظ فى المفضلة" value={fmtNum(d.saves)} cur={d.saves} prev={d.saves_prev} />
        <Kpi label="المشاركات" value={t ? fmtNum(t.shares.total) : "—"} cur={t?.shares.total} prev={t?.shares.prev} hint={sinceText(t?.since.shares)} />
        <Kpi label="متوسط مدة مشاهدة الريل" value={t?.watch.avg_seconds == null ? "—" : `${fmtNum(t.watch.avg_seconds)} ث`} cur={t?.watch.avg_seconds ?? undefined} prev={t?.watch_avg_prev ?? undefined} hint={sinceText(t?.since.watch)} />
        <Kpi label="نسبة إكمال الريل (≥ 90%)" value={fmtPct(t?.watch.completion_pct)} hint={t ? `${fmtNum(t.watch.sessions)} مشاهدة مسجّلة` : undefined} />
      </KpiGrid>
      <Note>المشاهدة تُحسب مرة لكل مستخدم لكل ريل فى اليوم (حسب سجل المشاهدات).</Note>
      <Block>
        <SubTitle>المشاهدات</SubTitle>
        <SimpleBarChart values={d.series.map((x) => x.views)} labels={d.series.map((x) => shortLabel(x.label))} color="#10b981" />
        <View style={{ height: 14 }} />
        <SubTitle>الإعجابات</SubTitle>
        <SimpleBarChart values={d.series.map((x) => x.likes)} labels={d.series.map((x) => shortLabel(x.label))} color="#ef4444" />
      </Block>
      <Block><SubTitle>أعلى 5 ريلز تفاعلًا (مشاهدة + 3×إعجاب + 4×تعليق + 3×حفظ)</SubTitle><RowList rows={rows(d.top_by_score, "score")} /></Block>
      <Block><SubTitle>أعلى 5 ريلز مشاهدة</SubTitle><RowList rows={rows(d.top_by_views, "views")} /></Block>
      <Block>
        <SubTitle>أعلى 5 ريلز بمتوسط مدة مشاهدة (3 مشاهدين فأكثر)</SubTitle>
        <RowList rows={(t?.top_watch ?? []).map((x) => ({ title: x.title, sub: `${x.province ?? ""} · ${fmtNum(x.sessions)} مشاهدة · إكمال ${fmtPct(x.completion_pct)}`, right: `${fmtNum(x.avg_seconds)} ث` }))} empty={sinceText(t?.since.watch)} />
      </Block>
      <Block>
        <SubTitle>المشاركات حسب المنصة وأكثر الريلز مشاركة</SubTitle>
        <HBarList color="#ec4899" items={Object.entries(t?.shares.by_platform ?? {}).map(([k, v]) => ({ label: k, value: v }))} empty={sinceText(t?.since.shares)} />
        <View style={{ height: 8 }} />
        <RowList rows={(t?.shares.top ?? []).map((x) => ({ title: x.title, sub: x.province ?? "", right: `${fmtNum(x.shares)} مشاركة` }))} empty=" " />
      </Block>
    </>
  );
}

function MarketView({ d, t }: { d: AnalyticsDataMap["market"]; t?: TrackingData }) {
  const priceRows = d.prices.map((p) => ({
    title: `${PURPOSE[p.purpose] ?? p.purpose} — ${p.type}`,
    sub: `${fmtNum(p.listings)} إعلان · مساحة ${fmtNum(p.avg_area)} م² · للمتر ${fmtMoney(p.avg_price_per_m2)}`,
    right: fmtMoney(p.avg_price),
  }));
  const bandItems = (purpose: string, labels: string[]) => d.price_bands.filter((b) => b.purpose === purpose).sort((a, b) => a.band - b.band)
    .map((b) => ({ label: labels[b.band - 1] ?? String(b.band), value: b.views, sub: `${fmtNum(b.listings)} إعلان` }));
  const gapList = [...d.provinces].filter((p) => p.demand > 0).sort((a, b) => b.gap - a.gap).slice(0, 5);
  return (
    <>
      <Block>
        <SubTitle>الطلب مقابل العرض لكل محافظة</SubTitle>
        <PairBars aLabel="الطلب (طلبات + تنبيهات بحث)" bLabel="العرض (إعلانات معتمدة مفتوحة)"
          items={d.provinces.map((p) => ({ label: p.province, a: p.demand, b: p.supply, sub: `فجوة الطلب÷العرض: ${fmtNum(p.gap)}` }))} />
      </Block>
      <Block>
        <SubTitle>أعلى فجوة بين الطلب والعرض (وجّه المعلنين إليها)</SubTitle>
        <RowList rows={gapList.map((p) => ({ title: p.province, sub: `طلب ${fmtNum(p.demand)} · عرض ${fmtNum(p.supply)}`, right: `×${fmtNum(p.gap)}` }))} empty="لا طلبات فى هذه الفترة" />
      </Block>
      <Block>
        <SubTitle>مناطق بحث عنها المستخدمون ولم تُوجد</SubTitle>
        <RowList rows={d.missing_regions.map((x) => ({ title: x.name, sub: `${fmtNum(x.users)} مستخدم`, right: `${fmtNum(x.searches)} بحث` }))} empty="لا توجد محاولات بحث ناقصة" />
      </Block>
      <Block>
        <SubTitle>الأكثر بحثًا (بحث محدَّد بمكان) مقابل العرض</SubTitle>
        <PairBars aLabel="عدد عمليات البحث" bLabel="العرض (إعلانات معتمدة مفتوحة)"
          items={(t?.searches.provinces ?? []).map((p) => ({ label: p.province, a: p.searches, b: p.supply, sub: `${fmtNum(p.users)} مستخدم` }))} />
        <Note>{`سجل البحث: ${sinceText(t?.since.search)} — يسجّل المحافظات/المناطق المختارة فى الفلتر فقط، دون أى نص حر.`}</Note>
        <View style={{ height: 8 }} />
        <SubTitle>أكثر المناطق بحثًا</SubTitle>
        <RowList rows={(t?.searches.regions ?? []).map((x) => ({ title: `${x.region}${x.province ? ` — ${x.province}` : ""}`, sub: `عرض بنفس الاسم: ${fmtNum(x.supply)} (تقريبى) · ${fmtNum(x.users)} مستخدم`, right: `${fmtNum(x.searches)} بحث` }))} empty=" " />
        <View style={{ height: 8 }} />
        <SubTitle>أنواع العقار الأكثر بحثًا</SubTitle>
        <HBarList color="#0ea5e9" items={(t?.searches.types ?? []).map((x) => ({ label: x.type, value: x.searches }))} empty=" " />
        <Note>{`بيع ${fmtNum(t?.searches.purposes.sale ?? 0)} · إيجار ${fmtNum(t?.searches.purposes.rent ?? 0)}`}</Note>
      </Block>
      <Block>
        <SubTitle>أكثر المناطق طلبًا</SubTitle>
        <RowList rows={d.regions.map((x) => ({ title: `${x.location}${x.province ? ` — ${x.province}` : ""}`, sub: `عرض بنفس الاسم: ${fmtNum(x.supply)} (تقريبى)`, right: `${fmtNum(x.demand)} طلب` }))} />
      </Block>
      <Block><SubTitle>متوسط الأسعار والمساحات (الإعلانات المفتوحة الآن)</SubTitle><RowList rows={priceRows} /></Block>
      <Block>
        <SubTitle>الفئات السعرية الأكثر مشاهدة — بيع</SubTitle>
        <HBarList color="#22A652" items={bandItems("sale", SALE_BANDS)} empty="لا بيانات" />
        <View style={{ height: 12 }} />
        <SubTitle>الفئات السعرية الأكثر مشاهدة — إيجار</SubTitle>
        <HBarList color="#F4673F" items={bandItems("rent", RENT_BANDS)} empty="لا بيانات" />
      </Block>
      <KpiGrid>
        <Kpi label="إعلانات راكدة" value={fmtNum(d.stale_count)} tone={d.stale_count > 0 ? "#dc2626" : undefined} hint="مضى عليها 7 أيام وبلا مشاهدات 14 يومًا" />
        <Kpi label="متوسط زمن اعتماد الإعلان" value={fmtHours(d.avg_approval_hours)} />
      </KpiGrid>
      <Block><SubTitle>أقدم الإعلانات الراكدة</SubTitle><RowList rows={d.stale.map((x) => ({ title: x.title, sub: x.province ?? "", right: `${fmtNum(x.days_old)} يوم` }))} empty="لا توجد إعلانات راكدة 🎉" /></Block>
      <Block>
        <SubTitle>حالات الاعتماد الحالية</SubTitle>
        <HBarList color="#6366f1" items={Object.entries(d.moderation_status).map(([k, v]) => ({ label: MOD_LABELS[k] ?? k, value: v }))} />
        <View style={{ height: 12 }} />
        <SubTitle>إغلاق الإعلانات فى الفترة (متوسط الأيام حتى الإغلاق)</SubTitle>
        <RowList rows={d.closed.map((x) => ({ title: `${CLOSED_LABELS[x.closed_type ?? ""] ?? x.closed_type ?? "مغلق"} — ${x.type ?? ""}`, sub: x.avg_days === null ? undefined : `متوسط ${fmtNum(x.avg_days)} يوم`, right: fmtNum(x.closed) }))} empty="لا إغلاقات فى هذه الفترة" />
      </Block>
    </>
  );
}

function ConversionView({ d, t }: { d: AnalyticsDataMap["conversion"]; t?: TrackingData }) {
  return (
    <>
      <KpiGrid>
        <Kpi label="نقرات واتساب" value={fmtNum(d.whatsapp)} cur={d.whatsapp} prev={d.whatsapp_prev} />
        <Kpi label="محادثات داخلية بدأت" value={fmtNum(d.chats)} cur={d.chats} prev={d.chats_prev} />
        <Kpi label="عروض الأسعار" value={fmtNum(d.offers)} cur={d.offers} prev={d.offers_prev} hint={`مقبول ${fmtNum(d.offers_accepted)} · مرفوض ${fmtNum(d.offers_declined)}`} />
        <Kpi label="نسبة قبول العروض" value={fmtPct(d.offer_acceptance_pct)} />
        <Kpi label="متوسط رد المعلن على العروض" value={fmtHours(d.offer_avg_response_hours)} />
        <Kpi label="الصفقات المُبلَّغ عنها" value={fmtNum(d.deals)} cur={d.deals} prev={d.deals_prev} hint={`مدفوعة ${fmtNum(d.deals_paid)}`} />
        <Kpi label="اتصال مباشر" value={t ? fmtNum(t.calls.total) : "—"} cur={t?.calls.total} prev={t?.calls.prev} hint={sinceText(t?.since.clicks)} />
      </KpiGrid>
      <Block>
        <SubTitle>مسار التحويل (مستخدمون فريدون)</SubTitle>
        <FunnelBars steps={[
          { label: "شاهدوا ريلز", value: d.funnel.viewers },
          { label: "تفاعلوا (إعجاب/حفظ/تعليق)", value: d.funnel.engaged },
          { label: "تواصلوا (واتساب/محادثة/عرض)", value: d.funnel.contacted },
          { label: "صفقات مُبلَّغ عنها", value: d.funnel.deals },
        ]} />
      </Block>
      <Block>
        <SubTitle>أعلى الإعلانات تحقيقًا للتواصل</SubTitle>
        <RowList rows={d.top_listings.map((t) => ({ title: t.title, sub: `واتساب ${fmtNum(t.whatsapp)} · محادثات ${fmtNum(t.chats)} · عروض ${fmtNum(t.offers)}`, right: fmtNum(t.total) }))} />
      </Block>
      <Block>
        <SubTitle>أعلى الإعلانات اتصالًا مباشرًا</SubTitle>
        <RowList rows={(t?.calls.top ?? []).map((x) => ({ title: x.title, sub: x.province ?? "", right: `${fmtNum(x.calls)} اتصال` }))} empty={sinceText(t?.since.clicks)} />
      </Block>
      <Block>
        <SubTitle>التواصل حسب الغرض والنوع</SubTitle>
        <RowList rows={d.by_kind.map((k) => ({ title: `${PURPOSE[k.purpose ?? ""] ?? k.purpose ?? ""} — ${k.type ?? ""}`, sub: `واتساب ${fmtNum(k.whatsapp)} · محادثات ${fmtNum(k.chats)} · عروض ${fmtNum(k.offers)}`, right: fmtNum(k.total) }))} />
      </Block>
    </>
  );
}

function RevenueView({ d }: { d: AnalyticsDataMap["revenue"] }) {
  const srcKeys = Object.keys(SRC_LABELS);
  const planRows = [
    ...d.reel_plans.map((p) => ({ title: `ريلز — ${REEL_PLAN_LABELS[p.plan] ?? p.plan}`, sub: `${fmtNum(p.count)} اشتراك`, right: fmtMoney(p.amount) })),
    ...d.company_plans.map((p) => ({ title: `شركات — ${companyPlanLabel(p.plan) || p.plan}`, sub: `${fmtNum(p.count)} اشتراك`, right: fmtMoney(p.amount) })),
    ...d.promotions_by_kind.map((p) => ({ title: `تمييز — ${KIND_LABELS[p.kind] ?? p.kind}`, sub: `${fmtNum(p.count)} إعلان`, right: fmtMoney(p.amount) })),
  ];
  return (
    <>
      <KpiGrid>
        <Kpi label="إجمالى الإيراد المحقق" value={fmtMoney(d.total)} cur={d.total} prev={d.total_prev} tone="#16a34a" />
        <Kpi label="عدد الدافعين" value={fmtNum(d.payers)} />
        <Kpi label="متوسط الإيراد لكل دافع" value={fmtMoney(d.arppu)} />
        <Kpi label="معدل التجديد (14 يومًا)" value={fmtPct(d.renewal_rate_pct)} hint="من انتهت باقتهم فى الفترة وجددوا" />
        <Kpi label="اشتراكات تنتهى خلال 7 أيام" value={fmtMoney(d.expiring_7d_value)} hint={`${fmtNum(d.expiring_7d_count)} اشتراك`} />
        <Kpi label="إيراد التجديد المتوقع" value={fmtMoney(d.expected_renewal_value)} hint="القيمة × معدل التجديد التاريخى" />
      </KpiGrid>
      <Block>
        <SubTitle>الإيراد حسب المصدر</SubTitle>
        <HBarList color="#6366f1" items={srcKeys.map((k) => ({ label: SRC_LABELS[k], value: d.sources[k]?.amount ?? 0, sub: `${fmtNum(d.sources[k]?.count ?? 0)} عملية${d.sources_prev ? ` · السابق ${fmtMoney(d.sources_prev[k]?.amount ?? 0)}` : ""}` }))} />
      </Block>
      <Block>
        <SubTitle>الإيراد عبر الزمن</SubTitle>
        <StackedColumns data={d.series as ({ label: string } & Record<string, number | string>)[]} keys={srcKeys} colors={SRC_COLORS} labels={SRC_LABELS} />
      </Block>
      <Block><SubTitle>تفصيل الباقات (الفترة)</SubTitle><RowList rows={planRows} empty="لا اشتراكات مدفوعة فى هذه الفترة" /></Block>
      <Block>
        <SubTitle>الإعلانات المميزة: نشطة مقابل منتهية (الآن)</SubTitle>
        <KpiGrid>
          <Kpi label="نشطة" value={fmtNum(d.promotions_state.active)} tone="#16a34a" />
          <Kpi label="منتهية" value={fmtNum(d.promotions_state.expired)} />
        </KpiGrid>
        <RowList rows={Object.entries(d.promotions_state.by_kind).map(([k, v]) => ({ title: KIND_LABELS[k] ?? k, sub: `منتهية ${fmtNum(v.expired)}`, right: `نشطة ${fmtNum(v.active)}` }))} />
      </Block>
      <Block>
        <SubTitle>مشتركو باقات الريلز (الآن)</SubTitle>
        <KpiGrid>
          <Kpi label="نشطون" value={fmtNum(d.reel_state.active)} tone="#16a34a" />
          <Kpi label="فى فترة السماح" value={fmtNum(d.reel_state.grace)} tone="#f59e0b" />
          <Kpi label="منتهون" value={fmtNum(d.reel_state.expired)} />
        </KpiGrid>
      </Block>
      <Block>
        <SubTitle>مشتركو دليل الشركات النشطون (حسب الباقة)</SubTitle>
        <HBarList color="#25d366" items={Object.entries(d.company_subscribers).map(([k, v]) => ({ label: companyPlanLabel(k) || k, value: v }))} empty="لا مشتركين نشطين" />
      </Block>
      <Block>
        <SubTitle>التجديد حسب المنتج (الفترة)</SubTitle>
        <RowList rows={Object.entries(d.renewal).map(([k, v]) => ({ title: SRC_LABELS[k] ?? k, sub: `انتهى ${fmtNum(v.ended)} · جدد ${fmtNum(v.renewed)}`, right: fmtPct(v.ended > 0 ? (v.renewed / v.ended) * 100 : null) }))} empty="لا اشتراكات انتهت فى هذه الفترة" />
      </Block>
    </>
  );
}

function CompaniesView({ d, t }: { d: AnalyticsDataMap["companies"]; t?: TrackingData }) {
  return (
    <>
      <KpiGrid>
        <Kpi label="شركات جديدة" value={fmtNum(d.new)} cur={d.new} prev={d.new_prev} />
        <Kpi label="فترة مجانية سارية" value={fmtNum(d.trial_active)} hint={`${fmtNum(d.free_days)} يوم من الاعتماد`} />
        <Kpi label="توشك فترتها المجانية على الانتهاء (7 أيام)" value={fmtNum(d.trial_ending_count)} tone={d.trial_ending_count > 0 ? "#f59e0b" : undefined} />
        <Kpi label="انتهت فترتها ولم تشترك" value={fmtNum(d.trial_ended_unsubscribed_count)} tone={d.trial_ended_unsubscribed_count > 0 ? "#dc2626" : undefined} />
      </KpiGrid>
      <Block>
        <SubTitle>الشركات المعتمدة لكل نشاط</SubTitle>
        <HBarList color="#0ea5e9" items={d.categories.map((k) => ({ label: `${k.label}${k.active ? "" : " (مخفى)"}`, value: k.approved, sub: `بانتظار المراجعة ${fmtNum(k.pending)} · الإجمالى ${fmtNum(k.total)} · زيارات ${fmtNum(t?.companies[k.key]?.visits ?? null)} · نقرات هاتف ${fmtNum(t?.companies[k.key]?.phone_clicks ?? null)}` }))} />
        <Note>{`الزيارات: ${sinceText(t?.since.company_views)} · نقرات الهاتف (اتصال + واتساب): ${sinceText(t?.since.clicks)}.`}</Note>
      </Block>
      <Block>
        <SubTitle>أوشكت فترتها المجانية على الانتهاء</SubTitle>
        <RowList rows={d.trial_ending.map((x) => ({ title: x.name, sub: x.category, right: `${fmtNum(x.days_left)} يوم` }))} empty="لا شركات توشك على الانتهاء" />
      </Block>
      <Block>
        <SubTitle>انتهت فترتها المجانية ولم تشترك</SubTitle>
        <RowList rows={d.trial_ended_unsubscribed.map((x) => ({ title: x.name, sub: x.category, right: `منذ ${fmtNum(x.days_since)} يوم` }))} empty="لا شركات فى هذه الحالة" />
      </Block>
      <Block>
        <SubTitle>المشتركون النشطون حسب الباقة</SubTitle>
        <HBarList color="#25d366" items={Object.entries(d.subscribers_by_plan).map(([k, v]) => ({ label: companyPlanLabel(k) || k, value: v }))} empty="لا مشتركين نشطين" />
      </Block>
    </>
  );
}

function ModerationView({ d }: { d: AnalyticsDataMap["moderation"] }) {
  return (
    <>
      <KpiGrid>
        <Kpi label="بلاغات الفترة" value={fmtNum(d.reports.total)} hint={`مفتوحة ${fmtNum(d.reports.open)} · مغلقة ${fmtNum(d.reports.closed)}`} />
        <Kpi label="بلاغات مفتوحة الآن (الكل)" value={fmtNum(d.reports.open_now)} tone={d.reports.open_now > 0 ? "#dc2626" : undefined} />
        <Kpi label="متوسط زمن الرد على البلاغ" value={fmtHours(d.reports.avg_response_hours)} />
        <Kpi label="إعلانات بانتظار المراجعة" value={fmtNum(d.pending_listings)} />
        <Kpi label="تواصل مع الدعم" value={fmtNum(d.support_contacts)} cur={d.support_contacts} prev={d.support_contacts_prev} hint={`تواصل المساحة الإعلانية ${fmtNum(d.ad_contacts)} — يتم الرد خارج التطبيق`} />
      </KpiGrid>
      <Block><SubTitle>أكثر أسباب الإبلاغ</SubTitle><HBarList color="#ef4444" items={d.reports.top_reasons.map((x) => ({ label: x.reason, value: x.count }))} /></Block>
      <Block>
        <SubTitle>الوسائط والتخزين (Cloudinary)</SubTitle>
        <KpiGrid>
          <Kpi label="ملفات مرفوعة فى الفترة" value={fmtNum(d.media.uploaded)} hint={fmtBytes(d.media.bytes)} />
          <Kpi label="الإجمالى المسجَّل" value={fmtNum(d.media.total_files)} hint={fmtBytes(d.media.total_bytes)} />
        </KpiGrid>
        <HBarList color="#0ea5e9" items={Object.entries(d.media.by_type).map(([k, v]) => ({ label: MEDIA_LABELS[k] ?? k, value: v.count, sub: fmtBytes(v.bytes) }))} empty="لا رفع فى هذه الفترة" />
      </Block>
      <Block>
        <SubTitle>طابور تنظيف الملفات اليتيمة</SubTitle>
        <KpiGrid>
          <Kpi label="معلّق" value={fmtNum(d.cleanup_queue.pending)} />
          <Kpi label="متعثر (خطأ)" value={fmtNum(d.cleanup_queue.failing)} tone={d.cleanup_queue.failing > 0 ? "#dc2626" : undefined} />
          <Kpi label="تم تنظيفه فى الفترة" value={fmtNum(d.cleanup_queue.done)} />
          <Kpi label="أقدم عنصر معلّق" value={fmtHours(d.cleanup_queue.oldest_pending_hours)} />
        </KpiGrid>
      </Block>
      <Block>
        <SubTitle>أجهزة الإشعارات المسجَّلة</SubTitle>
        <HBarList color="#8b5cf6" items={Object.entries(d.push_tokens).map(([k, v]) => ({ label: k === "ios" ? "آيفون" : k === "android" ? "أندرويد" : k === "unknown" ? "غير محدد" : k, value: v }))} empty="لا أجهزة مسجَّلة" />
      </Block>
    </>
  );
}

function createStyles() {
  return StyleSheet.create({
    top: { gap: 10 },
    exportBtn: { backgroundColor: "#16a34a", borderRadius: 12, paddingVertical: 11, alignItems: "center" },
    exportText: { color: "white", fontWeight: "900", fontSize: 12.5 },
  });
}
