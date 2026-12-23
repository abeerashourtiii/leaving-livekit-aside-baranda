import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../supabase";
import { AdSlot, AD_SLOT_TOP, parseAdSlot } from "../adSlots";

export type AdBanner = {
  id: string;
  title: string;
  imageUrl: string | null;
  linkUrl: string | null;
  whatsappMessage: string | null;
  startDate: string;
  endDate: string | null;
  active: boolean;
  sortOrder: number;
  // ↔ الخانة: menu_top (العلوية، الافتراضى) أو menu_beside_account (المساحة الثانية).
  slot: AdSlot;
  // ↔ رقم واتساب المعلن (أرقام دولية فقط، اختيارى — migration 20261206002200): لو موجود يفتح ضغط البانر محادثة واتساب مع المعلن.
  whatsappPhone: string | null;
  // ↔ عبارة زر الإجراء (تواصل معنا / سجّل الآن) — migration 20261217000000.
  ctaLabel: "contact" | "signup" | null;
  // ↔ v63: عند وجود whatsappPhone — واتساب (الافتراضى) أو اتصال هاتفى (tel:).
  contactKind: "whatsapp" | "call";
};

type BannerRow = {
  id: string; title: string; image_url: string | null; link_url: string | null; whatsapp_message: string | null;
  start_date: string; end_date: string | null; active: boolean; sort_order: number; slot?: string | null; whatsapp_phone?: string | null; cta_label?: string | null; contact_kind?: string | null;
};

function rowToBanner(r: BannerRow): AdBanner {
  return {
    id: r.id, title: r.title, imageUrl: r.image_url, linkUrl: r.link_url, whatsappMessage: r.whatsapp_message,
    startDate: r.start_date, endDate: r.end_date, active: r.active, sortOrder: r.sort_order, slot: parseAdSlot(r.slot), whatsappPhone: r.whatsapp_phone ?? null,
    ctaLabel: r.cta_label === "signup" || r.cta_label === "contact" ? r.cta_label : null,
    contactKind: r.contact_kind === "call" ? "call" : "whatsapp",
  };
}

// ↔ لو عمود slot لسه ما اتطبّقش (migration 20261206001400) نرجع للاستعلام بدونه: كل البانرات تُعامل كعلوية والمساحة الثانية تظهر فاضية.
const BANNER_COLS = "id, title, image_url, link_url, whatsapp_message, start_date, end_date, active, sort_order, created_at";

// ↔ the menu page's rotating carousel — only banners that are active AND
// within their run dates (a duration set by the admin, per the request).
// ↔ مفصولة عشان useMenuPrewarm يقدر يجلبها مسبقًا (قبل ما المستخدم يفتح صفحة القائمة).
export async function fetchActiveAdBanners(slot: AdSlot = AD_SLOT_TOP): Promise<AdBanner[]> {
  const today = new Date().toISOString().slice(0, 10);
  const run = (cols: string, withSlot: boolean) => {
    let q = supabase.from("ad_banners").select(cols).eq("active", true).lte("start_date", today).or(`end_date.is.null,end_date.gte.${today}`);
    if (withSlot) q = q.eq("slot", slot);
    return q.order("sort_order", { ascending: true });
  };
  // ↔ أحدث عمود (whatsapp_phone) قد لا يكون مطبّقًا بعد: نتدرّج للأقدم فيعمل التطبيق مع القاعدة القديمة.
  let res = await run(`${BANNER_COLS}, slot, whatsapp_phone, cta_label, contact_kind`, true);
  if (res.error) res = await run(`${BANNER_COLS}, slot, whatsapp_phone, cta_label`, true); // قبل 20261222010000
  if (res.error) res = await run(`${BANNER_COLS}, slot, whatsapp_phone`, true); // قبل 20261217000000
  if (res.error) res = await run(`${BANNER_COLS}, slot`, true);
  if (res.error) {
    // العمود غير موجود بعد: العلوية تعمل كما كانت، والثانية بلا بانرات.
    if (slot !== AD_SLOT_TOP) return [];
    res = await run(BANNER_COLS, false);
  }
  if (res.error) throw res.error;
  return ((res.data ?? []) as unknown as BannerRow[]).map(rowToBanner);
}

// ↔ المفتاح الأول ["adBanners","active"] للعلوية (لا يتغيّر: useMenuPrewarm يجلبها مسبقًا)، والمساحة الثانية بمفتاح مستقل.
export function useActiveAdBanners(slot: AdSlot = AD_SLOT_TOP) {
  return useQuery({
    queryKey: slot === AD_SLOT_TOP ? ["adBanners", "active"] : ["adBanners", "active", slot],
    queryFn: () => fetchActiveAdBanners(slot),
    staleTime: 60_000,
  });
}

// ↔ the admin ad-space management tab — every banner, active or not,
// expired or not, so the admin can see/manage everything they've created.
export function useAllAdBanners() {
  return useQuery({
    queryKey: ["adBanners", "all"],
    queryFn: async (): Promise<AdBanner[]> => {
      let res = (await supabase.from("ad_banners").select(`${BANNER_COLS}, slot, whatsapp_phone, cta_label`).order("sort_order", { ascending: true })) as unknown as { data: unknown[] | null; error: { message: string } | null };
      if (res.error) res = (await supabase.from("ad_banners").select(`${BANNER_COLS}, slot, whatsapp_phone`).order("sort_order", { ascending: true })) as unknown as typeof res;
      if (res.error) res = (await supabase.from("ad_banners").select(`${BANNER_COLS}, slot`).order("sort_order", { ascending: true })) as unknown as typeof res;
      if (res.error) res = (await supabase.from("ad_banners").select(BANNER_COLS).order("sort_order", { ascending: true })) as unknown as typeof res;
      if (res.error) throw res.error;
      return ((res.data ?? []) as unknown as BannerRow[]).map(rowToBanner);
    },
    staleTime: 15_000,
  });
}

export function useAdBannerMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["adBanners"] });

  const create = useMutation({
    mutationFn: async (input: { title: string; imageUrl?: string; linkUrl?: string; whatsappMessage?: string; startDate: string; endDate?: string; sortOrder?: number; slot?: AdSlot }) => {
      const row: { title: string; image_url: string | null; link_url: string | null; whatsapp_message: string | null; start_date: string; end_date: string | null; sort_order: number; slot?: string } = {
        title: input.title, image_url: input.imageUrl ?? null, link_url: input.linkUrl ?? null,
        whatsapp_message: input.whatsappMessage ?? null, start_date: input.startDate, end_date: input.endDate ?? null,
        sort_order: input.sortOrder ?? 0,
      };
      // العلوية بلا عمود slot (الافتراضى menu_top) فتعمل حتى قبل تطبيق الـ migration؛ الثانية تتطلبه.
      if (input.slot && input.slot !== AD_SLOT_TOP) row.slot = input.slot;
      const { error } = await supabase.from("ad_banners").insert(row);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await supabase.from("ad_banners").update({ active }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("ad_banners").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { create, toggleActive, remove };
}
