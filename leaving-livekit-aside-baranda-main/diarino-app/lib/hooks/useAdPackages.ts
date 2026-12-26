import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import { AdItemStatus, AdPromo, AdTierKey, DEFAULT_AD_PRICES, adPriceKey } from "../adPackages";

// ↔ باقات الإعلانات (المرحلة الثانية) — migration 20261202000000_ad_packages.sql. الجداول لا تُقرأ مباشرة إلا الأسعار/الإعدادات؛ كل شىء آخر عبر دوال RPC
//   تتحقق من المالك. الـ client غير مُنمَّط لأن ملف الأنواع المُولَّد لا يحتوى الجداول الجديدة.
const db = supabase as unknown as SupabaseClient;
type Json = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown, d = 0): number => (typeof v === "number" ? v : Number(v ?? d) || d);
const isTier = (v: unknown): v is AdTierKey => v === "pro" || v === "super" || v === "elite" || v === "opening";

function errCode(error: { message?: string } | null | undefined, codes: string[]): Error | null {
  if (!error) return null;
  const msg = error.message ?? "";
  for (const c of codes) if (msg.includes(c)) return new Error(c);
  if (/not_authenticated|permission denied|42501/i.test(msg)) return new Error("not_authenticated");
  return new Error(msg || "unknown_error");
}
const USER_ERRORS = [
  "district_full", "property_busy", "property_unavailable", "not_your_property", "bad_package", "bad_items", "bad_date", "bad_tier",
  "no_credit", "order_closed", "not_owner", "cannot_cancel", "bad_method", "bad_sender_name", "bad_contact_phone",
  "bad_details", "bad_phone", "too_many",
];

// ───────── الأسعار والإعدادات ─────────
// openingCap = الحد الأقصى للإعلانات الافتتاحية النشطة معًا (3 افتراضيًا) — migration 20261206001600.
export type AdPackageSettings = { districtCap: number; creditValidDays: number; openingCap: number };
export const DEFAULT_AD_SETTINGS: AdPackageSettings = { districtCap: 10, creditValidDays: 90, openingCap: 3 };

export function useAdPackagePrices() {
  const q = useQuery({
    queryKey: ["adPackages", "prices"],
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await db.from("ad_package_prices").select("tier, qty, days, price_egp");
      if (error) throw error;
      const out: Record<string, number> = {};
      for (const r of (data ?? []) as Json[]) out[adPriceKey(str(r.tier), num(r.qty), num(r.days))] = num(r.price_egp);
      return out;
    },
    staleTime: 5 * 60_000,
  });
  return { prices: { ...DEFAULT_AD_PRICES, ...(q.data ?? {}) }, isLoading: q.isLoading };
}

export function useAdPackageSettings() {
  const q = useQuery({
    queryKey: ["adPackages", "settings"],
    queryFn: async (): Promise<AdPackageSettings> => {
      let res = await db.from("ad_package_settings").select("district_cap, credit_valid_days, opening_cap").eq("id", true).maybeSingle();
      // قبل تطبيق migration 20261206001600 لا يوجد opening_cap: نقرأ الباقى ونستعمل الافتراضى.
      if (res.error) res = await db.from("ad_package_settings").select("district_cap, credit_valid_days").eq("id", true).maybeSingle();
      if (res.error) throw res.error;
      const j = (res.data ?? {}) as Json;
      return { districtCap: num(j.district_cap, 10), creditValidDays: num(j.credit_valid_days, 90), openingCap: num(j.opening_cap, 3) };
    },
    staleTime: 5 * 60_000,
  });
  return { settings: q.data ?? DEFAULT_AD_SETTINGS, isLoading: q.isLoading };
}

// ───────── العرض الترويجى (ad_promo_config) ─────────
// عند تعذر القراءة لا نعرض أى خصم (السعر الأساسى)؛ الفاتورة دائمًا بسعر الخادم.
export function useAdPromo() {
  const q = useQuery({
    queryKey: ["adPackages", "promo"],
    queryFn: async (): Promise<AdPromo | null> => {
      const { data, error } = await db.rpc("ad_promo_current");
      if (error) throw error;
      const j = data as Json | null;
      return j ? { code: str(j.code), percent: num(j.discount_percent), endsAt: strOrNull(j.ends_at) } : null;
    },
    staleTime: 30_000,
    refetchOnMount: "always",
  });
  return { promo: q.data ?? null };
}

// للوحة الأدمن: الصف الخام (حتى لو العرض متوقف). التعديل للمشرف الرئيسى (RLS).
export type AdPromoConfig = { enabled: boolean; percent: number; endsAt: string | null };
export function useAdPromoConfig() {
  return useQuery({
    queryKey: ["adPackages", "promoConfig"],
    queryFn: async (): Promise<AdPromoConfig> => {
      const { data, error } = await db.from("ad_promo_config").select("enabled, discount_percent, ends_at").eq("id", true).single();
      if (error) throw error;
      const j = data as Json;
      return { enabled: !!j.enabled, percent: num(j.discount_percent, 50), endsAt: strOrNull(j.ends_at) };
    },
  });
}
export function useUpdateAdPromo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: AdPromoConfig) => {
      // select() ليظهر الرفض الصامت من RLS (صفر صفوف) كخطأ.
      const { error } = await db.from("ad_promo_config").update({ enabled: v.enabled, discount_percent: v.percent, ends_at: v.endsAt }).eq("id", true).select("id").single();
      if (error) throw error;
    },
    onSuccess: () => invalidateAdPackages(qc),
  });
}

// ───────── التوفر حسب الحى ─────────
export type AdAvailability = { propertyId: string; province: string; location: string; isFull: boolean; nearest: string | null };
export function useAdPackageAvailability(tier: AdTierKey, propertyIds: string[], enabled: boolean) {
  const key = [...propertyIds].sort().join(",");
  return useQuery({
    queryKey: ["adPackages", "availability", tier, key],
    enabled: enabled && propertyIds.length > 0,
    staleTime: 20_000,
    queryFn: async (): Promise<Record<string, AdAvailability>> => {
      const { data, error } = await db.rpc("ad_package_availability", { p_tier: tier, p_property_ids: propertyIds });
      if (error) throw error;
      const out: Record<string, AdAvailability> = {};
      for (const r of (data ?? []) as Json[]) {
        out[str(r.property_id)] = { propertyId: str(r.property_id), province: str(r.province), location: str(r.location), isFull: !!r.is_full, nearest: strOrNull(r.nearest) };
      }
      return out;
    },
  });
}

// ───────── باقاتى ─────────
export type AdOrderStatus = "pending_payment" | "submitted" | "active" | "rejected" | "cancelled" | "expired";
const ORDER_STATUSES: AdOrderStatus[] = ["pending_payment", "submitted", "active", "rejected", "cancelled", "expired"];
export type AdPackageItem = {
  id: string; propertyId: string; title: string; province: string; location: string; status: AdItemStatus;
  wantStart: string | null; startsAt: string | null; endsAt: string | null;
  // ↔ للمعاينة فى لوحة الأدمن فقط (admin_list_ad_package_orders): سعر العقار، صورة مصغّرة، رابط الفيديو.
  price: number | null; thumbUrl: string | null; videoUrl: string | null;
};
export type AdPackageOrder = {
  id: string; tier: AdTierKey; qty: number; days: number; priceEgp: number; status: AdOrderStatus; createdAt: string;
  approvedAt: string | null; expiresAt: string | null; used: number; items: AdPackageItem[];
  originalPriceEgp: number | null; discountPercent: number;
  paymentMethod: string | null; paymentSenderName: string | null; paymentContactPhone: string | null; adminNote: string | null;
};
const ITEM_STATUSES: AdItemStatus[] = ["pending", "scheduled", "active", "expired", "cancelled"];
function itemFrom(j: Json): AdPackageItem {
  return {
    id: str(j.id), propertyId: str(j.property_id), title: str(j.title), province: str(j.province), location: str(j.location),
    status: ITEM_STATUSES.includes(j.status as AdItemStatus) ? (j.status as AdItemStatus) : "pending",
    wantStart: strOrNull(j.want_start), startsAt: strOrNull(j.starts_at), endsAt: strOrNull(j.ends_at),
    price: j.price == null || !Number.isFinite(Number(j.price)) ? null : Number(j.price), thumbUrl: strOrNull(j.thumb), videoUrl: strOrNull(j.video_url),
  };
}
function orderFrom(j: Json): AdPackageOrder {
  return {
    id: str(j.id), tier: isTier(j.tier) ? j.tier : "pro", qty: num(j.qty, 1), days: num(j.days, 7), priceEgp: num(j.price_egp),
    originalPriceEgp: j.original_price_egp == null ? null : num(j.original_price_egp), discountPercent: num(j.discount_percent),
    status: ORDER_STATUSES.includes(j.status as AdOrderStatus) ? (j.status as AdOrderStatus) : "pending_payment",
    createdAt: str(j.created_at), approvedAt: strOrNull(j.approved_at), expiresAt: strOrNull(j.expires_at), used: num(j.used),
    items: Array.isArray(j.items) ? (j.items as Json[]).map(itemFrom) : [],
    paymentMethod: strOrNull(j.payment_method), paymentSenderName: strOrNull(j.payment_sender_name),
    paymentContactPhone: strOrNull(j.payment_contact_phone), adminNote: strOrNull(j.admin_note),
  };
}

export function useMyAdPackages(userId: string | undefined) {
  return useQuery({
    queryKey: ["adPackages", "mine", userId ?? "none"],
    enabled: !!userId,
    staleTime: 30_000,
    queryFn: async (): Promise<AdPackageOrder[]> => {
      const { data, error } = await db.rpc("get_my_ad_packages");
      if (error) throw error;
      const j = (data ?? {}) as Json;
      return Array.isArray(j.orders) ? (j.orders as Json[]).map(orderFrom) : [];
    },
  });
}

function invalidateAdPackages(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: ["adPackages"] });
  void qc.invalidateQueries({ queryKey: ["sponsoredReels"] });
  void qc.invalidateQueries({ queryKey: ["adminPendingCounts"] });
}

export type AdOrderItemInput = { propertyId: string; startDate: string | null };
export function useCreateAdPackageOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { tier: AdTierKey; qty: number; days: number; items: AdOrderItemInput[] }): Promise<{ id: string }> => {
      const { data, error } = await db.rpc("create_ad_package_order", {
        p_tier: v.tier, p_qty: v.qty, p_days: v.days,
        p_items: v.items.map((i) => ({ property_id: i.propertyId, start_date: i.startDate })),
      });
      const e = errCode(error, USER_ERRORS);
      if (e) throw e;
      return { id: str((data as Json | null)?.id) };
    },
    onSuccess: () => invalidateAdPackages(qc),
  });
}

export function useAddAdPackageItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { orderId: string; propertyId: string; startDate: string | null }) => {
      const { data, error } = await db.rpc("add_ad_package_item", { p_order_id: v.orderId, p_property_id: v.propertyId, p_start_date: v.startDate });
      const e = errCode(error, USER_ERRORS);
      if (e) throw e;
      return (data ?? {}) as Json;
    },
    onSuccess: () => invalidateAdPackages(qc),
  });
}

export function useConfirmAdPackagePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; method: string; senderName: string; contactPhone: string }) => {
      const { data, error } = await db.rpc("confirm_ad_package_payment", {
        p_id: v.id, p_method: v.method, p_sender_name: v.senderName.trim(), p_contact_phone: v.contactPhone.trim(),
      });
      const e = errCode(error, USER_ERRORS);
      if (e) throw e;
      return data;
    },
    onSuccess: () => invalidateAdPackages(qc),
  });
}

export function useCancelAdPackageOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.rpc("cancel_ad_package_order", { p_id: id });
      const e = errCode(error, USER_ERRORS);
      if (e) throw e;
    },
    onSuccess: () => invalidateAdPackages(qc),
  });
}

// ───────── الإعلان الافتتاحى ─────────
// كان نموذج تواصل يدوى (submit_opening_ad_request) — أُلغى: الافتتاحى صار باقة رابعة (tier = opening) بنفس تدفق الفاتورة والسداد.

// التناوب العادل: عدّاد عام من الخادم (intro_rotation_next) يزيد مع كل فتحة للتطبيق/تحديث للريلز؛ يُدوَّر به ترتيب الافتتاحيات النشطة (lib/adPackages.ts → rotateIntro).
//   لو الدالة غير موجودة بعد (قبل تطبيق الـ migration) نرجع لعدّاد محلى على الجهاز.
let localIntroCounter = Math.floor(Math.random() * 1000);
export async function fetchIntroRotationOffset(): Promise<number> {
  try {
    const { data, error } = await db.rpc("intro_rotation_next");
    if (!error && data != null && Number.isFinite(Number(data))) return Number(data);
  } catch { /* fall through */ }
  localIntroCounter += 1;
  return localIntroCounter;
}

// ───────── لوحة الأدمن ─────────
export type AdminAdOrder = AdPackageOrder & {
  userId: string; payerName: string | null; payerPhone: string | null; payerEmail: string | null; paymentSubmittedAt: string | null; paymentRef: string | null;
};
export function useAdminAdPackageOrders(enabled: boolean) {
  return useQuery({
    queryKey: ["adPackages", "admin", "orders"],
    enabled,
    queryFn: async (): Promise<AdminAdOrder[]> => {
      const { data, error } = await db.rpc("admin_list_ad_package_orders");
      if (error) throw error;
      return ((data ?? []) as Json[]).map((j) => ({
        ...orderFrom(j), userId: str(j.user_id), payerName: strOrNull(j.payer_name), payerPhone: strOrNull(j.payer_phone),
        payerEmail: strOrNull(j.payer_email), paymentSubmittedAt: strOrNull(j.payment_submitted_at), paymentRef: strOrNull(j.payment_ref),
      }));
    },
  });
}

export function useAdminUpdateAdPackageOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; status: "pending_payment" | "submitted" | "active" | "rejected" | "cancelled"; paymentRef?: string; adminNote?: string }) => {
      const { error } = await db.rpc("admin_update_ad_package_order", {
        p_id: v.id, p_status: v.status, p_payment_ref: v.paymentRef ?? null, p_admin_note: v.adminNote ?? null,
      });
      const e = errCode(error, ["order_closed", "order_not_found", "forbidden"]);
      if (e) throw e;
    },
    onSuccess: () => invalidateAdPackages(qc),
  });
}

// أسعار/حدود الباقات: القراءة للجميع، التعديل للمشرف الرئيسى فقط (RLS).
export function useUpdateAdPackagePricing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { prices: Record<string, number>; settings: AdPackageSettings }) => {
      for (const [k, price] of Object.entries(v.prices)) {
        const [tier, qty, days] = k.split(":");
        const { error } = await db.from("ad_package_prices").update({ price_egp: price }).eq("tier", tier).eq("qty", Number(qty)).eq("days", Number(days));
        if (error) throw error;
      }
      const { error } = await db.from("ad_package_settings").update({ district_cap: v.settings.districtCap, credit_valid_days: v.settings.creditValidDays, opening_cap: v.settings.openingCap }).eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => invalidateAdPackages(qc),
  });
}
