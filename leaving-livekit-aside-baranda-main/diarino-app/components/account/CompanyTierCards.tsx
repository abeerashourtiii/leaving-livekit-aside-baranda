import { useEffect, useState } from "react";
import { View, Text, Pressable, Modal } from "react-native";
import { Image } from "expo-image";
import { cldOptimized } from "../../lib/cloudinary";
import { redirectGuestToLogin } from "../../lib/guestGate";
import { clearPendingPlan, readPendingPlan, savePendingPlan } from "../../lib/pendingCompanyPlan";
import { companyCategoryLabel } from "../../lib/companies";
import { ChipLabel } from "../shared/ChipLabel";
import { router, type Href } from "expo-router";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useCreateCompanyPlanOrder, useCompanySettings, useMyCompany, tierMaxPhotos, tierPrice, type MyCompany } from "../../lib/hooks/useCompanies";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { COMPANY_TIERS, type CompanyTierKey } from "../../lib/companies";
import { showToast } from "../shared/Toast";
import { ChevronIcon, CrownIcon, MedalIcon } from "../ads/AdFlowUi";

// ↔ «باقات الشركات» — 3 باقات شهرية (برو 250 / سوبر 500 «الأفضل» / إيليت 700) تحل محل باقات الهاتف/الصور القديمة.
//   الأسعار وحدود الصور من company_settings (يعدّلها المشرف الرئيسى) — المعروض هنا هو ما يطبّقه الخادم (لغير صاحب الشركة تُقرأ الإعدادات العامة).
//   «اشترك/جدّد/ترقية» ← يُنشئ طلب اشتراك ويفتح فاتورة السداد (فودافون كاش/اتصالات كاش/إنستاباي ← مراجعة الأدمن ← تفعيل).
//   المدة (30 يومًا) **لا تبدأ إلا بعد موافقة الأدمن وتفعيل الطلب**؛ وعند الانتهاء دون تجديد تسقط المزايا تلقائيًا (تُخفى الهواتف والصور وتعود الشركة للترتيب العادى).
// ↔ v64: تصميم أبيض هادئ (أيقونة ملونة + الاسم + السعر/شهريًا + وصف + شرائح مميزات + شريط سفلى ملوّن بسهم دائرى) — والصفحة مرئية للجميع:
//   الزائر/من لا يملك شركة يرى الباقات والأسعار ويكتب على كل باقة «اشترك الآن»؛ والضغط يقوده لتسجيل الدخول أو «أضف شركتك» (الاشتراك نفسه لا يزال يتطلب شركة معتمدة كما كان).
//   حالة المشترك: الباقة الحالية «تجديد الاشتراك» + شارة «باقتك الحالية»، الأعلى «ترقية إلى هذه الباقة»، الأقل «اشترك الآن» (طلب جديد كالمعتاد).
// ↔ القسم كما يظهر فى صفحة إدارة الحساب: لصاحب شركة مسجّلة فقط.
export function MyCompanyTierSection() {
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { data: company } = useMyCompany(isGuest ? undefined : user?.id);
  if (!company) return null;
  return <CompanyTierCards company={company} />;
}

type Look = { title: string; icon: string; tint: string; border: string; Icon: typeof CrownIcon; desc: string };
const LOOK: Record<CompanyTierKey, Look> = {
  pro: { title: "#1E3A8A", icon: "#2563EB", tint: "#EEF3FC", border: "#D5DFF3", Icon: MedalIcon, desc: "الباقة الأساسية للشركات لعرض بيانات التواصل ومعرض الصور." },
  super: { title: "#C2570C", icon: "#F97316", tint: "#FFF3E4", border: "#F6D9B6", Icon: CrownIcon, desc: "الباقة الممتازة لظهور متقدم في المحافظة ومعرض صور أكبر." },
  elite: { title: "#5B21B6", icon: "#7C3AED", tint: "#F3EEFC", border: "#DDD0F3", Icon: CrownIcon, desc: "الباقة القصوى للوصول الشامل على مستوى جميع المحافظات." },
};
const RANK: Record<CompanyTierKey, number> = { pro: 1, super: 2, elite: 3 };

export function CompanyTierCards({ company, embedded = false }: { company: MyCompany | null; embedded?: boolean }) {
  const { t, language } = useLanguage();
  const colors = useThemeColors();
  const dk = colors.isDark;
  const { user } = useCurrentUser();
  const isGuest = !user || !!user.is_anonymous;
  const { settings: pubSettings } = useCompanySettings();
  const settings = company?.settings ?? pubSettings;
  const createOrder = useCreateCompanyPlanOrder();
  const locale = language === "ar" ? "ar-EG" : "en-US";
  const fmt = (n: number) => n.toLocaleString(locale);
  const approved = company?.status === "approved";
  const paidTier = company && company.tierSource === "paid" ? company.tier : null;
  const open = company?.orders.find((o) => o.status === "pending_payment" || o.status === "submitted");

  // ↔ v76: نافذة واحدة — «أضف نشاطك أولًا» أو اختيار النشاط قبل الدفع.
  const [sheet, setSheet] = useState<CompanyTierKey | null>(null);
  const [pending, setPending] = useState<CompanyTierKey | null>(null);
  const userId = isGuest ? null : user?.id ?? null;
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void readPendingPlan(userId).then((p) => { if (alive) setPending(p); });
    return () => { alive = false; };
  }, [userId]);

  function order(tier: CompanyTierKey) {
    createOrder.mutate(tier, {
      onSuccess: (row) => {
        void clearPendingPlan();
        setPending(null);
        setSheet(null);
        router.push({ pathname: "/company-plan-invoice", params: { orderId: row.id } } as Href);
      },
      onError: (err) => {
        const code = err instanceof Error ? err.message : "";
        showToast(code === "company_not_approved" || code === "no_company" ? t("الاشتراك متاح بعد اعتماد الشركة من الإدارة") : t("تعذر إصدار الفاتورة، حاول مرة أخرى"));
      },
    });
  }

  function subscribe(tier: CompanyTierKey) {
    if (createOrder.isPending) return;
    if (isGuest) { void savePendingPlan(tier, null).then(() => redirectGuestToLogin(null, "/company-plans")); return; }
    if (open && (open.status === "submitted" || open.plan === tier)) { order(tier); return; } // طلب قائم: يفتح فاتورته
    if (!approved) void savePendingPlan(tier, userId);
    setSheet(tier);
  }

  function goToForm(tier: CompanyTierKey) {
    setSheet(null);
    router.push({ pathname: "/company-form", params: { returnTo: "company_plans", plan: tier } } as Href);
  }

  const cards = COMPANY_TIERS.map((tier) => {
    const look = LOOK[tier.key];
    const accent = dk ? "#C7D2FE" : look.title;
    const tint = dk ? "rgba(255,255,255,0.06)" : look.tint;
    const border = dk ? colors.border : look.border;
    const price = tierPrice(settings, tier.key);
    const photos = tierMaxPhotos(settings, tier.key);
    const isCurrent = paidTier === tier.key;
    const hasOpen = open?.plan === tier.key;
    const higher = paidTier ? RANK[tier.key] > RANK[paidTier] : true;
    const label = hasOpen ? (open?.status === "submitted" ? t("قيد مراجعة الإدارة") : t("إكمال الدفع"))
      : company && !approved ? t("متاحة بعد اعتماد الشركة")
      : isCurrent ? t("تجديد الاشتراك")
      : paidTier && higher ? t("ترقية إلى هذه الباقة")
      : t("اشترك الآن");
    const photosWord = photos >= 3 && photos <= 10 ? t("صور") : t("صورة");
    const features = [
      t("إظهار أرقام الهواتف للعملاء في صفحة الشركة"),
      `${t("معرض صور بحد")} ${fmt(photos)} ${photosWord}`,
      ...(tier.provinceFirst ? [t("الظهور في مقدمة ترتيب الشركات داخل محافظة الشركة")] : []),
      ...(tier.allProvincesFirst ? [t("الظهور في مقدمة ترتيب الشركات على مستوى جميع المحافظات")] : []),
    ];
    return (
      <Pressable key={tier.key} onPress={() => subscribe(tier.key)} disabled={createOrder.isPending} accessibilityRole="button" accessibilityLabel={`${t(tier.label)} — ${label}`}
        style={{ borderRadius: 16, borderWidth: isCurrent ? 1.5 : 1, borderColor: isCurrent ? look.icon : border, backgroundColor: colors.card, padding: 12, gap: 8, opacity: createOrder.isPending ? 0.7 : 1,
          shadowColor: "#000", shadowOpacity: dk ? 0 : 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: dk ? 0 : 2 }}>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: look.icon, alignItems: "center", justifyContent: "center" }}>
            <look.Icon color="white" size={22} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ color: accent, fontSize: 16.5, fontWeight: "900", textAlign: "left" }}>{t(tier.label)}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <Text style={{ color: colors.textSubtle, fontSize: 12.5, fontWeight: "700" }}>
                <Text style={{ color: dk ? "#E5E7EB" : look.icon, fontWeight: "900", fontSize: 14.5 }}>{fmt(price)} {t("جنيه")}</Text> / {t("شهريًا")}
              </Text>
              {isCurrent && (
                <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: dk ? "rgba(34,197,94,0.2)" : "#DDF3E4" }}>
                  <ChipLabel text={t("باقتك الحالية")} active textStyle={{ color: dk ? "#86EFAC" : "#1B6B4A", fontSize: 11, fontWeight: "900" }} activeTextStyle={{ color: dk ? "#86EFAC" : "#1B6B4A", fontSize: 11, fontWeight: "900" }} />
                </View>
              )}
              {!!tier.badge && (
                <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: dk ? "rgba(245,158,11,0.2)" : "#FDEBD2" }}>
                  <ChipLabel text={t(tier.badge)} active textStyle={{ color: dk ? "#FCD34D" : "#B45309", fontSize: 11, fontWeight: "900" }} activeTextStyle={{ color: dk ? "#FCD34D" : "#B45309", fontSize: 11, fontWeight: "900" }} />
                </View>
              )}
            </View>
          </View>
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 18, textAlign: "left" }}>{t(look.desc)}</Text>
        {/* المميزات أسطر كاملة العرض (flex: 1) — تلتف بلا قص */}
        <View style={{ backgroundColor: tint, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, gap: 2 }}>
          {features.map((f) => (
            <View key={f} style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
              <Text style={{ color: look.icon, fontSize: 11.5, lineHeight: 18, fontWeight: "900" }}>✓</Text>
              <Text style={{ flex: 1, color: accent, fontSize: 11.5, lineHeight: 18, fontWeight: "700", textAlign: "left" }}>{f}</Text>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 10, borderWidth: 1.5, borderColor: look.icon, paddingVertical: 7, paddingHorizontal: 10 }}>
          <Text style={{ flexShrink: 1, color: accent, fontSize: 13.5, fontWeight: "900", textAlign: "center" }}>{label}</Text>
          <ChevronIcon color={look.icon} ltr={language !== "ar"} size={14} />
        </View>
      </Pressable>
    );
  });

  const sheetLabel = sheet ? t(COMPANY_TIERS.find((x) => x.key === sheet)!.label) : "";
  const primary = { borderRadius: 12, paddingVertical: 12, alignItems: "center", backgroundColor: "#1B6B58" } as const;
  const primaryText = { color: "white", fontSize: 14, fontWeight: "900" } as const;
  const gateModal = sheet ? (
    <Modal visible transparent animationType="fade" onRequestClose={() => setSheet(null)}>
      <View style={{ flex: 1, justifyContent: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.5)" }}>
        <View style={{ width: "100%", maxWidth: 420, alignSelf: "center", borderRadius: 18, padding: 16, gap: 12, backgroundColor: colors.card }}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "900", textAlign: "left" }}>{sheetLabel}</Text>
          {!company ? (
            <>
              <Text style={{ color: colors.textMuted, fontSize: 13.5, lineHeight: 21, textAlign: "left" }}>{t("أضف نشاطك أولًا قبل الاشتراك. بعد اعتماد الإدارة له يمكنك إكمال هذه الباقة.")}</Text>
              <Pressable style={primary} onPress={() => goToForm(sheet)} accessibilityRole="button"><Text style={primaryText}>{t("أضف نشاطك")}</Text></Pressable>
            </>
          ) : !approved ? (
            <>
              <Text style={{ color: colors.textMuted, fontSize: 13.5, lineHeight: 21, textAlign: "left" }}>
                {company.status === "rejected" ? t("تم رفض تسجيل الشركة. عدّل بياناتها ثم أعد إرسالها للمراجعة.") : t("الاشتراك متاح بعد اعتماد الشركة من الإدارة")}
              </Text>
              {company.status === "rejected" && <Pressable style={primary} onPress={() => goToForm(sheet)} accessibilityRole="button"><Text style={primaryText}>{t("تعديل بيانات الشركة")}</Text></Pressable>}
            </>
          ) : (
            <>
              <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: "left" }}>{t("النشاط المراد ترقيته")}</Text>
              <View accessibilityRole="radio" accessibilityState={{ checked: true }} style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1.5, borderColor: "#1B6B58", borderRadius: 12, padding: 10 }}>
                {!!company.logoUrl && <Image source={{ uri: cldOptimized(company.logoUrl, "w_200,q_auto,f_auto") }} style={{ width: 48, height: 48, borderRadius: 10 }} contentFit="cover" />}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontSize: 14, fontWeight: "900", textAlign: "left" }} numberOfLines={2}>{company.name}</Text>
                  <Text style={{ color: colors.textSubtle, fontSize: 12, textAlign: "left" }} numberOfLines={1}>{t(companyCategoryLabel(company.category))}</Text>
                </View>
                <Text style={{ color: "#1B6B58", fontSize: 18, fontWeight: "900" }}>✓</Text>
              </View>
              <Pressable style={[primary, createOrder.isPending && { opacity: 0.6 }]} disabled={createOrder.isPending} onPress={() => order(sheet)} accessibilityRole="button"><Text style={primaryText}>{t("متابعة للدفع")}</Text></Pressable>
            </>
          )}
          <Pressable onPress={() => setSheet(null)} accessibilityRole="button" style={{ alignItems: "center", paddingVertical: 4 }}>
            <Text style={{ color: colors.textMuted, fontWeight: "800" }}>{t("إلغاء")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  ) : null;

  // تذكير بالباقة التى اختارها قبل اعتماد نشاطه.
  const resume = pending && approved && !open ? (
    <Pressable onPress={() => setSheet(pending)} accessibilityRole="button" style={{ borderRadius: 12, borderWidth: 1, borderColor: "#BFE3CC", backgroundColor: dk ? colors.card : "#EAF7EF", padding: 12 }}>
      <Text style={{ color: dk ? "#86EFAC" : "#15803D", fontSize: 13.5, fontWeight: "900", textAlign: "center" }}>{t("تم اعتماد نشاطك — أكمل الاشتراك")}: {t(COMPANY_TIERS.find((x) => x.key === pending)!.label)}</Text>
    </Pressable>
  ) : null;

  if (embedded) {
    // «إدارة شركتي»: نفس البطاقات داخل إطار القسم مع العنوان وسطر المدة.
    return (
      <View style={{ gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: "900", textAlign: "left" }}>{t("باقات الشركات")}</Text>
        <Text style={{ color: colors.textSubtle, fontSize: 12, lineHeight: 18, fontWeight: "600", textAlign: "left" }}>
          {t("اشتراك شهري (30 يومًا) يبدأ احتسابه بعد موافقة الإدارة على طلبك وتفعيله. عند الانتهاء دون تجديد تُخفى الهواتف والصور الزائدة وتعود شركتك للترتيب العادي.")}
        </Text>
        {cards}
        {gateModal}
      </View>
    );
  }
  return <View style={{ gap: 10 }}>{resume}{cards}{gateModal}</View>;
}
