import { Animated, View, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { RequestsIcon, MenuIcon as GridIcon, AccountCircleIcon, HomeIcon } from "./_tab-icons";
import { useProfile } from "../../lib/hooks/useProfile";
import { cldOptimized } from "../../lib/cloudinary";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { usePiPActive } from "../../lib/pipState";
import { FLOATING_TAB_BAR_MARGIN } from "../../lib/uiConstants";
import { barsHidden } from "../../lib/barsVisibility";

// ↔ شريط المهام السفلي — التصميم المرجعي:
//   * كبسولة داكنة (pill) فيها 3 أيقونات: قائمة / طلبات / إدارة الحساب (أيقونة «الريلز الرئيسية» أُزيلت — عارض الريلز يُفتح كاملًا من البحث وغيره).
//   * «إدارة الحساب»: أيقونة شخص داخل دائرة، أو صورة البروفايل الدائرية (avatar_url) بحلقة عند فتح الحساب.
//   * زر البحث دائرة داكنة *منفصلة* بجانب الكبسولة (مش جواها).
//   * الشريط كله "بيطفو" فوق محتوى الصفحة (position: absolute) — الصفحة
//     بتتمرّر تحته، وكل شاشة رئيسية (بحث / ريلز / قائمة / طلبات) عندها
//     paddingBottom كفاية عشان آخر عنصر يقدر يظهر فوقه.
//   * الشريط دايمًا *فوق* شريط تنقّل النظام (أزرار/إيماءات أندرويد وآيفون):
//     bottom = insets.bottom + هامش، فمش بيتغطّى بيه على أي جهاز.
//
// الاتجاه: flexDirection العادي (من غير أي إلغاء لـ auto-mirroring) — الترتيب
// فى JSX هو (بحث، ثم كبسولة [قائمة، طلبات، حساب]) فى RTL بيبان من
// اليمين لليسار: بحث ← قائمة ← طلبات ← إدارة الحساب (حساب | طلبات | قائمة | بحث من اليسار لليمين، كالمرجع).
// وفى LTR بينعكس تلقائيًا: Search ⬅ Menu ⬅ Requests ⬅ Account.
//
// نفس الكومبوننت مشترك بين كل التابات (app/(tabs)/_layout.tsx → prop
// `tabBar`) فالتصميم واحد على كل الصفحات الرئيسية، وعلى الأندرويد
// والآيفون والويب وبناء الـ APK بنفس الكود بدون أي شرط منصة.
//
// ↔ قاعدة تثيم الوسائط (docs/deferred-tasks.md): الشريط ده chrome عام له
// خلفية عتمة + ظل خاصين بيه دايمًا، فألوانه آمنة فوق أي فيديو ريلز.
// ↔ v72: فى الوضع الفاتح الشريط فاتح (أبيض بحد ناعم وأيقونات خضراء داكنة) ليتناسق مع الخلفية الجديدة؛ فى الداكن كما كان.
const PILL_LIGHT = "#FFFFFF";
const PILL_DARK = "#26262A";
const ICON = "#C9B48F";
const ICON_ACTIVE = "#F6E7C4";
const ACTIVE_BG = "rgba(246,231,196,0.16)";
const L_ICON = "#6B7A70";
const L_ICON_ACTIVE = "#1B6B58";
const L_ACTIVE_BG = "rgba(27,107,88,0.12)";
const L_BORDER = "#DDE5D8";

// ↔ الهامش الأفقي (تقريبًا 1 سم = ~38dp، dp بيتحسب تلقائيًا حسب كثافة
// الشاشة) متماثل من الجهتين.
const EDGE_MARGIN = 38;
const BAR_H = 52;
const GAP = 12;
const ICON_SIZE = 24;

export function FloatingTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const themeColors = useThemeColors();
  const { t } = useLanguage();
  const dk = themeColors.isDark;
  const bg = dk ? PILL_DARK : PILL_LIGHT;
  const iconC = dk ? ICON : L_ICON;
  const iconOn = dk ? ICON_ACTIVE : L_ICON_ACTIVE;
  const hlOnStyle = dk ? styles.hlOn : { backgroundColor: L_ACTIVE_BG };
  const edge = dk ? null : { borderWidth: 1, borderColor: L_BORDER };
  const softShadow = dk ? null : { shadowOpacity: 0.12, shadowRadius: 10, elevation: 6 };
  const activeName = state.routes[state.index]?.name;
  const { profile } = useProfile();
  const avatar = profile?.avatarUrl ? cldOptimized(profile.avatarUrl, "w_96,h_96,c_fill,q_auto,f_auto") : null;

  function go(routeName: string) {
    const route = state.routes.find((r) => r.name === routeName);
    if (!route) return;
    const isFocused = state.routes[state.index].name === routeName;
    const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (!isFocused && !event.defaultPrevented) {
      navigation.navigate(route.name);
    }
  }

  // ↔ PiP: شريط التبويب مايظهرش فى النافذة العائمة (الريل لوحده).
  const pip = usePiPActive();
  if (pip) return null;

  // ↔ فى صفحة البحث ينزلق الشريط للأسفل خارج الشاشة أثناء التمرير للأسفل ويعود عند التمرير للأعلى (lib/barsVisibility.ts). فى باقى الصفحات القيمة 0 دائمًا.
  const hideBy = BAR_H + insets.bottom + FLOATING_TAB_BAR_MARGIN + 24;
  const translateY = barsHidden.interpolate({ inputRange: [0, 1], outputRange: [0, hideBy] });
  return (
    <Animated.View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + FLOATING_TAB_BAR_MARGIN, transform: [{ translateY }] }]}>
      <View style={styles.row} pointerEvents="box-none">
        {/* زر «الرئيسية» (أيقونة بيت) — دائرة منفصلة؛ الرئيسية = صفحة البحث سابقًا ويفتح التطبيق عليها */}
        <Pressable
          style={[styles.searchBtn, { backgroundColor: bg }, edge, softShadow]}
          onPress={() => go("search")}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t("الرئيسية")}
        >
          <View style={[styles.hl, activeName === "search" && hlOnStyle]}>
            <HomeIcon color={activeName === "search" ? iconOn : iconC} size={ICON_SIZE} />
          </View>
        </Pressable>

        {/* الكبسولة: قائمة / طلبات / إدارة الحساب */}
        <View style={[styles.pill, { backgroundColor: bg }, edge, softShadow]}>
          <TabButton onPress={() => go("menu")} active={activeName === "menu"} label={t("القائمة")} hlOn={hlOnStyle}>
            <GridIcon color={activeName === "menu" ? iconOn : iconC} size={ICON_SIZE} />
          </TabButton>
          <TabButton onPress={() => go("requests")} active={activeName === "requests"} label={t("الطلبات")} hlOn={hlOnStyle}>
            <RequestsIcon color={activeName === "requests" ? iconOn : iconC} size={ICON_SIZE} />
          </TabButton>
          <TabButton onPress={() => go("account")} active={activeName === "account"} label={t("إدارة الحساب")} hlOn={hlOnStyle}>
            {avatar ? (
              <View style={[styles.avatarRing, activeName === "account" && { borderColor: iconOn }]}>
                <Image source={{ uri: avatar }} style={styles.avatarImg} contentFit="cover" />
              </View>
            ) : (
              <AccountCircleIcon color={activeName === "account" ? iconOn : iconC} size={ICON_SIZE} />
            )}
          </TabButton>
        </View>
      </View>
    </Animated.View>
  );
}

function TabButton({
  children, onPress, active, label, hlOn,
}: { children: React.ReactNode; onPress: () => void; active: boolean; label: string; hlOn: object }) {
  return (
    <Pressable style={styles.tabBtn} onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[styles.hl, active && hlOn]}>{children}</View>
    </Pressable>
  );
}

const shadow = {
  shadowColor: "#000",
  shadowOpacity: 0.28,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 6 },
  elevation: 12,
} as const;

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: EDGE_MARGIN, right: EDGE_MARGIN },
  row: { flexDirection: "row", alignItems: "center", gap: GAP },
  pill: {
    flex: 1, height: BAR_H, borderRadius: BAR_H / 2,
    flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 6,
    ...shadow,
  },
  searchBtn: {
    width: BAR_H, height: BAR_H, borderRadius: BAR_H / 2, alignItems: "center", justifyContent: "center",
    ...shadow,
  },
  tabBtn: { flex: 1, height: "100%", alignItems: "center", justifyContent: "center" },
  // خلفية خفيفة خلف الأيقونة النشطة فقط (بدون أي تأثير على حجم/مكان الأيقونات).
  hl: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  hlOn: { backgroundColor: ACTIVE_BG },
  // صورة البروفايل الدائرية: حلقة شفافة دائمًا (فلا يتحرك الحجم) وتضىء بلون الأيقونة النشطة عند فتح الحساب.
  avatarRing: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: "transparent", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  avatarRingOn: { borderColor: ICON_ACTIVE },
  avatarImg: { width: 28, height: 28, borderRadius: 14 },
});
