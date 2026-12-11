import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import * as Location from "expo-location";

// ↔ useMyCurrentLocation()'s implicit browser permission prompt in
// app-viewer.html (navigator.geolocation.getCurrentPosition just triggers
// the browser's native prompt with no explanatory UI). Native gets the
// same explicit, explained gate pattern already used for camera/mic in
// components/live/PermissionGate.tsx — better UX than a bare OS dialog.

export type PermissionStatus = "unknown" | "granted" | "denied";

export function useLocationPermission() {
  const [status, setStatus] = useState<PermissionStatus>("unknown");
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      // ↔ «Ask every time»: غير الممنوح ≠ مرفوض نهائيًا (canAskAgain غير موثوق) — نبقى "unknown" فيُطلب الإذن عند الضغط. "denied" فقط بعد رفض فعلى.
      setStatus((prev) => (perm.granted ? "granted" : prev === "denied" ? "denied" : "unknown"));
    } catch {
      setStatus("unknown");
    }
    setChecking(false);
  }, []);

  useEffect(() => {
    refresh();
    // «السماح هذه المرة فقط» يُسحب عند مغادرة التطبيق: نعيد الفحص عند الرجوع (أو بعد تعديل الإعدادات) فلا تبقى حالة «ممنوح» قديمة.
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") refresh(); });
    return () => sub.remove();
  }, [refresh]);

  const request = useCallback(async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      setStatus(perm.granted ? "granted" : perm.canAskAgain ? "unknown" : "denied");
      return perm.granted;
    } catch {
      return false;
    }
  }, []);

  return { status, checking, granted: status === "granted", denied: status === "denied", request, refresh };
}
