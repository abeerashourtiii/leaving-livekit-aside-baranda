import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator, Modal } from "react-native";
import { Image } from "expo-image";
import { cardThumbnailUrl } from "../lib/cloudinary";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../lib/hooks/useLanguage";
import { useThemeColors } from "../lib/hooks/useThemeColors";
import { useCurrentUser } from "../lib/hooks/useCurrentUser";
import { useMyProperties } from "../lib/hooks/useProperties";
import {
  useAdPackageAvailability, useAdPackagePrices, useAdPackageSettings, useAddAdPackageItem, useAdPromo, useCreateAdPackageOrder, useMyAdPackages,
} from "../lib/hooks/useAdPackages";
import {
  AD_DAYS, AD_OPENING_WEEKEND_DAYS, AD_TIERS, AdTierKey,
  adPriceFor, adRemaining, cairoToday, isOpeningTier, normalizeRenewChoice, openingScheduleChoices, promoPrice, scheduleChoices,
} from "../lib/adPackages";
import { showToast } from "../components/shared/Toast";
import { createCompanyStyles } from "../components/companies/companyStyles";

// ↔ v74: «باقات الإعلانات» — ترقية إعلان واحد فقط (7/14/30 يومًا) بتصميم المرجع. السعر والخصم من الخادم (ad_package_prices + ad_promo_config).
//   ١) اختيار الإعلان (أو نشر جديد مجانًا ثم العودة) ← ٢) الباقة ← ٣) موعد البدء/حد الحى ← شريط سفلى ثابت ← الفاتورة والسداد.
//   وضع ‎?orderId=…‎: إضافة إعلان لرصيد باقة قديمة مدفوعة (بلا دفع جديد).
const ACCENT = "#1E3A5F";
const RED = "#D61F26";
const GREEN = "#15803D";
const GOLD = "#E0B04A";
const DURATION_COPY: Record<number, { title: string; desc: string; full: string }> = {
  30: { title: "إعلان مميز — 30 يومًا", desc: "يظهر في قسم الإعلانات المميزة طوال 30 يومًا.", full: "تمييز كامل 30 يومًا" },
  14: { title: "إعلان مميز — 14 يومًا", desc: "يظهر في قسم الإعلانات المميزة لمدة أسبوعين.", full: "تمييز كامل 14 يومًا" },
  7: { title: "إعلان مميز — 7 أيام", desc: "يظهر في قسم الإعلانات المميزة لمدة 7 أيام.", full: "تمييز كامل 7 أيام" },
};
const TOTAL_LABELS: Record<number, string> = {
  30: "إعلان واحد مميز (30 يومًا)", 14: "إعلان واحد مميز (14 يومًا)", 7: "إعلان واحد مميز (7 أيام)",
};

export default function FeaturedAdPackagesScreen() {
  const { orderId: rawOrder, renewTier, renewQty, renewDays, renewProperty, listingId: rawListing } =
    useLocalSearchParams<{ orderId?: string; renewTier?: string; renewQty?: string; renewDays?: string; renewProperty?: string; listingId?: string }>();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const addOrderId = one(rawOrder);
  const renew = useMemo(() => normalizeRenewChoice(one(renewTier), one(renewQty), one(renewDays)), [renewTier, renewQty, renewDays]);
  // إعلان محدَّد مسبقًا: تجديد، أو العائد من صفحة «انشر عقارك».
  const preselectId = (renew ? one(renewProperty) : undefined) || one(rawListing) || undefined;
  const { t, language } = useLanguage();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const dk = colors.isDark;
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { prices } = useAdPackagePrices();
  const { promo } = useAdPromo();
  const { settings } = useAdPackageSettings();
  const { data: myOrders = [], isLoading: ordersLoading } = useMyAdPackages(isGuest ? undefined : user?.id);
  const { data: myAdsRaw = [], isLoading: adsLoading } = useMyProperties(isGuest ? undefined : user?.id);
  const createOrder = useCreateAdPackageOrder();
  const addItem = useAddAdPackageItem();

  const addOrder = addOrderId ? myOrders.find((o) => o.id === addOrderId && o.status === "active") : undefined;
  const [days, setDays] = useState<number>(renew?.tier === "pro" ? renew.days : 30);
  const [selected, setSelected] = useState<string[]>([]);
  const [dates, setDates] = useState<Record<string, string | null>>({});
  const [pickerOpen, setPickerOpen] = useState(false);

  const effTier: AdTierKey = addOrder ? addOrder.tier : "pro";
  const tierDef = AD_TIERS.find((x) => x.key === effTier)!;
  const fmt = (n: number) => n.toLocaleString(locale);
  const today = cairoToday(Date.now());
  const isOpening = isOpeningTier(effTier);
  const effDays = addOrder ? addOrder.days : days;
  const choicesFor = (isFull: boolean, nearest: string | null) => (isOpening ? openingScheduleChoices(today, effDays, isFull, nearest) : scheduleChoices(today, isFull, nearest));
  const basePrice = (d: number) => adPriceFor(prices, "pro", 1, d);
  const price = promoPrice(basePrice(days), promo);
  const egp = (n: number) => `${n} ${t("ج.م")}`;

  // الإعلانات المؤهلة: منشورة ومعتمدة ونشطة وغير مغلقة بصفقة.
  const busyIds = useMemo(() => new Set(myOrders.flatMap((o) => o.items.filter((i) => i.status === "pending" || i.status === "scheduled" || i.status === "active").map((i) => i.propertyId))), [myOrders]);
  const eligible = useMemo(() => myAdsRaw.filter((a) => a.moderationStatus === "approved" && a.isActive !== false && !a.closedType), [myAdsRaw]);
  const eligibleIds = useMemo(() => eligible.map((a) => a.id), [eligible]);
  const { data: availability } = useAdPackageAvailability(effTier, eligibleIds, !isGuest);
  const selectedAd = eligible.find((a) => a.id === selected[0]);
  const preselectPending = !!preselectId && myAdsRaw.some((a) => a.id === preselectId && a.moderationStatus === "pending");

  // مرة واحدة لكل إعلان، وبعد اكتمال تحميل الإعلانات والطلبات (busyIds يتغير مرجعه مع كل رسم أثناء التحميل).
  const preselectedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!preselectId || preselectedRef.current === preselectId || adsLoading || ordersLoading || !eligibleIds.includes(preselectId)) return;
    preselectedRef.current = preselectId;
    if (busyIds.has(preselectId)) showToast(t("هذا الإعلان عليه ترقية سارية أو قيد المراجعة"));
    else setSelected([preselectId]);
  }, [preselectId, adsLoading, ordersLoading, eligibleIds, busyIds, t]);
  useEffect(() => {
    setDates((d) => {
      const next = { ...d };
      for (const id of selected) {
        const av = availability?.[id];
        const choices = choicesFor(!!av?.isFull, av?.nearest ?? null);
        if (!(id in next) || !choices.some((c) => c.date === next[id])) next[id] = choices[0].date;
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, availability, today, isOpening, effDays]);

  function pick(id: string) {
    if (busyIds.has(id)) return showToast(t("هذا الإعلان عليه ترقية سارية أو قيد المراجعة"));
    setSelected([id]);
    setPickerOpen(false);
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
    if (selected.length === 0) return showToast(t("اختر الإعلان الذي تريد ترقيته أولًا"));
    if (fullNeedsDate) return showToast(t("اختر تاريخ بدء للإعلانات التي اكتمل عدد حيّها."));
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
      { tier: "pro", qty: 1, days, items: selected.map((id) => ({ propertyId: id, startDate: dates[id] ?? null })) },
      {
        onSuccess: (o) => router.push({ pathname: "/ad-package-invoice", params: { orderId: o.id } } as Href),
        onError: (e) => showToast(errMsg(e instanceof Error ? e.message : "")),
      }
    );
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace("/ad-packages" as Href));
  const publishNew = () => router.push({ pathname: "/publish/create-listing", params: { returnTo: "featured_packages" } } as Href);
  const busy = createOrder.isPending || addItem.isPending;
  const card = { borderWidth: 1, borderColor: dk ? colors.border : "#E3E8EE", borderRadius: 14, padding: 14, gap: 10, backgroundColor: colors.card } as const;
  const heading = { color: colors.text, fontSize: 16, fontWeight: "900", textAlign: "left" } as const;
  const muted = { color: colors.textMuted, fontSize: 13, lineHeight: 20, textAlign: "left" } as const;
  const chip = (on: boolean, accent: string) => ({
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5,
    borderColor: on ? accent : colors.border, backgroundColor: on ? accent : colors.surface,
  });
  const adMeta = (ad: (typeof eligible)[number]) =>
    [ad.location || ad.province, ad.area ? `${fmt(ad.area)} ${t("م²")}` : ""].filter(Boolean).join(" · ");

  function renderAdRow(ad: (typeof eligible)[number], on?: boolean) {
    const thumb = cardThumbnailUrl(ad);
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ width: 64, height: 64, borderRadius: 10, overflow: "hidden", backgroundColor: colors.surface }}>
          {thumb ? <Image source={{ uri: thumb }} style={{ width: 64, height: 64 }} contentFit="cover" /> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: "900", textAlign: "left" }} numberOfLines={2}>{ad.title}</Text>
          <Text style={muted} numberOfLines={1}>{adMeta(ad)}</Text>
          <Text style={{ color: GREEN, fontSize: 13, fontWeight: "900", textAlign: "left" }}>{fmt(ad.price)} {t("ج.م")}</Text>
        </View>
        {on && <Text style={{ color: GREEN, fontSize: 18, fontWeight: "900" }}>✓</Text>}
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t("إغلاق")} hitSlop={8} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: colors.text, fontSize: 20, fontWeight: "900" }}>✕</Text>
        </Pressable>
        <Text style={{ flex: 1, textAlign: "center", color: colors.text, fontSize: 16, fontWeight: "900" }} accessibilityRole="header">{t("باقات الإعلانات")}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12, alignSelf: "center", width: "100%", maxWidth: 760 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {isGuest ? (
          <View style={styles.card}>
            <Text style={styles.paragraph}>{t("سجّل الدخول بحسابك أولًا.")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/login" as Href)}><Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text></Pressable>
          </View>
        ) : (
          <>
            {!addOrder && myOrders.filter((o) => o.status === "active" && adRemaining(o.qty, o.used) > 0).map((o) => (
              <Pressable key={o.id} style={card} onPress={() => { setSelected([]); router.setParams({ orderId: o.id }); }} accessibilityRole="button">
                <Text style={heading}>{t("متبقي")} {fmt(adRemaining(o.qty, o.used))} {t("من")} {fmt(o.qty)} {t("إعلانات")}</Text>
                <Text style={muted}>{t("اضغط لإضافة إعلان جديد إلى رصيد هذه الباقة بدون دفع جديد.")}</Text>
              </Pressable>
            ))}
            {!!addOrderId && !addOrder && <View style={[styles.card, styles.warnCard]}><Text style={styles.paragraph}>{t("هذه الباقة لم تعد متاحة للإضافة.")}</Text></View>}
            {!!addOrder && (
              <View style={card}>
                <Text style={heading}>{t("إضافة إعلان إلى باقتك")}: {t(tierDef.label)}</Text>
                <Pressable onPress={() => { setSelected([]); router.setParams({ orderId: "" }); }}><Text style={styles.link}>{t("شراء باقة جديدة بدلًا من ذلك")}</Text></Pressable>
              </View>
            )}

            <View style={card}>
              <Text style={heading}>{t("1) اختر الإعلان الذي تريد ترقيته")} ({selected.length}/1)</Text>
              {preselectPending && <Text style={{ color: "#B45309", fontSize: 13, fontWeight: "800", textAlign: "left" }}>{t("إعلانك قيد مراجعة الإدارة، ويمكنك ترقيته بعد اعتماده.")}</Text>}
              {adsLoading ? <ActivityIndicator color={ACCENT} /> : !eligible.some((a) => !busyIds.has(a.id)) ? (
                <>
                  <Text style={{ color: colors.text, fontSize: 13.5, fontWeight: "800", textAlign: "left" }}>{t("لا توجد لديك إعلانات منشورة ومعتمدة قابلة للترقية حاليًا.")}</Text>
                  <Pressable onPress={publishNew} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: dk ? "#6B5520" : "#F0DDA8", backgroundColor: dk ? "#2A2416" : "#FFF9E8", borderRadius: 12, padding: 12 }}>
                    <Text style={{ color: GREEN, fontSize: 22, fontWeight: "900" }}>→</Text>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: colors.text, fontSize: 14, fontWeight: "900", textAlign: "left" }}>{t("انشر إعلانًا جديدًا الآن")}</Text>
                      <Text style={muted}>{t("انشر عقارك أولًا ثم قم بترقيته إلى إعلان مميز")}</Text>
                    </View>
                  </Pressable>
                  <Text style={muted}>{t("أو اختر إعلانًا منشورًا للمتابعة.")}</Text>
                </>
              ) : (
                <>
                  {!!selectedAd && renderAdRow(selectedAd)}
                  <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" style={{ borderWidth: 1.5, borderColor: dk ? "#7FB0E8" : ACCENT, borderRadius: 12, paddingVertical: 12, alignItems: "center" }}>
                    <Text style={{ color: dk ? "#7FB0E8" : ACCENT, fontSize: 14, fontWeight: "900" }}>{selectedAd ? t("تغيير الاختيار") : t("اضغط لاختيار الإعلان")}</Text>
                  </Pressable>
                </>
              )}
            </View>

            {!addOrder && (
              <>
                <View style={{ gap: 4 }}>
                  <Text style={heading}>{t("اختر باقة الإعلان المميز")}</Text>
                  <Text style={muted}>{t("قم بترقية إعلانك ليظهر في قسم «الإعلانات المميزة» ويصل لآلاف المهتمين.")}</Text>
                </View>
                {!!promo && (
                  <View style={{ borderWidth: 1, borderColor: dk ? "#24533A" : "#BFE3CC", backgroundColor: dk ? "#16261D" : "#EAF7EF", borderRadius: 12, padding: 11 }}>
                    <Text style={{ color: dk ? "#86EFAC" : GREEN, fontSize: 14, fontWeight: "900", textAlign: "center" }}>🔥 {t("عرض الإطلاق لفترة محدودة — خصم")} {promo.percent}%!</Text>
                  </View>
                )}
                {[...AD_DAYS].reverse().map((d) => {
                  const on = days === d;
                  const top = d === 30;
                  const copy = DURATION_COPY[d];
                  return (
                    <Pressable key={d} onPress={() => setDays(d)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                      style={[card, { borderWidth: on || top ? 2 : 1, borderColor: top ? GOLD : on ? ACCENT : card.borderColor, backgroundColor: on && top ? (dk ? "#2A2416" : "#FFFBF0") : colors.card, marginTop: top ? 8 : 0, gap: 8 }]}>
                      {top && (
                        <View style={{ alignSelf: "flex-start", marginTop: -25, marginStart: 8, borderWidth: 1, borderColor: GOLD, backgroundColor: dk ? "#3A2F14" : "#FDF0CC", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 2 }}>
                          <Text style={{ color: dk ? "#FCD34D" : "#7A4E00", fontSize: 12, fontWeight: "900" }}>🔥 {t("الأكثر طلبًا")}{promo ? ` • ${t("عرض الإطلاق")}` : ""}</Text>
                        </View>
                      )}
                      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? (dk ? "#7FB0E8" : ACCENT) : "#9CA3AF", alignItems: "center", justifyContent: "center" }}>
                          {on && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: dk ? "#7FB0E8" : ACCENT }} />}
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                          <Text style={{ color: colors.text, fontSize: 15, fontWeight: "900", textAlign: "left" }}>{t(copy.title)}</Text>
                          <Text style={muted}>{t(copy.desc)}</Text>
                        </View>
                        <View style={{ alignItems: "flex-end", maxWidth: "36%", gap: 1 }}>
                          <Text style={{ color: top ? RED : colors.text, fontSize: 17, fontWeight: "900" }}>{egp(promoPrice(basePrice(d), promo))}</Text>
                          {!!promo && <Text style={{ color: colors.textSubtle, fontSize: 13, fontWeight: "700", textDecorationLine: "line-through" }}>{egp(basePrice(d))}</Text>}
                          {!!promo && <Text style={{ color: dk ? "#86EFAC" : GREEN, fontSize: 11, fontWeight: "800", textAlign: "right" }}>-{promo.percent}% {t("خصم لفترة محدودة")}</Text>}
                        </View>
                      </View>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        {[copy.full, "ظهور في الصدارة"].map((p) => (
                          <View key={p} style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: dk ? "#16261D" : "#EAF7EF" }}>
                            <Text style={{ color: dk ? "#86EFAC" : "#1B5E3A", fontSize: 11.5, fontWeight: "800" }}>✓ {t(p)}</Text>
                          </View>
                        ))}
                      </View>
                    </Pressable>
                  );
                })}
              </>
            )}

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
                        <Pressable key={c.date ?? "now"} style={chip(on, ACCENT)} onPress={() => setDates((d) => ({ ...d, [id]: c.date }))}>
                          <Text style={{ color: on ? "white" : colors.text, fontWeight: "800", fontSize: 12.5 }}>{c.date ? fmtDate(c.date) : t("فورًا بعد موافقة الإدارة")}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}


            <View style={[card, { flexDirection: "row", alignItems: "flex-start" }]}>
              <Text style={{ color: colors.textMuted, fontSize: 17 }}>ⓘ</Text>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={muted}>• {t("المدة تُحتسب من لحظة تفعيل الإعلان بعد مراجعة الإدارة.")}</Text>
                <Text style={muted}>• {t("لا توجد رسوم خفية، الدفع لمرة واحدة.")}</Text>
              </View>
            </View>
          </>
        )}
        <Pressable style={styles.linkBtn} onPress={() => router.push("/policy/sales" as Href)}>
          <Text style={styles.link}>{t("سياسة البيع والرسوم")}</Text>
        </Pressable>
      </ScrollView>

      {!isGuest && (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 14, paddingTop: 10, paddingBottom: insets.bottom + 12 }}>
          <View style={{ width: "100%", maxWidth: 732, alignSelf: "center", gap: 6 }}>
            {!addOrder && (
              <View>
                <Text style={{ color: colors.text, fontSize: 17, fontWeight: "900", textAlign: "left" }}>{t("الإجمالي")}: <Text style={{ color: RED }}>{egp(price)}</Text></Text>
                <Text style={muted}>{t(TOTAL_LABELS[days])}</Text>
              </View>
            )}
            <Pressable onPress={go} disabled={busy} accessibilityRole="button" accessibilityState={{ disabled: !canGo }}
              style={{ borderRadius: 12, paddingVertical: 14, paddingHorizontal: 12, alignItems: "center", backgroundColor: RED, opacity: canGo ? 1 : 0.55 }}>
              {busy ? <ActivityIndicator color="white" /> : (
                <Text style={{ color: "white", fontSize: 15, fontWeight: "900", textAlign: "center" }}>
                  {addOrder ? t("إضافة إلى الباقة") : `${t("تأكيد الدفع والمتابعة")} — ${egp(price)}`}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      )}

      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" }}>
          <Pressable style={{ flex: 1 }} onPress={() => setPickerOpen(false)} accessibilityLabel={t("إغلاق")} />
          <View style={{ maxHeight: "75%", width: "100%", maxWidth: 760, alignSelf: "center", backgroundColor: colors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom + 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", padding: 14 }}>
              <Text style={[heading, { flex: 1 }]}>{t("اختر الإعلان")}</Text>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("إغلاق")}><Text style={{ color: colors.text, fontSize: 20, fontWeight: "900" }}>✕</Text></Pressable>
            </View>
            <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
              {eligible.map((ad) => (
                <Pressable key={ad.id} onPress={() => pick(ad.id)} accessibilityRole="radio" accessibilityState={{ checked: selected[0] === ad.id }}
                  style={[card, { padding: 10, gap: 6, opacity: busyIds.has(ad.id) ? 0.55 : 1, borderColor: selected[0] === ad.id ? GREEN : card.borderColor }]}>
                  {renderAdRow(ad, selected[0] === ad.id)}
                  {busyIds.has(ad.id) && <Text style={muted}>{t("عليه ترقية سارية أو قيد المراجعة")}</Text>}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}
