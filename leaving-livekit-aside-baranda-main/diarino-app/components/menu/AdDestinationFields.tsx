import { View, Text, TextInput } from "react-native";
import type { ReactNode } from "react";
import { Capsule, LinkIcon, PhoneIcon, WhatsappIcon } from "../ads/AdFlowUi";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { CTA_LABELS, ctaChoices, normalizeAdUrl } from "../../lib/sponsoredAds";
import { normalizeWhatsappPhone } from "../../lib/whatsapp";

// ↔ وجهة التحويل للمساحتين الإعلانيتين (مثل الإعلان الممول): رابط موقع خارجى أو واتساب + عبارة زر الإجراء.
//   ترك الحقل فارغًا = لا تحويل عند الضغط (كما كان). migration 20261217000000.
export type AdSpaceCta = "contact" | "signup";
// ↔ v63: kind="call" = اتصال هاتفى (الرقم نفسه phone؛ يُخزَّن مع contact_kind='call' — migration 20261222010000).
export type AdDestination = { kind: "whatsapp" | "call" | "url"; phone: string; url: string; cta: AdSpaceCta };
export const EMPTY_DESTINATION: AdDestination = { kind: "whatsapp", phone: "", url: "", cta: "contact" };

export function destinationFromOrder(o: { whatsappPhone: string | null; linkUrl: string | null; ctaLabel: string | null; contactKind?: "whatsapp" | "call" }): AdDestination {
  const url = !o.whatsappPhone && !!o.linkUrl;
  const cta: AdSpaceCta = o.ctaLabel === "signup" ? "signup" : "contact";
  return { kind: url ? "url" : o.contactKind === "call" && !!o.whatsappPhone ? "call" : "whatsapp", phone: o.whatsappPhone ?? "", url: o.linkUrl ?? "", cta: o.ctaLabel ? cta : url ? "signup" : "contact" };
}

// التحقق وتحويل الإدخال إلى قيم الإرسال. error = مفتاح رسالة للمستخدم.
export function resolveDestination(d: AdDestination): { whatsapp: string; link: string; cta: AdSpaceCta | undefined; contactKind: "whatsapp" | "call"; error?: "bad_whatsapp" | "bad_link" } {
  if (d.kind === "whatsapp" || d.kind === "call") {
    const wa = normalizeWhatsappPhone(d.phone);
    if (!wa.ok) return { whatsapp: "", link: "", cta: undefined, contactKind: "whatsapp", error: "bad_whatsapp" };
    // اتصال بلا رقم = لا تحويل (كواتساب الفارغ)، فنعود لنوع واتساب الافتراضى.
    return { whatsapp: wa.digits, link: "", cta: wa.digits ? "contact" : undefined, contactKind: d.kind === "call" && wa.digits ? "call" : "whatsapp" };
  }
  if (!d.url.trim()) return { whatsapp: "", link: "", cta: undefined, contactKind: "whatsapp" };
  const link = normalizeAdUrl(d.url);
  if (!link) return { whatsapp: "", link: "", cta: undefined, contactKind: "whatsapp", error: "bad_link" };
  return { whatsapp: "", link, cta: d.cta, contactKind: "whatsapp" };
}

export function AdDestinationFields({ value, onChange }: { value: AdDestination; onChange: (v: AdDestination) => void }) {
  const { t } = useLanguage();
  const c = useThemeColors();
  // ↔ v62: كبسولات بأيقونات (واتساب / رابط موقع خارجى) والمحدَّدة بإطار أخضر رفيع، وحقل بتسمية «رقم التواصل» على الحد العلوى. المنطق (AdDestination/resolveDestination) بلا تغيير.
  const input = { borderWidth: 1, borderColor: c.isDark ? c.border : "#D9DEE5", backgroundColor: c.surface, color: c.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontSize: 14, textAlign: "left" } as const;
  const floating = (label: string, field: ReactNode) => (
    <View style={{ marginTop: 6 }}>
      {field}
      <Text style={{ position: "absolute", top: -9, end: 12, paddingHorizontal: 5, backgroundColor: c.card, color: c.textSubtle, fontSize: 11.5, fontWeight: "700" }}>{label}</Text>
    </View>
  );
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Capsule on={value.kind === "whatsapp"} label={t("واتساب")} icon={WhatsappIcon} onPress={() => onChange({ ...value, kind: "whatsapp", cta: "contact" })} />
        <Capsule on={value.kind === "call"} label={t("اتصال هاتفي")} icon={PhoneIcon} onPress={() => onChange({ ...value, kind: "call", cta: "contact" })} />
        <Capsule on={value.kind === "url"} label={t("رابط موقع خارجي")} icon={LinkIcon} onPress={() => onChange({ ...value, kind: "url", cta: value.cta === "contact" ? "signup" : value.cta })} />
      </View>
      {value.kind === "whatsapp" || value.kind === "call" ? (
        floating(t("رقم التواصل"), <TextInput style={input} value={value.phone} onChangeText={(phone) => onChange({ ...value, phone })} keyboardType="phone-pad" autoCapitalize="none" maxLength={20} placeholder="010xxxxxxxx" placeholderTextColor={c.textSubtle} />)
      ) : (
        <>
          {floating(t("رابط الموقع"), <TextInput style={input} value={value.url} onChangeText={(url) => onChange({ ...value, url })} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://example.com" placeholderTextColor={c.textSubtle} />)}
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {(["signup", "contact"] as AdSpaceCta[]).filter((k) => ctaChoices("url").includes(k)).map((k) => <Capsule key={k} on={value.cta === k} label={t(CTA_LABELS[k])} onPress={() => onChange({ ...value, cta: k })} />)}
          </View>
        </>
      )}
      <Text style={{ color: c.textSubtle, fontSize: 12, lineHeight: 18, textAlign: "left" }}>
        {t("اختر وجهة التحويل عند الضغط على إعلانك: محادثة واتساب (زر «تواصل معنا») أو اتصال هاتفي (زر «اتصل الآن») أو موقعك الخارجي (زر «سجّل الآن» أو «تواصل معنا»). اتركه فارغًا ولن يحدث تحويل. تظهر الوجهة لمن يضغط على إعلانك.")}
      </Text>
    </View>
  );
}
