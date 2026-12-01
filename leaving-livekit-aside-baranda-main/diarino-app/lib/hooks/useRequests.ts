import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../supabase";
import { PropertyRequest } from "../../data/mock-requests";

// ↔ replaces data/mock-requests.ts + the myRequests half of useMyContent.ts.

type RequestRow = {
  id: string; requester_id: string; purpose: "sale" | "rent"; type: string; province: string; location: string; sub_area?: string | null;
  price_max: number | null; area: string | null; rooms: string | null; baths: string | null;
  description: string; requester_name: string; offers_count: number; created_at: string; comment_count?: number | null;
};

function rowToRequest(row: RequestRow): PropertyRequest {
  return {
    id: row.id,
    purpose: row.purpose,
    type: row.type,
    province: row.province,
    location: row.location,
    subArea: row.sub_area?.trim() || undefined,
    priceMax: row.price_max ?? 0,
    area: row.area ?? "",
    rooms: row.rooms ?? "",
    baths: row.baths ?? "",
    description: row.description,
    requesterName: row.requester_name,
    requesterId: row.requester_id,
    offers: row.offers_count,
    createdAt: new Date(row.created_at).getTime(),
    comments: row.comment_count ?? undefined,
  };
}

// ↔ أعمدة الطلب. comment_count أضافته migration 20261105000000؛ لو لسه ما اتطبّقتش نرجع للأعمدة الأساسية (فلا تتعطّل صفحة الطلبات).
const REQ_COLS = "id, requester_id, purpose, type, province, location, price_max, area, rooms, baths, description, requester_name, offers_count, created_at";
const REQ_COLS_FULL = REQ_COLS + ", comment_count, sub_area";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function withCommentCount<R extends { data: any; error: any }>(run: (cols: string) => PromiseLike<R>): Promise<R> {
  const r = await run(REQ_COLS_FULL);
  return r.error ? run(REQ_COLS) : r;
}

async function fetchRequests(): Promise<PropertyRequest[]> {
  // ↔ AUDIT FIX: same unbounded-query cap as useProperties.ts — see that
  // file's comment for why a cap (not full pagination) is the safe fix here.
  const { data, error } = await withCommentCount((cols) => supabase.from("requests")
    .select(cols)
    .order("created_at", { ascending: false })
    .limit(300));
  if (error) throw error;
  return (data as unknown as RequestRow[]).map(rowToRequest);
}

export function useRequests() {
  return useQuery({ queryKey: ["requests"], queryFn: fetchRequests, staleTime: 15_000 });
}

// ↔ طلب واحد بالتفصيل (لعرضه كاملًا داخل محادثة عرض على طلب — app/chat/[id].tsx). لو الطلب اتحذف/مش متاح بيرجّع null.
export function useRequestById(id: string | null | undefined) {
  return useQuery({
    queryKey: ["requests", "byId", id],
    enabled: !!id,
    staleTime: 30_000,
    queryFn: async (): Promise<PropertyRequest | null> => {
      const { data, error } = await withCommentCount((cols) => supabase.from("requests")
        .select(cols)
        .eq("id", id as string)
        .maybeSingle());
      if (error || !data) return null;
      return rowToRequest(data as unknown as RequestRow);
    },
  });
}

export function useMyRequests(requesterId: string | undefined) {
  const { data } = useRequests();
  return (data ?? []).filter((r) => r.requesterId === requesterId);
}

// ---------------------------------------------------------------------
// Real pagination for the requests tab — same plan/agreement as
// useProperties.ts's usePaginatedProperties: offset-based, page size 20,
// filtering moved server-side. useRequests() above is untouched.
// ---------------------------------------------------------------------
const REQUESTS_PAGE_SIZE = 20;

export type RequestPageFilters = { province?: string; location?: string; type?: string; purpose?: "all" | "sale" | "rent" };

async function fetchRequestsPage(filters: RequestPageFilters, pageParam: number): Promise<PropertyRequest[]> {
  const from = pageParam * REQUESTS_PAGE_SIZE;
  const { data, error } = await withCommentCount((cols) => {
    let q = supabase.from("requests").select(cols).order("created_at", { ascending: false });
    if (filters.province) q = q.eq("province", filters.province);
    // ↔ نص «الحى» يُطابق الحى أو «المنطقة» (sub_area) — فلتر الطلبات النصى يشمل الاثنين.
    if (filters.location) { const like = `%${filters.location.replace(/[%_,.()]/g, "")}%`; q = q.or(`location.ilike.${like},sub_area.ilike.${like}`); }
    if (filters.type && filters.type !== "all") q = q.eq("type", filters.type);
    if (filters.purpose && filters.purpose !== "all") q = q.eq("purpose", filters.purpose);
    return q.range(from, from + REQUESTS_PAGE_SIZE - 1);
  });
  if (error) throw error;
  return (data as unknown as RequestRow[]).map(rowToRequest);
}

export function usePaginatedRequests(filters: RequestPageFilters) {
  return useInfiniteQuery({
    queryKey: ["requests", "paginated", filters],
    queryFn: ({ pageParam }) => fetchRequestsPage(filters, pageParam as number),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => (lastPage.length < REQUESTS_PAGE_SIZE ? undefined : allPages.length),
    staleTime: 15_000,
  });
}

export type CreateRequestInput = Omit<PropertyRequest, "id" | "createdAt" | "offers" | "requesterId"> & {
  requesterId: string;
};

export function useCreateRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateRequestInput) => {
      const { error } = await supabase.from("requests").insert({
        requester_id: input.requesterId,
        purpose: input.purpose, type: input.type, province: input.province, location: input.location,
        ...(input.subArea?.trim() ? { sub_area: input.subArea.trim() } : {}),
        price_max: input.priceMax || null, area: input.area || null, rooms: input.rooms || null, baths: input.baths || null,
        description: input.description, requester_name: input.requesterName,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["requests"] }),
  });
}

// ↔ تعديل الطلب (صاحبه فقط، خلال 24 ساعة من عرضه — سياسة RLS + trigger فى 20261105000000). .select("id"): لو انتهت المدة = 0 صفوف.
export type UpdateRequestInput = Omit<PropertyRequest, "id" | "createdAt" | "offers" | "requesterId" | "comments">; // subArea: undefined = لا تغيير، "" = مسح

export function useUpdateRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: UpdateRequestInput }) => {
      const { data, error } = await supabase.from("requests").update({
        purpose: input.purpose, type: input.type, province: input.province, location: input.location,
        ...(input.subArea !== undefined ? { sub_area: input.subArea.trim() || null } : {}),
        price_max: input.priceMax || null, area: input.area || null, rooms: input.rooms || null, baths: input.baths || null,
        description: input.description, requester_name: input.requesterName,
      }).eq("id", id).select("id");
      if (error) {
        if (/edit_window_closed/i.test(error.message)) throw new Error("edit_window_closed");
        throw error;
      }
      if (!data || data.length === 0) throw new Error("edit_window_closed");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["requests"] }),
  });
}

export function useDeleteRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // ↔ .select("id"): لو RLS منعت الحذف (انتهت الـ 24 ساعة من عرض الطلب = 0 صفوف) ما نعتبرهوش نجح بالغلط.
      const { data, error } = await supabase.from("requests").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data || data.length === 0) throw new Error("delete_not_applied");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["requests"] }),
  });
}

// ↔ (حُذف useIncrementRequestOffers ودالة increment_request_offers: عدّاد العروض يُحسب من جدول request_offers، والدالة كانت بلا أى تحقق.)
