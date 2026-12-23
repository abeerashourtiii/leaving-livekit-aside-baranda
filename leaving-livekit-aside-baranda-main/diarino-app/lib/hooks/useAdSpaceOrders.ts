import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import { PromoSettings, PromoStatus, isPromoStatus } from "./usePromotions";
import { AdSlot, AD_SLOT_TOP, adSlotPrice, parseAdSlot } from "../adSlots";

// ↔ حجز «المساحة الإعلانية» (بانر صفحة القائمة + صفحة البحث) من داخل التطبيق — migration 20261024000000_ad_space_orders.sql.
//   الباقات: 7 أيام = 1500 ج.م، 14 يومًا = 2500 ج.م، 30 يومًا = 4000 ج.م (الأسعار من promo_settings، يعدّلها الأدمن).
//   المسار: رفع صورة الإعلان ← اختيار المدة ← فاتورة ← السداد (فودافون كاش/اتصالات كاش/إنستاباي) ← مراجعة الأدمن ← تفعيل.
//   الإعلان «الحصرى» بالتواصل على واتساب (EXCLUSIVE_AD_WHATSAPP_URL).
export const AD_SPACE_DURATIONS = [7, 14, 30] as const;
export type AdSpaceDuration = (typeof AD_SPACE_DURATIONS)[number];
export const EXCLUSIVE_AD_WHATSAPP_URL = "https://wa.me/message/ELZ7IYGOMVU2I1";

// ↔ سعر الحجز حسب الخانة (العلوية افتراضيًا، أو «المساحة الثانية» menu_beside_account) والمدة.
export function adSpacePrice(settings: PromoSettings, days: AdSpaceDuration, slot: AdSlot = AD_SLOT_TOP): number {
  return adSlotPrice(settings, slot, days);
}

export type AdSpaceOrder = {
  id: string;
  title: string;
  imageUrl: string;
  durationDays: number;
  priceEgp: number;
  status: PromoStatus; // الحالة الفعلية (المفعّل المنتهى = expired)
  paymentMethod: string | null;
  paymentSenderName: string | null;
  paymentContactPhone: string | null;
  adminNote: string | null;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  slot: AdSlot;
  // ↔ إدارة المساحة الإعلانية (migration 20261206002000): تاريخ البدء المطلوب (من التقويم) ورابط الإعلان.
  wantStart: string | null;
  linkUrl: string | null;
  // ↔ رقم واتساب المعلن (اختيارى، أرقام دولية فقط — migration 20261206002200): ضغط الإعلان يفتح محادثة واتساب معه.
  whatsappPhone: string | null;
  // ↔ عبارة زر الإجراء (تواصل معنا / سجّل الآن) — migration 20261217000000.
  ctaLabel: "contact" | "signup" | null;
  // ↔ v63 (migration 20261222010000): ماذا يحدث عند الضغط على الإعلان — واتساب (الافتراضى) أو اتصال هاتفى. الرقم نفسه فى whatsappPhone.
  contactKind: "whatsapp" | "call";
};

type OrderRow = {
  id: string; title: string; image_url: string; duration_days: number; price_egp: number; status: string;
  payment_method: string | null; payment_sender_name: string | null; payment_contact_phone: string | null;
  // A2: المعلن يقرأ payer_note (ملاحظة الرفض) ولا يقرأ admin_note؛ صفوف الأدمن (RPC) تحمل admin_note.
  admin_note?: string | null; payer_note?: string | null; starts_at: string | null; ends_at: string | null; created_at: string;
  slot?: string | null;
  want_start?: string | null; link_url?: string | null; whatsapp_phone?: string | null; cta_label?: string | null; contact_kind?: string | null;
};

function rowToOrder(r: OrderRow): AdSpaceOrder {
  let status: PromoStatus = isPromoStatus(r.status) ? r.status : "pending_payment";
  if (status === "active" && r.ends_at && new Date(r.ends_at).getTime() < Date.now()) status = "expired";
  return {
    id: r.id, title: r.title, imageUrl: r.image_url, durationDays: r.duration_days, priceEgp: Number(r.price_egp), status,
    paymentMethod: r.payment_method, paymentSenderName: r.payment_sender_name, paymentContactPhone: r.payment_contact_phone,
    adminNote: r.payer_note ?? r.admin_note ?? null, startsAt: r.starts_at, endsAt: r.ends_at, createdAt: r.created_at,
    slot: parseAdSlot(r.slot),
    wantStart: r.want_start ?? null, linkUrl: r.link_url ?? null, whatsappPhone: r.whatsapp_phone ?? null,
    ctaLabel: r.cta_label === "signup" || r.cta_label === "contact" ? r.cta_label : null,
    contactKind: r.contact_kind === "call" ? "call" : "whatsapp",
  };
}

export function useMyAdSpaceOrders(userId: string | undefined) {
  return useQuery({
    queryKey: ["adSpaceOrders", "mine", userId],
    queryFn: async (): Promise<AdSpaceOrder[]> => {
      const cols = "id, title, image_url, duration_days, price_egp, status, payment_method, payment_sender_name, payment_contact_phone, payer_note, starts_at, ends_at, created_at";
      const q = (c: string) => supabase.from("ad_space_orders").select(c).eq("payer_id", userId!).order("created_at", { ascending: false });
      let res = (await q(`${cols}, slot, want_start, link_url, whatsapp_phone, cta_label, contact_kind`)) as unknown as { data: unknown[] | null; error: { message: string } | null };
      if (res.error) res = (await q(`${cols}, slot, want_start, link_url, whatsapp_phone, cta_label`)) as unknown as typeof res; // قبل 20261222010000
      if (res.error) res = (await q(`${cols}, slot, want_start, link_url, whatsapp_phone`)) as unknown as typeof res; // قبل 20261217000000
      // قبل تطبيق migration 20261206002200 لا يوجد whatsapp_phone، وقبل 20261206002000 لا توجد want_start/link_url، وقبل 20261206001400 لا يوجد slot: نتدرّج للاستعلام الأقدم.
      if (res.error) res = (await q(`${cols}, slot, want_start, link_url`)) as unknown as typeof res;
      if (res.error) res = (await q(`${cols}, slot`)) as unknown as typeof res;
      if (res.error) res = (await q(cols)) as unknown as typeof res;
      const { data, error } = res;
      if (error) {
        console.warn("my ad space orders unavailable:", error.message);
        return [];
      }
      return ((data ?? []) as unknown as OrderRow[]).map(rowToOrder);
    },
    enabled: !!userId,
    staleTime: 15_000,
  });
}

export function useCreateAdSpaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { imageUrl: string; durationDays: AdSpaceDuration; title?: string; slot?: AdSlot; startDate?: string | null; whatsappPhone?: string; linkUrl?: string; ctaLabel?: "contact" | "signup"; contactKind?: "whatsapp" | "call" }) => {
      // ↔ عبر عميل غير مُنمَّط: p_whatsapp جديد (migration 20261206002200) ولا يُرسَل إلا لو أدخله المعلن فيعمل الحجز مع القاعدة القديمة.
      // رابط خارجى أو عبارة الزر ← الدالة الجديدة (migration 20261217000000)؛ غير ذلك تبقى الدالة القديمة كما هى.
      // ↔ v63: «اتصال هاتفى» ← create_ad_space_order_v3 (migration 20261222010000)؛ غير ذلك كما كان تمامًا.
      const v3 = input.contactKind === "call";
      const v2 = !!input.linkUrl || !!input.ctaLabel;
      const { data, error } = await (supabase as unknown as SupabaseClient).rpc(v3 ? "create_ad_space_order_v3" : v2 ? "create_ad_space_order_v2" : "create_ad_space_order", {
        p_image_url: input.imageUrl,
        p_duration_days: input.durationDays,
        p_title: input.title?.trim() || undefined,
        // العلوية بلا p_slot (الافتراضى فى الدالة) فتعمل مع القاعدة القديمة أيضًا.
        ...(input.slot && input.slot !== AD_SLOT_TOP ? { p_slot: input.slot } : {}),
        // تاريخ البدء من التقويم (YYYY-MM-DD)؛ بدونه = فور موافقة الإدارة.
        ...(input.startDate ? { p_start_date: input.startDate } : {}),
        // رقم واتساب المعلن (أرقام دولية) — اختيارى.
        ...(input.whatsappPhone ? { p_whatsapp: input.whatsappPhone } : {}),
        ...(input.linkUrl ? { p_link_url: input.linkUrl } : {}),
        ...(input.ctaLabel ? { p_cta: input.ctaLabel } : {}),
        ...(v3 ? { p_contact_kind: "call" } : {}),
      });
      if (error) {
        for (const code of ["bad_image", "bad_duration", "bad_slot", "bad_date", "bad_whatsapp", "bad_link", "bad_cta", "bad_contact_kind", "too_many_open_orders"]) {
          if (error.message.includes(code)) throw new Error(code);
        }
        if (/not_authenticated/i.test(error.message)) throw new Error("not_authenticated");
        throw error;
      }
      return data as { id?: string } | null;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["adSpaceOrders"] }),
  });
}

export function useConfirmAdSpacePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; method: string; senderName: string; contactPhone: string }) => {
      const { data, error } = await supabase.rpc("confirm_ad_space_payment", {
        p_id: input.id,
        p_method: input.method,
        p_sender_name: input.senderName.trim(),
        p_contact_phone: input.contactPhone.trim(),
      });
      if (error) {
        for (const code of ["order_closed", "bad_method", "bad_sender_name", "bad_contact_phone"]) {
          if (error.message.includes(code)) throw new Error(code);
        }
        if (/not_owner|not_authenticated/i.test(error.message)) throw new Error("not_owner");
        throw error;
      }
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["adSpaceOrders"] }),
  });
}

export function useCancelAdSpaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("cancel_ad_space_order", { p_id: id });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["adSpaceOrders"] }),
  });
}

// ───────── لوحة الأدمن ─────────
export type AdminAdSpaceOrder = AdSpaceOrder & {
  payerId: string | null;
  payerName: string | null;
  payerPhone: string | null;
  payerEmail: string | null;
  paymentSubmittedAt: string | null;
  paymentRef: string | null;
};

export function useAdminAdSpaceOrders(enabled: boolean) {
  return useQuery({
    queryKey: ["adSpaceOrders", "admin"],
    queryFn: async (): Promise<AdminAdSpaceOrder[]> => {
      const { data, error } = await supabase.rpc("admin_list_ad_space_orders");
      if (error) throw error;
      return (data ?? []).map((r) => ({
        ...rowToOrder(r as unknown as OrderRow),
        payerId: r.payer_id, payerName: r.payer_name, payerPhone: r.payer_phone, payerEmail: r.payer_email,
        paymentSubmittedAt: r.payment_submitted_at, paymentRef: r.payment_ref,
      }));
    },
    enabled,
    staleTime: 10_000,
  });
}

export function useAdminUpdateAdSpaceOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; status: "pending_payment" | "submitted" | "active" | "rejected" | "cancelled"; paymentRef?: string; adminNote?: string }) => {
      const { error } = await supabase.rpc("admin_update_ad_space_order", {
        p_id: input.id, p_status: input.status, p_payment_ref: input.paymentRef, p_admin_note: input.adminNote,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["adSpaceOrders"] });
      qc.invalidateQueries({ queryKey: ["adBanners"] });
    },
  });
}

// ───────── تعديل الإعلان (صورة/عنوان/رابط) ─────────
//   غير المفعّل (بانتظار السداد/قيد المراجعة) يُعدَّل مباشرة؛ المفعّل/المجدول يُرسل طلب تعديل يراجعه الأدمن والبانر الحالى يبقى ظاهرًا (لا فقد لأيام المدة).
const db = supabase as unknown as SupabaseClient;

export type AdSpaceEditStatus = "pending" | "approved" | "rejected";
export type AdSpaceEditRequest = {
  id: string; orderId: string; title: string | null; imageUrl: string | null; linkUrl: string | null; whatsappPhone: string | null;
  status: AdSpaceEditStatus; adminNote: string | null; createdAt: string;
};
type EditRow = { id: string; order_id: string; title: string | null; image_url: string | null; link_url: string | null; whatsapp_phone?: string | null; status: string; admin_note: string | null; created_at: string };
const editFrom = (r: EditRow): AdSpaceEditRequest => ({
  id: r.id, orderId: r.order_id, title: r.title, imageUrl: r.image_url, linkUrl: r.link_url, whatsappPhone: r.whatsapp_phone ?? null,
  status: r.status === "approved" || r.status === "rejected" ? r.status : "pending", adminNote: r.admin_note, createdAt: r.created_at,
});

export function useMyAdSpaceEdits(userId: string | undefined) {
  return useQuery({
    queryKey: ["adSpaceEdits", "mine", userId],
    queryFn: async (): Promise<AdSpaceEditRequest[]> => {
      const q = (cols: string) => db.from("ad_space_edit_requests").select(cols).eq("requester_id", userId!).order("created_at", { ascending: false });
      let res = await q("id, order_id, title, image_url, link_url, whatsapp_phone, status, admin_note, created_at");
      if (res.error) res = await q("id, order_id, title, image_url, link_url, status, admin_note, created_at"); // قبل migration 20261206002200
      const { data, error } = res;
      if (error) { console.warn("ad space edits unavailable:", error.message); return []; }
      return ((data ?? []) as unknown as EditRow[]).map(editFrom);
    },
    enabled: !!userId,
    staleTime: 15_000,
  });
}

export function useRequestAdSpaceEdit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { orderId: string; imageUrl?: string; title?: string; linkUrl?: string; whatsappPhone?: string; ctaLabel?: "contact" | "signup"; contactKind?: "whatsapp" | "call" }): Promise<{ applied: boolean; pending: boolean }> => {
      // whatsappPhone: undefined = بلا تغيير، '' = إزالة الرقم، وإلا أرقام دولية (p_whatsapp يُرسَل فقط عند التغيير فيعمل مع القاعدة القديمة).
      // ↔ v63: تغيير نوع الاتصال (واتساب/اتصال) ← request_ad_space_edit_v3 (migration 20261222010000).
      const { data, error } = await db.rpc(v.contactKind ? "request_ad_space_edit_v3" : v.ctaLabel ? "request_ad_space_edit_v2" : "request_ad_space_edit", {
        p_order_id: v.orderId, p_image_url: v.imageUrl ?? null, p_title: v.title ?? null, p_link_url: v.linkUrl ?? null,
        ...(v.whatsappPhone !== undefined ? { p_whatsapp: v.whatsappPhone } : {}),
        ...(v.ctaLabel ? { p_cta: v.ctaLabel } : {}),
        ...(v.contactKind ? { p_contact_kind: v.contactKind } : {}),
      });
      if (error) {
        for (const code of ["bad_image", "bad_title", "bad_link", "bad_whatsapp", "bad_contact_kind", "no_change", "order_closed", "not_owner"]) {
          if (error.message.includes(code)) throw new Error(code);
        }
        if (/not_authenticated/i.test(error.message)) throw new Error("not_authenticated");
        throw error;
      }
      const j = (data ?? {}) as { applied?: boolean; pending?: boolean };
      return { applied: !!j.applied, pending: !!j.pending };
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["adSpaceOrders"] }); qc.invalidateQueries({ queryKey: ["adSpaceEdits"] }); },
  });
}

export type AdminAdSpaceEdit = {
  id: string; orderId: string; status: AdSpaceEditStatus; createdAt: string; adminNote: string | null;
  newTitle: string | null; newImageUrl: string | null; newLinkUrl: string | null; newWhatsapp: string | null; curWhatsapp: string | null;
  slot: AdSlot; orderStatus: string; startsAt: string | null; endsAt: string | null;
  curTitle: string; curImageUrl: string; curLinkUrl: string | null; payerName: string | null; payerPhone: string | null;
};
type AdminEditRow = {
  id: string; order_id: string; status: string; created_at: string; admin_note: string | null;
  new_title: string | null; new_image_url: string | null; new_link_url: string | null; slot: string | null; order_status: string;
  starts_at: string | null; ends_at: string | null; cur_title: string | null; cur_image_url: string | null; cur_link_url: string | null; new_whatsapp?: string | null; cur_whatsapp?: string | null;
  payer_name: string | null; payer_phone: string | null;
};

export function useAdminAdSpaceEdits(enabled: boolean) {
  return useQuery({
    queryKey: ["adSpaceEdits", "admin"],
    queryFn: async (): Promise<AdminAdSpaceEdit[]> => {
      const { data, error } = await db.rpc("admin_list_ad_space_edits");
      if (error) throw error;
      return ((data ?? []) as AdminEditRow[]).map((r) => ({
        id: r.id, orderId: r.order_id, status: r.status === "approved" || r.status === "rejected" ? r.status : "pending", createdAt: r.created_at, adminNote: r.admin_note,
        newTitle: r.new_title, newImageUrl: r.new_image_url, newLinkUrl: r.new_link_url, newWhatsapp: r.new_whatsapp ?? null, curWhatsapp: r.cur_whatsapp ?? null, slot: parseAdSlot(r.slot), orderStatus: r.order_status,
        startsAt: r.starts_at, endsAt: r.ends_at, curTitle: r.cur_title ?? "", curImageUrl: r.cur_image_url ?? "", curLinkUrl: r.cur_link_url,
        payerName: r.payer_name, payerPhone: r.payer_phone,
      }));
    },
    enabled,
    staleTime: 10_000,
  });
}

export function useAdminReviewAdSpaceEdit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; approve: boolean; note?: string }) => {
      const { error } = await db.rpc("admin_review_ad_space_edit", { p_id: v.id, p_approve: v.approve, p_note: v.note?.trim() || null });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["adSpaceEdits"] });
      qc.invalidateQueries({ queryKey: ["adSpaceOrders"] });
      qc.invalidateQueries({ queryKey: ["adBanners"] });
    },
  });
}

// ↔ الأدمن يعدّل رقم واتساب إعلان (على الطلب والبانر معًا) — migration 20261206002200 (admin_set_ad_space_whatsapp). '' = إزالة الرقم.
export function useAdminSetAdSpaceWhatsapp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; phone: string }) => {
      const { error } = await db.rpc("admin_set_ad_space_whatsapp", { p_id: v.id, p_phone: v.phone });
      if (error) {
        if (error.message.includes("bad_whatsapp")) throw new Error("bad_whatsapp");
        throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["adSpaceOrders"] });
      qc.invalidateQueries({ queryKey: ["adBanners"] });
    },
  });
}

// ↔ الأدمن: عبارة زر الإجراء لكل طلب/طلب تعديل (migration 20261217000000 — admin_list_ad_space_ctas). قبل تطبيقه = {} بلا خطأ.
export function useAdminAdSpaceCtas(enabled: boolean) {
  return useQuery({
    queryKey: ["adSpaceOrders", "admin-ctas"],
    enabled,
    staleTime: 15_000,
    queryFn: async (): Promise<{ orders: Record<string, string>; edits: Record<string, string>; orderKinds: Record<string, string>; editKinds: Record<string, string> }> => {
      const { data, error } = await db.rpc("admin_list_ad_space_ctas");
      if (error || !data) return { orders: {}, edits: {}, orderKinds: {}, editKinds: {} };
      const d = data as { orders?: Record<string, string>; edits?: Record<string, string>; order_kinds?: Record<string, string>; edit_kinds?: Record<string, string> };
      return { orders: d.orders ?? {}, edits: d.edits ?? {}, orderKinds: d.order_kinds ?? {}, editKinds: d.edit_kinds ?? {} };
    },
  });
}
