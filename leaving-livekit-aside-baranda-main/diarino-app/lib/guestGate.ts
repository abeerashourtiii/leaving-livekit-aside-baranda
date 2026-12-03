// lib/guestGate.ts
//
// ↔ الضيف ("المتابعة كضيف" = جلسة Supabase مجهولة is_anonymous) يتصفح فقط:
// ممنوع ينشر عقار (انشر عقارك) أو يطلب عقار (اطلب عقارك). أى محاولة بتودّيه
// لصفحة التسجيل (جوجل / إنشاء حساب بالبريد / تسجيل الدخول) مع رسالة واضحة
// بتظهر فى الصفحة نفسها (app/index.tsx ← param `notice`) — بدل Alert.alert اللى
// مبيشتغلش على الويب.
//
// الحماية على 3 مستويات:
//   1) نقطة الدخول: كروت القائمة (app/(tabs)/menu.tsx) — بتعرض نافذة تأكيد (promptGuestLogin)، وزر «أضف شركتك» بيحوّل فورًا لصفحة الدخول.
//   2) الشاشات نفسها: app/publish/_layout.tsx بيغطّى create-listing و
//      create-request من أى مدخل (مسودات، تعديل إعلان، رابط مباشر).
//   3) الخادم: migration 20261007000000_block_guest_publish.sql (RLS) —
//      الجزء اللى عميل معدّل مايقدرش يلفّ عليه.
import { router } from "expo-router";
import { signOut } from "./hooks/useAuth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { showGuestLoginPrompt, type GuestPromptKind } from "../components/shared/GuestLoginPrompt";
import { clearPostLoginRedirect, setPostLoginRedirect } from "./postLoginRedirect";
import { returnPathForGuestKind } from "./returnPath";

export const GUEST_PUBLISH_NOTICE = "guest_publish";

// ↔ نقطة الدخول لمنع الضيف من الشاشات المحمية: بتعرض نافذة «تسجيل الدخول / ليس الآن». جلسة الضيف والتصفّح
// مبيتأثروش (مفيش signOut ولا مسح كاش) — الخروج لصفحة التسجيل بيحصل فقط لو وافق الضيف.
// ↔ عند الموافقة نحفظ الوجهة المقصودة (انشر عقارك / اطلب عقارك / أضف شركتك حسب kind، أو returnTo صريح) ليُفتح بعد الدخول تلقائيًا.
export function promptGuestLogin(kind: GuestPromptKind = "generic", returnTo?: string | null): void {
  const target = returnTo ?? returnPathForGuestKind(kind);
  showGuestLoginPrompt(kind, () => {
    void redirectGuestToLogin(null, target);
  });
}

let redirecting = false;

// مفتاح «المتابعة كضيف» فى app/index.tsx — لو فضل "1" كانت شاشة الدخول هتدخّل الضيف تانى فورًا وتتخطّى التسجيل.
const SKIP_AUTH_KEY = "diarino:skip_auth";

// بنقفل جلسة الضيف الأول: شاشة الدخول (app/index.tsx) بتحوّل أى جلسة موجودة
// (حتى المجهولة) مباشرة للتبويبات، فمن غير signOut الضيف ماكانش هيشوف صفحة
// التسجيل أصلًا. (نفس اللى بيعمله زر "تسجيل الدخول" فى الإعدادات للضيف.)
// ↔ returnTo: الوجهة اللى يرجعلها المستخدم بعد نجاح الدخول (lib/postLoginRedirect.ts). undefined/null = بلا عودة (ويُمسح أى هدف قديم).
export async function redirectGuestToLogin(notice: string | null = GUEST_PUBLISH_NOTICE, returnTo?: string | null): Promise<void> {
  if (redirecting) return;
  redirecting = true;
  try {
    if (returnTo) await setPostLoginRedirect(returnTo);
    else await clearPostLoginRedirect();
    await AsyncStorage.removeItem(SKIP_AUTH_KEY).catch(() => {});
    // ↔ لو فشل signOut (شبكة/إلغاء تسجيل الإشعارات) نكمل للدخول بدل ترك الضيف معلّقًا.
    try { await signOut(); } catch (e) { console.warn("[guestGate] signOut failed, continuing to login:", e); }
    // ↔ المسار الصريح "/login" (app/login.tsx) — لا "/" الذى يلتبس مع الرئيسية (app/(tabs)/index.tsx) فتظهر شاشة سوداء بلا جلسة.
    if (notice) router.replace({ pathname: "/login", params: { notice } });
    else router.replace("/login");
  } finally {
    // تأخير بسيط عشان ضغطتين متتاليتين ما يعملوش signOut مرتين.
    setTimeout(() => { redirecting = false; }, 800);
  }
}
