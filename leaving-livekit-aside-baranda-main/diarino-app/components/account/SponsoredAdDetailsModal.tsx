import { Modal, View, Text, Pressable, ScrollView, StyleSheet } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Property } from "../../lib/types";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { AD_KIND_LABELS, AD_KIND_SHORT, AD_TIERS, SponsoredAdInfo, SponsoredPhase } from "../../lib/adPackages";
import { formatRemaining } from "../../lib/adWindow";

// ↔ «تفاصيل الإعلان الممول»: نافذة صغيرة (Bottom Sheet) فوق «حسابي» من قائمة ••• للإعلانات الممولة فقط (AdActionSheet.tsx).
//   عرض فقط: حالة الإعلان + الباقة ومزاياها + الأيام المتبقية وتواريخ البدء/الانتهاء + رصيد الباقة (باقة 3 إعلانات) + زرّا «تجديد الإعلان» و«تغيير الباقة».
//   لا تغيير فى الأسعار ولا فى منطق الباقات — الزرّان ينقلان لشاشة «باقات الإعلانات» الحالية (التجديد بنفس الباقة والإعلان محدَّدين مسبقًا).
const TIER_COLOR: Record<string, string> = { pro: "#2563EB", super: "#D97706", elite: "#7C3AED", opening: "#B45309" };
const PHASE_COLOR: Record<SponsoredPhase, string> = { active: "#15803D", scheduled: "#2563EB", pending: "#B45309", expired: "#6B7280" };
const PHASE_LABEL: Record<SponsoredPhase, string> = { active: "نشط حاليًا", scheduled: "مجدول بتاريخ مستقبلي", pending: "قيد المراجعة", expired: "منتهي" };

type Props = {
  visible: boolean;
  ad: Property | null;
  info: SponsoredAdInfo | null;
  /** التجديد متاح فقط بعد انتهاء الترويج الحالى (الخادم يمنع ترقية إعلان عليه ترقية سارية/قيد المراجعة) وللإعلان المنشور النشط غير المغلق. */
  canRenew: boolean;
  onClose: () => void;
  onRenew: () => void;
  onChangePackage: () => void;
};

function dayWord(n: number, lang: string): string {
  if (lang === "en") return n === 1 ? "day" : "days";
  if (n === 1) return "يوم";
  if (n === 2) return "يومان";
  return n >= 3 && n <= 10 ? "أيام" : "يومًا";
}

export function SponsoredAdDetailsModal({ visible, ad, info, canRenew, onClose, onRenew, onChangePackage }: Props) {
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const styles = createStyles(colors);
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const fmtN = (n: number) => n.toLocaleString(locale);
  const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" }) : null);
  const days = (n: number) => `${fmtN(n)} ${dayWord(n, language)}`;

  if (!ad || !info) return null;
  const tierLabel = info.tier ? AD_TIERS.find((x) => x.key === info.tier)?.label : null;
  const accent = info.tier ? TIER_COLOR[info.tier] : "#B45309";
  const phaseColor = PHASE_COLOR[info.phase];
  const isOpeningDay = info.tier === "opening" && info.days === 1;

  // الأيام المتبقية: أقل من 24 ساعة تُعرض بالساعات والدقائق (الإعلان الافتتاحى لمدة يوم).
  let leftText: string | null = null;
  if (info.phase === "active" && info.remainingMs !== null) {
    leftText = info.remainingMs < 86_400_000 ? formatRemaining(info.remainingMs, language) : days(info.daysLeft ?? 0);
  }
  const totalText = info.days > 0 ? (isOpeningDay ? t("24 ساعة") : days(info.days)) : null;

  const startShown = fmtDate(info.startsAt) ?? fmtDate(info.wantStart);
  const startText = startShown ?? (info.phase === "pending" ? t("تبدأ المدة بعد موافقة الإدارة") : t("بانتظار توفر مكان في الحي"));
  const endText = fmtDate(info.endsAt) ?? (info.phase === "pending" || info.phase === "scheduled" ? t("تُحدَّد عند التفعيل") : "—");

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t("إغلاق")} />
      <View style={styles.sheet}>
        <View style={styles.header}>
          <Text style={styles.headerTitle} numberOfLines={1}>{t("تفاصيل الإعلان الممول")}</Text>
          <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel={t("إغلاق")}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.text} strokeWidth={2.4} strokeLinecap="round">
              <Path d="M6 6l12 12M18 6L6 18" />
            </Svg>
          </Pressable>
        </View>

        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* ١) الإعلان وحالته */}
          <View style={styles.card}>
            <Text style={styles.adTitle} numberOfLines={2}>{t(ad.shortTitle || ad.title)}</Text>
            <View style={[styles.chip, { backgroundColor: phaseColor }]}>
              <Text style={styles.chipText}>{t(PHASE_LABEL[info.phase])}</Text>
            </View>
          </View>

          {/* ٢) الباقة ومزاياها */}
          <View style={[styles.card, { borderColor: accent }]}>
            <Text style={styles.label}>{t("الباقة المشترك فيها")}</Text>
            <Text style={[styles.value, { color: accent, fontSize: 16 }]}>{tierLabel ? t(tierLabel) : t(AD_KIND_LABELS[info.kinds[0]] ?? "إعلان ممول")}</Text>
            <View style={{ gap: 4, marginTop: 4 }}>
              {info.kinds.map((k) => (
                <Text key={k} style={styles.perk}>• <Text style={{ fontWeight: "900" }}>{t(AD_KIND_LABELS[k])}</Text> — {t(AD_KIND_SHORT[k])}</Text>
              ))}
            </View>
          </View>

          {/* ٣) الأيام المتبقية والتواريخ */}
          <View style={styles.card}>
            {leftText !== null && (
              <View style={styles.leftBox}>
                <Text style={styles.leftBig}>{leftText}</Text>
                <Text style={styles.leftSmall}>{t("متبقي")}{totalText ? ` ${t("من أصل")} ${totalText}` : ""}</Text>
              </View>
            )}
            {info.phase === "expired" && <Text style={[styles.value, { color: "#6B7280" }]}>{t("انتهت مدة الإعلان الممول")}{totalText ? ` (${totalText})` : ""}</Text>}
            {(info.phase === "scheduled" || info.phase === "pending") && totalText && (
              <Text style={styles.value}>{t("مدة الباقة")}: {totalText}</Text>
            )}
            <View style={styles.row}><Text style={styles.label}>{t("تاريخ البدء")}</Text><Text style={styles.rowValue}>{startText}</Text></View>
            <View style={styles.row}><Text style={styles.label}>{t("تاريخ الانتهاء")}</Text><Text style={styles.rowValue}>{endText}</Text></View>
          </View>

          {/* ٤) رصيد الباقة (باقة الإعلانات الثلاثة) */}
          {info.source === "package" && (
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.label}>{t("إجمالي الإعلانات في الباقة")}</Text>
                <Text style={styles.rowValue}>{info.qty === 1 ? t("إعلان واحد") : `${fmtN(info.qty)} ${t("إعلانات")}`}</Text>
              </View>
              {info.qty > 1 && (
                <>
                  <Text style={styles.value}>
                    {t("استخدمت")} {fmtN(info.used)} {t("من")} {fmtN(info.qty)} {t("إعلانات")} — {info.remaining > 0 ? `${t("متبقي لك")} ${fmtN(info.remaining)} ${info.remaining === 1 ? (language === "en" ? "ad" : "إعلان") : t("إعلانات")} ${t("في الباقة")}` : t("لا يوجد رصيد متبقٍ")}
                  </Text>
                  {info.remaining > 0 && !!info.creditUntil && (
                    <Text style={styles.small}>{t("صلاحية استخدام الرصيد المتبقي حتى")} {fmtDate(info.creditUntil)}</Text>
                  )}
                </>
              )}
            </View>
          )}
        </ScrollView>

        {/* أزرار الإجراءات السريعة */}
        <View style={styles.footer}>
          <Pressable
            style={[styles.btn, styles.btnPrimary, !canRenew && styles.btnDim]}
            onPress={onRenew}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canRenew }}
          >
            <Text style={styles.btnPrimaryText}>{t("تجديد الإعلان")}</Text>
          </Pressable>
          <Pressable style={[styles.btn, styles.btnSecondary]} onPress={onChangePackage} accessibilityRole="button">
            <Text style={styles.btnSecondaryText}>{t("تغيير الباقة")}</Text>
          </Pressable>
        </View>
        {!canRenew && <Text style={styles.hint}>{t("التجديد متاح بعد انتهاء الترويج الحالي (للإعلان المنشور النشط).")}</Text>}
      </View>
    </Modal>
  );
}

function createStyles(c: ThemeColors) {
  return StyleSheet.create({
    backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.55)" },
    sheet: { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "86%", backgroundColor: c.card, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 18, width: "100%", maxWidth: 640, alignSelf: "center" },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 10 },
    headerTitle: { flex: 1, fontSize: 16, fontWeight: "900", color: c.text },
    closeBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: c.border },
    content: { paddingHorizontal: 16, paddingBottom: 8, gap: 10 },
    card: { borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface, borderRadius: 14, padding: 12, gap: 6 },
    adTitle: { fontSize: 14.5, fontWeight: "900", color: c.text },
    chip: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
    chipText: { color: "#fff", fontSize: 12, fontWeight: "900" },
    label: { fontSize: 12, fontWeight: "800", color: c.textSubtle },
    value: { fontSize: 13.5, fontWeight: "900", color: c.text },
    perk: { fontSize: 12.5, color: c.textMuted, lineHeight: 19 },
    leftBox: { alignItems: "center", paddingVertical: 6, gap: 2 },
    leftBig: { fontSize: 26, fontWeight: "900", color: "#15803D" },
    leftSmall: { fontSize: 12.5, fontWeight: "800", color: c.textMuted },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    rowValue: { flexShrink: 1, fontSize: 13, fontWeight: "900", color: c.text },
    small: { fontSize: 12, color: c.textSubtle },
    footer: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 8 },
    btn: { flex: 1, minHeight: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
    btnPrimary: { backgroundColor: "#15803D" },
    btnDim: { opacity: 0.45 },
    btnPrimaryText: { color: "#fff", fontSize: 14, fontWeight: "900" },
    btnSecondary: { borderWidth: 1.5, borderColor: "#15803D", backgroundColor: c.surface },
    btnSecondaryText: { color: "#15803D", fontSize: 14, fontWeight: "900" },
    hint: { paddingHorizontal: 18, paddingTop: 6, fontSize: 11.5, textAlign: "center", color: c.textSubtle },
  });
}
