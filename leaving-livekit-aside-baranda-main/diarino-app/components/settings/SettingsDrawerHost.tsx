import { useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { closeSettingsDrawer, useSettingsDrawerOpen } from "../../lib/settingsDrawer";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { rowStartingAt, topActionsSide } from "../../lib/rtl";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { SettingsPanel } from "./SettingsPanel";

// ↔ القائمة الجانبية المنزلقة للإعدادات (☰ فى الشريط العلوى لصفحة القائمة): تنزلق من جهة الزر (اليمين بالعربية، اليسار بالإنجليزية)
//   وتحوى محتوى الإعدادات كاملًا (SettingsPanel) بنفس الوظائف.
//   مبنية كغطاء absolute داخل التطبيق (لا Modal — نافذة Modal المنفصلة كانت تُلغى معها منطقة التمرير على أندرويد APK) وبارتفاع صريح بالبكسل
//   مقيس من الغطاء نفسه، فيعمل التمرير العمودى حتى آخر خيار على كل المقاسات. زر الرجوع بأندرويد يغلقها. مضيف واحد فى app/_layout.tsx.
export function SettingsDrawerHost() {
  const open = useSettingsDrawerOpen();
  const { language } = useLanguage();
  const colors = useThemeColors();
  const { height: winH, width: winW } = useWindowDimensions();
  const [mounted, setMounted] = useState(false);
  const [layoutH, setLayoutH] = useState(0);
  const progress = useRef(new Animated.Value(0)).current;
  const side = topActionsSide(language);
  const drawerW = Math.min(340, Math.round(winW * 0.86));

  useEffect(() => {
    if (open) {
      setMounted(true);
      Animated.timing(progress, { toValue: 1, duration: 240, useNativeDriver: true }).start();
    } else if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: 200, useNativeDriver: true }).start(({ finished }) => { if (finished) setMounted(false); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || Platform.OS === "web") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { closeSettingsDrawer(); return true; });
    return () => sub.remove();
  }, [open]);

  if (!mounted) return null;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [side === "right" ? drawerW : -drawerW, 0] });
  const h = layoutH || winH;

  return (
    <View style={[styles.root, { flexDirection: rowStartingAt(side) }]} onLayout={(e) => setLayoutH(e.nativeEvent.layout.height)}>
      {/* ↔ الويب: الارتفاع من الـ flex نفسه (alignSelf: stretch + flex داخل SettingsPanel) بدل ارتفاع مقيس بالبكسل — القياس كان يُنتج منطقة تمرير فارغة داخل القائمة
          على react-native-web (العنوان وزر X فقط). أندرويد/آيفون/APK: كما كانوا (ارتفاع صريح مقيس). */}
      <Animated.View style={[styles.sidebar, { width: drawerW, backgroundColor: colors.background, transform: [{ translateX }] }, Platform.OS === "web" ? { alignSelf: "stretch", minHeight: 0 } : { height: h }]}>
        <SettingsPanel embedded height={h} onClose={closeSettingsDrawer} />
      </Animated.View>
      <Animated.View style={[styles.backdropWrap, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={closeSettingsDrawer} accessibilityLabel="إغلاق القائمة" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, elevation: 1000 },
  backdropWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sidebar: { overflow: "hidden", elevation: 12, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
});
