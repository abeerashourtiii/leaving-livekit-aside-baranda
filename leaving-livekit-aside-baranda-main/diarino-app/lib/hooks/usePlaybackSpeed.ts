import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ↔ سرعة تشغيل الريلز التى يختارها المستخدم من قائمة خيارات الريل (•••): 0.5x إلى 2x (الافتراضى 1x). مخزن مشترك يُطبَّق فورًا على المشغل
//   وعرض الصور. الضغط المطوّل على الفيديو (2x مؤقتًا) يعود بعده إلى السرعة المختارة.
export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

let current: PlaybackSpeed = 1;
const listeners = new Set<() => void>();

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
const getSnapshot = () => current;

// ↔ v78: السرعة تُحفظ على الجهاز (بطلب المستخدم) وتُعاد للافتراضى من قائمة •••.
const KEY = "shahir:playbackSpeed";
let touched = false;
void AsyncStorage.getItem(KEY).then((v) => {
  const n = Number(v) as PlaybackSpeed;
  if (!touched && PLAYBACK_SPEEDS.includes(n) && n !== current) { current = n; listeners.forEach((l) => l()); }
}).catch(() => {});

export function setPlaybackSpeed(next: PlaybackSpeed) {
  if (!PLAYBACK_SPEEDS.includes(next)) return;
  touched = true;
  void AsyncStorage.setItem(KEY, String(next)).catch(() => {});
  if (next === current) return;
  current = next;
  listeners.forEach((l) => l());
}

export function formatSpeed(v: number): string {
  return `${v}x`;
}

export function usePlaybackSpeed() {
  const speed = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return { speed, setSpeed: setPlaybackSpeed };
}
