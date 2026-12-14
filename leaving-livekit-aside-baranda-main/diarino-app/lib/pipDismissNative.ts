import { DeviceEventEmitter, NativeModules, Platform } from "react-native";

// ↔ جسر إغلاق نافذة PiP بزر ✕ (أندرويد): الاكتشاف فى native (android/.../MainActivity.kt + PiPDismiss.kt) لأن مؤقّت JS ممكن يتجمّد
//   بعد توقف الـ Activity. native بيخزّن علامة دائمة (SharedPreferences: pipWasClosed) ويبعت الحدث `onPiPDismissed` لو JS شغّال.
//   • consumeNativeDismissed(): يقرا العلامة ويمسحها (مرة واحدة) — بنستدعيها عند الرجوع للتطبيق (AppState active) وعند الإقلاع.
//   • onNativeDismissed(cb): اشتراك فى الحدث الفورى.
// آيفون/الويب: لا وحدة native هنا ← false دايمًا (آيفون بيعتمد على حقل dismissed فى حدث onPictureInPictureStop — شوف ReelVideoPlayer + patches).
export const NATIVE_PIP_DISMISSED_EVENT = "onPiPDismissed";

type PiPModule = { consumeDismissed?: () => Promise<boolean> };

export async function consumeNativeDismissed(): Promise<boolean> {
  if (Platform.OS !== "android") return false;
  try {
    const mod = (NativeModules as { BarandaPiP?: PiPModule }).BarandaPiP;
    if (!mod?.consumeDismissed) return false; // نسخة قديمة/Expo Go
    return !!(await mod.consumeDismissed());
  } catch {
    return false;
  }
}

export function onNativeDismissed(cb: () => void): () => void {
  if (Platform.OS !== "android") return () => {};
  const sub = DeviceEventEmitter.addListener(NATIVE_PIP_DISMISSED_EVENT, cb);
  return () => sub.remove();
}
