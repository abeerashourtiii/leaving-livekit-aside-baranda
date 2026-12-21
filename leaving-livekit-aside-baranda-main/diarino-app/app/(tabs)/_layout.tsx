import { useEffect } from "react";
import { Tabs, router } from "expo-router";
import { View } from "react-native";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { FloatingTabBar } from "./_floating-tab-bar";
import { CompareBar } from "../../components/shared/CompareBar";
import { useAccountTypeGate } from "../../lib/hooks/useAccountTypeGate";
import { usePostLoginRedirect } from "../../lib/hooks/usePostLoginRedirect";
import { useMenuPrewarm } from "../../lib/hooks/useMenuPrewarm";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useOffersRealtimeSync } from "../../lib/hooks/useOffersHub";
import { usePhoneConflictNotice } from "../../lib/hooks/usePhoneConflictNotice";

// Bottom nav is now a fully custom floating bar (see ./_floating-tab-bar)
// instead of the default full-width <Tabs> bar — a dark pill holding
// قائمة/طلبات/إدارة الحساب plus a separate raised circular زر «الرئيسية» (أيقونة بيت؛ = صفحة البحث سابقًا)، both
// floating above the screen content instead of docking to the bottom.
//
// ↔ شاشة «الرئيسية» (index = خلاصة الريلز) لم يعد لها زر فى الشريط ولا تُفتح من أى مكان (الهبوط الافتراضى صار «الرئيسية» = صفحة البحث)،
//   وتبقى موجودة بكودها كما هى؛ أما عارض الريل الكامل (app/property/[id]/reel.tsx) فيُفتح من البحث وغيره بلا أى تغيير.
//   «account» تبويب فعلى بزر فى الشريط (href: null يُبقيه خارج أى شريط افتراضى، وزرّه فى الشريط المخصّص).
export default function TabsLayout() {
  const { t } = useLanguage();
  // ↔ جوجل بدون نوع حساب → شاشة إكمال البيانات الإجبارية (app/edit-profile.tsx?onboarding=1).
  useAccountTypeGate();
  // ↔ العودة التلقائية بعد تسجيل الدخول: أضف شركتك / انشر عقارك / اطلب عقارك ← تُفتح الوجهة المحفوظة مرة واحدة بعد نجاح الدخول (بريد أو جوجل).
  usePostLoginRedirect();
  // ↔ جلب كروت القائمة والبانرات مسبقًا + عرض آخر نسخة محفوظة لحظيًا (صفحة القائمة بتفتح فورًا من أول مرة).
  useMenuPrewarm();
  // ↔ اشتراك Realtime واحد لرسائل/عروض المحادثات: يحدّث النقطة الحمراء على أيقونة «العروض» وقائمة العروض فورًا (مستخدم مسجَّل فقط).
  const { user: authUser } = useCurrentUser();
  useOffersRealtimeSync(authUser && !authUser.is_anonymous ? authUser.id : undefined);
  usePhoneConflictNotice(authUser && !authUser.is_anonymous ? authUser.id : undefined);
  // ↔ شبكة أمان: التبويبات لا تُعرض أبدًا بلا جلسة (الاستعلامات مقصورة على authenticated، فتظهر الرئيسية سوداء وتختفى كروت القائمة العلوية).
  //   لو انتهى التحميل وما فى مستخدم (ولا حتى ضيف) نحوّل لشاشة الدخول؛ المهلة القصيرة تتجاوز لحظة تبديل الجلسة العابرة.
  const { user: sessionUser, loading: sessionLoading } = useCurrentUser();
  useEffect(() => {
    if (sessionLoading || sessionUser) return;
    const timer = setTimeout(() => { try { router.replace("/login"); } catch { /* الـ navigator غير جاهز: المحاولة التالية */ } }, 700);
    return () => clearTimeout(timer);
  }, [sessionLoading, sessionUser]);
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        initialRouteName="search"
        tabBar={(props) => <FloatingTabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tabs.Screen name="index" options={{ title: t("الرئيسية") }} />
        <Tabs.Screen name="search" options={{ title: t("البحث") }} />
        {/* lazy:false → تبويب القائمة بيتركّب مع بدء التطبيق، فالانتقال إليه لحظى بدل ما يتركّب وقت الضغط. */}
        <Tabs.Screen name="menu" options={{ title: t("القائمة"), lazy: false }} />
        <Tabs.Screen name="requests" options={{ title: t("الطلبات") }} />
        <Tabs.Screen name="account" options={{ title: t("الحساب"), href: null }} />
      </Tabs>
      {/* ↔ floats above the tab bar on every tab — see CompareBar.tsx */}
      <CompareBar />
    </View>
  );
}
