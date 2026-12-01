import AsyncStorage from "@react-native-async-storage/async-storage";
import { normalizeReturnPath, parseStoredReturn } from "./returnPath";

// ↔ «العودة التلقائية بعد تسجيل الدخول» (Redirect Back) — يعمل على أندرويد/آيفون/APK/الويب بنفس الكود:
//   قبل تحويل الزائر/غير المسجَّل لشاشة الدخول نحفظ الوجهة المقصودة (أضف شركتك / انشر عقارك / اطلب عقارك) هنا،
//   وبعد نجاح الدخول (بريد أو جوجل، ويشمل إكمال بيانات الحساب الإجبارية) يفتحها usePostLoginRedirect (من app/(tabs)/_layout.tsx) تلقائيًا.
//   التخزين AsyncStorage (localStorage على الويب) فيصمد أمام إعادة تحميل الصفحة فى دوران OAuth وأمام قتل التطبيق أثناء فتح البريد.
const KEY = "shahir:post-login-redirect";

export async function setPostLoginRedirect(path: string): Promise<void> {
  const p = normalizeReturnPath(path);
  if (!p) return;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({ path: p, savedAt: Date.now() }));
  } catch { /* التخزين غير متاح: لا عودة تلقائية، والدخول نفسه يعمل */ }
}

export async function clearPostLoginRedirect(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch { /* تجاهل */ }
}

// يقرأ الوجهة ويمسحها (مرة واحدة فقط) — null لو لا شىء أو انتهت صلاحيتها.
export async function consumePostLoginRedirect(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(KEY).catch(() => {});
    return parseStoredReturn(raw, Date.now());
  } catch {
    return null;
  }
}
