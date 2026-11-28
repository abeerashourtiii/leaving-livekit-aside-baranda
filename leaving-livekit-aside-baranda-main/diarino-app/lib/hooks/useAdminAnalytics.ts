import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "../supabase";

// ↔ لوحة القيادة (التحليلات) — كل قسم دالة RPC واحدة فى Supabase تعيد jsonb (supabase/migrations/20261128000000_admin_analytics_phase1.sql).
//   الحساب كله على الخادم بتوقيت القاهرة، والدوال ترفض غير الأدمن (والإيرادات تتطلب صلاحية deals). الـ client غير مُنمَّط لأن ملف الأنواع
//   المُولَّد لا يحتوى الدوال الجديدة (نفس أسلوب useCompanies.ts).
const db = supabase as unknown as SupabaseClient;

export type AnalyticsRange = "today" | "7d" | "30d" | "all";
export const RANGE_OPTIONS: { key: AnalyticsRange; label: string }[] = [
  { key: "today", label: "اليوم" },
  { key: "7d", label: "آخر 7 أيام" },
  { key: "30d", label: "آخر 30 يومًا" },
  { key: "all", label: "الكل" },
];

export type AnalyticsFn = "growth" | "engagement" | "market" | "conversion" | "revenue" | "companies" | "moderation" | "tracking";

type Series2 = { label: string }[];

export type GrowthData = {
  has_prev: boolean;
  dau_avg: number; dau_prev: number | null; dau_today: number;
  mau: number; mau_prev: number; mau_registered: number; mau_guests: number;
  signups: number; signups_prev: number | null; new_guests: number; new_guests_prev: number | null;
  conversion_pct: number | null;
  new_google: number; new_email: number; new_other: number;
  total_guests: number; total_registered: number; total_google: number; total_email: number;
  account_types: { unset: number; individual: number; developer: number; broker: number; company_owners: number };
  series: (Series2[number] & { active: number; signups: number })[];
};

export type TopReel = { id: string; title: string; province: string | null; views: number; likes: number; comments: number; saves: number; score: number };
export type EngagementData = {
  has_prev: boolean;
  views: number; views_prev: number | null; unique_viewers: number;
  likes: number; likes_prev: number | null; comments: number; comments_prev: number | null; saves: number; saves_prev: number | null;
  shares: number | null; avg_watch_seconds: number | null;
  top_by_score: TopReel[]; top_by_views: TopReel[];
  series: (Series2[number] & { views: number; likes: number })[];
};

export type MarketData = {
  provinces: { province: string; requests: number; alerts: number; demand: number; supply: number; gap: number }[];
  regions: { province: string | null; location: string; demand: number; supply: number }[];
  missing_regions: { name: string; searches: number; users: number }[];
  prices: { purpose: string; type: string; listings: number; avg_price: number | null; avg_area: number | null; avg_price_per_m2: number | null }[];
  price_bands: { purpose: string; band: number; listings: number; views: number }[];
  stale_count: number;
  stale: { id: string; title: string; province: string | null; days_old: number }[];
  moderation_status: Record<string, number>;
  avg_approval_hours: number | null;
  closed: { type: string | null; closed_type: string | null; closed: number; avg_days: number | null }[];
};

export type ConversionData = {
  has_prev: boolean;
  whatsapp: number; whatsapp_prev: number | null; chats: number; chats_prev: number | null; offers: number; offers_prev: number | null;
  offers_accepted: number; offers_declined: number; offer_acceptance_pct: number | null; offer_avg_response_hours: number | null;
  deals: number; deals_paid: number; deals_prev: number | null; calls: number | null;
  funnel: { viewers: number; engaged: number; contacted: number; deals: number };
  top_listings: { id: string; title: string; province: string | null; purpose: string | null; type: string | null; whatsapp: number; chats: number; offers: number; total: number }[];
  by_kind: { purpose: string | null; type: string | null; whatsapp: number; chats: number; offers: number; total: number }[];
};

export type RevenueSource = { amount: number; count: number };
export type RevenueData = {
  has_prev: boolean;
  total: number; total_prev: number | null; payers: number; arppu: number | null;
  sources: Record<string, RevenueSource>; sources_prev: Record<string, RevenueSource> | null;
  series: { label: string; promotions: number; reels: number; companies: number; spaces: number; deals: number }[];
  promotions_by_kind: { kind: string; amount: number; count: number }[];
  reel_plans: { plan: string; amount: number; count: number }[];
  company_plans: { plan: string; amount: number; count: number }[];
  promotions_state: { active: number; expired: number; by_kind: Record<string, { active: number; expired: number }> };
  reel_state: { active: number; grace: number; expired: number };
  company_subscribers: Record<string, number>;
  renewal: Record<string, { ended: number; renewed: number }>;
  renewal_rate_pct: number | null;
  expiring_7d_value: number; expiring_7d_count: number; expected_renewal_value: number | null;
};

export type CompaniesData = {
  has_prev: boolean; free_days: number;
  categories: { key: string; label: string; active: boolean; approved: number; pending: number; total: number; visits: number | null; phone_clicks: number | null }[];
  status: Record<string, number>; new: number; new_prev: number | null; trial_active: number;
  trial_ending_count: number; trial_ending: { id: string; name: string; category: string; days_left: number }[];
  trial_ended_unsubscribed_count: number; trial_ended_unsubscribed: { id: string; name: string; category: string; days_since: number }[];
  subscribers_by_plan: Record<string, number>;
};

export type ModerationData = {
  has_prev: boolean;
  reports: { total: number; open: number; closed: number; open_now: number; avg_response_hours: number | null; top_reasons: { reason: string; count: number }[]; by_target: Record<string, number> };
  support_contacts: number; support_contacts_prev: number | null; ad_contacts: number; pending_listings: number;
  media: { uploaded: number; bytes: number; by_type: Record<string, { count: number; bytes: number }>; total_files: number; total_bytes: number };
  cleanup_queue: { pending: number; failing: number; done: number; oldest_pending_hours: number | null };
  push_tokens: Record<string, number>;
};

// ↔ مؤشرات التتبع الجديد (المرحلة الثانية — 20261129000000_admin_analytics_phase2.sql): تبدأ من تاريخ نشر التحديث فقط.
export type TrackingData = {
  has_prev: boolean;
  since: { dau: string | null; watch: string | null; shares: string | null; clicks: string | null; company_views: string | null; search: string | null };
  watch: { avg_seconds: number | null; sessions: number; completion_pct: number | null };
  watch_avg_prev: number | null;
  top_watch: { id: string; title: string; province: string | null; avg_seconds: number; sessions: number; completion_pct: number }[];
  shares: { total: number; prev: number | null; by_platform: Record<string, number>; top: { id: string; title: string; province: string | null; shares: number }[] };
  calls: { total: number; prev: number | null; top: { id: string; title: string; province: string | null; calls: number }[] };
  companies: Record<string, { visits: number; phone_clicks: number; calls: number; whatsapp: number }>;
  searches: {
    provinces: { province: string; searches: number; users: number; supply: number }[];
    regions: { province: string; region: string; searches: number; users: number; supply: number }[];
    types: { type: string; searches: number }[];
    purposes: Record<string, number>;
  };
  retention: { cohort: number; d1_pct: number | null; d7_pct: number | null; d30_pct: number | null };
};

export type AnalyticsDataMap = {
  growth: GrowthData; engagement: EngagementData; market: MarketData; conversion: ConversionData;
  revenue: RevenueData; companies: CompaniesData; moderation: ModerationData; tracking: TrackingData;
};

export async function fetchAnalytics<K extends AnalyticsFn>(fn: K, range: AnalyticsRange): Promise<AnalyticsDataMap[K]> {
  const { data, error } = await db.rpc(`admin_analytics_${fn}`, { p_range: range });
  if (error) throw new Error(error.code === "42501" ? "ليست لديك صلاحية لهذا القسم." : error.message || "تعذّر تحميل البيانات");
  return data as AnalyticsDataMap[K];
}

export const analyticsKey = (fn: AnalyticsFn, range: AnalyticsRange) => ["adminAnalytics", fn, range] as const;

export function useAnalyticsSection<K extends AnalyticsFn>(fn: K, range: AnalyticsRange, enabled = true) {
  return useQuery({
    queryKey: analyticsKey(fn, range),
    queryFn: () => fetchAnalytics(fn, range),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
}
