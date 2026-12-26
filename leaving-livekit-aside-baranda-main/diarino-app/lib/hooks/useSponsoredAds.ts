import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import {
  CtaKind, CtaLabelKey, DEFAULT_SPONSORED_PRICES, SponsoredPlacementKey, SponsoredType, parseCtaLabel, sponsoredPriceKey,
} from "../sponsoredAds";

// ↔ «إعلان ممول» — كل شىء عبر دوال RPC (migration 20261217000000). قبل تطبيق الـ migration تعمل الخلاصات كما كانت بلا إعلانات.
const db = supabase as unknown as SupabaseClient;
type Json = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const orNull = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export type SponsoredAd = {
  id: string; placement: SponsoredPlacementKey; days: number; source: "listing" | "custom"; propertyId: string | null;
  title: string; caption: string; mediaType: "image" | "video"; mediaUrl: string | null; thumbUrl: string | null;
  ctaKind: CtaKind; ctaUrl: string | null; ctaPhone: string | null; ctaLabel: CtaLabelKey;
  advertiserName: string; advertiserAvatar: string | null;
  // ↔ v65 (معاينة المعلن فقط، لا تُحفظ): ملف/غلاف محلى من جهاز المعلن لعرضه فورًا قبل انتهاء ترميز Bunny.
  localUri?: string | null; localThumb?: string | null;
};
export type SponsoredOrderStatus = "pending_payment" | "submitted" | "active" | "rejected" | "cancelled" | "expired";
export type SponsoredOrder = SponsoredAd & {
  status: SponsoredOrderStatus; priceEgp: number; paymentMethod: string | null; paymentSenderName: string | null;
  paymentContactPhone: string | null; adminNote: string | null; createdAt: string; startsAt: string | null; endsAt: string | null;
  impressions: number; clicks: number; payerName: string | null; payerPhone: string | null; payerEmail: string | null; paymentRef: string | null;
};

function adFrom(j: Json): SponsoredAd {
  return {
    id: str(j.id), placement: j.placement === "both" ? "both" : "search", days: Number(j.days) || 1,
    source: j.source === "custom" ? "custom" : "listing", propertyId: orNull(j.property_id),
    title: str(j.title), caption: str(j.caption), mediaType: j.media_type === "video" ? "video" : "image",
    mediaUrl: orNull(j.media_url), thumbUrl: orNull(j.thumb_url),
    ctaKind: j.cta_kind === "whatsapp" || j.cta_kind === "url" || j.cta_kind === "phone" ? j.cta_kind : "property",
    ctaUrl: orNull(j.cta_url), ctaPhone: orNull(j.cta_phone), ctaLabel: parseCtaLabel(j.cta_label),
    advertiserName: str(j.advertiser_name), advertiserAvatar: orNull(j.advertiser_avatar),
  };
}
function orderFrom(j: Json): SponsoredOrder {
  return {
    ...adFrom(j), status: str(j.status) as SponsoredOrderStatus, priceEgp: Number(j.price_egp) || 0,
    paymentMethod: orNull(j.payment_method), paymentSenderName: orNull(j.payment_sender_name),
    paymentContactPhone: orNull(j.payment_contact_phone), adminNote: orNull(j.admin_note), createdAt: str(j.created_at),
    startsAt: orNull(j.starts_at), endsAt: orNull(j.ends_at), impressions: Number(j.impressions) || 0, clicks: Number(j.clicks) || 0,
    payerName: orNull(j.payer_name), payerPhone: orNull(j.payer_phone), payerEmail: orNull(j.payer_email), paymentRef: orNull(j.payment_ref),
  };
}
const list = (data: unknown) => (Array.isArray(data) ? (data as Json[]) : []);

const ERRORS = [
  "not_authenticated", "sponsored_disabled", "bad_package", "property_unavailable", "bad_media", "bad_caption", "bad_cta", "bad_whatsapp", "bad_link",
  "too_many_open_orders", "video_required", "video_unverified", "video_too_long", "bad_phone", "not_owner", "order_closed", "bad_method", "bad_sender_name", "bad_contact_phone", "cannot_cancel", "forbidden",
];
async function call(fn: string, args?: Json) {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(ERRORS.find((c) => error.message.includes(c)) ?? error.message);
  return data as unknown;
}

const NO_ADS: SponsoredAd[] = [];

/** الإعلانات النشطة لخلاصة معيّنة + نقطة بداية دور عشوائية لكل جلسة شاشة (تناوب عادل بين المعلنين). */
export function useActiveSponsoredAds(feed: "search" | "reels") {
  const { data } = useQuery({
    queryKey: ["sponsoredAds", "active"],
    queryFn: async (): Promise<SponsoredAd[]> => list(await call("get_active_sponsored_ads")).map(adFrom),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000, // حتى يختفى الإعلان المنتهى دون إعادة فتح التطبيق
    retry: 1,
  });
  const [rotation] = useState(() => Math.floor(Math.random() * 1000));
  const ads: SponsoredAd[] = useMemo(() => {
    const out = (data ?? NO_ADS).filter((a) => !!a.mediaUrl && (feed === "search" || a.placement === "both"));
    return out.length ? out : NO_ADS;
  }, [data, feed]);
  return { ads, rotation };
}

export function trackSponsoredAd(id: string, kind: "view" | "click") {
  void db.rpc("track_sponsored_ad", { p_id: id, p_kind: kind }).then(() => {}, () => {});
}

export function useSponsoredPrices() {
  const q = useQuery({
    queryKey: ["sponsoredAds", "prices"],
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await db.from("sponsored_ad_media_prices").select("media_type, days, price_egp");
      if (error) throw error;
      const out: Record<string, number> = {};
      for (const r of (data ?? []) as Json[]) out[sponsoredPriceKey(str(r.media_type), Number(r.days))] = Number(r.price_egp);
      return out;
    },
    staleTime: 5 * 60_000,
  });
  return { prices: { ...DEFAULT_SPONSORED_PRICES, ...(q.data ?? {}) } };
}

export function useMySponsoredAds(userId: string | undefined) {
  return useQuery({
    queryKey: ["sponsoredAds", "mine", userId ?? "none"],
    enabled: !!userId,
    staleTime: 15_000,
    queryFn: async (): Promise<SponsoredOrder[]> => list(await call("get_my_sponsored_ads")).map(orderFrom),
  });
}

export function useAdminSponsoredAds(enabled: boolean) {
  return useQuery({
    queryKey: ["sponsoredAds", "admin"],
    enabled,
    queryFn: async (): Promise<SponsoredOrder[]> => list(await call("admin_list_sponsored_ads")).map(orderFrom),
  });
}

function useAdMutation<V, T>(fn: (v: V) => Promise<T>) {
  const qc = useQueryClient();
  return useMutation<T, Error, V>({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["sponsoredAds"] });
      void qc.invalidateQueries({ queryKey: ["adminPendingCounts"] });
    },
  });
}

export type NewSponsoredAd = {
  content_type: SponsoredType; days: number; source: "listing" | "custom"; property_id?: string;
  media_type?: "image" | "video"; media_url?: string; thumb_url?: string; title: string; caption: string;
  cta_kind: CtaKind; cta_url?: string; cta_phone?: string; cta_label: CtaLabelKey;
};
export const useCreateSponsoredAd = () => useAdMutation(async (ad: NewSponsoredAd) => (await call("create_sponsored_ad", { p_ad: ad })) as { id: string });
export const useConfirmSponsoredPayment = () => useAdMutation((v: { id: string; method: string; senderName: string; contactPhone: string }) =>
  call("confirm_sponsored_ad_payment", { p_id: v.id, p_method: v.method, p_sender_name: v.senderName.trim(), p_contact_phone: v.contactPhone.trim() }));
export const useCancelSponsoredAd = () => useAdMutation((id: string) => call("cancel_sponsored_ad", { p_id: id }));
export const useAdminUpdateSponsoredAd = () => useAdMutation((v: { id: string; status: "active" | "rejected" | "cancelled"; adminNote?: string }) =>
  call("admin_update_sponsored_ad", { p_id: v.id, p_status: v.status, p_admin_note: v.adminNote ?? null }));
export const useUpdateSponsoredPrices = () => useAdMutation(async (prices: Record<string, number>) => {
  for (const [k, price] of Object.entries(prices)) {
    const [type, days] = k.split(":");
    const { error } = await db.from("sponsored_ad_media_prices").update({ price_egp: price }).eq("media_type", type).eq("days", Number(days));
    if (error) throw error;
  }
});
