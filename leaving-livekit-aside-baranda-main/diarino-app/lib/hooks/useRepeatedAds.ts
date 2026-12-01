import { useMemo } from "react";
import { useActiveSponsoredReels } from "./useSponsoredReels";
import { usePropertiesByIds } from "./useProperties";
import { matchesLocationFilter, matchesSearchQuery } from "../sponsorMatch";
import type { Property } from "../types";

// ↔ «الإعلان المكرر» (باقتا سوبر/إيليت): صفوف sponsored_reels بنوع pkg_repeated. يظهر **فى صفحة البحث فقط** مرة كل 15 كارت (lib/adPackages.ts insertRepeatedAds)
//   ولا يُستعمل فى الريلز أبدًا. نفس استهداف الشريط المميز: يتبع محافظة/منطقة/نص البحث، ويستبعد الإعلان المُغلق/غير النشط. الانتهاء بتاريخ end_date + إعادة التقييم من الخادم.
export type RepeatedFilters = { provinces?: string[]; regions?: string[]; query?: string };

export function useRepeatedAds(filters: RepeatedFilters = {}, enabled = true): Property[] {
  const { data: sponsored } = useActiveSponsoredReels();
  const today = new Date().toISOString().slice(0, 10);
  const rows = useMemo(
    () => (enabled ? (sponsored ?? []).filter((s) => s.placement === "pkg_repeated" && (!s.endDate || s.endDate >= today)) : []),
    [sponsored, today, enabled]
  );
  const ids = useMemo(() => [...new Set(rows.map((s) => s.propertyId))], [rows]);
  const { data: properties } = usePropertiesByIds(ids);
  const { provinces, regions, query } = filters;
  return useMemo(() => {
    const byId = new Map((properties ?? []).map((p) => [p.id, p]));
    const out: Property[] = [];
    const seen = new Set<string>();
    for (const s of rows) {
      if (seen.has(s.propertyId)) continue;
      const p = byId.get(s.propertyId);
      if (!p || p.closedType || p.isActive === false) continue;
      if ((provinces?.length || regions?.length) && !matchesLocationFilter(p, provinces ?? [], regions ?? [])) continue;
      if (query && !matchesSearchQuery(p, query)) continue;
      seen.add(p.id);
      out.push(p);
    }
    return out;
  }, [rows, properties, provinces, regions, query]);
}
