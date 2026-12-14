import { useEffect, useRef } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { usePathname } from "expo-router";

// ↔ إصلاح «النصوص العربية تبدأ من اليسار» على الويب فقط (shahir.site).
//   السبب: كتير من الشاشات كاتبة textAlign: "left" بمعنى «بداية السطر» (تظهر يمين فى العربى على أندرويد/آيفون/APK)، لكن react-native-web
//   بيحوّلها لـ CSS text-align:left الحرفى فى صفحة dir="rtl" ← الجملة العربية تبدأ من الشمال (باقات الإعلانات/الشركات، «إعلان واحد»، المميزات...).
//   الحل بدون المساس بمئات الأنماط ولا بالمنصات الأصلية: على الويب وبس، لما dir="rtl" نحوّل text-align:left إلى right بقاعدة CSS واحدة.
//   • أسماء كلاسات react-native-web الذرّية (r-xxxx) بنقرأها من عنصرين مخفيين (left/right) بدل ما نفترض أسماء ثابتة، فتفضل صالحة مع أى إصدار.
//   • الصريح right/center ما يتغيّرش. فى الإنجليزية (dir="ltr") مفيش أى تغيير.
//   • صفحة الريلز الرئيسية (المسار "/") مستثناة تمامًا (ما تتغيّرش): بنعلّم <html data-shahir-reels-home> وهى فيها والقاعدة بتتخطاها.
// أنماط StyleSheet.create بتتحوّل لكلاسات ذرّية (r-xxxx، كلاس لكل خاصية)، أما الأنماط الحرفية inline (style={{ textAlign: "left" }}) فبتتحوّل لخاصية style على العنصر نفسه.
// القاعدة بتغطى الاتنين: كلاس مقروء من probe + محدّد خاصية style.
const probeStyles = StyleSheet.create({ left: { textAlign: "left" } });

export function WebRtlTextFix() {
  const leftRef = useRef<unknown>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const root = document.documentElement;
    if (pathname === "/" || pathname === "") root.setAttribute("data-shahir-reels-home", ""); else root.removeAttribute("data-shahir-reels-home");
  }, [pathname]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const el = leftRef.current as { className?: string } | null;
    const tokens = String(el?.className ?? "").split(/\s+/).filter((c) => /^r-[\w-]+$/.test(c)); // الـ probe عليه نمط واحد فقط (textAlign) فأى كلاس r-* هو كلاس text-align:left
    const sel = [...tokens.map((c) => `.${c}`), '[style*="text-align: left"]', '[style*="text-align:left"]'].join(",");
    const style = document.createElement("style");
    style.setAttribute("data-shahir-rtl-text", "");
    style.textContent = `html[dir="rtl"]:not([data-shahir-reels-home]) :is(${sel}){text-align:right!important;}`;
    document.head.appendChild(style);
    return () => { style.remove(); };
  }, []);

  if (Platform.OS !== "web") return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", width: 0, height: 0, opacity: 0, overflow: "hidden" }} aria-hidden>
      <Text ref={leftRef as never} style={probeStyles.left}>.</Text>
    </View>
  );
}
