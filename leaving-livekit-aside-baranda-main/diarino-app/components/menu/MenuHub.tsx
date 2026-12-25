import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { ImageSourcePropType } from "react-native";
import type { MenuItem } from "../../lib/hooks/useMenuItems";
import { serviceCardKey } from "../../lib/menuRows";
import { cldOptimized } from "../../lib/cloudinary";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { ArrowIcon } from "../ads/AdFlowUi";

// ↔ v72: تصميم صفحة «القائمة» الجديد (المرجع 1000677433.jpg) — كروت بصورة فنية نظيفة (بلا نص ولا أسهم) والنصوص تُرسم بالكود بلغة التطبيق (AR/EN).
//   • HubActions: «انشر عقارك» كارت كبير على اليمين (بداية الصف) + «ابحث عن عقار» و«اطلب عقارك» مكدّسان بجانبه.
//   • HubServicesGrid: 6 كروت بعمودين (التطوير/التسويق، التشطيبات/اللوازم، الونش/الاستشارات القانونية) بلا أسهم.
//   • MenuAdPlaceholder: بانر «مساحة إعلانية» بنص بالكود + زر «اعرف المزيد ←».
//   الوظائف (runAction: مسارات/تسجيل الضيف/Deep links) والبيانات من menu_items كما هى — هنا تغيير شكل فقط. صورة الأدمن (imageUrl) تبقى لها الأولوية إن وُجدت.
const ART: Record<string, ImageSourcePropType> = {
  publish: require("../../assets/menu-hub/publish.jpg"),
  search: require("../../assets/menu-hub/search.jpg"),
  request: require("../../assets/menu-hub/request.jpg"),
  development: require("../../assets/menu-hub/development.jpg"),
  marketing: require("../../assets/menu-hub/marketing.jpg"),
  finishing: require("../../assets/menu-hub/finishing.jpg"),
  supplies: require("../../assets/menu-hub/supplies.jpg"),
  moving: require("../../assets/menu-hub/moving.jpg"),
  legal: require("../../assets/menu-hub/legal.jpg"),
};
const BANNER_ART: ImageSourcePropType = require("../../assets/menu-hub/banner.jpg");
export const HUB_ACTIONS_ID = "__hub_actions__";
const BG: Record<string, [string, string]> = {
  publish: ["#2A8A55", "#17613B"], search: ["#14684A", "#0C4A31"], request: ["#17708A", "#0E566B"],
  development: ["#0C3B5C", "#08284A"], marketing: ["#E8742E", "#C9561A"], finishing: ["#7BA24A", "#5E8A33"],
  supplies: ["#0F6A70", "#0A4F57"], moving: ["#3B6288", "#2B4B70"], legal: ["#173B5C", "#0F2845"],
};
const RADIUS = 22;
const GAP = 12;

export function pickHubActions(items: MenuItem[]): { publish: MenuItem; search: MenuItem; request: MenuItem } | null {
  const publish = items.find((i) => i.iconKey === "plus" || /\/publish\/create-listing/.test(i.actionValue));
  const request = items.find((i) => i.iconKey === "chat" || /\/publish\/create-request/.test(i.actionValue));
  const search = items.find((i) => i.iconKey === "search_building");
  if (!publish || !request || !search) return null;
  if (new Set([publish.id, request.id, search.id]).size !== 3) return null;
  return { publish, search, request };
}

function HubCard({ k, item, height, onPress, mirrorEn, children, imageUri, style }: {
  k: string; item: MenuItem; height?: number; onPress: () => void; mirrorEn?: boolean; children: React.ReactNode; imageUri?: string | null; style?: object;
}) {
  const { t, language } = useLanguage();
  const colors = BG[k] ?? ["#1E5AA8", "#14407A"];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t(item.title)} style={[styles.card, { height }, style]}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      <Image
        source={imageUri ? { uri: cldOptimized(imageUri) } : ART[k]}
        style={[StyleSheet.absoluteFill, mirrorEn && language === "en" && !imageUri ? { transform: [{ scaleX: -1 }] } : null]}
        contentFit="cover"
        contentPosition="center"
        transition={120}
      />
      {children}
    </Pressable>
  );
}

const shadowText = { textShadowColor: "rgba(0,0,0,0.35)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } } as const;

export function HubActions({ width, items, onPress }: { width: number; items: { publish: MenuItem; search: MenuItem; request: MenuItem }; onPress: (i: MenuItem) => void }) {
  const { t } = useLanguage();
  const colW = width > 0 ? (width - GAP) / 2 : 160;
  const tallH = Math.round(colW * 0.96);
  const searchH = Math.round((tallH - GAP) * 0.6);
  const requestH = tallH - GAP - searchH;
  const { publish, search, request } = items;
  return (
    <View style={styles.row}>
      {/* أول عنصر = بداية الصف (يمين فى العربية): «انشر عقارك» الكبير */}
      <HubCard k="publish" item={publish} height={tallH} onPress={() => onPress(publish)} imageUri={publish.imageUrl} style={{ flex: 1 }}>
        <View style={styles.bottomText}>
          <Text style={[styles.tTitleL, shadowText]} numberOfLines={2}>{t(publish.title)}</Text>
          {!!publish.subtitle && <Text style={styles.tSubCream} numberOfLines={2}>{t(publish.subtitle)}</Text>}
        </View>
      </HubCard>
      <View style={{ flex: 1, gap: GAP }}>
        <HubCard k="search" item={search} height={searchH} onPress={() => onPress(search)} imageUri={search.imageUrl}>
          <View style={styles.bottomText}>
            <Text style={[styles.tTitleM, shadowText]} numberOfLines={1}>{t(search.title)}</Text>
            {!!search.subtitle && <Text style={styles.tSubCream} numberOfLines={2}>{t(search.subtitle)}</Text>}
          </View>
        </HubCard>
        <HubCard k="request" item={request} height={requestH} onPress={() => onPress(request)} mirrorEn imageUri={request.imageUrl}>
          <View style={styles.sideText}>
            <Text style={[styles.tTitleS, shadowText]} numberOfLines={1}>{t(request.title)}</Text>
            {!!request.subtitle && <Text style={styles.tSubCreamS} numberOfLines={2}>{t(request.subtitle)}</Text>}
          </View>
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
      {rows.map((r, ri) => {
        const h = Math.round(colW / (ri === 2 ? 2.6 : 2.3)); // نسب كروت المرجع (347×150 للصفين الأولين، 347×135 للثالث)
        return (
        <View key={ri} style={styles.row}>
          {r.map((item) => {
            const k = keyOf(item);
            const admin = adminImageFor(item);
            const title = item === legal ? (legalLabel || item.title) : item.title;
            const isLegal = k === "legal";
            const art = ART[k];
            return (
              <HubCard key={item.id} k={k} item={item} height={h} onPress={() => onPress(item)} mirrorEn={isLegal} imageUri={admin}>
                {isLegal ? (
                  <View style={styles.legalText}>
                    <Text style={[styles.tTitleM, shadowText, { textAlign: "left" }]} numberOfLines={4}>{t(title)}</Text>
                  </View>
                ) : (
                  <View style={styles.svcBottom}>
                    {!art && <View />}
                    <Text style={[styles.tSvc, shadowText]} numberOfLines={3}>{t(title)}</Text>
                  </View>
                )}
              </HubCard>
            );
          })}
          {r.length === 1 && <View style={{ flex: 1 }} />}
        </View>
        );
      })}
    </View>
  );
}

// ↔ بانر «مساحة إعلانية» الثابت (حين لا توجد إعلانات أدمن): صورة نظيفة + نص بالكود + زر «اعرف المزيد ←». التخطيط ثابت فيزيائيًا (النص يسار والمبنى يمين) فى اللغتين.
export function MenuAdPlaceholder({ onPress }: { onPress: () => void }) {
  const { t, language } = useLanguage();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t("مساحة إعلانية")} style={styles.banner}>
      <Image source={BANNER_ART} style={StyleSheet.absoluteFill} contentFit="cover" />
      <View style={styles.bannerText} pointerEvents="none">
        <Text style={styles.bannerTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t("مساحة إعلانية")}</Text>
        <Text style={styles.bannerSub} numberOfLines={3}>{t("ضع إعلانك هنا واستهدف آلاف العملاء يوميًا")}</Text>
        <View style={styles.bannerBtn}>
          <ArrowIcon color="white" ltr={language !== "ar"} size={16} />
          <Text style={styles.bannerBtnText}>{t("اعرف المزيد")}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: GAP },
  card: { borderRadius: RADIUS, overflow: "hidden", flex: 1, shadowColor: "#000", shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 },
  bottomText: { position: "absolute", start: 8, end: 8, bottom: 12, alignItems: "center", gap: 2 },
  sideText: { position: "absolute", top: 0, bottom: 0, start: 12, width: "52%", justifyContent: "center", gap: 2 },
  legalText: { position: "absolute", top: 0, bottom: 0, start: 12, width: "56%", justifyContent: "center", alignItems: "flex-start" },
  svcBottom: { position: "absolute", start: 8, end: 8, bottom: 9, alignItems: "center" },
  tTitleL: { color: "#FFFFFF", fontSize: 22, fontWeight: "900", textAlign: "center" },
  tTitleM: { color: "#FFFFFF", fontSize: 17, fontWeight: "900", textAlign: "center" },
  tTitleS: { color: "#FFFFFF", fontSize: 16, fontWeight: "900", textAlign: "left" },
  tSubCream: { color: "#E6E7B8", fontSize: 12.5, fontWeight: "800", textAlign: "center", lineHeight: 18 },
  tSubCreamS: { color: "#E6E7B8", fontSize: 12, fontWeight: "800", textAlign: "left", lineHeight: 17 },
  tSvc: { color: "#FFFFFF", fontSize: 15.5, fontWeight: "900", textAlign: "center", lineHeight: 21 },
  banner: { width: "100%", aspectRatio: 3.55, borderRadius: 18, overflow: "hidden", backgroundColor: "#F4C9A0" },
  bannerText: { position: "absolute", left: "6%", top: 0, bottom: 0, width: "44%", alignItems: "center", justifyContent: "center", gap: 3 },
  bannerTitle: { color: "#0E3B24", fontSize: 24, fontWeight: "900", textAlign: "center" },
  bannerSub: { color: "#1F2A24", fontSize: 12.5, fontWeight: "800", textAlign: "center", lineHeight: 18 },
  bannerBtn: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#0F4A2C", borderRadius: 999, paddingVertical: 7, paddingHorizontal: 18, marginTop: 4 },
  bannerBtnText: { color: "white", fontSize: 13, fontWeight: "900" },
});
