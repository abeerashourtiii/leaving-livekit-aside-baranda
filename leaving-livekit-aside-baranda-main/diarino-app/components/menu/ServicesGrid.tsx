import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { useLanguage } from "../../lib/hooks/useLanguage";
import type { MenuItem } from "../../lib/hooks/useMenuItems";
import { cldOptimized } from "../../lib/cloudinary";
import { serviceCardKey } from "../../lib/menuRows";
import { ServiceArt } from "./ServiceArt";

// ↔ v60: صور الكروت الستة المعتمدة (الخلفية البيضاء 1000675039.jpg) — رسوم Illustration عالية الدقة بلا نص ولا سهم (يرسمهما الكود بلغة التطبيق).
//   تحل محل رسومات SVG المبسّطة (ServiceArt) كصورة افتراضية للكارت؛ صورة الأدمن (image_url) تبقى أولى كما كانت.
const SERVICE_IMAGE: Record<string, number> = {
  development: require("../../assets/services/v60_development.jpg"),
  finishing: require("../../assets/services/v60_finishing.jpg"),
  marketing: require("../../assets/services/v60_marketing.jpg"),
  supplies: require("../../assets/services/v60_supplies.jpg"),
  moving: require("../../assets/services/v60_moving.jpg"),
};

// ↔ بطاقات الأنشطة فى «الخدمات» (تصميم v58): عمودان — العمود الأول (يمين فى العربية): كارتان كبيران (التطوير ثم التشطيبات)، والعمود الثانى:
//   3 كروت أصغر (التسويق ثم اللوازم ثم الونش)؛ العمودان بارتفاع واحد فتتساوى الحواف السفلية. كل كارت: تدرّج لونى + إطار فاتح + رسمة SVG + اسم النشاط
//   (بلغة التطبيق) + سهم دائرى. صورة يرفعها الأدمن للكارت/التصنيف تحل محل الرسمة (يبقى باقى الشكل). الضغط يفتح /services/<التصنيف> كما كان.
type Look = { colors: [string, string]; rim: string; title: "top" | "bottom"; arrow: string; arrowSide: "start" | "end" };
const LOOK: Record<string, Look> = {
  development: { colors: ["#103C63", "#0A2744"], rim: "#E9DDB0", title: "top", arrow: "#E9DDB0", arrowSide: "end" },
  finishing: { colors: ["#8DA17E", "#6E8566"], rim: "#D3DEC9", title: "top", arrow: "#EEF3E8", arrowSide: "end" },
  marketing: { colors: ["#C26A50", "#A9513A"], rim: "#EDC0AE", title: "top", arrow: "#F7DCD0", arrowSide: "start" },
  supplies: { colors: ["#12595F", "#0A3F4A"], rim: "#58959C", title: "bottom", arrow: "#9ED0D6", arrowSide: "start" },
  moving: { colors: ["#3D5A78", "#28425C"], rim: "#7E98B3", title: "bottom", arrow: "#BFD2E4", arrowSide: "start" },
};
const FALLBACK: Look = { colors: ["#2B5C8F", "#1B3F66"], rim: "#BCD2E8", title: "top", arrow: "#DCE9F5", arrowSide: "start" };

function Tile({ item, adminImage, onPress }: { item: MenuItem; adminImage: string | null; onPress: () => void }) {
  const { t } = useLanguage();
  const key = serviceCardKey(item) ?? "";
  const look = LOOK[key] ?? FALLBACK;
  const bottom = look.title === "bottom";
  const bundled = SERVICE_IMAGE[key];
  return (
    <View style={[styles.shell, { borderColor: look.rim }]}>
      <Pressable style={styles.inner} onPress={onPress} accessibilityRole="button" accessibilityLabel={t(item.title)}>
        <LinearGradient colors={look.colors} style={StyleSheet.absoluteFill} />
        {adminImage ? (
          <Image source={{ uri: cldOptimized(adminImage, "w_800,q_auto,f_auto") }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : bundled ? (
          <Image source={bundled} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="center" transition={150} />
        ) : (
          <View style={[styles.art, bottom ? styles.artTop : styles.artBottom]} pointerEvents="none">
            <ServiceArt k={key} />
          </View>
        )}
        <View style={[styles.titleBox, bottom ? styles.titleBottom : styles.titleTop, bottom && (look.arrowSide === "start" ? { paddingStart: 40, paddingEnd: 4 } : { paddingEnd: 40, paddingStart: 4 })]} pointerEvents="none">
          <Text style={[styles.title, { textAlign: "center" }]} numberOfLines={3}>{t(item.title)}</Text>
        </View>
        <View style={[styles.arrow, look.arrowSide === "end" ? { end: 9 } : { start: 9 }, { borderColor: look.arrow }]} pointerEvents="none">
          <Svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke={look.arrow} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M7 17L17 7M9 7h8v8" />
          </Svg>
        </View>
      </Pressable>
    </View>
  );
}

export function ServicesGrid({
  start, end, width, onPress, adminImageFor,
}: {
  start: MenuItem[]; end: MenuItem[]; width: number;
  onPress: (item: MenuItem) => void; adminImageFor: (item: MenuItem) => string | null;
}) {
  const h = Math.round((width > 0 ? width : 362) * 0.98);
  const col = (items: MenuItem[]) => (
    <View style={styles.col}>
      {items.map((it) => (
        <View key={it.id} style={{ flex: 1 }}>
          <Tile item={it} adminImage={adminImageFor(it)} onPress={() => onPress(it)} />
        </View>
      ))}
    </View>
  );
  return (
    <View style={[styles.grid, { height: h }]}>
      {start.length > 0 && col(start)}
      {end.length > 0 && col(end)}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", gap: 12 },
  col: { flex: 1, gap: 12 },
  shell: {
    flex: 1, borderRadius: 22, borderWidth: 2.5,
    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  inner: { flex: 1, borderRadius: 19, overflow: "hidden" },
  art: { position: "absolute", left: 8, right: 8 },
  artBottom: { top: "26%", bottom: 6 },
  artTop: { top: 6, bottom: "40%" },
  titleBox: { position: "absolute", left: 10, right: 10 },
  titleTop: { top: 10 },
  titleBottom: { bottom: 10, end: 0, start: 0, left: undefined, right: undefined },
  title: { color: "white", fontSize: 14.5, lineHeight: 20, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.35)", textShadowRadius: 3 },
  arrow: { position: "absolute", bottom: 9, width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)" },
});
