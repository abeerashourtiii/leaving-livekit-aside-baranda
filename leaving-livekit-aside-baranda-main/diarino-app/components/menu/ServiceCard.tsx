import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { useLanguage } from "../../lib/hooks/useLanguage";
import type { MenuItem } from "../../lib/hooks/useMenuItems";
import { cldOptimized } from "../../lib/cloudinary";
import { serviceCardKey } from "../../lib/menuRows";
import { serviceCategoryImage } from "../../lib/companies";
import type { ServiceCategory } from "../../lib/companies";

// ↔ بطاقة نشاط فى قسم «الخدمات» (Bento Grid): صورة النشاط تملأ البطاقة كلها + تدرّج أزرق من الأسفل + اسم النشاط (white, bold) + سهم قطرى صغير.
//   الأبعاد من حجم الصف فى menu_items (item.size): full = عريضة، half = متوسطة، tall = طويلة بارزة — والتخطيط (من يجاور من) فى lib/menuRows.ts.
//   الصورة: صورة البطاقة نفسها (menu_items.image_url من الأدمن) ← صورة التصنيف (service_categories.image_url) ← الصورة المضمّنة فى التطبيق بنفس مفتاح التصنيف
//   ← حرف أول الاسم. الضغط يفتح /services/<التصنيف> (دليل الشركات المسجّلة تحت النشاط) بنفس الوظيفة القديمة.
//   كل شىء (ظل، زوايا، تدرّج) مرسوم بالكود فيظهر بنفس الشكل على أندرويد/آيفون/ويب/APK، والظل على View خارجى منفصل عن overflow:hidden (قيد iOS).
const BLUE = "#1E5AA8";
// ↔ التصميم الجديد (v34/35): الصور المضمّنة (assets/services/*.jpg) صور نظيفة بلا نص مدمج؛ يرسم الكود فوقها تدرّجًا سفليًا بلون كل نشاط
//   + اسم النشاط بلغة التطبيق (AR/EN عبر t()) + سهمًا دائريًا ↗ بحلقة ذهبية + إطارًا ذهبيًا رفيعًا. أما صورة يرفعها الأدمن ({ uri }) فتبقى بالتدرّج
//   الأزرق السابق. كل النصوص من الكود فيُعدَّل الاسم/الترجمة من لوحة الأدمن/القاموس بلا صور جديدة.
const GOLD = "#E3B03B";
function isBundledDesign(image: unknown): boolean {
  return !!image && !(typeof image === "object" && image !== null && "uri" in (image as Record<string, unknown>));
}
// تدرّج النص السفلى لكل نشاط (rgb بلا ألفا): تطوير برتقالى/بنى، تشطيبات عنابى، تسويق أزرق بترولى، لوازم ذهبى/عنبرى، ونش أخضر زمردى.
const TINT: Record<string, string> = {
  development: "150,62,6", finishing: "104,6,72", marketing: "6,66,112", supplies: "158,104,4", moving: "4,92,46",
};

export function serviceCardImageFor(item: MenuItem, category?: Pick<ServiceCategory, "key" | "imageUrl">) {
  if (item.imageUrl) return { uri: cldOptimized(item.imageUrl, "w_800,q_auto,f_auto") };
  const key = serviceCardKey(item);
  if (!key) return null;
  return serviceCategoryImage({ key, imageUrl: category?.imageUrl ?? null });
}

export function ServiceCard({
  item, image, onPress, flex, minHeight,
}: {
  item: MenuItem;
  image: ReturnType<typeof serviceCardImageFor>;
  onPress: () => void;
  flex?: boolean;
  minHeight?: number;
}) {
  const { t, language } = useLanguage();
  // ↔ الإنجليزية — كارت «Real Estate Marketing Companies»: سطران فقط («Real Estate Marketing» ثم «Companies») فى أسفل الكارت فوق التدرج الداكن
  //   (بدل 3 أسطر ترتفع فوق الجزء الأبيض الساطع من الصورة)؛ السطر الأول يتقلّص خطّه تلقائيًا ليتّسع فى سطر واحد. باقى الكروت واللغات كما هى.
  const rawLabel = t(item.title);
  const twoLineEn = language === "en" && serviceCardKey(item) === "marketing" && /\sCompanies$/.test(rawLabel);
  const label = twoLineEn ? rawLabel.replace(/\s+Companies$/, "\nCompanies") : rawLabel;
  const big = item.size === "tall" || item.size === "full";
  const baked = isBundledDesign(image);
  const tint = TINT[serviceCardKey(item) ?? ""] ?? "14,52,104";
  const letter = (item.title.replace(/^شركات\s*/, "").trim()[0] ?? "؟");
  return (
    <View style={[styles.shell, flex ? { flex: 1 } : null, minHeight ? { minHeight } : null]}>
      <Pressable style={styles.inner} onPress={onPress} accessibilityRole="button" accessibilityLabel={t(item.title)}>
        {image ? (
          <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={baked ? "top" : "center"} transition={150} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.placeholder]}>
            <Text style={styles.placeholderLetter}>{letter}</Text>
          </View>
        )}
        <LinearGradient
          pointerEvents="none"
          colors={[`rgba(${tint},0)`, `rgba(${tint},${baked ? 0.5 : 0.55})`, `rgba(${tint},${baked ? 0.9 : 0.94})`]}
          locations={[0.3, 0.68, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.labelRow}>
          <Text style={[styles.label, { fontSize: big ? 15.5 : 13, lineHeight: big ? 21 : 18 }]} numberOfLines={twoLineEn ? 2 : 3} adjustsFontSizeToFit={twoLineEn} minimumFontScale={0.7}>{label}</Text>
          <View style={[styles.chevron, baked && { backgroundColor: "rgba(0,0,0,0.18)", borderColor: "#F2CB5C", borderWidth: 1.5 }]}>
            <Svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
              {/* ↔ سهم قطرى (↗) محايد الاتجاه: يصلح مع RTL/LTR على كل المنصات دون أى قلب. */}
              <Path d="M7 17L17 7M8 7h9v9" />
            </Svg>
          </View>
        </View>
        <View pointerEvents="none" style={[styles.rim, baked && { borderColor: GOLD, borderWidth: 2 }]} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    borderRadius: 22, backgroundColor: BLUE,
    shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: 5,
  },
  inner: { flexGrow: 1, borderRadius: 22, overflow: "hidden", justifyContent: "flex-end", backgroundColor: BLUE },
  placeholder: { backgroundColor: "#8FB3E3", alignItems: "center", justifyContent: "center" },
  placeholderLetter: { color: "white", fontSize: 44, fontWeight: "900" },
  labelRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 12, paddingBottom: 11, paddingTop: 8 },
  label: { flex: 1, color: "white", fontWeight: "900", textAlign: "center" },
  chevron: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.22)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.55)", alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  rim: { ...StyleSheet.absoluteFillObject, borderRadius: 22, borderWidth: 1.5, borderColor: "rgba(143,179,227,0.85)" },
});
