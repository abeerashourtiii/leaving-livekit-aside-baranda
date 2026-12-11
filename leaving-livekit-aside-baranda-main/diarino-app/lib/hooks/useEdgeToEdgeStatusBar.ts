import { useCallback, useEffect } from "react";
import { AppState, Platform, StatusBar } from "react-native";
import { useFocusEffect } from "expo-router";

// ↔ تثبيت وضع الشاشة الكاملة (Edge-to-Edge) على أندرويد: شريط الحالة شفاف دائمًا (translucent + transparent) فيمتد الفيديو خلفه من top: 0
//   بدل ظهور شريط علوى بيج/أبيض/أسود يقصّ أعلى الفيديو. السبب: نافذة أندرويد كانت تتبدّل أحيانًا بين «شفاف» و«غير شفاف» (بعد Modal/الإقلاع/الرجوع من تطبيق آخر)
//   فيتحرك تخطيط الريلز 120px لأسفل. نعيد تطبيق الحالة الشفافة (١) عند بدء التطبيق (٢) كلما عاد التطبيق للمقدمة AppState=active (٣) كلما أصبحت الشاشة نشطة (useFocusEffect).
//   iOS/الويب: لا تأثير (iOS دائمًا edge-to-edge، والويب بلا شريط حالة). كل الاستدعاءات داخل try/catch.
export function applyTranslucentStatusBar() {
  if (Platform.OS !== "android") return;
  try { StatusBar.setTranslucent(true); } catch { /* ignore */ }
  try { StatusBar.setBackgroundColor("transparent", false); } catch { /* ignore */ }
}

/** على مستوى التطبيق كله (root layout): عند الإقلاع وعند العودة للمقدمة. */
export function useEdgeToEdgeStatusBarGlobal() {
  useEffect(() => {
    applyTranslucentStatusBar();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") applyTranslucentStatusBar(); });
    return () => sub.remove();
  }, []);
}

/** داخل شاشة (تبويب الريلز): كلما أصبحت الشاشة نشطة (الرجوع من القائمة/البحث/الطلبات أو من Modal). */
export function useEdgeToEdgeStatusBarOnFocus() {
  useFocusEffect(
    useCallback(() => {
      applyTranslucentStatusBar();
      // إعادة تطبيق متأخرة قليلًا: بعض الـ Modals تعيد ضبط نافذة النظام بعد إغلاقها بلحظة.
      const timer = setTimeout(applyTranslucentStatusBar, 250);
      return () => clearTimeout(timer);
    }, [])
  );
}
