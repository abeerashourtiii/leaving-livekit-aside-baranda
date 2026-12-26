import { useQuery } from "@tanstack/react-query";
import { supabase } from "../supabase";

// ↔ public.feature_flags (20260801000000_admin_backend.sql) — the admin
// "الميزات العامة للمنصة" page (components/admin/AdminFeatures.tsx)
// already reads/writes this table, but nothing on the app side ever
// read it back: toggling a flag off in the admin panel had zero effect
// on what users could actually reach. This hook is what wires it up.
export type FeatureKey =
  | "reels" | "live" | "stories" | "ads" | "wa" | "comments" | "saved" | "ai" | "sponsored_ads_enabled";

export function useFeatureFlags() {
  return useQuery({
    queryKey: ["featureFlags"],
    queryFn: async (): Promise<Record<string, boolean>> => {
      const { data, error } = await supabase.from("feature_flags").select("key, enabled");
      if (error) throw error;
      const map: Record<string, boolean> = {};
      for (const row of data ?? []) map[row.key as string] = row.enabled as boolean;
      return map;
    },
    // ↔ التاب (مثل القائمة) بيفضل mounted طول الجلسة، فمن غير إعادة جلب كان تغيير الأدمن للـ flag مش بيوصل لباقى المستخدمين
    //   إلا بعد إعادة تشغيل التطبيق. الأعلام نادرًا ما تتغيّر، فبدل الجلب كل 60 ثانية: كل 3 دقايق (وتتوقف فى الخلفية — شوف
    //   lib/queryClient.ts) + تجديد فورى لو بقت أقدم من دقيقة عند الرجوع للتطبيق.
    staleTime: 60_000,
    refetchInterval: 180_000,
    refetchOnWindowFocus: true,
  });
}

// ↔ القيمة الافتراضية *لحد ما* الـ flag يتحمّل فعليًا من قاعدة البيانات
// (أو لو الطلب فشل / الصف مش موجود). الميزات القديمة افتراضيها "مفعّلة"
// عشان بطء الشبكة ما يخبّيش ميزة شغّالة. البث المباشر ("live") استثناء
// مقصود: مخفي افتراضيًا (fail-closed) — لو الطلب لسه بيتحمّل أو فشل،
// الأزرار ما تظهرش أصلًا بدل ما تظهر وتختفي (وميض)، ولا يحصل إن مستخدم
// يدخل شاشة اللايف بالغلط لأن الأدمن كان معطّلها. تتفعّل فقط لما الأدمن
// يشغّل مفتاح "البث المباشر" من لوحة التحكم (ويتحوّل الصف لـ enabled=true).
const FLAG_DEFAULTS: Partial<Record<FeatureKey, boolean>> = {
  live: false,
  sponsored_ads_enabled: false, // ↔ fail-closed: لا يظهر «إعلان ممول» إلا بتفعيل صريح من الأدمن
};

// ↔ convenience for gating one feature. Falls back to FLAG_DEFAULTS
// (above) while the flags are still loading, if the fetch fails, or if
// the row doesn't exist — enabled for every feature except "live", which
// is fail-closed. Once the row loads, the admin panel's explicit value
// is respected everywhere this hook is used.
export function useFeatureFlag(key: FeatureKey): boolean {
  const { data } = useFeatureFlags();
  return data?.[key] ?? FLAG_DEFAULTS[key] ?? true;
}
