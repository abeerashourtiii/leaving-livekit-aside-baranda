import AsyncStorage from "@react-native-async-storage/async-storage";
import type { CompanyTierKey } from "./companies";

// ↔ v76: الباقة التى ضغط عليها المستخدم قبل أن يصبح له نشاط معتمد — تُحفظ على الجهاز (30 يومًا) ليُكمل الاشتراك بعد الاعتماد.
//   لا تُنشئ طلبًا ولا تحصّل أى مبلغ؛ الخادم لا يقبل الطلب إلا لشركة معتمدة.
const KEY = "shahir:pending-company-plan";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

export async function savePendingPlan(plan: CompanyTierKey, userId: string | null): Promise<void> {
  try { await AsyncStorage.setItem(KEY, JSON.stringify({ plan, userId, savedAt: Date.now() })); } catch { /* بلا حفظ: يختار الباقة من جديد */ }
}

export async function readPendingPlan(userId: string): Promise<CompanyTierKey | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null") as { plan?: unknown; userId?: unknown; savedAt?: unknown } | null;
    if (!v || typeof v.savedAt !== "number" || Date.now() - v.savedAt > TTL_MS) return null;
    if (v.userId && v.userId !== userId) return null;
    return v.plan === "pro" || v.plan === "super" || v.plan === "elite" ? v.plan : null;
  } catch { return null; }
}

export async function clearPendingPlan(): Promise<void> {
  try { await AsyncStorage.removeItem(KEY); } catch { /* تجاهل */ }
}
