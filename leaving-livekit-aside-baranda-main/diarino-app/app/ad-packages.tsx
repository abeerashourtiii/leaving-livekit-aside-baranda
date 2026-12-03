import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator, Modal, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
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
  AD_DAYS, AD_KIND_LABELS, AD_KIND_SHORT, AD_QTYS, AD_TIERS, AdTierKey, adPriceFor, adRemaining, cairoToday, scheduleChoices,
} from "../lib/adPackages";
import { rowStartingAt } from "../lib/rtl";
import { padToEvenColumns } from "../lib/gridPadding";
import { AdGridCard } from "../components/property/AdGridCard";
import { OpeningAdRequestModal } from "../components/ads/OpeningAdRequestModal";
import { showToast } from "../components/shared/Toast";
import { createCompanyStyles } from "../components/companies/companyStyles";
import { CompanyScreenHeader } from "../components/companies/CompanyScreenHeader";

// ↔ «باقات الإعلانات» (المرحلة الثانية): ١) اختيار الباقة (برو/سوبر/إيليت) والعدد (1 أو 3) والمدة (7 أو 30 يومًا) ← ٢) اختيار الإعلان/الإعلانات من «إعلاناتي»
//   ← ٣) الحى مكتمل (حد district_cap)؟ يُمنع التفعيل الفورى ويُعرض أقرب موعد متاح مع اختيار تاريخ مستقبلى للتفعيل التلقائى ← ٤) فاتورة السداد
//   ← مراجعة الأدمن ← تفعيل (المدة تبدأ من التفعيل). بالأسفل بطاقة مستقلة لطلب «الإعلان الافتتاحى» (نموذج تواصل مع الإدارة).
//   وضع الإضافة: ‎?orderId=…‎ يضيف إعلانًا لرصيد باقة مفعّلة متبقٍ منها (بلا دفع جديد).
const TIER_COLOR: Record<AdTierKey, string> = { pro: "#2563EB", super: "#D97706", elite: "#7C3AED" };
const COL_GAP = 8;

export default function AdPackagesScreen() {
  const { orderId: rawOrder } = useLocalSearchParams<{ orderId?: string }>();
  const addOrderId = Array.isArray(rawOrder) ? rawOrder[0] : rawOrder;
  const { t, language } = useLanguage();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  // عرض العمود: 3 أعمدة تملأ العرض المتاح (حد أدنى 108 — لو الشاشة أضيق يظهر تمرير أفقى سلس).
  const colW = Math.max(108, Math.floor((Math.min(winW, 760) - 32 - COL_GAP * 2) / 3));
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { prices } = useAdPackagePrices();
  const { settings } = useAdPackageSettings();
  const { data: myOrders = [] } = useMyAdPackages(isGuest ? undefined : user?.id);
  const { data: myAdsRaw = [], isLoading: adsLoading } = useMyProperties(isGuest ? undefined : user?.id);
  const createOrder = useCreateAdPackageOrder();
  const addItem = useAddAdPackageItem();

  const addOrder = addOrderId ? myOrders.find((o) => o.id === addOrderId && o.status === "active") : undefined;
  const [tier, setTier] = useState<AdTierKey>("pro");
  const [qty, setQty] = useState<number>(1);
  const [days, setDays] = useState<number>(7);
  const [selected, setSelected] = useState<string[]>([]);
  const [dates, setDates] = useState<Record<string, string | null>>({});
  const [openingVisible, setOpeningVisible] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const effTier: AdTierKey = addOrder ? addOrder.tier : tier;
  const maxSelect = addOrder ? adRemaining(addOrder.qty, addOrder.used) : qty;
  const fmt = (n: number) => n.toLocaleString(locale);
  const today = cairoToday(Date.now());
  const price = adPriceFor(prices, effTier, qty, days);
  const tierDef = AD_TIERS.find((x) => x.key === effTier)!;

  // الإعلانات المؤهلة: منشورة ومعتمدة ونشطة وغير مغلقة بصفقة وبلا ترقية مفتوحة.
  const busyIds = useMemo(() => new Set(myOrders.flatMap((o) => o.items.filter((i) => i.status === "pending" || i.status === "scheduled" || i.status === "active").map((i) => i.propertyId))), [myOrders]);
  const eligible = useMemo(() => myAdsRaw.filter((a) => a.moderationStatus === "approved" && a.isActive !== false && !a.closedType), [myAdsRaw]);
  const eligibleIds = useMemo(() => eligible.map((a) => a.id), [eligible]);
  const { data: availability } = useAdPackageAvailability(effTier, eligibleIds, !isGuest);

  // عند تغيير الباقة/العدد: نُبقى فقط ما يتسع له العدد. عند اختيار إعلان حيّه مكتمل نضبط تلقائيًا أقرب موعد.
  useEffect(() => { setSelected((s) => s.slice(0, Math.max(maxSelect, 0))); }, [maxSelect]);
  useEffect(() => {
    setDates((d) => {
      const next = { ...d };
      for (const id of selected) {
        const av = availability?.[id];
        const choices = scheduleChoices(today, !!av?.isFull, av?.nearest ?? null);
        const valid = choices.some((c) => c.date === next[id]);
        if (!(id in next) || !valid) next[id] = choices[0].date;
      }
      return next;
    });
  }, [selected, availability, today]);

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
    if (code === "district_full") return t("اكتمل عدد الإعلانات في حيّ أحد إعلاناتك حاليًا — اختر تاريخًا مستقبليًا للتفعيل.");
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

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <CompanyScreenHeader title={t("باقات الإعلانات")} color={colors.text} styles={styles} fallback="/(tabs)/account" />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120, alignSelf: "center", width: "100%", maxWidth: 760 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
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

            {/* ١) الباقات الثلاث كأعمدة متجاورة (برو | سوبر | إيليت من اليمين لليسار): اسم الباقة ← مزاياها ← أسعار (إعلان واحد / 3 إعلانات) × (7 / 30 يومًا).
                الضغط على أى سعر يحدّد الباقة والعدد والمدة معًا ويميّزه بصريًا؛ وباقى الخطوات (اختيار الإعلانات والفاتورة) كما هى. */}
            {!addOrder && (
              <View style={{ gap: 8 }}>
                <Text style={styles.sectionTitle}>{t("١) اختر الباقة والعدد والمدة")}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
                  <View style={{ flexDirection: rowStartingAt("right"), gap: COL_GAP, flexGrow: 1 }}>
                    {AD_TIERS.map((tr) => {
                      const accent = TIER_COLOR[tr.key];
                      const tierOn = tr.key === tier;
                      return (
                        <View key={tr.key} style={{ width: colW, borderWidth: 2, borderColor: tierOn ? accent : colors.border, borderRadius: 14, padding: 8, gap: 6, backgroundColor: colors.card }}>
                          <Text style={{ color: accent, fontSize: 14, fontWeight: "900", textAlign: "center", lineHeight: 20 }}>{t(tr.label)}</Text>
                          <View style={{ gap: 3 }}>
                            {tr.kinds.map((k) => (
                              <Text key={k} style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16, fontWeight: "700", textAlign: "left" }}>
                                ✓ <Text style={{ fontWeight: "900", color: colors.text }}>{t(AD_KIND_LABELS[k])}</Text>{"\n"}{t(AD_KIND_SHORT[k])}
                              </Text>
                            ))}
                          </View>
                          {AD_QTYS.map((q) => (
                            <View key={q} style={{ gap: 5, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}>
                              <Text style={{ color: colors.text, fontSize: 12, fontWeight: "900", textAlign: "center" }}>{q === 1 ? t("إعلان واحد") : `${fmt(q)} ${t("إعلانات")}`}</Text>
                              {AD_DAYS.map((d) => {
                                const on = tierOn && qty === q && days === d;
                                return (
                                  <Pressable
                                    key={d}
                                    onPress={() => { setTier(tr.key); setQty(q); setDays(d); }}
                                    style={{ borderWidth: 1.5, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 2, alignItems: "center", borderColor: on ? accent : colors.border, backgroundColor: on ? accent : colors.surface }}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: on }}
                                  >
                                    <Text style={{ color: on ? "white" : colors.textMuted, fontSize: 11, fontWeight: "800" }}>{fmt(d)} {t("يومًا")}</Text>
                                    <Text style={{ color: on ? "white" : colors.text, fontSize: 13, fontWeight: "900" }}>{fmt(adPriceFor(prices, tr.key, q, d))} {t("جنيه")}</Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          ))}
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
                <Text style={styles.small}>{t("المدة تُحتسب لكل إعلان من لحظة تفعيله بعد موافقة الإدارة، وتبقى أرصدة الباقة غير المستخدمة صالحة")} {fmt(settings.creditValidDays)} {t("يومًا من الموافقة.")}</Text>
              </View>
            )}

            {/* ٢) اختيار الإعلانات: بطاقة تفاعلية مختصرة (بدل شبكة الكروت الطويلة) تفتح نافذة منبثقة بإعلانات المستخدم؛ وبعد التأكيد تظهر معاينة المختار هنا. */}
            <View style={[styles.card, selected.length > 0 && { borderColor: TIER_COLOR[effTier] }]}>
              <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" style={{ gap: 6 }}>
                <Text style={styles.sectionTitle}>{addOrder ? t("اختر الإعلان") : t("٢) اختر الإعلان الذى تريد ترقيته")} ({fmt(selected.length)}/{fmt(maxSelect)})</Text>
                {adsLoading ? <ActivityIndicator color={TIER_COLOR[effTier]} /> : eligible.length === 0 ? (
                  <Text style={styles.paragraph}>{t("لا توجد لديك إعلانات منشورة ومعتمدة قابلة للترقية حاليًا.")}</Text>
                ) : (
                  <View style={[styles.primaryBtn, { backgroundColor: selected.length > 0 ? colors.surface : TIER_COLOR[effTier], borderWidth: selected.length > 0 ? 1.5 : 0, borderColor: TIER_COLOR[effTier] }]}>
                    <Text style={[styles.primaryBtnText, selected.length > 0 && { color: TIER_COLOR[effTier] }]}>{selected.length > 0 ? t("تغيير الاختيار") : t("اضغط لاختيار الإعلان")}</Text>
                  </View>
                )}
              </Pressable>
              {selected.length > 0 && (
                <View style={{ gap: 8, marginTop: 4 }}>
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
                        <Text style={{ color: TIER_COLOR[effTier], fontWeight: "900", fontSize: 12 }}>✓ {t("مختار")}</Text>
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
                              note={busyIds.has(ad.id) ? { tone: "info", text: t("عليه ترقية سارية أو قيد المراجعة") } : availability?.[ad.id]?.isFull ? { tone: "pending", text: `${t("اكتمل عدد الحي")} (${fmt(settings.districtCap)}/${fmt(settings.districtCap)})` } : undefined}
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
              const choices = scheduleChoices(today, !!av?.isFull, av?.nearest ?? null);
              if (!ad) return null;
              return (
                <View key={id} style={[styles.card, av?.isFull && styles.warnCard]}>
                  <Text style={styles.sectionTitle} numberOfLines={1}>{ad.title}</Text>
                  {av?.isFull ? (
                    <>
                      <Text style={styles.warnTitle}>⚠️ {t("اكتمل العدد المسموح في حي")} «{av.location || ad.location}» ({fmt(settings.districtCap)}/{fmt(settings.districtCap)}) {t("حاليًا — لا يمكن التفعيل الفوري.")}</Text>
                      {!!av.nearest && <Text style={styles.paragraph}>{t("أقرب موعد متاح تقريبًا")}: {fmtDate(cairoToday(new Date(av.nearest).getTime()))}</Text>}
                      <Text style={styles.small}>{t("اختر تاريخًا لبدء التفعيل تلقائيًا فور توفر مكان شاغر بعده:")}</Text>
                    </>
                  ) : (
                    <Text style={styles.small}>{t("الحي متاح — موعد بدء التفعيل:")}</Text>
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

            {/* ملخص + متابعة */}
            <View style={[styles.card, { borderColor: TIER_COLOR[effTier] }]}>
              {!addOrder && <Text style={styles.sectionTitle}>{t("المبلغ")}: {fmt(price)} {t("جنيه")}</Text>}
              <Text style={styles.small}>{t("لا تبدأ مدة الباقة إلا بعد مراجعة الإدارة لطلبك وتفعيله رسميًا.")}</Text>
              <Pressable style={[styles.primaryBtn, !canGo && styles.btnDisabled]} onPress={go} disabled={!canGo} accessibilityRole="button">
                {createOrder.isPending || addItem.isPending ? <ActivityIndicator color="white" /> : (
                  <Text style={styles.primaryBtnText}>{addOrder ? t("إضافة إلى الباقة") : t("إصدار الفاتورة والمتابعة للسداد")}</Text>
                )}
              </Pressable>
              {selected.length === 0 && <Text style={styles.small}>{t("اختر إعلانًا واحدًا على الأقل للمتابعة.")}</Text>}
              {fullNeedsDate && <Text style={styles.small}>{t("اختر تاريخ بدء للإعلانات التي اكتمل عدد حيّها.")}</Text>}
            </View>

            {/* الإعلان الافتتاحى: بطاقة مستقلة (نموذج تواصل مع الإدارة) */}
            <View style={[styles.card, { borderColor: "#B45309", borderWidth: 2 }]}>
              <Text style={[styles.sectionTitle, { color: "#B45309" }]}>⭐ {t("الإعلان الافتتاحي")}</Text>
              <Text style={styles.paragraph}>{t("يظهر في صدارة صفحة الريلز الرئيسية. اطلب إعلانك الافتتاحي وستتواصل معك الإدارة لتفاصيله وتفعيله.")}</Text>
              <Pressable style={[styles.primaryBtn, { backgroundColor: "#B45309" }]} onPress={() => setOpeningVisible(true)} accessibilityRole="button">
                <Text style={styles.primaryBtnText}>{t("اطلب إعلانًا افتتاحيًا")}</Text>
              </Pressable>
            </View>
          </>
        )}

        <Pressable style={styles.linkBtn} onPress={() => router.push("/policy/sales" as Href)}>
          <Text style={styles.link}>{t("سياسة البيع والرسوم")}</Text>
        </Pressable>
      </ScrollView>
      <OpeningAdRequestModal visible={openingVisible} onClose={() => setOpeningVisible(false)} />
    </View>
  );
}
