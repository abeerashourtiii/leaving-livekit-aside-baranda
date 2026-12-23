import { Animated, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import type { ReactNode } from "react";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import type { HideOnScroll } from "../../lib/hooks/useHideOnScroll";

// ↔ v60: غلاف الشريط العلوى (الرأس) الذى ينزلق للأعلى عند التمرير للأسفل (راجع lib/hooks/useHideOnScroll.ts). الخلفية = خلفية الثيم لتغطّى المحتوى المار تحتها.
export function HideOnScrollHeader({ hide, children, style }: { hide: HideOnScroll; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useThemeColors();
  return (
    <Animated.View
      onLayout={hide.onHeaderLayout}
      style={[styles.wrap, { backgroundColor: colors.background, transform: [{ translateY: hide.translateY }] }, style]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 20, elevation: 0 },
});
