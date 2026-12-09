import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

// ↔ التشغيل التلقائى للريلز على *الويب* (سياسة Autoplay فى Chrome/Safari): المتصفح يمنع تشغيل فيديو بصوت قبل أى تفاعل من المستخدم،
//   فكان الريل لا يبدأ ويحتاج ضغطتين. الحل: على الويب يبدأ الفيديو *مكتومًا* تلقائيًا (muted + autoPlay + playsInline عبر expo-video)،
//   ويظهر زر «اضغط لتشغيل الصوت» (ReelCard) وأى تفاعل أول من المستخدم (نقرة/لمسة/زر لوحة مفاتيح) يفكّ الكتم تلقائيًا ويبقى مفكوكًا للريلز التالية.
//   لو المتصفح رفض التشغيل بصوت رغم التفاعل (Safari مثلًا) يعيد ReelVideoPlayer القفل (lockWebSound) فيعود التشغيل مكتومًا مع الزر.
//   أندرويد/آيفون/APK: دايمًا «مفكوك» فلا يتغيّر سلوكهم إطلاقًا.
let unlocked = Platform.OS !== "web";
const subs = new Set<() => void>();
const EVENTS = ["pointerup", "touchend", "click", "keydown"] as const;
let listening = false;

function emit() { subs.forEach((s) => s()); }

function onGesture() {
  unlockWebSound();
}

function listen() {
  if (Platform.OS !== "web" || typeof document === "undefined" || listening) return;
  listening = true;
  EVENTS.forEach((e) => document.addEventListener(e, onGesture, true));
}

function unlisten() {
  if (!listening || typeof document === "undefined") return;
  listening = false;
  EVENTS.forEach((e) => document.removeEventListener(e, onGesture, true));
}

export function unlockWebSound() {
  if (unlocked) return;
  unlocked = true;
  unlisten();
  emit();
}

// المتصفح رفض التشغيل بصوت: نرجع للكتم الأوّلى وننتظر تفاعلًا جديدًا.
export function lockWebSound() {
  if (Platform.OS !== "web" || !unlocked) return;
  unlocked = false;
  listen();
  emit();
}

if (Platform.OS === "web") listen();

function subscribe(cb: () => void) {
  subs.add(cb);
  return () => { subs.delete(cb); };
}

/** true = مسموح بتشغيل الصوت (دايمًا true خارج الويب). */
export function useWebSoundUnlocked(): boolean {
  return useSyncExternalStore(subscribe, () => unlocked, () => true);
}
