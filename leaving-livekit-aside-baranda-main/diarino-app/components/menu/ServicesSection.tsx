import { useCallback, useEffect } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { router, type Href } from "expo-router";
import Svg, { Path } from "react-native-svg";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useMyCompany } from "../../lib/hooks/useCompanies";
import { redirectGuestToLogin } from "../../lib/guestGate";
import { showGuestLoginPrompt } from "../shared/GuestLoginPrompt";
import { showToast } from "../shared/Toast";

// ↔ قسم «الخدمات» فى صفحة القائمة (إعادة تصميم Bento Grid): لم يعد شريطًا/حاوية متحركة (Carousel) —
//   صار عنوانًا بارزًا («الخدمات») تتبعه مباشرة بطاقات الأنشطة الخمس موزّعة على الصفحة بأحجام متفاوتة (components/menu/ServiceCard.tsx)،
//   وبعدها زر «أضف شركتك (+)». البطاقات صفوف فى menu_items (الترتيب/الحجم/التفعيل/الصورة من «أيقونات صفحة القائمة»)،
//   والضغط على بطاقة يفتح /services/<التصنيف> (دليل الشركات المسجّلة تحت النشاط) كما كان تمامًا.
//   هذا الملف يحوى: ServicesHeading (العنوان) + AddCompanyButton (الزر) + usePendingAddCompany (إكمال نية «أضف شركتك» بعد تسجيل الدخول).
const PENDING_ADD_KEY = "shahir:pending-add-company";
const PENDING_ADD_TTL_MS = 20 * 60 * 1000;

// ثيمة القسم (أزرق): نفس لون كروت الخدمات القديمة.
export const SERVICES_BLUE = "#1E5AA8";

// ↔ عنوان القسم: شارة زرقاء بنص أبيض عريض + خط رفيع يملأ باقى العرض. الصف بـ flexDirection العادى فينعكس تلقائيًا مع RTL/LTR على كل المنصات.
export function ServicesHeading({ title }: { title?: string }) {
  const { t } = useLanguage();
  const colors = useThemeColors();
  return (
    <View style={styles.headingRow} accessibilityRole="header">
      <View style={styles.headingPill}>
        <Text style={styles.headingText}>{t(title?.trim() || "الخدمات")}</Text>
      </View>
      <View style={[styles.headingLine, { backgroundColor: colors.isDark ? "#2D4A73" : "#9DBDE6" }]} />
    </View>
  );
}

// ↔ يكمل نية «أضف شركتك» بعد تسجيل الدخول (الزائر ضغط الزر ← سجّل ← يُفتح له نموذج الشركة تلقائيًا أول مرة يفتح فيها القائمة).
//   يُستدعى مرة واحدة من شاشة القائمة (وليس من الزر) كى يعمل حتى لو الزر غير معروض لحظتها.
export function usePendingAddCompany() {
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  useEffect(() => {
    if (isGuest || !user?.id) return;
    let cancelled = false;
    void AsyncStorage.getItem(PENDING_ADD_KEY)
      .then(async (v) => {
        if (cancelled || !v) return;
        await AsyncStorage.removeItem(PENDING_ADD_KEY).catch(() => {});
        const at = Number(v);
        if (!Number.isFinite(at) || Date.now() - at > PENDING_ADD_TTL_MS) return;
        router.push("/company-form" as Href);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isGuest, user?.id]);
}

// ↔ زر «أضف شركتك (+)» أسفل بطاقات الخدمات: نفس منطق الزر القديم بالضبط (زائر ← نافذة تسجيل الدخول ثم نموذج الشركة؛ صاحب شركة ← إدارة شركتي؛ غيره ← نموذج الإضافة).
export function AddCompanyButton() {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: myCompany } = useMyCompany(isGuest ? undefined : user?.id);

  const openAddCompany = useCallback(() => {
    if (isGuest) {
      showGuestLoginPrompt("company", () => {
        void AsyncStorage.setItem(PENDING_ADD_KEY, String(Date.now())).catch(() => {});
        void redirectGuestToLogin(null);
      });
      return;
    }
    if (myCompany) {
      showToast(t("لديك شركة مسجّلة بالفعل — يمكنك إدارتها"));
      router.push("/my-company" as Href);
      return;
    }
    router.push("/company-form" as Href);
  }, [isGuest, myCompany, t]);

  const bg = colors.isDark ? "#15243A" : "#F2F7FD";
  return (
    <View style={styles.addWrap}>
      <Pressable
        style={[styles.addBtn, { backgroundColor: bg, borderColor: SERVICES_BLUE }]}
        onPress={openAddCompany}
        accessibilityRole="button"
        accessibilityLabel={t("أضف شركتك")}
      >
        <View style={styles.plusCircle}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3.2} strokeLinecap="round">
            <Path d="M12 5v14M5 12h14" />
          </Svg>
        </View>
        <Text style={[styles.addText, { color: colors.isDark ? "#DCE9FB" : SERVICES_BLUE }]} numberOfLines={1}>{t("أضف شركتك")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  headingRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, marginBottom: 2 },
  headingPill: {
    backgroundColor: SERVICES_BLUE, borderRadius: 999, paddingHorizontal: 26, paddingVertical: 6,
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  headingText: { color: "white", fontSize: 18, fontWeight: "900", textAlign: "center" },
  headingLine: { flex: 1, height: 2, borderRadius: 1 },
  addWrap: { alignItems: "center", marginTop: 2, marginBottom: 6 },
  // ↔ minWidth + flexShrink:0 + نص بسطر واحد غير قابل للانكماش فلا تختفى كلمة «شركتك» على أى مقاس/منصة.
  addBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 2, borderRadius: 999,
    paddingVertical: 6, paddingStart: 8, paddingEnd: 22, minWidth: 200, flexShrink: 0,
  },
  plusCircle: { width: 26, height: 26, borderRadius: 13, backgroundColor: SERVICES_BLUE, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  addText: { fontSize: 14.5, fontWeight: "900", flexShrink: 0 },
});
