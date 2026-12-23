import { useEffect, useMemo, useRef, useState } from "react";
import { useHideOnScroll } from "../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../components/shared/HideOnScrollHeader";
import { View, Text, Pressable, ScrollView, ActivityIndicator, Modal } from "react-native";
import { Image } from "expo-image";
import Svg, { Path } from "react-native-svg";
import { cardThumbnailUrl } from "../lib/cloudinary";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useMyProperties } from "../lib/hooks/useProperties";
import {
  useAdPackageAvailability, useAdPackagePrices, useAdPackageSettings, useAddAdPackageItem, useCreateAdPackageOrder, useMyAdPackages,
} from "../lib/hooks/useAdPackages";
import {
  AD_DAYS, AD_OPENING_OPTION_LABELS, AD_OPENING_WEEKEND_DAYS, AD_QTYS, AD_TIERS, AdTierKey,
  adPriceFor, adRemaining, cairoToday, isOpeningTier, normalizeRenewChoice, openingScheduleChoices, scheduleChoices,
} from "../lib/adPackages";
import { rowStartingAt } from "../lib/rtl";
import { padToEvenColumns } from "../lib/gridPadding";
import { AdGridCard } from "../components/property/AdGridCard";
import { showToast } from "../components/shared/Toast";
import { createCompanyStyles } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";

// ↔ v61: هذه الصفحة المستقلة «الإعلان المميز» (كانت جزءًا من app/ad-packages.tsx كبطاقة قابلة للطى). صفحة /ad-packages صارت صفحة اختيار نوع الباقة (3 بطاقات)،
//   والضغط على «إعلان مميز» يفتح هذه الصفحة. المنطق (الأسعار/الأرصدة/الفاتورة/التجديد/الإضافة لباقة) كما هو بلا أى تغيير؛ تغيّر الشكل فقط.
// ↔ «باقات الإعلانات» (المرحلة الثانية): ١) اختيار الباقة (برو/سوبر/إيليت) والعدد (1 أو 3) والمدة (7 أو 30 يومًا) ← ٢) اختيار الإعلان/الإعلانات من «إعلاناتي»
//   ← ٣) الحى مكتمل (حد district_cap)؟ يُمنع التفعيل الفورى ويُعرض أقرب موعد متاح مع اختيار تاريخ مستقبلى للتفعيل التلقائى ← ٤) فاتورة السداد
//   ← مراجعة الأدمن ← تفعيل (المدة تبدأ من التفعيل). الباقة الرابعة «الإعلان الافتتاحى» (بعد إيليت) بنفس التدفق: يوم 24 ساعة / عطلة نهاية الأسبوع (خميس) / أسبوع، والحد الأقصى للافتتاحيات النشطة معًا opening_cap (3) ثم جدولة تلقائية.
//   وضع الإضافة: ‎?orderId=…‎ يضيف إعلانًا لرصيد باقة مفعّلة متبقٍ منها (بلا دفع جديد).
// ↔ v61: ألوان التصميم الجديد (أخضر زمردى لزر الفاتورة، ونيلى داكن لإطار الاختيار).
const EMERALD = "#1B6B58";

function InfoIcon({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ marginTop: 1 }}>
      <Path d="M12 21a9 9 0 100-18 9 9 0 000 18z" /><Path d="M12 11v5.2" /><Path d="M12 7.8h.01" />
    </Svg>
  );
}
function ListPlusIcon({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 6h12M3 12h8M3 18h8" /><Path d="M17 14v6M14 17h6" />
    </Svg>
  );
}
// سهم الاتجاه: «<» فى العربية (RTL) و«>» فى الإنجليزية (LTR).
function ChevronIcon({ color, ltr }: { color: string; ltr: boolean }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d={ltr ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
    </Svg>
  );
}

const TIER_COLOR: Record<AdTierKey, string> = { pro: "#2563EB", super: "#D97706", elite: "#7C3AED", opening: "#B45309" };

export default function FeaturedAdPackagesScreen() {
  const hide = useHideOnScroll();
  const { orderId: rawOrder, renewTier, renewQty, renewDays, renewProperty } = useLocalSearchParams<{ orderId?: string; renewTier?: string; renewQty?: string; renewDays?: string; renewProperty?: string }>();
  const addOrderId = Array.isArray(rawOrder) ? rawOrder[0] : rawOrder;
  // ↔ «تجديد الإعلان» (من قائمة ••• ← تفاصيل الإعلان الممول): نفس الباقة/العدد/المدة + الإعلان محدَّد مسبقًا، فيختار تاريخ البدء ويُصدر الفاتورة مباشرة.
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const renew = useMemo(() => normalizeRenewChoice(one(renewTier), one(renewQty), one(renewDays)), [renewTier, renewQty, renewDays]);
  const renewPropertyId = renew ? one(renewProperty) : undefined;
  const { t, language } = useLanguage();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { prices } = useAdPackagePrices();
  const { settings } = useAdPackageSettings();
  const { data: myOrders = [] } = useMyAdPackages(isGuest ? undefined : user?.id);
  const { data: myAdsRaw = [], isLoading: adsLoading } = useMyProperties(isGuest ? undefined : user?.id);
  const createOrder = useCreateAdPackageOrder();
  const addItem = useAddAdPackageItem();

  const addOrder = addOrderId ? myOrders.find((o) => o.id === addOrderId && o.status === "active") : undefined;
  // الشراء الجديد متاح لـ«إعلان مميز» (pro) فقط؛ تجديد باقة ملغاة يفتح «إعلان مميز» بالعدد/المدة الافتراضيين.
  const renewPro = renew?.tier === "pro" ? renew : null;
  const [tier] = useState<AdTierKey>("pro");
  const [qty, setQty] = useState<number>(renewPro?.qty ?? 1);
  const [days, setDays] = useState<number>(renewPro?.days ?? 7);
  const [selected, setSelected] = useState<string[]>(renewPropertyId ? [renewPropertyId] : []);
  // ↔ v61: لا Accordion — الصفحة مستقلة وتفاصيل الباقة ظاهرة دائمًا. الاختيار (tier/qty/days) وباقى التدفق بلا أى تغيير.
  const [dates, setDates] = useState<Record<string, string | null>>({});
  const [pickerOpen, setPickerOpen] = useState(false);

  const effTier: AdTierKey = addOrder ? addOrder.tier : tier;
  const maxSelect = addOrder ? adRemaining(addOrder.qty, addOrder.used) : qty;
  const fmt = (n: number) => n.toLocaleString(locale);
  const today = cairoToday(Date.now());
  const price = adPriceFor(prices, effTier, qty, days);
  const tierDef = AD_TIERS.find((x) => x.key === effTier)!;
  const isOpening = isOpeningTier(effTier);
  // خيارات بدء التفعيل: الافتتاحى (عطلة نهاية الأسبوع = خميس فقط) له دالته، وباقى الباقات كما هى.
  const choicesFor = (isFull: boolean, nearest: string | null) => (isOpening ? openingScheduleChoices(today, days, isFull, nearest) : scheduleChoices(today, isFull, nearest));

  // الإعلانات المؤهلة: منشورة ومعتمدة ونشطة وغير مغلقة بصفقة وبلا ترقية مفتوحة.
  const busyIds = useMemo(() => new Set(myOrders.flatMap((o) => o.items.filter((i) => i.status === "pending" || i.status === "scheduled" || i.status === "active").map((i) => i.propertyId))), [myOrders]);
  const eligible = useMemo(() => myAdsRaw.filter((a) => a.moderationStatus === "approved" && a.isActive !== false && !a.closedType), [myAdsRaw]);
  const eligibleIds = useMemo(() => eligible.map((a) => a.id), [eligible]);
  const { data: availability } = useAdPackageAvailability(effTier, eligibleIds, !isGuest);

  // ↔ التجديد: بعد تحميل «إعلاناتي» نتأكد أن الإعلان المحدَّد مسبقًا مؤهَّل (منشور/نشط/غير مغلق/بلا ترقية سارية) وإلا نشيله ونترك الاختيار للمستخدم.
  const renewCheckedRef = useRef(false);
  useEffect(() => {
    if (!renewPropertyId || renewCheckedRef.current || adsLoading || isGuest) return;
    renewCheckedRef.current = true;
    if (!eligibleIds.includes(renewPropertyId) || busyIds.has(renewPropertyId)) {
      setSelected((s) => s.filter((x) => x !== renewPropertyId));
      showToast(t("هذا الإعلان عليه ترقية سارية أو قيد المراجعة"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adsLoading, eligibleIds, busyIds]);
  // عند تغيير الباقة/العدد: نُبقى فقط ما يتسع له العدد. عند اختيار إعلان حيّه مكتمل نضبط تلقائيًا أقرب موعد.
  useEffect(() => { setSelected((s) => s.slice(0, Math.max(maxSelect, 0))); }, [maxSelect]);
  useEffect(() => {
    setDates((d) => {
      const next = { ...d };
      for (const id of selected) {
        const av = availability?.[id];
        const choices = choicesFor(!!av?.isFull, av?.nearest ?? null);
        const valid = choices.some((c) => c.date === next[id]);
        if (!(id in next) || !valid) next[id] = choices[0].date;
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, availability, today, isOpening, days]);

  function toggle(id: string) {
    if (busyIds.has(id)) return showToast(t("هذا الإعلان عليه ترقية سارية أو قيد المراجعة"));
    setSelected((s) => {
      if (s.includes(id)) return s.filter((x) => x !== id);
      if (s.length >= maxSelect) { showToast(`${t("الحد الأقصى للإعلانات في هذه الباقة")}: ${maxSelect}`); return s; }
      return [...s, id];
    });
  }

  const fmtDate = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "long" });
  const fullNeedsDate = selected.some((id) => availability?.[id]?.isFull && !dates[id]);
  const canGo = selected.length > 0 && !fullNeedsDate && !createOrder.isPending && !addItem.isPending && (!addOrderId || !!addOrder);

  function errMsg(code: string): string {
    if (code === "district_full") return isOpening ? t("اكتمل عدد الإعلانات الافتتاحية النشطة حاليًا — اختر تاريخًا مستقبليًا للتفعيل.") : t("اكتمل عدد الإعلانات في حيّ أحد إعلاناتك حاليًا — اختر تاريخًا مستقبليًا للتفعيل.");
    if (code === "property_busy") return t("أحد الإعلانات عليه ترقية سارية أو قيد المراجعة");
    if (code === "property_unavailable" || code === "not_your_property") return t("أحد الإعلانات غير متاح للترقية (غير منشور أو مغلق)");
    if (code === "no_credit") return t("لا يوجد رصيد متبقٍ في هذه الباقة");
    if (code === "order_closed") return t("هذه الباقة لم تعد متاحة");
    if (code === "bad_date") return t("تاريخ البدء غير صالح");
    return t("تعذر تنفيذ الطلب، حاول مرة أخرى");
  }

  async function go() {
    if (!canGo) return;
    if (addOrder) {
      // إضافة إعلانات لرصيد باقة مفعّلة: واحدًا تلو الآخر (يُفعَّل فورًا لو الحى متاح، أو يُجدول).
      let ok = 0;
      for (const id of selected) {
        try {
          await addItem.mutateAsync({ orderId: addOrder.id, propertyId: id, startDate: dates[id] ?? null });
          ok += 1;
        } catch (e) {
          showToast(errMsg(e instanceof Error ? e.message : ""));
          break;
        }
      }
      if (ok > 0) { showToast(t("تمت إضافة الإعلانات إلى باقتك")); router.replace("/(tabs)/account" as Href); }
      return;
    }
    createOrder.mutate(
      { tier, qty, days, items: selected.map((id) => ({ propertyId: id, startDate: dates[id] ?? null })) },
      {
        onSuccess: (o) => router.push({ pathname: "/ad-package-invoice", params: { orderId: o.id } } as Href),
        onError: (e) => showToast(errMsg(e instanceof Error ? e.message : "")),
      }
    );
  }

  const rows = useMemo(() => {
    const padded = padToEvenColumns(eligible);
    const out: (typeof padded)[] = [];
    for (let i = 0; i < padded.length; i += 2) out.push(padded.slice(i, i + 2));
    return out;
  }, [eligible]);

  const chip = (on: boolean, accent: string) => ({
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5,
    borderColor: on ? accent : colors.border, backgroundColor: on ? accent : colors.surface,
  });

  // ↔ v61: أنماط التصميم الجديد. وفورات الخيارات تُحسب من أسعار الخادم نفسها (مقارنة بسعر «إعلان واحد / 7 أيام» مكرَّرًا بنفس العدد والمدة) فلا تُكتب أرقام ثابتة.
  const dk = colors.isDark;
  const accent = dk ? "#7FB0E8" : "#1E3A5F";
  const titleBlue = dk ? "#7FB0E8" : "#1E4E8C";
  const optBorder = dk ? colors.border : "#D9DEE5";
  const optOn = dk ? "rgba(127,176,232,0.14)" : "#EAF1F8";
  const cardBox = {
    borderWidth: 1, borderColor: dk ? colors.border : "#E3E8EE", borderRadius: 16, padding: 14, gap: 10, backgroundColor: colors.card,
    shadowColor: "#000", shadowOpacity: dk ? 0 : 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: dk ? 0 : 1,
  } as const;
  const unitPrice = adPriceFor(prices, "pro", 1, 7);
  const savingPct = (q: number, d: number) => {
    const base = unitPrice * q * (d / 7);
    if (!(base > 0)) return 0;
    const p = adPriceFor(prices, "pro", q, d);
    return Math.max(0, Math.floor((1 - p / base) * 100));
  };
  const bestSaving = Math.max(0, ...AD_QTYS.flatMap((q) => AD_DAYS.map((d) => savingPct(q, d))));

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <HideOnScrollHeader hide={hide}><CompanyScreenHeader title={t("باقات الإعلانات")} color={colors.text} styles={styles} fallback="/ad-packages" /></HideOnScrollHeader>
      <ScrollView contentContainerStyle={[[styles.content, { paddingBottom: insets.bottom + 120, alignSelf: "center", width: "100%", maxWidth: 760 }], hide.contentStyle]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} style={hide.scrollStyle} onScroll={hide.onScroll} scrollEventThrottle={16}>
        <Text style={{ color: colors.textSubtle, fontSize: 13.5, fontWeight: "700", textAlign: "center" }}>{t("اختر باقة الإعلان المميز")}</Text>
        {isGuest ? (
          <View style={styles.card}>
            <Text style={styles.paragraph}>{t("سجّل الدخول بحسابك أولًا.")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login" as Href)}><Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text></Pressable>
          </View>
        ) : (
          <>
            {/* رصيد باقات مفعّلة متبقٍ منها: اختصار لإضافة إعلان بلا دفع جديد */}
            {!addOrder && myOrders.filter((o) => o.status === "active" && adRemaining(o.qty, o.used) > 0).map((o) => (
              <Pressable key={o.id} style={[styles.card, { borderColor: TIER_COLOR[o.tier] }]} onPress={() => { setSelected([]); router.setParams({ orderId: o.id }); }} accessibilityRole="button">
                <Text style={styles.sectionTitle}>{t(AD_TIERS.find((x) => x.key === o.tier)?.label ?? "")} — {t("متبقي")} {fmt(adRemaining(o.qty, o.used))} {t("من")} {fmt(o.qty)} {t("إعلانات")}</Text>
                <Text style={styles.small}>{t("اضغط لإضافة إعلان جديد إلى رصيد هذه الباقة بدون دفع جديد.")}</Text>
              </Pressable>
            ))}
            {!!addOrderId && !addOrder && (
              <View style={[styles.card, styles.warnCard]}><Text style={styles.paragraph}>{t("هذه الباقة لم تعد متاحة للإضافة.")}</Text></View>
            )}
            {!!addOrder && (
              <View style={[styles.card, { borderColor: TIER_COLOR[addOrder.tier] }]}>
                <Text style={styles.sectionTitle}>{t("إضافة إعلان إلى باقتك")}: {t(tierDef.label)}</Text>
                <Text style={styles.small}>{t("المتبقي")}: {fmt(adRemaining(addOrder.qty, addOrder.used))} {t("من")} {fmt(addOrder.qty)} · {fmt(addOrder.days)} {t("يومًا لكل إعلان من لحظة تفعيله")}</Text>
                <Pressable onPress={() => { setSelected([]); router.setParams({ orderId: "" }); }}><Text style={styles.link}>{t("شراء باقة جديدة بدلًا من ذلك")}</Text></Pressable>
              </View>
            )}

            {/* ١) «إعلان مميز» (v61 — صفحة مستقلة): بطاقة بيضاء نظيفة بلا حدود زرقاء؛ صفّا أسعار (إعلان واحد / 3 إعلانات) × (7 / 30 يومًا). المحدَّد: خلفية فاتحة + إطار داكن + دائرة ✓. */}
            {!addOrder && (
              <View style={cardBox}>
                <Text style={{ color: titleBlue, fontSize: 17, fontWeight: "900", textAlign: "left" }}>⭐ {t("إعلان مميز")}</Text>
                <Text style={styles.small}>{t("اختر أحد إعلاناتك المنشورة ليظهر في قسم «الإعلانات المميزة».")}</Text>
                {AD_QTYS.map((q) => (
                  <View key={q} style={{ gap: 6, paddingTop: 4 }}>
                    <Text style={{ color: colors.text, fontSize: 14, fontWeight: "900", textAlign: "left" }}>{q === 1 ? t("إعلان واحد") : `${fmt(q)} ${t("إعلانات")}`}</Text>
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      {AD_DAYS.map((d) => {
                        const on = qty === q && days === d;
                        const save = savingPct(q, d);
                        return (
                          <Pressable key={d} onPress={() => { setQty(q); setDays(d); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                            style={{ flex: 1, minWidth: 0, borderWidth: on ? 2 : 1, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", gap: 5, minHeight: 66, borderColor: on ? accent : optBorder, backgroundColor: on ? optOn : colors.surface }}>
                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
                              {on && (
                                <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: accent, alignItems: "center", justifyContent: "center" }}>
                                  <Svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>
                                </View>
                              )}
                              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 1, color: colors.text, fontSize: 13.5, fontWeight: "900" }}>
                                {fmt(d)} {t("يومًا")} — {fmt(adPriceFor(prices, "pro", q, d))} {t("جنيه")}
                              </Text>
                            </View>
                            {save > 0 && (
                              <View style={{ borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: save === bestSaving ? (dk ? "rgba(34,197,94,0.18)" : "#E3F4EA") : (dk ? "rgba(245,158,11,0.18)" : "#FDF0DC") }}>
                                <Text style={{ fontSize: 11, fontWeight: "800", color: save === bestSaving ? (dk ? "#86EFAC" : "#1B6B4A") : (dk ? "#FCD34D" : "#B45309") }}>
                                  {save === bestSaving ? t("الأكثر توفيراً") : `${t("وفر")} ${fmt(save)}%`}
                                </Text>
                              </View>
                            )}
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 10, borderWidth: 1, borderColor: dk ? colors.border : "#D6E4F2", backgroundColor: dk ? colors.surface : "#EEF4FA", padding: 10 }}>
                  <InfoIcon color={dk ? "#9CA3AF" : "#4B6584"} />
                  <Text style={[styles.small, { flex: 1 }]}>{t("المدة تُحتسب لكل إعلان من لحظة تفعيله بعد موافقة الإدارة، وتبقى أرصدة الباقة غير المستخدمة صالحة")} {fmt(settings.creditValidDays)} {t("يومًا من الموافقة.")}</Text>
                </View>
              </View>
            )}

            <>
            {/* ٢) اختيار الإعلانات: بطاقة تفاعلية مختصرة (بدل شبكة الكروت الطويلة) تفتح نافذة منبثقة بإعلانات المستخدم؛ وبعد التأكيد تظهر معاينة المختار هنا. */}
            <View style={cardBox}>
              <Text style={styles.sectionTitle}>{addOrder ? t("اختر الإعلان") : t("٢) اختر الإعلان الذى تريد ترقيته")} ({fmt(selected.length)}/{fmt(maxSelect)})</Text>
              {adsLoading ? <ActivityIndicator color={accent} /> : eligible.length === 0 ? (
                <Text style={styles.paragraph}>{t("لا توجد لديك إعلانات منشورة ومعتمدة قابلة للترقية حاليًا.")}</Text>
              ) : (
                <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button"
                  style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1.5, borderColor: accent, borderRadius: 12, paddingVertical: 13, backgroundColor: colors.surface }}>
                  <ListPlusIcon color={accent} />
                  <Text style={{ color: accent, fontSize: 14.5, fontWeight: "900" }}>{selected.length > 0 ? t("تغيير الاختيار") : t("اضغط لاختيار الإعلان")}</Text>
                </Pressable>
              )}
              {selected.length === 0 && <Text style={styles.small}>{t("اختر إعلانًا واحدًا على الأقل للمتابعة.")}</Text>}
              {selected.length > 0 && (
                <View style={{ gap: 8, marginTop: 2 }}>
                  {selected.map((id) => {
                    const ad = eligible.find((a) => a.id === id);
                    if (!ad) return null;
                    const thumb = cardThumbnailUrl(ad);
                    return (
                      <View key={id} style={{ flexDirection: rowStartingAt("right"), alignItems: "center", gap: 10 }}>
                        <View style={{ width: 52, height: 52, borderRadius: 10, overflow: "hidden", backgroundColor: colors.surface }}>
                          {thumb ? <Image source={{ uri: thumb }} style={{ width: 52, height: 52 }} contentFit="cover" /> : null}
                        </View>
                        <Text style={{ flex: 1, color: colors.text, fontSize: 13, fontWeight: "800", textAlign: "left" }} numberOfLines={2}>{ad.title}</Text>
                        <Text style={{ color: accent, fontWeight: "900", fontSize: 12 }}>✓ {t("مختار")}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* نافذة اختيار الإعلانات (Modal أصلى: أندرويد/آيفون/APK/ويب): إعلانات صاحب الحساب فقط + زر إغلاق ✕ أعلاها + زر «تأكيد الاختيار» أسفلها. الاختيار نفسه (toggle/selected) بلا تغيير. */}
            <Modal visible={pickerOpen} animationType="slide" onRequestClose={() => setPickerOpen(false)}>
              <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
                <View style={{ flexDirection: rowStartingAt("right"), alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Pressable onPress={() => setPickerOpen(false)} accessibilityRole="button" accessibilityLabel={t("إغلاق")} hitSlop={10} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
                    <Text style={{ color: colors.text, fontSize: 20, fontWeight: "900", lineHeight: 24 }}>✕</Text>
                  </Pressable>
                  <Text style={{ flex: 1, color: colors.text, fontSize: 16, fontWeight: "900", textAlign: "center" }} numberOfLines={1}>{t("اختر الإعلان")} ({fmt(selected.length)}/{fmt(maxSelect)})</Text>
                  <View style={{ width: 44 }} />
                </View>
                <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24, alignSelf: "center", width: "100%", maxWidth: 760 }} showsVerticalScrollIndicator={false}>
                  {eligible.length === 0 ? (
                    <Text style={styles.paragraph}>{t("لا توجد لديك إعلانات منشورة ومعتمدة قابلة للترقية حاليًا.")}</Text>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {rows.map((row, ri) => (
                        <View key={ri} style={{ flexDirection: "row", gap: 8 }}>
                          {row.map((ad, ci) => ad === null ? <View key={`f-${ci}`} style={{ flex: 1 }} /> : (
                            <AdGridCard
                              key={ad.id}
                              item={ad}
                              index={ri * 2 + ci}
                              onPress={() => toggle(ad.id)}
                              topStart={selected.includes(ad.id) ? <View style={{ backgroundColor: TIER_COLOR[effTier], borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}><Text style={{ color: "white", fontWeight: "900", fontSize: 11 }}>✓ {t("مختار")}</Text></View> : undefined}
                              note={busyIds.has(ad.id) ? { tone: "info", text: t("عليه ترقية سارية أو قيد المراجعة") } : availability?.[ad.id]?.isFull ? { tone: "pending", text: isOpening ? `${t("اكتمل عدد الإعلانات الافتتاحية")} (${fmt(settings.openingCap)}/${fmt(settings.openingCap)})` : `${t("اكتمل عدد الحي")} (${fmt(settings.districtCap)}/${fmt(settings.districtCap)})` } : undefined}
                            />
                          ))}
                        </View>
                      ))}
                    </View>
                  )}
                </ScrollView>
                <View style={{ padding: 16, paddingBottom: insets.bottom + 16, borderTopWidth: 1, borderTopColor: colors.border }}>
                  <Pressable style={[styles.primaryBtn, { backgroundColor: TIER_COLOR[effTier] }]} onPress={() => setPickerOpen(false)} accessibilityRole="button">
                    <Text style={styles.primaryBtnText}>{t("تأكيد الاختيار")} ({fmt(selected.length)}/{fmt(maxSelect)})</Text>
                  </Pressable>
                </View>
              </View>
            </Modal>

            {/* ٣) موعد البدء لكل إعلان مختار (والحى المكتمل) */}
            {selected.map((id) => {
              const ad = eligible.find((a) => a.id === id);
              const av = availability?.[id];
              const choices = choicesFor(!!av?.isFull, av?.nearest ?? null);
              if (!ad) return null;
              return (
                <View key={id} style={[styles.card, av?.isFull && styles.warnCard]}>
                  <Text style={styles.sectionTitle} numberOfLines={1}>{ad.title}</Text>
                  {av?.isFull ? (
                    <>
                      <Text style={styles.warnTitle}>⚠️ {isOpening
                        ? `${t("اكتمل عدد الإعلانات الافتتاحية النشطة")} (${fmt(settings.openingCap)}/${fmt(settings.openingCap)}) ${t("حاليًا — لا يمكن التفعيل الفوري.")}`
                        : `${t("اكتمل العدد المسموح في حي")} «${av.location || ad.location}» (${fmt(settings.districtCap)}/${fmt(settings.districtCap)}) ${t("حاليًا — لا يمكن التفعيل الفوري.")}`}</Text>
                      {!!av.nearest && <Text style={styles.paragraph}>{t("أقرب موعد متاح تقريبًا")}: {fmtDate(cairoToday(new Date(av.nearest).getTime()))}</Text>}
                      <Text style={styles.small}>{t("اختر تاريخًا لبدء التفعيل تلقائيًا فور توفر مكان شاغر بعده:")}</Text>
                    </>
                  ) : (
                    <Text style={styles.small}>{isOpening ? (days === AD_OPENING_WEEKEND_DAYS ? t("عطلة نهاية الأسبوع تبدأ يوم الخميس — اختر الخميس المناسب:") : t("الإعلان الافتتاحي متاح — موعد بدء التفعيل:")) : t("الحي متاح — موعد بدء التفعيل:")}</Text>
                  )}
                  <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                    {choices.map((c) => {
                      const on = (dates[id] ?? null) === c.date;
                      return (
                        <Pressable key={c.date ?? "now"} style={chip(on, TIER_COLOR[effTier])} onPress={() => setDates((d) => ({ ...d, [id]: c.date }))}>
                          <Text style={{ color: on ? "white" : colors.text, fontWeight: "800", fontSize: 12.5 }}>{c.date ? fmtDate(c.date) : t("فورًا بعد موافقة الإدارة")}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}

            {/* المبلغ المستحق + إصدار الفاتورة (v61): المبلغ بارز، وزر أخضر زمردى عريض بسهم. المنطق (canGo/go/الأسعار) بلا تغيير. */}
            {!addOrder && (
              <View style={cardBox}>
                <Text style={{ color: colors.text, fontSize: 15, fontWeight: "900", textAlign: "left" }}>{t("المبلغ المستحق")}:</Text>
                <Text style={{ color: colors.text, fontSize: 24, fontWeight: "900", textAlign: "left" }}>{fmt(price)} {t("جنيه")}{isOpening ? ` — ${t(AD_OPENING_OPTION_LABELS[days] ?? "")}` : ""}</Text>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                  <InfoIcon color={dk ? "#9CA3AF" : "#6B7280"} />
                  <Text style={[styles.small, { flex: 1 }]}>{t("لا تبدأ مدة الباقة إلا بعد مراجعة الإدارة لطلبك وتفعيله رسميًا.")}</Text>
                </View>
              </View>
            )}
            {!!addOrder && <Text style={styles.small}>{t("لا تبدأ مدة الباقة إلا بعد مراجعة الإدارة لطلبك وتفعيله رسميًا.")}</Text>}
            <Pressable onPress={go} disabled={!canGo} accessibilityRole="button" accessibilityState={{ disabled: !canGo }}
              style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 12, paddingVertical: 15, paddingHorizontal: 14, backgroundColor: EMERALD, opacity: canGo ? 1 : 0.45 }}>
              {createOrder.isPending || addItem.isPending ? <ActivityIndicator color="white" /> : (
                <>
                  <Text style={{ color: "white", fontSize: 15, fontWeight: "900", flexShrink: 1, textAlign: "center" }}>
                    {addOrder ? t("إضافة إلى الباقة") : `${t("إصدار الفاتورة والمتابعة للسداد")} — ${fmt(price)} ${t("جنيه")}`}
                  </Text>
                  <ChevronIcon color="white" ltr={language !== "ar"} />
                </>
              )}
            </Pressable>
            {fullNeedsDate && <Text style={styles.small}>{t("اختر تاريخ بدء للإعلانات التي اكتمل عدد حيّها.")}</Text>}
            </>

          </>
        )}

        <Pressable style={styles.linkBtn} onPress={() => router.push("/policy/sales" as Href)}>
          <Text style={styles.link}>{t("سياسة البيع والرسوم")}</Text>
        </Pressable>
        {!isGuest && !addOrder && (
          <Pressable onPress={() => router.push("/sponsored-ad" as Href)} accessibilityRole="button"
            style={{ borderWidth: 1, borderColor: dk ? colors.border : "#E3E8EE", borderRadius: 14, padding: 12, backgroundColor: colors.card }}>
            <Text style={{ color: colors.textMuted, fontSize: 13, lineHeight: 20, textAlign: "left" }}>
              <Text style={{ fontWeight: "900", color: colors.text }}>📣 {t("إعلان ممول")}</Text>{" — "}{t("يظهر إعلانك أو تطبيقك أو موقعك في الصفحة الرئيسية بصفة متكررة وبالتناوب.")}
            </Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}
