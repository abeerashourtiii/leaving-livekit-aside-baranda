import { useState } from "react";
import { View, Text, Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { ImageSourcePropType } from "react-native";
import type { MenuItem } from "../../lib/hooks/useMenuItems";
import { serviceCardKey } from "../../lib/menuRows";
import { cldOptimized } from "../../lib/cloudinary";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { rowStartingAt, physicalSide } from "../../lib/rtl";
import { ArrowIcon } from "../ads/AdFlowUi";

// ↔ v72: تصميم صفحة «القائمة» الجديد (المرجع 1000677433.jpg) — كروت بصورة فنية نظيفة (بلا نص ولا أسهم) والنصوص تُرسم بالكود بلغة التطبيق (AR/EN).
//   • HubActions: «انشر عقارك» كارت كبير على اليمين (بداية الصف) + «ابحث عن عقار» و«اطلب عقارك» مكدّسان بجانبه.
//   • HubServicesGrid: 6 كروت بعمودين (التطوير/التسويق، التشطيبات/اللوازم، الونش/الاستشارات القانونية) بلا أسهم.
//   • MenuAdPlaceholder: بانر «مساحة إعلانية» بنص بالكود + زر «اعرف المزيد ←».
//   الوظائف (runAction: مسارات/تسجيل الضيف/Deep links) والبيانات من menu_items كما هى — هنا تغيير شكل فقط. صورة الأدمن (imageUrl) تبقى لها الأولوية إن وُجدت.
const ART: Record<string, ImageSourcePropType> = {
  publish: require("../../assets/menu-hub/art/publish.png"),
  search: require("../../assets/menu-hub/art/search.png"),
  request: require("../../assets/menu-hub/art/request.png"),
  development: require("../../assets/menu-hub/art/development.png"),
  marketing: require("../../assets/menu-hub/art/marketing.png"),
  finishing: require("../../assets/menu-hub/art/finishing.png"),
  supplies: require("../../assets/menu-hub/art/supplies.png"),
  moving: require("../../assets/menu-hub/art/moving.png"),
  legal: require("../../assets/menu-hub/art/legal.png"),
};
const BANNER_ART: ImageSourcePropType = require("../../assets/menu-hub/banner.jpg");
export const HUB_ACTIONS_ID = "__hub_actions__";
// ↔ v73: لون كل كارت مأخوذ من خلفية رسمته (assets/menu-hub/art — نسخ مقصوصة بأطراف ناعمة) فتندمج الرسمة مع الكارت.
const BG: Record<string, [string, string, string]> = {
  publish: ["#2A754D", "#2A754D", "#17613B"], search: ["#125A42", "#125A42", "#0C4A31"], request: ["#115770", "#115770", "#0E4D63"],
  development: ["#0D3D50", "#0D3D50", "#08284A"], marketing: ["#C55D26", "#C55D26", "#AD4B17"], finishing: ["#7F7E44", "#7F7E44", "#5F6E2E"],
  supplies: ["#035556", "#035556", "#03474B"], moving: ["#3A5E71", "#3A5E71", "#2B4B68"], legal: ["#1D3B56", "#1D3B56", "#0F2845"],
};
const RADIUS = 22;
const BANNER_BG = "#F9D6B8";
const GAP = 12;

export function pickHubActions(items: MenuItem[]): { publish: MenuItem; search: MenuItem; request: MenuItem } | null {
  const publish = items.find((i) => i.iconKey === "plus" || /\/publish\/create-listing/.test(i.actionValue));
  const request = items.find((i) => i.iconKey === "chat" || /\/publish\/create-request/.test(i.actionValue));
  const search = items.find((i) => i.iconKey === "search_building");
  if (!publish || !request || !search) return null;
  if (new Set([publish.id, request.id, search.id]).size !== 3) return null;
  return { publish, search, request };
}

// ↔ v73: الكارت = تدفق Flex عادى (الرسمة فى مساحتها والنص فى مساحته) بلا أى position: absolute للنص، وبلا ارتفاع ثابت —
//   minHeight فقط، فيتمدد الكارت مع عدد أسطر النص أو تكبير خط النظام.
function HubCard({ k, item, onPress, children, style }: {
  k: string; item: MenuItem; onPress: () => void; children: React.ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const { t } = useLanguage();
  const colors = BG[k] ?? ["#1E5AA8", "#1E5AA8", "#14407A"];
  const label = [t(item.title), item.subtitle ? t(item.subtitle) : ""].filter(Boolean).join(" — ");
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.card, { backgroundColor: colors[0] }, style]}>
      <LinearGradient colors={colors} locations={[0, 0.6, 1]} style={[StyleSheet.absoluteFill, styles.cardBg]} />
      {children}
    </Pressable>
  );
}

// ↔ مساحة الرسمة: الرسمة المضمّنة تظهر كاملة (contain). صورة الأدمن لها الأولوية، لكن الرسمة المضمّنة تبقى ظاهرة
//   حتى يكتمل تحميلها، وتظل هى المعروضة إن فشل الرابط (سبب محتمل لظهور كارت «انشر عقارك» فارغًا).
function HubArt({ k, imageUri, style }: { k: string; imageUri?: string | null; style: StyleProp<ViewStyle> }) {
  const [status, setStatus] = useState<{ uri: string; ok: boolean } | null>(null);
  const uri = imageUri ? cldOptimized(imageUri) : "";
  const loaded = !!uri && status?.uri === uri && status.ok;
  const failed = !!uri && status?.uri === uri && !status.ok;
  return (
    <View style={style} pointerEvents="none">
      {!loaded && !!ART[k] && <Image source={ART[k]} style={StyleSheet.absoluteFill} contentFit="contain" />}
      {!!uri && !failed && (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={120}
          onLoad={() => setStatus({ uri, ok: true })}
          onError={() => setStatus({ uri, ok: false })}
        />
      )}
    </View>
  );
}

const shadowText = { textShadowColor: "rgba(0,0,0,0.35)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } } as const;

export function HubActions({ width, items, onPress }: { width: number; items: { publish: MenuItem; search: MenuItem; request: MenuItem }; onPress: (i: MenuItem) => void }) {
  const { t } = useLanguage();
  const colW = width > 0 ? (width - GAP) / 2 : 160;
  const { publish, search, request } = items;
  return (
    <View style={styles.row}>
      {/* أول عنصر = بداية الصف (يمين فى العربية): «انشر عقارك» الكبير — يتمدد بارتفاع العمود المجاور */}
      <HubCard k="publish" item={publish} onPress={() => onPress(publish)} style={styles.half}>
        <HubArt k="publish" imageUri={publish.imageUrl} style={[styles.publishArt, { minHeight: Math.round(colW * 0.78) }]} />
        <View style={styles.textBlock}>
          <Text style={[styles.tTitleL, shadowText]}>{t(publish.title)}</Text>
          {!!publish.subtitle && <Text style={styles.tSubCream}>{t(publish.subtitle)}</Text>}
        </View>
      </HubCard>
      <View style={styles.stack}>
        <HubCard k="search" item={search} onPress={() => onPress(search)} style={styles.grow}>
          <HubArt k="search" imageUri={search.imageUrl} style={{ height: Math.round(colW * 0.5) }} />
          <View style={styles.textBlock}>
            <Text style={[styles.tTitleM, shadowText]}>{t(search.title)}</Text>
            {!!search.subtitle && <Text style={styles.tSubCream}>{t(search.subtitle)}</Text>}
          </View>
        </HubCard>
        {/* صف: النص فى جهة والرسمة فى الجهة المقابلة (ينعكس تلقائيًا مع RTL/LTR) */}
        <HubCard k="request" item={request} onPress={() => onPress(request)} style={styles.requestCard}>
          <View style={styles.sideText}>
            <Text style={[styles.tTitleS, shadowText]}>{t(request.title)}</Text>
            {!!request.subtitle && <Text style={styles.tSubCreamS}>{t(request.subtitle)}</Text>}
          </View>
          <HubArt k="request" imageUri={request.imageUrl} style={styles.sideArt} />
        </HubCard>
      </View>
    </View>
  );
}

// ترتيب البطاقات الستة (بداية الصف أولًا): التطوير، التسويق | التشطيبات، اللوازم | الونش، الاستشارات القانونية. أى نشاط إضافى يضيفه الأدمن يأتى بعدها.
const SERVICE_ORDER = ["development", "marketing", "finishing", "supplies", "moving", "legal"];

export function HubServicesGrid({ items, legal, legalLabel, width, onPress, adminImageFor }: {
  items: MenuItem[]; legal: MenuItem | null; legalLabel?: string; width: number; onPress: (i: MenuItem) => void; adminImageFor: (i: MenuItem) => string | null;
}) {
  const { t } = useLanguage();
  const colW = width > 0 ? (width - GAP) / 2 : 160;
  const all = [...items, ...(legal ? [legal] : [])];
  const keyOf = (i: MenuItem) => (i === legal ? "legal" : serviceCardKey(i) ?? "");
  const rank = (i: MenuItem) => { const r = SERVICE_ORDER.indexOf(keyOf(i)); return r < 0 ? 50 : r; };
  const sorted = [...all].sort((a, b) => rank(a) - rank(b));
  const rows: MenuItem[][] = [];
  for (let n = 0; n < sorted.length; n += 2) rows.push(sorted.slice(n, n + 2));
  return (
    <View style={{ gap: GAP }}>
      {rows.map((r, ri) => (
        <View key={ri} style={styles.row}>
          {r.map((item) => {
            const k = keyOf(item);
            const admin = adminImageFor(item);
            const title = item === legal ? (legalLabel || item.title) : item.title;
            return (
              <HubCard key={item.id} k={k} item={item} onPress={() => onPress(item)} style={[styles.half, { minHeight: Math.round(colW * 0.86) }]}>
                <HubArt k={k} imageUri={admin} style={{ height: Math.round(colW * 0.52) }} />
                <View style={[styles.textBlock, styles.svcText]}>
                  <Text style={[styles.tSvc, shadowText]}>{t(title)}</Text>
                </View>
              </HubCard>
            );
          })}
          {r.length === 1 && <View style={styles.half} />}
        </View>
      ))}
    </View>
  );
}

// ↔ بانر «مساحة إعلانية» الثابت (حين لا توجد إعلانات أدمن). v73: يملأ صندوق الإعلانات كاملًا، ومقسوم لمنطقتين: النص والزر على
//   الجهة الهادئة (يسار) والمبنى فى مساحته (يمين) — فلا يقع أى نص فوق المبنى. التخطيط ثابت فيزيائيًا فى اللغتين كما كان.
export function MenuAdPlaceholder({ onPress }: { onPress: () => void }) {
  const { t, language } = useLanguage();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t("مساحة إعلانية")} style={[styles.banner, { flexDirection: rowStartingAt("left") }]}>
      <View style={styles.bannerText} pointerEvents="none">
        <Text style={styles.bannerTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.2}>{t("مساحة إعلانية")}</Text>
        <Text style={styles.bannerSub} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>{t("ضع إعلانك هنا واستهدف آلاف العملاء يوميًا")}</Text>
        <View style={styles.bannerBtn}>
          <ArrowIcon color="white" ltr={language !== "ar"} size={14} />
          <Text style={styles.bannerBtnText} maxFontSizeMultiplier={1.15}>{t("اعرف المزيد")}</Text>
        </View>
      </View>
      <View style={styles.bannerImageArea} pointerEvents="none">
        <Image source={BANNER_ART} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={{ right: "4%", top: "50%" }} />
        <LinearGradient colors={[BANNER_BG, "rgba(249,214,184,0)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.bannerFade, { [physicalSide(true)]: 0 }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // ↔ flex: 1 للأعمدة داخل الصفوف فقط؛ داخل العمود المكدّس نستخدم flexGrow حتى لا ينهار الارتفاع (flexBasis 0).
  row: { flexDirection: "row", gap: GAP },
  half: { flex: 1 },
  stack: { flex: 1, gap: GAP },
  grow: { flexGrow: 1 },
  card: { borderRadius: RADIUS, shadowColor: "#000", shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  cardBg: { borderRadius: RADIUS },
  publishArt: { flexGrow: 1, marginTop: 10, marginHorizontal: 6 },
  textBlock: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 14, alignItems: "center", gap: 3 },
  svcText: { flexGrow: 1, justifyContent: "center" },
  requestCard: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 92, paddingVertical: 12, paddingHorizontal: 8 },
  sideText: { flex: 1.35, gap: 3 },
  sideArt: { flex: 1, alignSelf: "stretch", minHeight: 58 },
  tTitleL: { color: "#FFFFFF", fontSize: 22, fontWeight: "900", textAlign: "center" },
  tTitleM: { color: "#FFFFFF", fontSize: 17, fontWeight: "900", textAlign: "center" },
  tTitleS: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "900", textAlign: "left" },
  tSubCream: { color: "#F1F2C8", fontSize: 12.5, fontWeight: "800", textAlign: "center", lineHeight: 19 },
  tSubCreamS: { color: "#F1F2C8", fontSize: 12, fontWeight: "800", textAlign: "left", lineHeight: 18 },
  tSvc: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "900", textAlign: "center", lineHeight: 21 },
  banner: { width: "100%", flex: 1, borderRadius: 18, overflow: "hidden", backgroundColor: BANNER_BG },
  bannerText: { width: "56%", paddingHorizontal: 10, paddingTop: 8, paddingBottom: 18, alignItems: "center", justifyContent: "center", gap: 4 },
  bannerImageArea: { flex: 1, alignSelf: "stretch" },
  bannerFade: { position: "absolute", top: 0, bottom: 0, width: "22%" },
  bannerTitle: { color: "#0E3B24", fontSize: 21, fontWeight: "900", textAlign: "center" },
  bannerSub: { color: "#1F2A24", fontSize: 12, fontWeight: "800", textAlign: "center", lineHeight: 17 },
  bannerBtn: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#0F4A2C", borderRadius: 999, paddingVertical: 6, paddingHorizontal: 16, marginTop: 2 },
  bannerBtnText: { color: "white", fontSize: 12.5, fontWeight: "900" },
});
