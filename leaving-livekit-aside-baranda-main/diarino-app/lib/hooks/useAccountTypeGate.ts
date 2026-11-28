import { useEffect, useRef } from "react";
import { router, usePathname, type Href } from "expo-router";
import { useCurrentUser } from "./useCurrentUser";
import { useProfile } from "./useProfile";

// ↔ بوابة «نوع الحساب» لأى حساب مسجَّل (جوجل أو بريد، مش ضيف): لو نوع الحساب لسه ما اتحددش بنفتح شاشة بيانات الحساب فى وضع الإكمال
// (?onboarding=1) — مفيش طريق للتطبيق إلا بعد اختيار النوع والضغط على «استمر». الموافقة على الشروط والسياسات صارت ضمنية بالاستمرار
// (PolicyNotice) ولم تعد جزءًا من البوابة: تغيّر إصدار السياسات (POLICIES_VERSION) لا يحجب التطبيق ولا يفتح أى نافذة موافقة. شغّالة من app/(tabs)/_layout.tsx فتغطى أندرويد/آيفون/الويب/APK (ورجوع OAuth على الويب).
// لو migration العمود مش متطبّقة (accountTypeSupported=false) بنسيب المستخدم يدخل بدل ما نحبسه.
export function useAccountTypeGate(): void {
  const { user } = useCurrentUser();
  const { profile } = useProfile();
  const pathname = usePathname();
  const openedRef = useRef(false);

  // ↔ أى مستخدم مسجَّل (جوجل أو بريد/كلمة مرور) غير الضيف.
  const isRegisteredUser = !!user && !user.is_anonymous;
  // ↔ الشاشة الإجبارية: تسجيل نوع الحساب فقط (بدون أى فحص لإصدار السياسات).
  const needsAccountType = isRegisteredUser && !!profile && profile.accountTypeSupported && !profile.accountType;

  useEffect(() => {
    if (!needsAccountType) {
      openedRef.current = false;
      return;
    }
    if (openedRef.current || pathname === "/edit-profile") return;
    openedRef.current = true;
    router.push("/edit-profile?onboarding=1" as Href);
  }, [needsAccountType, pathname]);
}
