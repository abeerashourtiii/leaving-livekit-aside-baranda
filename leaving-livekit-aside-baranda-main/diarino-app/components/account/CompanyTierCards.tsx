import { View, Text, Pressable } from "react-native";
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

  function subscribe(tier: CompanyTierKey) {
    if (createOrder.isPending) return;
    if (isGuest) { router.push("/login" as Href); return; }
    if (!company) { router.push("/company-form" as Href); return; }
    if (!approved) { showToast(t("الاشتراك متاح بعد اعتماد الشركة من الإدارة")); return; }
    createOrder.mutate(tier, {
      onSuccess: (row) => router.push({ pathname: "/company-plan-invoice", params: { orderId: row.id } } as Href),
      onError: (err) => {
        const code = err instanceof Error ? err.message : "";
        showToast(code === "company_not_approved" ? t("الاشتراك متاح بعد اعتماد الشركة من الإدارة") : t("تعذر إصدار الفاتورة، حاول مرة أخرى"));
      },
    });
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
        style={{ borderRadius: 18, borderWidth: isCurrent ? 1.5 : 1, borderColor: isCurrent ? look.icon : border, backgroundColor: colors.card, overflow: "hidden", opacity: createOrder.isPending ? 0.7 : 1,
          shadowColor: "#000", shadowOpacity: dk ? 0 : 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: dk ? 0 : 2 }}>
        <View style={{ flexDirection: "row", gap: 14, padding: 14, alignItems: "flex-start" }}>
          <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: look.icon, alignItems: "center", justifyContent: "center", shadowColor: look.icon, shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
            <look.Icon color="white" size={28} />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: accent, fontSize: 19, fontWeight: "900", textAlign: "left" }}>{t(tier.label)}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <Text style={{ color: colors.textSubtle, fontSize: 13, fontWeight: "700" }}>
                <Text style={{ color: dk ? "#E5E7EB" : look.icon, fontWeight: "900", fontSize: 15 }}>{fmt(price)} {t("جنيه")}</Text> / {t("شهريًا")}
              </Text>
              {isCurrent && (
                <View style={{ borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: dk ? "rgba(34,197,94,0.2)" : "#DDF3E4" }}>
                  <Text style={{ color: dk ? "#86EFAC" : "#1B6B4A", fontSize: 11.5, fontWeight: "900" }}>{t("باقتك الحالية")}</Text>
                </View>
              )}
              {!!tier.badge && (
                <View style={{ borderRadius: 8, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: dk ? "rgba(245,158,11,0.2)" : "#FDEBD2" }}>
                  <Text style={{ color: dk ? "#FCD34D" : "#B45309", fontSize: 11.5, fontWeight: "900" }}>{t(tier.badge)}</Text>
                </View>
              )}
            </View>
          </View>
        </View>
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
          <Text style={{ color: colors.textMuted, fontSize: 13.5, lineHeight: 21, textAlign: "left" }}>{t(look.desc)}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {features.map((f) => (
              <View key={f} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: tint }}>
                <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: look.icon }} />
                <Text style={{ color: accent, fontSize: 11.5, fontWeight: "700", flexShrink: 1 }}>{f}</Text>
              </View>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: tint, borderTopWidth: 1, borderTopColor: border }}>
          <Text style={{ flex: 1, color: accent, fontSize: 14, fontWeight: "900", textAlign: "left" }}>{label}</Text>
          <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: look.icon, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
            <ChevronIcon color={look.icon} ltr={language !== "ar"} size={16} />
          </View>
        </View>
      </Pressable>
    );
  });

  if (embedded) {
    // «إدارة شركتي»: نفس البطاقات داخل إطار القسم مع العنوان وسطر المدة.
    return (
      <View style={{ gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: "900", textAlign: "left" }}>{t("باقات الشركات")}</Text>
        <Text style={{ color: colors.textSubtle, fontSize: 12, lineHeight: 18, fontWeight: "600", textAlign: "left" }}>
          {t("اشتراك شهري (30 يومًا) يبدأ احتسابه بعد موافقة الإدارة على طلبك وتفعيله. عند الانتهاء دون تجديد تُخفى الهواتف والصور الزائدة وتعود شركتك للترتيب العادي.")}
        </Text>
        {cards}
      </View>
    );
  }
  return <View style={{ gap: 14 }}>{cards}</View>;
}
