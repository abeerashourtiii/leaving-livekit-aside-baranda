import { Platform } from "react-native";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase";

// ↔ تتبّع خفيف لتغذية لوحة التحليلات (المرحلة الثانية — supabase/migrations/20261129000000_admin_analytics_phase2.sql):
//   نشاط يومى (فتح التطبيق)، مدة مشاهدة الريل، نقرات الاتصال، زيارات الشركات ونقرات هواتفها، المشاركة، والبحث المحدَّد بمكان.
//   كلها fire-and-forget وصامتة (أى فشل أو غياب الجدول/الجلسة لا يظهر للمستخدم ولا يعطّل شيئًا)، ومخفَّضة بقائمة محلية للجلسة، والخادم نفسه
//   يخزّن صفًا واحدًا لكل مستخدم/هدف/يوم. لا يُرسل أى نص حر ولا بيانات شخصية. أندرويد/آيفون/ويب.
const db = supabase as unknown as SupabaseClient;
const sent = new Set<string>();

function fire(fn: string, args: Record<string, unknown>, onError?: () => void) {
  try {
    void Promise.resolve(db.rpc(fn, args)).then(({ error }) => { if (error) onError?.(); }).catch(() => onError?.());
  } catch { onError?.(); }
}

let lastTouch = 0;
export async function touchDailyActive(): Promise<void> {
  const now = Date.now();
  if (now - lastTouch < 3 * 60 * 60 * 1000) return; // مرة كل 3 ساعات كحد أقصى؛ الخادم يسجّل يومًا واحدًا لكل مستخدم
  lastTouch = now;
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) { lastTouch = 0; return; }
  } catch { lastTouch = 0; return; }
  fire("touch_daily_active", { p_platform: Platform.OS }, () => { lastTouch = 0; });
}

// مدة مشاهدة ريل عند مغادرته: ثوانى المشاهدة الفعلية (نشط وغير موقوف) + مدة الفيديو. نتجاهل المرور السريع (< 2 ث).
export function logReelWatch(propertyId: string, watchedSeconds: number, durationSeconds: number): void {
  if (!propertyId || !Number.isFinite(watchedSeconds) || watchedSeconds < 2) return;
  fire("log_reel_watch", {
    p_property_id: propertyId,
    p_seconds: Math.round(Math.min(watchedSeconds, 1800)),
    p_duration: Math.round(Number.isFinite(durationSeconds) ? Math.min(Math.max(durationSeconds, 0), 7200) : 0),
  });
}

export function logContactClick(targetType: "property" | "company", targetId: string, action: "call" | "whatsapp"): void {
  if (!targetId) return;
  const key = `c:${targetType}:${targetId}:${action}`;
  if (sent.has(key)) return;
  sent.add(key);
  fire("log_contact_click", { p_target_type: targetType, p_target_id: targetId, p_action: action }, () => sent.delete(key));
}

export function logCompanyView(companyId: string): void {
  if (!companyId) return;
  const key = `v:${companyId}`;
  if (sent.has(key)) return;
  sent.add(key);
  fire("log_company_view", { p_company_id: companyId }, () => sent.delete(key));
}

export function logShare(propertyId: string, platform: string = "native"): void {
  if (!propertyId) return;
  const key = `s:${propertyId}:${platform}`;
  if (sent.has(key)) return;
  sent.add(key);
  fire("log_share", { p_property_id: propertyId, p_platform: platform }, () => sent.delete(key));
}

// بحث محدَّد بمكان: نسجّل المحافظات/المناطق المختارة فقط (حتى 6 تركيبات) مع النوع والغرض — لا نص حر.
export function logSearchFilters(f: { provinces: string[]; regions: string[]; type: string; purpose: string }): void {
  const provinces = f.provinces.length ? f.provinces.slice(0, 3) : [""];
  const regions = f.regions.length ? f.regions.slice(0, 3) : [""];
  if (!f.provinces.length && !f.regions.length) return;
  for (const province of provinces) {
    for (const region of regions) {
      const key = `q:${province}|${region}|${f.type}|${f.purpose}`;
      if (sent.has(key)) continue;
      sent.add(key);
      fire("log_search_event", { p_province: province, p_region: region, p_type: f.type === "all" ? "" : f.type, p_purpose: f.purpose }, () => sent.delete(key));
    }
  }
}
