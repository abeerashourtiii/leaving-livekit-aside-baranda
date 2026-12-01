import { useEffect, useRef } from "react";
import { router, type Href } from "expo-router";
import { useCurrentUser } from "./useCurrentUser";
import { useProfile } from "./useProfile";
import { consumePostLoginRedirect } from "../postLoginRedirect";

// ↔ ينفّذ «العودة بعد تسجيل الدخول»: بمجرد أن يصير المستخدم حسابًا حقيقيًا (غير زائر) وأكمل نوع الحساب (لا شاشة إكمال إجبارية معلّقة)
//   نقرأ الوجهة المحفوظة (lib/postLoginRedirect.ts) ونفتحها مرة واحدة: company-form / publish/create-listing / publish/create-request.
//   يُركَّب فى app/(tabs)/_layout.tsx (نفس مكان useAccountTypeGate) فيغطى الدخول بالبريد وجوجل على كل المنصات، ورجوع OAuth على الويب.
//   الزائر لا يستهلك الوجهة (تبقى لحين دخوله الفعلى أو انتهاء صلاحيتها).
export function usePostLoginRedirect(): void {
  const { user } = useCurrentUser();
  const { profile } = useProfile();
  const doneRef = useRef(false);
  const registered = !!user && !user.is_anonymous;
  // ↔ جاهز: الملف الشخصى محمَّل، ونوع الحساب مسجَّل (أو الميزة غير مفعّلة فى القاعدة) — فلا نفتح الوجهة فوق شاشة الإكمال الإجبارية.
  const ready = registered && !!profile && (!profile.accountTypeSupported || !!profile.accountType);

  useEffect(() => {
    if (!registered) doneRef.current = false;
  }, [registered]);

  useEffect(() => {
    if (!ready || doneRef.current) return;
    doneRef.current = true;
    let cancelled = false;
    void consumePostLoginRedirect().then((path) => {
      if (cancelled || !path) return;
      // تأخير بسيط ليستقر التنقل إلى التبويبات أولًا ثم تُفتح الوجهة فوقها (يعمل مع نمط modal للشاشات الثلاث).
      setTimeout(() => {
        try { router.push(path as Href); } catch (err) { console.warn("[postLoginRedirect] navigation failed:", path, err); }
      }, 80);
    });
    return () => { cancelled = true; };
  }, [ready]);
}
