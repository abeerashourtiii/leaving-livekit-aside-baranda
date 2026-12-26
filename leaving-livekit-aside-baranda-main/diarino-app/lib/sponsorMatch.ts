import type { Property } from "./types";

// ↔ مطابقة الإعلان الممول لفلتر المحافظة/المنطقة ولنص البحث:
//   • الإعلان المميز فى صفحة البحث والافتتاحي/المميز فى الريلز يظهران عند الفلترة فقط لو عقارهما داخل المحافظات/المناطق
//     المحددة (فلتر فاضى = كل المحافظات)، وخارجها لا يظهران فى النتائج.
type Loc = { province?: string | null; location?: string | null; subArea?: string | null };

export function matchesLocationFilter(p: Loc, provinces: string[], regions: string[]): boolean {
  if (provinces.length > 0 && !(p.province && provinces.includes(p.province))) return false;
  if (regions.length > 0 && !(p.location && regions.includes(p.location))) return false;
  return true;
}

// نفس منطق بحث الخادم تقريبًا: النص موجود فى العنوان أو المنطقة أو النوع أو الوصف أو المحافظة.
export function matchesSearchQuery(p: Pick<Property, "title" | "location" | "type" | "province"> & { subArea?: string | null; description?: string | null }, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [p.title, p.location, p.subArea, p.type, p.province, p.description].some((v) => !!v && String(v).toLowerCase().includes(q));
}

// ↔ v77: باقى فلاتر البحث — حتى لا يتصدر إعلان مميز نتائج لا تطابقه (بيع فى بحث إيجار مثلًا).
export function matchesSearchFilters(
  p: Pick<Property, "purpose" | "type" | "price" | "area" | "rooms">,
  f: { purpose: string; type: string; priceMin: number; priceMax: number; areaMin: number; areaMax: number; minRooms: number },
): boolean {
  if (f.purpose !== "all" && p.purpose !== f.purpose) return false;
  if (f.type !== "all" && p.type !== f.type) return false;
  if (f.priceMin > 0 && !(p.price >= f.priceMin)) return false;
  if (Number.isFinite(f.priceMax) && !(p.price <= f.priceMax)) return false;
  if (f.areaMin > 0 && !((p.area ?? 0) >= f.areaMin)) return false;
  if (Number.isFinite(f.areaMax) && !((p.area ?? 0) <= f.areaMax)) return false;
  if (f.minRooms > 0 && !((p.rooms ?? 0) >= f.minRooms)) return false;
  return true;
}
