import { useEffect, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, View } from "react-native";

// ↔ شاشة الإقلاع على *الويب* فقط (Metro يختار هذا الملف بدل LaunchVideoSplash.tsx على الويب؛ أندرويد/آيفون/APK يستعملون ملف الفيديو الأصلى دون أى تغيير).
//   المشكلة: فيديو الإقلاع كان يظهر على الويب مكبّرًا ومقصوصًا من الأطراف والأسفل (على المتصفحات لا يضمن <video> نسبة العرض نفسها،
//   كما أن بعض المتصفحات تمنع التشغيل التلقائى فتبقى الشاشة الخضراء بلا شعار).
//   الحل: شعار ثابت كامل بـ resizeMode="contain" فى منتصف الشاشة أفقيًا ورأسيًا بعرض 55% وبحد أقصى 220px على كل المقاسات (موبايل/كمبيوتر)،
//   على نفس الخلفية الخضراء #7E9967، يظهر لحظة قصيرة ثم يتلاشى. لا يعتمد على تشغيل فيديو فلا يعلق الإقلاع أبدًا.
export const LAUNCH_BACKGROUND = "#7E9967";

const LOGO = require("../../assets/brand/shahir-logo-transparent.png");
const LOGO_ASPECT = 977 / 915; // عرض ÷ ارتفاع الصورة الأصلية

const SHOW_MS = 1300;
const EXIT_MS = 280;

export function LaunchVideoSplash({ onDone }: { onDone: () => void }) {
  const container = useRef(new Animated.Value(1)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const timer = setTimeout(() => {
      Animated.timing(container, { toValue: 0, duration: EXIT_MS, easing: Easing.out(Easing.quad), useNativeDriver: false }).start(() => onDoneRef.current());
    }, SHOW_MS);
    return () => clearTimeout(timer);
  }, [container]);

  return (
    <Animated.View style={[styles.root, { opacity: container }]} pointerEvents="none">
      <View style={styles.center}>
        <Image source={LOGO} resizeMode="contain" style={styles.logo} accessibilityLabel="Shahir" />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, backgroundColor: LAUNCH_BACKGROUND, zIndex: 9999 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  logo: { width: "55%", maxWidth: 220, aspectRatio: LOGO_ASPECT },
});
