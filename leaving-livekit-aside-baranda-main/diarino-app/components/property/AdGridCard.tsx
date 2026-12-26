import { memo, ReactNode } from "react";
import { View, Text, Pressable, PressableProps, StyleSheet } from "react-native";
import { Image } from "expo-image";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { Property, priceText } from "../../lib/types";
import { cardThumbnailUrl } from "../../lib/cloudinary";
import { formatLocationLine } from "../../lib/formatLocation";
import { ReelBackground } from "../reel/ReelBackground";
import { CardVideoPreview } from "./CardVideoPreview";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";

// ↔ كارت الإعلان فى الشبكات ذات العمودين — مصدر واحد للتصميم والحجم فى:
//   • صفحة البحث (app/(tabs)/search.tsx)
//   • صفحة المعلن (app/seller/[id].tsx)
//   • إعلاناتي فى إدارة الحساب (app/(tabs)/account.tsx)
// عشان الكروت تطلع بنفس الحجم بالظبط فى التلات صفحات: العرض flex:1 (نص الصف)
// وارتفاع الصورة ثابت، ومحتوى الكارت واحد (النوع، السعر، المحافظة · المنطقة،
// الغرف والمساحة). كل صفحة بتضيف أزرارها هى عن طريق الـ slots:
//   topStart    : أعلى الصورة من جهة البداية (مقارنة / إعجاب ومفضلة / ⋮)
//   bottomStart : أسفل الصورة من جهة البداية (شارة التثبيت / حالة المراجعة)
// ↔ وضع «الشبكة» بأسلوب YouTube Shorts: صورة عمودية تملأ الكارت كاملًا (نسبة 2:3) بلا صندوق أبيض سفلى، والبيانات فوق الصورة
//   على تدرّج أسود شفاف (3 أسطر: العنوان ← 📍 المحافظة - الحي ← السعر + المساحة). الكروت متلاصقة من الحافة للحافة (AD_GRID_GAP).
export const AD_CARD_ASPECT = 2 / 3;
export const AD_GRID_GAP = 2;
// أقصى عرض لصف الشبكة على الشاشات العريضة (الويب) حتى لا تتضخم الكروت.
export const AD_GRID_MAX_WIDTH = 820;
// ↔ وضع «القائمة» (variant="list") فى صفحة البحث: كارت أفقى بعرض الصفحة — صورة على جانب وتفاصيل أوضح على الجانب الآخر، بنفس المحتوى والأزرار
//   (slots) ونفس الأنماط. الصورة بعرض ثابت وارتفاع ثابت فلا يختلف الكارت من إعلان لآخر (لا اقتصاص ولا تداخل)، وحد أقصى للعرض على الويب.
export const AD_CARD_LIST_MEDIA_WIDTH = 132;
export const AD_CARD_LIST_MEDIA_HEIGHT = 128;

type Props = Omit<PressableProps, "style" | "children"> & {
  item: Property;
  index?: number;
  topStart?: ReactNode;
  bottomStart?: ReactNode;
  // ↔ رسالة حالة تحت بيانات الإعلان (مثلًا «قيد المراجعة: سيظهر للجميع بعد موافقة الإدارة» أو سبب الرفض) — pending/rejected.
  note?: { text: string; tone: "pending" | "rejected" | "info" };
  // ↔ "grid" (الافتراضى: عمودان) أو "list" (صف أفقى بعرض الصفحة).
  variant?: "grid" | "list";
  // ↔ v69 (الصفحة الرئيسية): زوايا ناعمة + نسبة أقصر لكارت أصغر وأكثر توازنًا (الافتراضى كما كان للصفحات الأخرى).
  rounded?: boolean;
  aspect?: number;
  // ↔ v69: رابط تشغيل معاينة الفيديو الصامتة داخل الكارت (يُمرَّر فقط للكارت النشط الظاهر بوضوح؛ null = صورة الغلاف فقط).
  previewUri?: string | null;
  onPreviewDone?: () => void;
};

export const AdGridCard = memo(function AdGridCard({ item, index = 0, topStart, bottomStart, note, variant = "grid", rounded, aspect, previewUri, onPreviewDone, ...pressableProps }: Props) {
  const { t } = useLanguage();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const thumbnailUrl = cardThumbnailUrl(item);
  // ↔ إعلان مُغلق بصفقة: الشارة تكتب «تم البيع» أو «تم الإيجار» بدل «بيع/إيجار» (ويبقى الكارت فى إدارة الحساب وصفحة المعلن).
  const closed = item.closedType;
  const inactive = item.isActive === false; // ↔ «غير نشط»: غير ظاهر لغير صاحبه (يظهر هنا فى إعلاناتي فقط)
  const badgeText = closed ? (closed === "rented" ? t("تم الإيجار") : t("تم البيع")) : item.purpose === "sale" ? t("بيع") : t("إيجار");
  const badgeColor = closed ? "#B91C1C" : item.purpose === "sale" ? "#22A652" : "#F4673F";
  const isList = variant === "list";
  const cardTitle = item.shortTitle?.trim() || item.title?.trim() || t(item.type);
  const locationText = formatLocationLine(item.province, item.location, t, " - ", item.subArea);
  const media = (
      <View style={isList ? styles.mediaList : [styles.media, aspect ? { aspectRatio: aspect } : null]}>
        {thumbnailUrl ? (
          <Image source={{ uri: thumbnailUrl }} style={StyleSheet.absoluteFillObject} contentFit="cover" transition={150} />
        ) : (
          <ReelBackground index={index} type={item.type} />
        )}
        {!!previewUri && !isList && !closed && !inactive && <CardVideoPreview uri={previewUri} onDone={onPreviewDone} />}
        {!!closed && <View style={styles.closedOverlay} pointerEvents="none" />}
        {inactive && !closed && (
          <>
            <View style={styles.inactiveOverlay} pointerEvents="none" />
            <View style={styles.inactiveCenter} pointerEvents="none">
              <View style={styles.inactivePill}>
                <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" />
                </Svg>
                <Text style={styles.inactivePillText}>{t("غير نشط")}</Text>
              </View>
            </View>
          </>
        )}
        {!isList && (
          <>
            {/* تدرّج أسود شفاف: شفاف تمامًا عند المنتصف ← rgba(0,0,0,0.82) عند القاع لتبقى النصوص البيضاء مقروءة فوق أى صورة. */}
            <LinearGradient
              pointerEvents="none"
              colors={["rgba(0,0,0,0)", "rgba(0,0,0,0)", "rgba(0,0,0,0.82)"]}
              locations={[0, 0.5, 1]}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.overlayInfo} pointerEvents="none">
              <Text style={styles.ovTitle} numberOfLines={1} ellipsizeMode="tail">{cardTitle}</Text>
              <View style={styles.ovLocRow}>
                <Svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z" />
                  <Path d="M12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />
                </Svg>
                <Text style={styles.ovLoc} numberOfLines={1}>{locationText}</Text>
              </View>
              <View style={styles.ovPriceRow}>
                <Text style={styles.ovPrice} numberOfLines={1}>{priceText(item.price, item.purpose, t)}</Text>
                {!!item.area && <Text style={styles.ovArea} numberOfLines={1}>{item.area} {t("م²")}</Text>}
              </View>
            </View>
          </>
        )}
        <View style={[styles.purposeBadge, { backgroundColor: badgeColor }]}>
          <Text style={styles.purposeBadgeText}>{badgeText}</Text>
        </View>
        {!!topStart && <View style={styles.topStart}>{topStart}</View>}
        {!!bottomStart && <View style={isList ? styles.bottomStart : styles.bottomStartGrid}>{bottomStart}</View>}
      </View>
  );
  const info = !isList ? null : (
      <View style={styles.infoList}>
        {/* ↔ عنوان الإعلان بدل نوع العقار (شقة/فيلا...): سطر واحد بخط ثابت مقروء (12.5) — لو العنوان أطول من السطر يُقطع
            بنقاط «…» دلالة على أنه غير مكتمل، بدل تصغير الخط تلقائيًا (كان يصل لـ 72% ويصير غير مقروء). فى الصفحات التلاتة:
            البحث، صفحة المعلن، إدارة الحساب — لأن الكارت مصدر واحد. لو مفيش عنوان نرجع لنوع العقار. */}
        <Text
          style={styles.titleList}
          numberOfLines={2}
          ellipsizeMode="tail"
        >
          {cardTitle}
        </Text>
        <Text style={styles.priceList} numberOfLines={1}>{priceText(item.price, item.purpose, t)}</Text>
        <Text style={styles.locationList} numberOfLines={1}>📍 {locationText}</Text>
        <View style={styles.metaRow}>
          {!!item.rooms && <Text style={styles.meta}>🛏 {item.rooms}</Text>}
          <Text style={styles.meta}>📐 {item.area} {t("م²")}</Text>
        </View>
      </View>
  );
  return (
    <Pressable style={isList ? styles.cardList : [styles.card, rounded && { borderRadius: 14 }]} {...pressableProps}>
      {isList ? <View style={styles.listRow}>{media}{info}</View> : <>{media}{info}</>}
      {!!note && (
        <View style={[styles.note, note.tone === "rejected" ? styles.noteRejected : note.tone === "info" ? styles.noteInfo : styles.notePending]}>
          <Text style={[styles.noteText, note.tone === "rejected" ? styles.noteTextRejected : note.tone === "info" ? styles.noteTextInfo : styles.noteTextPending]}>{note.text}</Text>
        </View>
      )}
    </Pressable>
  );
});

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    card: { flex: 1, backgroundColor: themeColors.card, borderRadius: 4, overflow: "hidden" },
    // وضع القائمة: بدون flex:1 (لا يعمل داخل قائمة بعمود واحد)، بعرض الصفحة وبحد أقصى على الويب.
    cardList: { alignSelf: "center", width: "100%", maxWidth: 820, backgroundColor: themeColors.card, borderRadius: 14, overflow: "hidden" },
    listRow: { flexDirection: "row", alignItems: "stretch" },
    media: { width: "100%", aspectRatio: AD_CARD_ASPECT, position: "relative", overflow: "hidden", backgroundColor: themeColors.surface },
    overlayInfo: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 9, paddingBottom: 9, paddingTop: 24, gap: 2 },
    ovTitle: { color: "#FFFFFF", fontSize: 12.5, lineHeight: 17, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.55)", textShadowRadius: 3 },
    ovLocRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    ovLoc: { flexShrink: 1, color: "rgba(255,255,255,0.92)", fontSize: 10.5, fontWeight: "600", textShadowColor: "rgba(0,0,0,0.55)", textShadowRadius: 3 },
    ovPriceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 1 },
    ovPrice: { flexShrink: 1, color: "#FFFFFF", fontSize: 13.5, fontWeight: "900", textShadowColor: "rgba(0,0,0,0.55)", textShadowRadius: 3 },
    ovArea: { flexShrink: 0, color: "#FFFFFF", fontSize: 11, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.55)", textShadowRadius: 3 },
    bottomStartGrid: { position: "absolute", top: 44, left: 8, flexDirection: "row", alignItems: "center", gap: 6 },
    mediaList: { width: AD_CARD_LIST_MEDIA_WIDTH, height: AD_CARD_LIST_MEDIA_HEIGHT, position: "relative", overflow: "hidden" },
    infoList: { flex: 1, minWidth: 0, paddingVertical: 10, paddingHorizontal: 12, justifyContent: "center" },
    titleList: { fontSize: 14, lineHeight: 20, fontWeight: "800", color: themeColors.text, marginBottom: 4 },
    priceList: { fontSize: 15, fontWeight: "900", color: "#22A652", marginBottom: 5 },
    locationList: { fontSize: 11.5, color: themeColors.textSubtle, marginBottom: 7 },
    closedOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.28)" },
    inactiveOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.5)" },
    inactiveCenter: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
    inactivePill: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(17,24,39,0.85)", borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 },
    inactivePillText: { color: "white", fontSize: 11.5, fontWeight: "900" },
    purposeBadge: { position: "absolute", top: 8, right: 8, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8 },
    purposeBadgeText: { color: "white", fontSize: 9.5, fontWeight: "900" },
    topStart: { position: "absolute", top: 8, left: 8, flexDirection: "row", gap: 6 },
    bottomStart: { position: "absolute", bottom: 8, left: 8, flexDirection: "row", alignItems: "center", gap: 6 },
    metaRow: { flexDirection: "row", gap: 8 },
    meta: { fontSize: 10, fontWeight: "800", color: themeColors.textMuted },
    note: { paddingHorizontal: 10, paddingVertical: 7 },
    notePending: { backgroundColor: themeColors.isDark ? "rgba(217,119,6,0.22)" : "#FEF3C7" },
    noteRejected: { backgroundColor: themeColors.isDark ? "rgba(220,38,38,0.22)" : "#FEE2E2" },
    noteInfo: { backgroundColor: themeColors.isDark ? "rgba(34,166,82,0.20)" : "#DCFCE7" },
    noteTextInfo: { color: themeColors.isDark ? "#86EFAC" : "#166534" },
    noteText: { fontSize: 10.5, fontWeight: "800", lineHeight: 16 },
    noteTextPending: { color: themeColors.isDark ? "#FCD34D" : "#92400E" },
    noteTextRejected: { color: themeColors.isDark ? "#FCA5A5" : "#991B1B" },
  });
}
