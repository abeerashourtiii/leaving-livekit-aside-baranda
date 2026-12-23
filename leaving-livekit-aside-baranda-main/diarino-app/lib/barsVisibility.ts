import { Animated, Platform } from "react-native";

// ↔ إخفاء/إظهار أشرطة صفحة البحث أثناء السكرول (الشريط العلوى + شريط البحث والفلترة + شريط التنقل السفلى) بأسلوب YouTube Shorts.
//   قيمة واحدة مشتركة: 0 = ظاهرة، 1 = مخفية. صفحة البحث تحرّكها، والشريط السفلى (app/(tabs)/_floating-tab-bar.tsx) وأشرطتها تتبعها.
//   المحرّك الأصلى (native driver) على الموبايل، وجافاسكربت على الويب. نستعملها دائمًا بنفس الطريقة (لا خلط بين المحرّكين).
export const barsHidden = new Animated.Value(0);
const useNative = Platform.OS !== "web";
let target = 0;

export function setBarsHidden(hidden: boolean) {
  const next = hidden ? 1 : 0;
  if (target === next) return;
  target = next;
  Animated.timing(barsHidden, { toValue: next, duration: 220, useNativeDriver: useNative }).start();
}

/** إظهار فورى بلا حركة (عند مغادرة صفحة البحث أو تبديل طريقة العرض). */
export function resetBars() {
  target = 0;
  barsHidden.stopAnimation();
  barsHidden.setValue(0);
}

const SHOW_DELTA = 6;   // تمرير للأعلى بهذا المقدار يُظهرها
const HIDE_DELTA = 10;  // تمرير للأسفل بهذا المقدار (بعد تجاوز ارتفاع الأشرطة) يخفيها

/**
 * يحوّل أحداث السكرول إلى إخفاء/إظهار. offsetY = موضع السكرول الحالى، hideAfter = أقل موضع يبدأ منه الإخفاء (ارتفاع الشريط العلوى).
 * الحالة (آخر موضع + المقدار المتراكم) داخل الكائن المُعاد، فلكل شاشة نسختها.
 */
export function createBarsScrollHandler(getHideAfter: () => number) {
  let last = 0;
  let acc = 0;
  return (offsetY: number) => {
    const y = Math.max(0, offsetY);
    const dy = y - last;
    last = y;
    if (y <= 0) { acc = 0; setBarsHidden(false); return; } // الوصول لأعلى القائمة
    // نجمع الحركة فى نفس الاتجاه فقط (تغيّر الاتجاه يصفّر المتراكم) لتفادى الاهتزاز.
    acc = (dy > 0) === (acc > 0) || acc === 0 ? acc + dy : dy;
    if (acc <= -SHOW_DELTA) { setBarsHidden(false); acc = 0; }
    else if (acc >= HIDE_DELTA && y > getHideAfter()) { setBarsHidden(true); acc = 0; }
  };
}

/**
 * ↔ v60: نسخة عامة من createBarsScrollHandler لأى شاشة: نفس العتبات بالضبط (HIDE_DELTA / SHOW_DELTA / الوصول لأعلى)،
 *   لكنها تستدعى setHidden الممرَّرة (قيمة الشاشة المحلية أو setBarsHidden المشتركة مع الشريط السفلى) بدل الدالة المشتركة وحدها.
 *   لا تغيّر أى سلوك لصفحة البحث (تستعمل createBarsScrollHandler كما هى).
 */
export function createScrollDirectionHandler(getHideAfter: () => number, setHidden: (hidden: boolean) => void) {
  let last = 0;
  let acc = 0;
  return (offsetY: number) => {
    const y = Math.max(0, offsetY);
    const dy = y - last;
    last = y;
    if (y <= 0) { acc = 0; setHidden(false); return; }
    acc = (dy > 0) === (acc > 0) || acc === 0 ? acc + dy : dy;
    if (acc <= -SHOW_DELTA) { setHidden(false); acc = 0; }
    else if (acc >= HIDE_DELTA && y > getHideAfter()) { setHidden(true); acc = 0; }
  };
}
