import { useSyncExternalStore } from "react";

// ↔ «جودة الفيديو» (Bunny Stream) التى يختارها المستخدم من قائمة ••• فى الريلز: Auto (الافتراضى) أو 720p / 480p / 360p / 240p.
//   مخزن فى الذاكرة فقط (نفس نموذج usePlaybackSpeed): يستمر طول جلسة استخدام التطبيق الحالية ويُطبَّق على الريل الحالى وباقى الريلز، ويعود إلى Auto
//   عند إغلاق التطبيق وفتحه من جديد (لا AsyncStorage ولا localStorage عمدًا — كى لا ينسى المستخدم التطبيق على 240p أو 720p ويستهلك باقته).
export const VIDEO_QUALITIES = ["auto", 720, 480, 360, 240] as const;
export type VideoQuality = (typeof VIDEO_QUALITIES)[number];

let current: VideoQuality = "auto";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const getSnapshot = () => current;

export function setVideoQuality(next: VideoQuality) {
  if (!VIDEO_QUALITIES.includes(next) || next === current) return;
  current = next;
  listeners.forEach((l) => l());
}
export const getVideoQuality = () => current;

export function useVideoQuality() {
  const quality = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return { quality, setQuality: setVideoQuality };
}

/** النص المعروض بجانب صف «جودة الفيديو» (يُترجَم عبر t(): "تلقائي (Auto)" ← "Auto"). */
export const qualityBadge = (q: VideoQuality): string => (q === "auto" ? "تلقائي (Auto)" : `${q}p`);

export const QUALITY_OPTIONS: { value: VideoQuality; title: string; sub?: string }[] = [
  { value: "auto", title: "تلقائي (Auto)", sub: "يتكيف تلقائياً مع سرعة الإنترنت لديك" },
  { value: 720, title: "جودة عالية (720p HD)" },
  { value: 480, title: "جودة متوسطة (480p)" },
  { value: 360, title: "جودة قياسية (360p)" },
  { value: 240, title: "توفير فائق للبيانات (240p)" },
];
