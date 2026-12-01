import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator } from "react-native";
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
  AD_DAYS, AD_KIND_HINTS, AD_KIND_LABELS, AD_QTYS, AD_TIERS, AdTierKey, adPriceFor, adRemaining, cairoToday, scheduleChoices,
} from "../lib/adPackages";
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

export default function AdPackagesScreen() {
  const { orderId: rawOrder } = useLocalSearchParams<{ orderId?: string }>();
  const addOrderId = Array.isArray(rawOrder) ? rawOrder[0] : rawOrder;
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
  const [tier, setTier] = useState<AdTierKey>("pro");
  const [qty, setQty] = useState<number>(1);
  const [days, setDays] = useState<number>(7);
  const [selected, setSelected] = useState<string[]>([]);
  const [dates, setDates] = useState<Record<string, string | null>>({});
  const [openingVisible, setOpeningVisible] = useState(false);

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
            <Pressable style={styles.primaryBtn} onPress={() => router.replace("/" as Href)}><Text style={styles.primaryBtnText}>{t("تسجيل الدخول")}</Text></Pressable>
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

            {/* ١) الباقة والعدد والمدة */}
            {!addOrder && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>{t("١) اختر الباقة")}</Text>
                {AD_TIERS.map((tr) => {
                  const on = tr.key === tier;
                  const accent = TIER_COLOR[tr.key];
                  return (
                    <Pressable key={tr.key} onPress={() => setTier(tr.key)} style={{ borderWidth: 2, borderColor: on ? accent : colors.border, borderRadius: 14, padding: 12, gap: 4, backgroundColor: colors.surface }} accessibilityRole="button">
                      <Text style={{ color: accent, fontSize: 15, fontWeight: "900", textAlign: "left" }}>{on ? "● " : "○ "}{t(tr.label)}</Text>
                      {tr.kinds.map((k) => (
                        <Text key={k} style={styles.small}>✓ {t(AD_KIND_LABELS[k])} — {t(AD_KIND_HINTS[k])}</Text>
                      ))}
                    </Pressable>
                  );
                })}
                <Text style={styles.label}>{t("عدد الإعلانات")}</Text>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  {AD_QTYS.map((q) => (
                    <Pressable key={q} style={chip(qty === q, TIER_COLOR[tier])} onPress={() => setQty(q)}><Text style={{ color: qty === q ? "white" : colors.text, fontWeight: "900" }}>{q === 1 ? t("إعلان واحد") : `${fmt(q)} ${t("إعلانات")}`}</Text></Pressable>
                  ))}
                </View>
                <Text style={styles.label}>{t("المدة")}</Text>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  {AD_DAYS.map((d) => (
                    <Pressable key={d} style={chip(days === d, TIER_COLOR[tier])} onPress={() => setDays(d)}>
                      <Text style={{ color: days === d ? "white" : colors.text, fontWeight: "900" }}>{fmt(d)} {t("يومًا")} · {fmt(adPriceFor(prices, tier, qty, d))} {t("جنيه")}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.small}>{t("المدة تُحتسب لكل إعلان من لحظة تفعيله بعد موافقة الإدارة، وتبقى أرصدة الباقة غير المستخدمة صالحة")} {fmt(settings.creditValidDays)} {t("يومًا من الموافقة.")}</Text>
              </View>
            )}

            {/* ٢) اختيار الإعلانات */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>{addOrder ? t("اختر الإعلان") : t("٢) اختر الإعلان الذى تريد ترقيته")} ({fmt(selected.length)}/{fmt(maxSelect)})</Text>
              {adsLoading ? <ActivityIndicator color={TIER_COLOR[effTier]} /> : eligible.length === 0 ? (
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
            </View>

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
