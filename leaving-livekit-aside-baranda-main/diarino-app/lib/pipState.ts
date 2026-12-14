import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import { clearResumeReel } from "./sessionRestore";
import { consumeNativeDismissed, onNativeDismissed } from "./pipDismissNative";

// ↔ حالة "التطبيق فى وضع الصورة العائمة (PiP) دلوقتي" — مخزن مشترك صغير.
// بتتحدّث من أحداث onPictureInPictureStart/Stop بتاعة VideoView (ReelVideoPlayer.tsx).
// بتتستخدم فى شاشة الريلز عشان لما نافذة PiP تصغّر الشاشة:
//   * ارتفاع الريل (useReelHeight) يفضل ثابت — لو اتغيّر FlatList بيعيد حساب مكانه وبيقفز لريل
//     تانى فيتبدّل الريل النشط ويتوقف اللى بيشتغل فى النافذة العائمة؛
//   * تغيّر الريل النشط (onViewableItemsChanged) يتجاهَل طول مدة PiP.
// وبنصفّرها كمان لما التطبيق يرجع (AppState = active) لو حدث الإيقاف ما وصلش للـ JS
// (مثلًا الـ VideoView اللى بدأت PiP اتفكّت من الشاشة وهى فى النافذة العائمة).
let active = false;
const listeners = new Set<() => void>();

// ↔ «فترة انتقال PiP»: من لحظة دخول PiP حتى ~1.2ث بعد الخروج منه. عند الرجوع من النافذة العائمة يمرّ التطبيق بأبعاد وسيطة صغيرة
//   (النافذة لسه بتتوسّع) — لو حسبنا ارتفاع الريل وقتها يتغيّر snapToInterval/getItemLayout فى لحظة مؤقتة فيتكلّم الـ FlatList على
//   موضع/ريل غلط (ريل أول أو الشاشة نصفين بين ريلين). فى الفترة دى: الارتفاع ثابت (lib/uiConstants.ts) وتغيّر الريل «المرئى»
//   يُتجاهل (app/(tabs)/index.tsx)، وبعد انتهائها يُعاد ضبط الموضع على الريل النشط بالظبط.
const PIP_EXIT_SETTLE_MS = 1200;
// ↔ لقطة الاستئناف (فى الذاكرة فقط): الريل النشط وموضع التشغيل والفلتر لحظة دخول PiP، تُستخدم لو أُعيد بناء الشاشة/المشغّل عند
//   الرجوع (مثلًا إعادة إنشاء الـ Activity على أندرويد) فيكمّل نفس الريل من نفس الثانية. تُمسح تلقائيًا بعد PIP_RESUME_TTL_MS.
const PIP_RESUME_TTL_MS = 10_000 + PIP_EXIT_SETTLE_MS;
const PIP_RESUME_MAX_AGE_MS = 2 * 60 * 60 * 1000;
type ReelFilterSnapshot = { provinces: string[]; regions: string[] };
type PiPResume = { reelId: string | null; uri: string | null; sec: number; filter: ReelFilterSnapshot | null; at: number };

let transitioning = false;
let settleTimer: ReturnType<typeof setTimeout> | null = null;
let clearResumeTimer: ReturnType<typeof setTimeout> | null = null;
let currentReelId: string | null = null;
let currentFilter: ReelFilterSnapshot | null = null;
let lastPlayback: { uri: string; sec: number } | null = null;
let resume: PiPResume | null = null;

function notify() { listeners.forEach((l) => l()); }

// ↔ تُستدعى من شاشة الريلز كل ما يتغيّر الريل النشط/الفلتر، ومن المشغّل كل ربع ثانية للريل النشط (متغيّرات فقط، بلا إعادة رسم).
export function noteActiveReel(id: string | null) {
  // نغيّر الريل بعد الرجوع من PiP ← اللقطة القديمة ما تنفعش (ما نرجّعش موضع قديم لو المستخدم انتقل لريل تانى).
  if (resume && id && resume.reelId && id !== resume.reelId) resume = null;
  currentReelId = id;
}
export function noteReelFilter(filter: ReelFilterSnapshot) { currentFilter = { provinces: [...filter.provinces], regions: [...filter.regions] }; }
export function notePlayback(uri: string, sec: number) { lastPlayback = { uri, sec }; }

function takeResumeSnapshot() {
  resume = {
    reelId: currentReelId,
    uri: lastPlayback?.uri ?? null,
    sec: lastPlayback?.sec ?? 0,
    filter: currentFilter,
    at: Date.now(),
  };
}
function freshResume(): PiPResume | null {
  if (!resume) return null;
  if (Date.now() - resume.at > PIP_RESUME_MAX_AGE_MS) { resume = null; return null; }
  return resume;
}
export function peekPiPResumeReelId(): string | null { return freshResume()?.reelId ?? null; }
export function peekPiPResumeFilter(): ReelFilterSnapshot | null { return freshResume()?.filter ?? null; }
// موضع التشغيل يُسلَّم مرة واحدة فقط وللمشغّل الذى يطابق نفس الفيديو.
export function takePiPResumePosition(uri: string): number | null {
  const r = freshResume();
  if (!r || !r.uri || r.uri !== uri || !(r.sec > 0.5)) return null;
  const sec = r.sec;
  r.uri = null;
  return sec;
}

// ↔ إغلاق نافذة PiP بزر ✕ = انتهاء جلسة المشاهدة: نمسح لقطة الاستئناف والموضع المحفوظ ونرفع علامة «أُغلقت النافذة»؛ وعند عودة التطبيق للواجهة
//   تستهلكها شاشة الريلز (consumePiPDismissed) فتبدأ من ريل جديد من 0:00 بدل استئناف القديم. لا تُرفع العلامة عند «التوسيع» (الريل يكمّل كالمعتاد).
let dismissedPending = false;
let dismissedReelId: string | null = null;
export function markPiPDismissed() {
  dismissedReelId = currentReelId;
  dismissedPending = true;
  resume = null;
  lastPlayback = null;
}
export function consumePiPDismissed(): { reelId: string | null } | null {
  if (!dismissedPending) return null;
  dismissedPending = false;
  const out = { reelId: dismissedReelId };
  dismissedReelId = null;
  return out;
}

// ↔ إغلاق PiP بـ ✕ — نقطة التنفيذ الواحدة (تُستدعى من: حدث native `onPiPDismissed` على أندرويد، قراءة علامة native عند الرجوع/الإقلاع،
//   حقل dismissed فى حدث إيقاف PiP على آيفون، والفحص الاحتياطى بالمؤقّت). مبدأها idempotent:
//   1) كل مشغّلات الريل النشطة تتوقف وتتصفّر (pause + currentTime = 0) فورًا،  2) نمسح لقطة الاستئناف وآخر موضع (markPiPDismissed)،
//   3) نمسح الريل المحفوظ للاستئناف (clearResumeReel)،  4) فك حالة PiP (الأزرار ترجع).
//   وعند فتح التطبيق من جديد تبدأ شاشة الريلز جلسة جديدة من 0:00 (consumePiPDismissed + notifyPiPSessionReset فى app/(tabs)/index.tsx).
const dismissListeners = new Set<() => void>();
const resetListeners = new Set<() => void>();
export function subscribePiPDismissed(cb: () => void) { dismissListeners.add(cb); return () => { dismissListeners.delete(cb); }; }
export function subscribePiPSessionReset(cb: () => void) { resetListeners.add(cb); return () => { resetListeners.delete(cb); }; }
export function notifyPiPSessionReset() { resetListeners.forEach((l) => { try { l(); } catch { /* مستمع اتفك */ } }); }

export function applyPiPDismissal() {
  setPiPActive(false);
  markPiPDismissed();
  void clearResumeReel();
  dismissListeners.forEach((l) => { try { l(); } catch { /* المشغّل اتفك */ } });
}

// ↔ يقرا علامة native (أندرويد) «أُغلقت النافذة بـ ✕» ويطبّقها لو موجودة. يرجّع true لو كانت موجودة.
export async function syncNativeDismissed(): Promise<boolean> {
  const dismissed = await consumeNativeDismissed();
  if (dismissed) applyPiPDismissal();
  return dismissed;
}

export function setPiPActive(next: boolean) {
  if (active === next) return;
  active = next;
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
  if (clearResumeTimer) { clearTimeout(clearResumeTimer); clearResumeTimer = null; }
  if (next) {
    takeResumeSnapshot();
    transitioning = true;
  } else {
    // ما نقفلش فترة الانتقال فورًا: النافذة لسه بتتوسّع، فنستنى لحد ما الأبعاد تستقر ثم نبلّغ المشتركين (إعادة ضبط الموضع).
    transitioning = true;
    settleTimer = setTimeout(() => {
      settleTimer = null;
      transitioning = false;
      notify();
    }, PIP_EXIT_SETTLE_MS);
    clearResumeTimer = setTimeout(() => { clearResumeTimer = null; resume = null; }, PIP_RESUME_TTL_MS);
  }
  notify();
}

// ↔ هل نحن فى PiP أو فى الثوانى القليلة التى تلى الخروج منه (الأبعاد لسه بتستقر)؟
export function isPiPTransition() {
  return transitioning;
}

// ↔ هل التطبيق فى الواجهة الآن؟ بنستخدمها بعد انتهاء PiP للتفرقة بين حالتين:
//   • المستخدم ضغط «توسيع» (رجوع للتطبيق) ← التطبيق بيبقى فى الواجهة ← الريل يكمّل.
//   • المستخدم ضغط «إغلاق ✕» على النافذة العائمة ← التطبيق بيفضل فى الخلفية ← الريل لازم
//     يقف بصوته (زى يوتيوب). الويب: بنقرا visibilityState بدل AppState.
export function isAppForeground(): boolean {
  if (Platform.OS === "web") {
    return typeof document === "undefined" || document.visibilityState === "visible";
  }
  // ↔ آيفون: لحظة «توسيع» نافذة PiP بيعدّى التطبيق بحالة "inactive" قبل "active" (الخلفية → inactive → active)، وحدث إيقاف PiP
  //   بيوصل أحيانًا قبل "active" — فلو اعتبرنا "inactive" = مش فى الواجهة، الريل كان بيتوقف بعد ما المستخدم يوسّع النافذة. الإغلاق بزر ✕
  //   بيسيب التطبيق فى "background" بالظبط، فالفرق صحيح: الواجهة = أى حالة غير الخلفية (أندرويد ما بيرجّعش inactive أصلًا).
  return AppState.currentState !== "background";
}

export function isPiPActive() {
  return active;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

export function usePiPActive(): boolean {
  return useSyncExternalStore(subscribe, () => active, () => false);
}

export function usePiPTransition(): boolean {
  return useSyncExternalStore(subscribe, () => transitioning, () => false);
}

// ↔ حدث native فورى: النافذة اتقفلت بـ ✕ (أندرويد) ← نمسح علامة native ونطبّق الإنهاء حالًا (والعلامة بتفضل محفوظة لو JS مكانش شغّال).
onNativeDismissed(() => { void syncNativeDismissed(); });

// ↔ «مسلَّح»: فيه ريل نشط ومتوقّع إن الخروج من التطبيق هيفتح النافذة العائمة (PiP تلقائى مفعّل). بنعدّها (counter) لأن أكتر من
// مشغّل فيديو بيكون محمّل (الريل النشط ± 3) وكل واحد بيسجّل/يلغى لنفسه — فلازم الريل القديم اللى بيتفك ما يلغيش تسجيل الجديد.
let armedCount = 0;
export function registerPiPArmed(delta: 1 | -1) {
  armedCount = Math.max(0, armedCount + delta);
}

// ↔ لما التطبيق يخرج من الواجهة (Home) والـ PiP مسلَّح على أندرويد، النافذة العائمة بتعرض واجهة التطبيق (لو الجلسة native ما اشتغلتش
// لأى سبب) — فنعتبره «PiP» فورًا: usePiPActive() = true فتختفى كل الأزرار ويفضل الفيديو لوحه، من غير ما نستنى حدث من native.
// بنرجّع false أول ما التطبيق يرجع للواجهة (التوسيع) كما كان.
AppState.addEventListener("change", (state) => {
  if (state === "active") {
    setPiPActive(false);
  } else if (Platform.OS === "android" && armedCount > 0) {
    setPiPActive(true);
  }
});
