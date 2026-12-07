import { View, Text, Pressable, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { rowStartingAt, topActionsSide } from "../../lib/rtl";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { OffersIcon } from "./OffersIcon";

type Props = {
  title: string;
  notifBadgeCount?: number;
  onOpenNotifications: () => void;
  // ↔ أيقونة «العروض» جنب الجرس (بتظهر لو اتمرّر onOpenOffers) + نقطة حمراء لو فى رسائل عروض جديدة. راجع useOffersTopBar.
  onOpenOffers?: () => void;
  offersBadge?: boolean;
  // ↔ زر ☰ (الإعدادات): يظهر فقط لو اتمرّر onOpenSettings (صفحة القائمة وحدها) — أقصى اليمين فى العربية وأقصى الشمال فى الإنجليزية، قبل الجرس.
  onOpenSettings?: () => void;
};

// ↔ زر الإعدادات ☰ (ثلاث شرطات) رجع هنا لصفحة القائمة فقط (onOpenSettings) ويفتح قائمة جانبية بكامل محتوى الإعدادات؛
//   باقى الصفحات (الريلز/البحث/الطلبات) بلا الزر. كارت «الإعدادات» أُلغى من شبكة القائمة.
//
// ↔ #1 (إعدادات القائمة — العرض الداكن): مشترك بين شاشات كتير (القائمة/
// البحث/الطلبات...)، فتلوينه هنا بتوكينات useThemeColors() بيوسّع تغطية
// الوضع الداكن الحقيقي لكل الشاشات دي مرة واحدة من غير ما نلمس كل ملف
// لوحده.
export function PageTopBar({ title, notifBadgeCount = 0, onOpenNotifications, onOpenOffers, offersBadge = false, onOpenSettings }: Props) {
  const { t, language } = useLanguage();
  const themeColors = useThemeColors();
  // ↔ جرس الإشعارات أعلى اليمين فى العربية وأعلى الشمال فى الإنجليزية (على أندرويد/آيفون/الويب/APK)،
  // والعنوان فى المنتصف. الصف بيبدأ من جهة الجرس: [جرس | عنوان | مساحة فاضية بنفس عرض الجرس].
  const barDirection = rowStartingAt(topActionsSide(language));
  const actionCount = 1 + (onOpenOffers ? 1 : 0) + (onOpenSettings ? 1 : 0);
  return (
    <SafeAreaView edges={["top"]} style={[styles.wrap, { backgroundColor: themeColors.background, borderBottomColor: themeColors.border }]}>
      <View style={[styles.bar, { flexDirection: barDirection }]}>
        {/* ↔ اتجاه مجموعة الأزرار = اتجاه الشريط (أول عنصر عند الحافة الخارجية فى كل المنصات): [☰ | جرس | عروض]. */}
        <View style={[styles.actions, { flexDirection: barDirection }]}>
          {onOpenSettings && (
            <Pressable style={[styles.iconBtn, { backgroundColor: themeColors.surface }]} onPress={onOpenSettings} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("الإعدادات")}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={themeColors.text} strokeWidth={2} strokeLinecap="round">
                <Path d="M4 7h16M4 12h16M4 17h16" />
              </Svg>
            </Pressable>
          )}
          <Pressable style={[styles.iconBtn, { backgroundColor: themeColors.surface }]} onPress={onOpenNotifications} hitSlop={6}>
            <View>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={themeColors.text} strokeWidth={2}>
                <Path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" />
              </Svg>
              {notifBadgeCount > 0 && <View style={styles.badge} />}
            </View>
          </Pressable>
          {onOpenOffers && (
            <Pressable style={[styles.iconBtn, { backgroundColor: themeColors.surface }]} onPress={onOpenOffers} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("العروض")}>
              <View>
                <OffersIcon color={themeColors.text} />
                {offersBadge && <View style={styles.badge} />}
              </View>
            </Pressable>
          )}
        </View>
        <Text style={[styles.title, { color: themeColors.text }]} numberOfLines={1}>{t(title)}</Text>
        {/* المساحة الفاضية بتساوى عرض أيقونات الجهة التانية عشان العنوان يفضل فى المنتصف. */}
        <View style={[styles.sideSpacer, { width: 34 * actionCount + 8 * (actionCount - 1) }]} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: 1 },
  bar: { alignItems: "center", paddingHorizontal: 16, paddingVertical: 10 },
  title: { flex: 1, textAlign: "center", fontSize: 15, fontWeight: "900" },
  sideSpacer: { width: 34 },
  actions: { flexDirection: "row", gap: 8 },
  iconBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: -1, right: -1, width: 8, height: 8, borderRadius: 4, backgroundColor: "#ef4444", borderWidth: 1.5, borderColor: "white" },
});
