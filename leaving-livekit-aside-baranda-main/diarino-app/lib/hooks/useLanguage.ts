import { useSyncExternalStore, useCallback, useEffect } from "react";
import { normalizeArabic } from "../arabicText";
import { Alert, I18nManager, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Updates from "expo-updates";
import { I18N_DICT } from "../../data/i18n-dict";
import { I18N_EXACT } from "../../data/i18n-exact";

// ↔ currentLang / toggleLanguage() / translateText() / applyLanguage() in
// app-viewer.html — see the earlier note in this file's history for why
// this is a key-based t() store rather than a DOM text-walker.
//
// RTL: only Arabic is RTL here (single-language-pair app), English is LTR.
// I18nManager.forceRTL() changes the setting immediately but does NOT
// re-layout anything already mounted — native only applies it on next
// launch. So toggling to a language that needs the opposite direction:
//  1. persists the choice
//  2. flips I18nManager's RTL flag
//  3. reloads the app (expo-updates) so the new layout direction is real
// If the direction doesn't actually change (rare, kept generic for a
// possible future RTL language), no restart happens — text just updates.

export type Language = "ar" | "en";

const RTL_LANGUAGES: Language[] = ["ar"];
function isRTLLanguage(lang: Language) {
  return RTL_LANGUAGES.includes(lang);
}

// ↔ الويب: اتجاه الصفحة بيتحدد بخاصية dir/lang على <html> (مش I18nManager ولا إعادة تشغيل).
// السبب: على الويب I18nManager.isRTL دايمًا false، فكود «اضبط RTL ثم أعد التشغيل» كان بيشوف إن الاتجاه ما اتغيّرش وبيعمل
// window.location.reload() (Updates.reloadAsync على الويب) فى كل تحميل ← حلقة إعادة تحميل لا نهائية (شاشة خضراء تتكرر عند فتح
// أى رابط مشاركة). الحل: على الويب ما فيش reload أبدًا؛ بنضبط dir مباشرة.
function applyWebDirection(lang: Language) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const el = document.documentElement;
  el.lang = lang;
  el.dir = isRTLLanguage(lang) ? "rtl" : "ltr";
}

// ↔ حارس ضد حلقة إعادة التشغيل على الموبايل: لو اتعمل reload خلال آخر 30 ثانية ولسه الاتجاه مش متطابق، ما نعيدش تانى.
const RELOAD_GUARD_KEY = "diarino:rtl_reload_at";
async function reloadAllowed(): Promise<boolean> {
  try {
    const at = Number((await AsyncStorage.getItem(RELOAD_GUARD_KEY)) ?? 0);
    if (Date.now() - at < 30_000) return false;
    await AsyncStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch { /* تجاهل */ }
  return true;
}

let language: Language = "ar";
const listeners = new Set<() => void>();
const STORAGE_KEY = "diarino:language";
let hydrationStarted = false;

function emit() {
  listeners.forEach((l) => l());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function getSnapshot() {
  return language;
}

// Text-only change, no restart — used at startup and for same-direction switches.
export function setLanguage(lang: Language) {
  language = lang;
  applyWebDirection(lang);
  emit();
  AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
}

// ↔ نصوص نافذة تأكيد/إعادة التشغيل بلغة الواجهة *الحالية* (وليس لغة الهدف الجديدة): عند الضغط من EN ← AR تظهر بالإنجليزية، ومن AR ← EN بالعربية.
//   مكتوبة صراحةً (لا تمرّ بـ t()) لأنها لا تتأثر بترتيب تحديث الحالة؛ وفقط بعد «Continue/متابعة» تُحفظ اللغة الجديدة ويُضبط forceRTL ويُعاد التشغيل.
function languageDialogTexts(uiLang: Language) {
  return uiLang === "en"
    ? {
        title: "Change Language",
        message: "The app will restart to apply the correct screen direction.",
        cancel: "Cancel",
        proceed: "Continue",
        restartTitle: "Restart the app",
        restartMessage: "Please close the app and open it again to finish changing the screen direction.",
      }
    : {
        title: "تغيير اللغة",
        message: "سيتم إعادة تشغيل التطبيق لتطبيق اتجاه الشاشة الصحيح.",
        cancel: "إلغاء",
        proceed: "متابعة",
        restartTitle: "أعد تشغيل التطبيق",
        restartMessage: "من فضلك أغلق التطبيق وافتحه من جديد لإتمام تغيير اتجاه الشاشة.",
      };
}

async function applyRestartAndSetLanguage(lang: Language) {
  await AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
  I18nManager.allowRTL(isRTLLanguage(lang));
  I18nManager.forceRTL(isRTLLanguage(lang));
  try {
    await Updates.reloadAsync();
  } catch {
    // Not running under expo-updates (e.g. plain Expo Go, or a dev
    // environment without OTA configured) — can't reload programmatically.
    language = lang;
    emit();
    const d = languageDialogTexts(lang);
    Alert.alert(d.restartTitle, d.restartMessage);
  }
}

// ↔ #7: خطوة مشتركة بين toggleLanguage() (لسه موجودة لأي كود تاني بيعتمد
// عليها) وchangeLanguage() الجديدة (تحديد لغة معينة صراحةً بدل التبديل
// العكسي) — كلاهما لازم يمرّ بنفس منطق "محتاج إعادة تشغيل ولا لأ".
function requestLanguageChange(next: Language) {
  if (next === language) return; // ↔ #7: اختيار نفس اللغة الحالية — لا شيء يتغيّر
  // الويب: مفيش إعادة تشغيل — dir بيتغيّر مباشرة (applyWebDirection).
  const needsRestart = Platform.OS !== "web" && I18nManager.isRTL !== isRTLLanguage(next);

  if (!needsRestart) {
    setLanguage(next);
    return;
  }

  // `language` هنا لا تزال اللغة الحالية (لم تُحفظ الجديدة بعد) ← نص التأكيد بلغة الواجهة النشطة وقت الضغط.
  const d = languageDialogTexts(language);
  Alert.alert(d.title, d.message, [
    { text: d.cancel, style: "cancel" },
    { text: d.proceed, onPress: () => { applyRestartAndSetLanguage(next); } },
  ]);
}

export function toggleLanguage() {
  const next: Language = language === "ar" ? "en" : "ar";
  requestLanguageChange(next);
}

// ↔ #7: شاشة الإعدادات دلوقتي بتعرض الاختيارين (العربية / English) صراحةً
// مع علامة صح بجوار اللغة المستخدمة حاليًا، بدل ما يكون فيه زرار تبديل
// واحد بس. هذه هي الدالة اللي بيستخدمها ذلك الاختيار الصريح.
export function changeLanguage(lang: Language) {
  requestLanguageChange(lang);
}

// ↔ M4: مطابقة تامة فقط (I18N_EXACT ثم I18N_DICT). حُذف الاستبدال الجزئى داخل النصوص المركّبة لأنه كان يخلط العربى والإنجليزى
//   ويشوّه الكلمات (مثل «للدReplyشة»). ما لا ترجمة مطابقة له يظهر بالعربية كما هو إلى أن تُضاف ترجمته (راجع scripts/i18n-coverage.mjs).
//   النتيجة تُخزَّن مؤقتًا (Map) فلا يتكرر البحث لنفس النص فى كل عرض.
const TRANSLATIONS = new Map<string, string>([...Object.entries(I18N_DICT), ...Object.entries(I18N_EXACT)]);
const translateCache = new Map<string, string>();

// ↔ مطابقة تامة أولًا، ثم (١) بعد تطبيع المسافات/الأسطر (نص JSX متعدد الأسطر يصل لـ t() بمسافات الإزاحة) و(٢) بعد فصل رمز تعبيرى فى أول النص
//   («🎥 وسائط الإعلان» ← «🎥 » + ترجمة «وسائط الإعلان»). لا استبدال جزئى داخل الجمل (كما فى M4).
const LEADING_EMOJI = /^((?:[\p{Extended_Pictographic}\uFE0F\u200D]+\s*)+)([\s\S]+)$/u;
// ↔ مطابقة إملائية مرنة لأسماء قصيرة (أحياء/مناطق/محافظات مكتوبة يدويًا): «حدائق الاهرام» = «حدائق الأهرام»، «المعادى» = «المعادي»، «مدينه نصر» = «مدينة نصر»
//   عبر فهرس مطبَّع (normalizeArabic) يُبنى عند أول حاجة؛ لا يُطبَّق على الجمل الطويلة لتجنّب أى خلط.
let NORM_INDEX: Map<string, string> | null = null;
const HAS_ARABIC = /[\u0600-\u06FF]/;
function normalizedLookup(text: string): string | undefined {
  if (text.length > 40 || !HAS_ARABIC.test(text)) return undefined;
  if (!NORM_INDEX) {
    NORM_INDEX = new Map();
    for (const [k, v] of TRANSLATIONS) {
      if (k.length > 40 || !HAS_ARABIC.test(k)) continue;
      const nk = normalizeArabic(k);
      if (nk && !NORM_INDEX.has(nk)) NORM_INDEX.set(nk, v);
    }
  }
  return NORM_INDEX.get(normalizeArabic(text));
}

function lookupTranslation(text: string): string | undefined {
  const direct = TRANSLATIONS.get(text);
  if (direct !== undefined) return direct;
  const norm = text.replace(/\s+/g, " ").trim();
  if (norm !== text) {
    const n = TRANSLATIONS.get(norm);
    if (n !== undefined) return n;
  }
  const m = norm.match(LEADING_EMOJI);
  if (m) {
    const rest = TRANSLATIONS.get(m[2].trim());
    if (rest !== undefined) return m[1] + rest;
  }
  return normalizedLookup(norm);
}

export function translate(text: string): string {
  if (!text) return text;
  const cached = translateCache.get(text);
  if (cached !== undefined) return cached;
  const out = lookupTranslation(text) ?? text;
  if (translateCache.size > 5000) translateCache.clear(); // نصوص ديناميكية كثيرة: حد أعلى للذاكرة
  translateCache.set(text, out);
  return out;
}

// ↔ للكود خارج React (lib/…): اللغة الحالية بدون hook.
export function getCurrentLanguage(): Language {
  return language;
}

export function useLanguage() {
  const lang = useSyncExternalStore(subscribe, getSnapshot);
  const t = useCallback((text: string) => (lang === "en" ? translate(text) : text), [lang]);

  useEffect(() => {
    if (hydrationStarted) return;
    hydrationStarted = true;
    AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved === "ar" || saved === "en") {
        language = saved;
        applyWebDirection(saved);
        emit();
      }
    }).catch(() => {});
  }, []);

  return { language: lang, setLanguage, toggleLanguage, changeLanguage, t };
}

// Exported for app/_layout.tsx's startup sequence — applies the correct RTL
// setting for the persisted language BEFORE first paint, with no restart
// needed since nothing has rendered yet.
export async function applyPersistedRTLAtStartup() {
  const saved = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  const lang: Language = saved === "en" ? "en" : "ar";
  language = lang;
  // ↔ الويب: نضبط dir/lang بس — بدون forceRTL ولا reload (كان سبب حلقة التحميل الدائم).
  if (Platform.OS === "web") {
    applyWebDirection(lang);
    return;
  }
  const wantsRTL = isRTLLanguage(lang);
  if (I18nManager.isRTL !== wantsRTL) {
    I18nManager.allowRTL(wantsRTL);
    I18nManager.forceRTL(wantsRTL);
    // First-ever launch (or a launch right after the native RTL flag
    // itself changed): still needs one reload for native to pick it up.
    try {
      if (!(await reloadAllowed())) return; // حارس: ما نعيدش التشغيل فى حلقة
      await Updates.reloadAsync();
    } catch {
      // No expo-updates runtime available — fall back to whatever
      // I18nManager already had; the persisted preference will still
      // apply correctly starting from the *next* cold start.
    }
  }
}
