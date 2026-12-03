import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

// ↔ شارة عنوان قسم موحّدة فى صفحة القائمة: كبسولة زرقاء + أيقونة بيضاء داخل دائرة شفافة + نص أبيض عريض.
//   تُستخدم لعنوان «الخدمات» (lg + أيقونة الشبكة) ولشارة «عقارات في الصدارة» فى قسم «إعلانات مميزة» (md + أيقونة النجمة)
//   فيظهر القسمان بنفس الهوية واللون على أندرويد/آيفون/ويب/APK (كله مرسوم بالكود: View/Text/SVG بلا صور ولا خطوط خاصة).
// ↔ v34: الكحلى الملكى الداكن (Royal Navy) لشارة «الخدمات» وشارة «عقارات في الصدارة» معًا (تناغم بصرى).
export const SECTION_BLUE = "#0B3A7A";

export type SectionBadgeIcon = "grid" | "star";

export function SectionBadge({
  label, icon, size = "md", style,
}: {
  label: string;
  icon: SectionBadgeIcon;
  size?: "md" | "lg";
  style?: StyleProp<ViewStyle>;
}) {
  const lg = size === "lg";
  const iconPx = lg ? 15 : 12;
  return (
    <View style={[styles.pill, lg ? styles.pillLg : styles.pillMd, style]}>
      <View style={[styles.iconCircle, lg ? { width: 24, height: 24, borderRadius: 12 } : { width: 19, height: 19, borderRadius: 9.5 }]}>
        <Svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="white">
          {icon === "grid" ? (
            <>
              <Rect x={3} y={3} width={7.5} height={7.5} rx={2} />
              <Rect x={13.5} y={3} width={7.5} height={7.5} rx={2} />
              <Rect x={3} y={13.5} width={7.5} height={7.5} rx={2} />
              <Rect x={13.5} y={13.5} width={7.5} height={7.5} rx={2} />
            </>
          ) : (
            <Path d="M12 2.5l2.95 6.1 6.7.9-4.9 4.65 1.2 6.6L12 17.5l-5.95 3.25 1.2-6.6-4.9-4.65 6.7-.9L12 2.5z" />
          )}
        </Svg>
      </View>
      <Text style={[styles.text, lg ? { fontSize: 18 } : { fontSize: 12.5 }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row", alignItems: "center", alignSelf: "flex-start", backgroundColor: SECTION_BLUE, borderRadius: 999,
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  pillLg: { gap: 8, paddingStart: 8, paddingEnd: 20, paddingVertical: 6 },
  pillMd: { gap: 6, paddingStart: 6, paddingEnd: 13, paddingVertical: 4 },
  iconCircle: { backgroundColor: "rgba(255,255,255,0.22)", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  text: { color: "white", fontWeight: "900", flexShrink: 1 },
});
