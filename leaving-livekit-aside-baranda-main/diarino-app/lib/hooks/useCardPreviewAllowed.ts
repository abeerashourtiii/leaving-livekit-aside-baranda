import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import * as Device from "expo-device";

// ↔ v69: هل نسمح بمعاينة الفيديو الصامتة داخل الكروت؟ ترشيد للبيانات وعتاد الأجهزة الضعيفة:
//   • الويب: وضع توفير البيانات (navigator.connection.saveData) أو شبكة بطيئة (2g/3g) ← لا معاينة.
//   • أندرويد: ذاكرة الجهاز < 3GB أو إصدار أندرويد < 9 ← لا معاينة (يُكتفى بصورة الغلاف). آيفون: مسموح.
//   • «تقليل الحركة» مفعّل فى النظام (وضع توفير الطاقة/الإتاحة) ← لا معاينة.
//   النتيجة تُحسب مرة واحدة وتُخزَّن (module cache).
let cached: boolean | null = null;

async function compute(): Promise<boolean> {
  try {
    if (Platform.OS === "web") {
      const c = (globalThis as { navigator?: { connection?: { saveData?: boolean; effectiveType?: string } } }).navigator?.connection;
      if (c?.saveData) return false;
      if (c?.effectiveType && /(^|-)2g$|^3g$/.test(c.effectiveType)) return false;
    } else if (Platform.OS === "android") {
      if (typeof Platform.Version === "number" && Platform.Version < 28) return false;
      const mem = Device.totalMemory;
      if (typeof mem === "number" && mem > 0 && mem < 3 * 1024 * 1024 * 1024) return false;
    }
    if (await AccessibilityInfo.isReduceMotionEnabled()) return false;
  } catch { /* عند الشك نسمح */ }
  return true;
}

export function useCardPreviewAllowed(): boolean {
  const [ok, setOk] = useState<boolean>(cached ?? false);
  useEffect(() => {
    if (cached !== null) { setOk(cached); return; }
    let live = true;
    void compute().then((v) => { cached = v; if (live) setOk(v); });
    return () => { live = false; };
  }, []);
  return ok;
}
