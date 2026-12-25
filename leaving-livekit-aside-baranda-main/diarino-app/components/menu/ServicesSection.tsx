import { useCallback } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { router, type Href } from "expo-router";
import Svg, { Circle, Path } from "react-native-svg";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { getAuthSnapshot, useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useMyCompany } from "../../lib/hooks/useCompanies";
import { redirectGuestToLogin } from "../../lib/guestGate";
import { SECTION_BLUE } from "../shared/SectionBadge";
import { showToast } from "../shared/Toast";

// ↔ قسم «الخدمات» فى صفحة القائمة (إعادة تصميم Bento Grid): لم يعد شريطًا/حاوية متحركة (Carousel) —
//   صار عنوانًا بارزًا («الخدمات») تتبعه مباشرة بطاقات الأنشطة الخمس موزّعة على الصفحة بأحجام متفاوتة (components/menu/ServiceCard.tsx)،
//   وبعدها زر «أضف شركتك (+)». البطاقات صفوف فى menu_items (الترتيب/الحجم/التفعيل/الصورة من «أيقونات صفحة القائمة»)،
//   والضغط على بطاقة يفتح /services/<التصنيف> (دليل الشركات المسجّلة تحت النشاط) كما كان تمامًا.
//   هذا الملف يحوى: ServicesHeading (العنوان) + AddCompanyButton (الزر).
//   «أضف شركتك»: الزائر/غير المسجَّل يُحوَّل **فورًا** لشاشة تسجيل الدخول (جوجل/بريد) مع حفظ وجهة العودة (/company-form) فيُفتح نموذج الشركة
//   تلقائيًا بعد نجاح الدخول (lib/postLoginRedirect.ts + lib/hooks/usePostLoginRedirect.ts). وشاشة company-form نفسها تحميها بنفس الطريقة.

// ثيمة القسم (أزرق): نفس لون كروت الخدمات وشارة «إعلانات مميزة» (components/shared/SectionBadge.tsx).
export const SERVICES_BLUE = SECTION_BLUE;
const ADD_GREEN = "#0F5C3A";
// ↔ v60: شارة «الخدمات» والخط المجاور لها بنفس أزرق شارة «عقارات في الصدارة» (SECTION_BLUE) بدل التركوازى السابق.
const CHIP_BG = SECTION_BLUE;

// ↔ عنوان القسم: شارة SectionBadge الزرقاء (أيقونة الشبكة + «الخدمات») + خط رفيع يملأ باقى العرض. الصف بـ flexDirection العادى فينعكس تلقائيًا مع RTL/LTR.
export function ServicesHeading({ title }: { title?: string }) {
  const { t } = useLanguage();
  const colors = useThemeColors();
  return (
    <View style={styles.headingRow} accessibilityRole="header">
      {/* ↔ v72 (المرجع 1000677433.jpg): كبسولة خضراء داكنة وسط خطين فاصلين (واحد على كل جانب). */}
      <View style={[styles.headingLine, { backgroundColor: colors.isDark ? "#2D4A73" : "#0F4A2C" }]} />
      <View style={[styles.chip, { backgroundColor: colors.isDark ? "#1E3A5F" : "#0F4A2C" }]}>
        <Text style={styles.chipText}>{t(title?.trim() || "الخدمات")}</Text>
        <View style={styles.chipIcon}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="#FFFFFF">
            <Circle cx={7} cy={7} r={3.2} /><Circle cx={17} cy={7} r={3.2} /><Circle cx={7} cy={17} r={3.2} /><Circle cx={17} cy={17} r={3.2} />
          </Svg>
        </View>
      </View>
      <View style={[styles.headingLine, { backgroundColor: colors.isDark ? "#2D4A73" : "#0F4A2C" }]} />
    </View>
  );
}

// ↔ زر «أضف شركتك (+)» أسفل بطاقات الخدمات: نفس منطق الزر القديم بالضبط (زائر ← نافذة تسجيل الدخول ثم نموذج الشركة؛ صاحب شركة ← إدارة شركتي؛ غيره ← نموذج الإضافة).
export function AddCompanyButton() {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: myCompany } = useMyCompany(isGuest ? undefined : user?.id);

  const openAddCompany = useCallback(() => {
    // ↔ فحص الجلسة لحظة الضغط (لقطة حديثة من حالة الدخول لا نسخة قديمة من الريندر): زائر (is_anonymous) أو بلا جلسة ← شاشة الدخول فورًا مع العودة للنموذج.
    const current = getAuthSnapshot().user ?? user;
    if (!current || current.is_anonymous) {
      void redirectGuestToLogin(null, "/company-form");
      return;
    }
    if (myCompany) {
      showToast(t("لديك شركة مسجّلة بالفعل — يمكنك إدارتها"));
      router.push("/my-company" as Href);
      return;
    }
    router.push("/company-form" as Href);
  }, [user, myCompany, t]);

  // ↔ v34: زر «أضف شركتك» بإطار أخضر داكن وأيقونة + خضراء (بدل الأزرق).
  const bg = colors.isDark ? "#15243A" : "#FFFFFF";
  return (
    <View style={styles.addWrap}>
      <Pressable
        style={[styles.addBtn, { backgroundColor: bg, borderColor: ADD_GREEN }]}
        onPress={openAddCompany}
        accessibilityRole="button"
        accessibilityLabel={t("أضف شركتك")}
      >
        <View style={styles.plusCircle}>
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3.2} strokeLinecap="round">
            <Path d="M12 5v14M5 12h14" />
          </Svg>
        </View>
        <Text style={[styles.addText, { color: colors.isDark ? "#DCE9FB" : "#0F3D2A" }]} numberOfLines={1}>{t("أضف شركتك")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  headingRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, marginBottom: 2 },
  headingLine: { flex: 1, height: 1.5, borderRadius: 2 },
  chip: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: CHIP_BG, borderRadius: 999, paddingVertical: 8, paddingStart: 22, paddingEnd: 8 },
  chipText: { color: "white", fontSize: 18, fontWeight: "900" },
  chipIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  addWrap: { alignItems: "center", marginTop: 2, marginBottom: 6 },
  // ↔ minWidth + flexShrink:0 + نص بسطر واحد غير قابل للانكماش فلا تختفى كلمة «شركتك» على أى مقاس/منصة.
  addBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 2, borderRadius: 999,
    paddingVertical: 6, paddingStart: 8, paddingEnd: 22, minWidth: 200, flexShrink: 0,
  },
  plusCircle: { width: 26, height: 26, borderRadius: 13, backgroundColor: ADD_GREEN, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  addText: { fontSize: 14.5, fontWeight: "900", flexShrink: 0 },
});
