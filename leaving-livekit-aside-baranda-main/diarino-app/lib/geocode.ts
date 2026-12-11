import { Platform } from "react-native";
import * as Location from "expo-location";

// ↔ إحداثيات الإعلان من العنوان المكتوب.
//   • أندرويد/آيفون: مُرمِّز النظام (expo-location) وده بيحتاج إذن الموقع (أندرويد) — الشاشة بتشرح السبب قبل ما تطلبه.
//   • الويب: expo-location مفيهوش ترميز عناوين فكانت الإحداثيات ما بتتحفظش أبدًا (فالإعلان ما يظهرش فى البحث بالمنطقة/الخريطة).
//     الآن: بحث عنوان من OpenStreetMap Nominatim (العنوان المكتوب فقط يُرسل — لا موقع المستخدم)، بمهلة 6 ثوانٍ وفشله لا يمنع النشر.
export type Coords = { lat: number; lng: number };

const EGYPT = { latMin: 21.5, latMax: 32.0, lngMin: 24.5, lngMax: 37.0 };
export const inEgypt = (c: Coords) => c.lat >= EGYPT.latMin && c.lat <= EGYPT.latMax && c.lng >= EGYPT.lngMin && c.lng <= EGYPT.lngMax;

export async function geocodeOnWeb(query: string): Promise<Coords | null> {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=eg&accept-language=ar&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { signal: ctrl?.signal, headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const rows = (await res.json()) as { lat?: string; lon?: string }[];
    const first = rows?.[0];
    if (!first?.lat || !first?.lon) return null;
    const c = { lat: Number(first.lat), lng: Number(first.lon) };
    return Number.isFinite(c.lat) && Number.isFinite(c.lng) && inEgypt(c) ? c : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type LocationAccess = "granted" | "undetermined" | "denied";

/** حالة إذن الموقع بدون طلبه (أندرويد/آيفون). */
// ↔ وضع «Ask every time» (أندرويد 11+) / «Ask Next Time» (iOS): الإذن غير ممنوح بين الجلسات لكن النظام يسأل عند كل طلب، وقد يرجّع canAskAgain=false
//   بعد رفض سابق رغم أن نافذة السؤال ما زالت تظهر. لذلك *لا نعتمد على canAskAgain* لاستنتاج «مرفوض نهائيًا» قبل أن نطلب الإذن فعلًا:
//   غير الممنوح = "undetermined" (نسأل عند حاجتنا)، ولا نُسقط إلى "denied" إلا بعد أن يرفض المستخدم/النظام طلبًا فعليًا فى هذه الجلسة.
let locationRequestBlocked = false;

export async function getLocationAccess(): Promise<LocationAccess> {
  if (Platform.OS === "web") return "granted";
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.granted) return "granted";
    return locationRequestBlocked ? "denied" : "undetermined";
  } catch {
    return "denied";
  }
}

export async function requestLocationAccess(): Promise<boolean> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    // «السماح هذه المرة فقط» يرجّع granted=true للجلسة الحالية؛ يُحتسب إذنًا ممنوحًا ونكمل القراءة فورًا.
    locationRequestBlocked = !perm.granted && !perm.canAskAgain;
    return perm.granted;
  } catch {
    return false;
  }
}

export type CurrentPositionResult =
  | { ok: true; lat: number; lng: number }
  | { ok: false; reason: "denied" | "blocked" | "unavailable" };

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("location_timeout")), ms);
    p.then((v) => { clearTimeout(id); resolve(v); }, (e) => { clearTimeout(id); reject(e); });
  });
}

/** قراءة الموقع الحالى عند ضغط المستخدم: نطلب الإذن مباشرة (يرجع فورًا لو ممنوح، ويُظهر نافذة النظام فى «Ask every time»)، ثم نقرأ الإحداثيات؛
 *  دقة عالية ثم متوسطة ثم آخر موقع معروف (لو اختار المستخدم «الموقع التقريبى» أو كان GPS بطيئًا). أندرويد/آيفون/الويب. */
export async function getCurrentPositionWithPermission(): Promise<CurrentPositionResult> {
  try {
    if (Platform.OS === "web" && (typeof navigator === "undefined" || !("geolocation" in navigator))) return { ok: false, reason: "unavailable" };
    const perm = await Location.requestForegroundPermissionsAsync();
    locationRequestBlocked = !perm.granted && !perm.canAskAgain;
    if (!perm.granted) return { ok: false, reason: perm.canAskAgain ? "denied" : "blocked" };
    for (const accuracy of [Location.Accuracy.High, Location.Accuracy.Balanced, Location.Accuracy.Low]) {
      try {
        const pos = await withTimeout(Location.getCurrentPositionAsync({ accuracy }), accuracy === Location.Accuracy.High ? 12000 : 8000);
        return { ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude };
      } catch { /* جرّب دقة أقل */ }
    }
    if (Platform.OS !== "web") {
      const last = await Location.getLastKnownPositionAsync().catch(() => null);
      if (last) return { ok: true, lat: last.coords.latitude, lng: last.coords.longitude };
    }
    return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** ترميز العنوان: مُرمِّز النظام على الموبايل (بعد الإذن)، وNominatim على الويب. يرجّع null عند أى فشل. */
export async function geocodeAddress(query: string): Promise<Coords | null> {
  if (Platform.OS === "web") return geocodeOnWeb(query);
  try {
    const results = await Location.geocodeAsync(query);
    const r = results[0];
    if (r) {
      const c = { lat: r.latitude, lng: r.longitude };
      if (inEgypt(c)) return c;
    }
  } catch (err) {
    console.warn("Failed to geocode listing address:", err);
  }
  // ↔ مُرمِّز النظام غير متاح/مرفوض الإذن/بلا نتيجة (كان الإعلان يُنشر حينها *بلا إحداثيات* فيختفى من «البحث بالموقع»): نحاول بحث العنوان
  //   من OpenStreetMap Nominatim (العنوان المكتوب فقط يُرسل — لا موقع المستخدم) كما على الويب؛ وفشله لا يمنع النشر.
  return geocodeOnWeb(query);
}
