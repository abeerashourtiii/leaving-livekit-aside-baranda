import { View, Text, TextInput, Pressable } from "react-native";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { CTA_LABELS, ctaChoices, normalizeAdUrl } from "../../lib/sponsoredAds";
import { normalizeWhatsappPhone } from "../../lib/whatsapp";

// ↔ وجهة التحويل للمساحتين الإعلانيتين (مثل الإعلان الممول): رابط موقع خارجى أو واتساب + عبارة زر الإجراء.
//   ترك الحقل فارغًا = لا تحويل عند الضغط (كما كان). migration 20261217000000.
export type AdSpaceCta = "contact" | "signup";
export type AdDestination = { kind: "whatsapp" | "url"; phone: string; url: string; cta: AdSpaceCta };
export const EMPTY_DESTINATION: AdDestination = { kind: "whatsapp", phone: "", url: "", cta: "contact" };

export function destinationFromOrder(o: { whatsappPhone: string | null; linkUrl: string | null; ctaLabel: string | null }): AdDestination {
  const url = !o.whatsappPhone && !!o.linkUrl;
  const cta: AdSpaceCta = o.ctaLabel === "signup" ? "signup" : "contact";
  return { kind: url ? "url" : "whatsapp", phone: o.whatsappPhone ?? "", url: o.linkUrl ?? "", cta: o.ctaLabel ? cta : url ? "signup" : "contact" };
}

// التحقق وتحويل الإدخال إلى قيم الإرسال. error = مفتاح رسالة للمستخدم.
export function resolveDestination(d: AdDestination): { whatsapp: string; link: string; cta: AdSpaceCta | undefined; error?: "bad_whatsapp" | "bad_link" } {
  if (d.kind === "whatsapp") {
    const wa = normalizeWhatsappPhone(d.phone);
    if (!wa.ok) return { whatsapp: "", link: "", cta: undefined, error: "bad_whatsapp" };
    return { whatsapp: wa.digits, link: "", cta: wa.digits ? "contact" : undefined };
  }
  if (!d.url.trim()) return { whatsapp: "", link: "", cta: undefined };
  const link = normalizeAdUrl(d.url);
  if (!link) return { whatsapp: "", link: "", cta: undefined, error: "bad_link" };
  return { whatsapp: "", link, cta: d.cta };
}

export function AdDestinationFields({ value, onChange }: { value: AdDestination; onChange: (v: AdDestination) => void }) {
  const { t } = useLanguage();
  const c = useThemeColors();
  const chip = (on: boolean, text: string, onPress: () => void) => (
    <Pressable key={text} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: on ? "#22A652" : c.border, backgroundColor: on ? "#22A652" : c.surface }}>
      <Text style={{ color: on ? "white" : c.text, fontWeight: "900", fontSize: 12.5 }}>{text}</Text>
    </Pressable>
  );
  const input = { borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, color: c.text, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, textAlign: "left" } as const;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {chip(value.kind === "whatsapp", t("واتساب"), () => onChange({ ...value, kind: "whatsapp", cta: "contact" }))}
        {chip(value.kind === "url", t("رابط موقع خارجي"), () => onChange({ ...value, kind: "url", cta: value.cta === "contact" ? "signup" : value.cta }))}
      </View>
      {value.kind === "whatsapp" ? (
        <TextInput style={input} value={value.phone} onChangeText={(phone) => onChange({ ...value, phone })} keyboardType="phone-pad" autoCapitalize="none" maxLength={20} placeholder="010xxxxxxxx" placeholderTextColor={c.textSubtle} />
      ) : (
        <>
          <TextInput style={input} value={value.url} onChangeText={(url) => onChange({ ...value, url })} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://example.com" placeholderTextColor={c.textSubtle} />
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {(["signup", "contact"] as AdSpaceCta[]).filter((k) => ctaChoices("url").includes(k)).map((k) => chip(value.cta === k, t(CTA_LABELS[k]), () => onChange({ ...value, cta: k })))}
          </View>
        </>
      )}
      <Text style={{ color: c.textMuted, fontSize: 12.5, lineHeight: 19, textAlign: "left" }}>
        {t("اختر وجهة التحويل عند الضغط على إعلانك: محادثة واتساب (زر «تواصل معنا») أو موقعك الخارجي (زر «سجّل الآن» أو «تواصل معنا»). اتركه فارغًا ولن يحدث تحويل. تظهر الوجهة لمن يضغط على إعلانك.")}
      </Text>
    </View>
  );
}
