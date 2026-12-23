import { useEffect, useRef, useState } from "react";
import { useSyncExternalStore } from "react";
import { Text, StyleSheet, Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type ToastOptions = {
  /** "top" (الافتراضى) أو "bottom": أسفل الشاشة بمسافة bottom (px) من القاع. */
  position?: "top" | "bottom";
  bottom?: number;
  /** مدة الظهور بالمللى ثانية (الافتراضى 2200). */
  duration?: number;
};

let message: string | null = null;
let options: ToastOptions = {};
let counter = 0;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function getSnapshot() {
  return message ? `${counter}:${message}` : null;
}

// ↔ v67: رسالة التنبيه تلتفّ على عدة أسطر بدل القص.
// ↔ toast(msg) — call from anywhere, no provider/prop-drilling needed.
//   showToast(msg, { position: "bottom", bottom, duration }) — إشعار أسفل الشاشة (مثل تأكيد «مهتم / غير مهتم» فوق شريط الـ seek).
export function showToast(msg: string, opts?: ToastOptions) {
  message = msg;
  options = opts ?? {};
  counter += 1;
  emit();
}

export function ToastHost() {
  const snap = useSyncExternalStore(subscribe, getSnapshot);
  const opacity = useRef(new Animated.Value(0)).current;
  const [visibleText, setVisibleText] = useState<string | null>(null);
  const [pos, setPos] = useState<ToastOptions>({});
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!snap) return;
    setVisibleText(snap.slice(snap.indexOf(":") + 1));
    setPos(options);
    opacity.stopAnimation();
    Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    const timeout = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }).start();
    }, options.duration ?? 2200);
    return () => clearTimeout(timeout);
  }, [snap]);

  if (!visibleText) return null;

  return (
    <Animated.View pointerEvents="none" style={[styles.toast, pos.position === "bottom" ? { top: undefined, bottom: pos.bottom ?? 120 } : { top: insets.top + 64 }, { opacity }]}>
      <Text style={styles.text}>{visibleText}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute", top: 55, left: 16, right: 16, alignItems: "center",
    zIndex: 999,
  },
  // ↔ v67: النص يلتفّ على أكثر من سطر ولا يُقصّ (maxWidth + flexShrink + textAlign: center)، والرسالة العلوية تنزل تحت الشريط العلوى (insets.top + 64)
  //   فلا تتداخل مع أيقونة القائمة ☰ والأزرار.
  text: {
    backgroundColor: "#0f172a", color: "white", fontWeight: "800", fontSize: 12.5, lineHeight: 19, textAlign: "center",
    paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, overflow: "hidden", maxWidth: "100%", flexShrink: 1,
  },
});
