import { View, Text, Pressable } from "react-native";
import Svg, { Path, Circle, Rect } from "react-native-svg";
import type { ReactNode } from "react";
import { useThemeColors } from "../../lib/hooks/useThemeColors";

// ↔ v62: مكوّنات واجهة مشتركة لصفحات «المساحة الإعلانية» (إدارة/حجز) و«إعلان ممول» — تصميم أبيض هادئ بأخضر زمردى. شكل فقط، بلا أى منطق.
export const EMERALD = "#1B6B58";
export const EMERALD_TINT = "#EAF5F0";

export function useAdUi() {
  const c = useThemeColors();
  const dk = c.isDark;
  return {
    c, dk,
    emerald: dk ? "#5DC9A6" : EMERALD,
    tint: dk ? "rgba(93,201,166,0.14)" : EMERALD_TINT,
    line: dk ? c.border : "#E3E8EE",
    fieldBorder: dk ? c.border : "#D9DEE5",
    cardBox: {
      borderWidth: 1, borderColor: dk ? c.border : "#E3E8EE", borderRadius: 16, padding: 14, gap: 10, backgroundColor: c.card,
      shadowColor: "#000", shadowOpacity: dk ? 0 : 0.05, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: dk ? 0 : 1,
    } as const,
  };
}

type IconProps = { color: string; size?: number };
const S = ({ size = 18, color, children, sw = 2 }: IconProps & { children: ReactNode; sw?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);
export const ImageIcon = (p: IconProps) => (<S {...p}><Rect x={3} y={4} width={18} height={16} rx={3} /><Circle cx={9} cy={10} r={1.6} /><Path d="M21 16l-5-5-8 8" /></S>);
export const PhoneIcon = (p: IconProps) => (<S {...p}><Path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" /></S>);
export const LinkIcon = (p: IconProps) => (<S {...p}><Path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" /><Path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" /></S>);
export const WhatsappIcon = (p: IconProps) => (<S {...p}><Path d="M3 21l1.6-4.6A8.5 8.5 0 1112 20.5a8.4 8.4 0 01-4-1L3 21z" /><Path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-2-1-.9.8c-.9-.4-1.7-1.2-2.1-2.1l.8-.9-1-2L9 9.5z" /></S>);
export const CalendarIcon = (p: IconProps) => (<S {...p}><Rect x={3.5} y={5} width={17} height={15} rx={3} /><Path d="M8 3v4M16 3v4M3.5 10h17" /></S>);
export const CalendarClockIcon = (p: IconProps) => (<S {...p}><Path d="M20 11V7a3 3 0 00-3-3H6a3 3 0 00-3 3v10a3 3 0 003 3h5" /><Path d="M8 2.5v3M15 2.5v3M3 9.5h17" /><Circle cx={17} cy={17} r={4} /><Path d="M17 15.2V17l1.2.8" /></S>);
export const CardIcon = (p: IconProps) => (<S {...p}><Rect x={3} y={5.5} width={18} height={13} rx={3} /><Path d="M3 10h18M7 15h3" /></S>);
export const TagIcon = (p: IconProps) => (<S {...p}><Path d="M3 12V4h8l10 10-8 8L3 12z" /><Circle cx={7.5} cy={8.5} r={1.2} /></S>);
export const TimerIcon = (p: IconProps) => (<S {...p}><Circle cx={12} cy={13.5} r={7} /><Path d="M12 10v4M9.5 2.5h5M12 2.5V6.5" /></S>);
export const PencilIcon = (p: IconProps) => (<S {...p}><Path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1z" /><Path d="M14.5 6.5l3 3" /></S>);
export const PlusIcon = (p: IconProps) => (<S {...p} sw={2.6}><Path d="M12 5v14M5 12h14" /></S>);
export const VideoIcon = (p: IconProps) => (<S {...p}><Rect x={3} y={6} width={13} height={12} rx={3} /><Path d="M16 10.5l5-3v9l-5-3" /></S>);
export const DocIcon = (p: IconProps) => (<S {...p}><Path d="M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z" /><Path d="M14 3v5h5M9 13h6M9 17h6" /></S>);
export const UploadIcon = (p: IconProps) => (<S {...p}><Path d="M12 16V4M7 9l5-5 5 5" /><Path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></S>);
export const SparkleIcon = (p: IconProps) => (<S {...p}><Path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" /><Path d="M19 16v4M17 18h4" /></S>);
export const BuildingIcon = (p: IconProps) => (<S {...p}><Path d="M4 21V5a2 2 0 012-2h8a2 2 0 012 2v16M16 9h2a2 2 0 012 2v10M3 21h18M8 8h4M8 12h4M8 16h4" /></S>);
export const CrownIcon = (p: IconProps) => (<S {...p} sw={1.9}><Path d="M3.5 8l4.5 4 4-6 4 6 4.5-4-1.8 10H5.3L3.5 8z" /><Path d="M6 21h12" /></S>);
export const MedalIcon = (p: IconProps) => (<S {...p} sw={1.9}><Path d="M12 3.2l2.2 1.7 2.7-.3.9 2.6 2.2 1.6-.8 2.6.8 2.6-2.2 1.6-.9 2.6-2.7-.3L12 20.2l-2.2-1.7-2.7.3-.9-2.6L4 14.6l.8-2.6L4 9.4l2.2-1.6.9-2.6 2.7.3L12 3.2z" /><Path d="M12 8.6l1 2 2.2.3-1.6 1.6.4 2.2-2-1-2 1 .4-2.2L8.8 10.9 11 10.6l1-2z" /></S>);
export const StorePlusIcon = (p: IconProps) => (<S {...p}><Path d="M4 9l1.5-5h13L20 9M4 9v10a1 1 0 001 1h8M4 9h16M8 9a2 2 0 004 0 2 2 0 004 0" /><Path d="M19 15v6M16 18h6" /></S>);
export function InfoIcon({ color, size = 18 }: IconProps) {
  return (<S color={color} size={size}><Circle cx={12} cy={12} r={9} /><Path d="M12 11v5.2" /><Path d="M12 7.8h.01" /></S>);
}
export function CheckCircle({ color, size = 20 }: IconProps) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>
    </View>
  );
}
// سهم الاتجاه: «<» فى العربية (RTL) و«>» فى الإنجليزية (LTR).
export function ChevronIcon({ color, ltr, size = 18 }: IconProps & { ltr: boolean }) {
  return (<S color={color} size={size} sw={2.8}><Path d={ltr ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} /></S>);
}
export function ArrowIcon({ color, ltr, size = 18 }: IconProps & { ltr: boolean }) {
  return (<S color={color} size={size} sw={2.4}><Path d={ltr ? "M5 12h14M13 6l6 6-6 6" : "M19 12H5M11 6l-6 6 6 6"} /></S>);
}

// شريط تقدم الخطوات: 3 مقاطع (الأول أخضر) + نص «الخطوة 1 من 3 …». شكل فقط (الصفحة تبقى كما هى فى المنطق).
export function StepBar({ step = 1, total = 3, text }: { step?: number; total?: number; text: string }) {
  const { emerald, dk, c } = useAdUi();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < step ? emerald : dk ? c.border : "#DDE3E0" }} />
        ))}
      </View>
      <Text style={{ color: c.textSubtle, fontSize: 12.5, fontWeight: "700", textAlign: "center" }}>{text}</Text>
    </View>
  );
}

// صندوق تنبيه هادئ: tone = info (أزرق/رمادى فاتح) | warn (كريمى/برتقالى فاتح).
export function NoteBox({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  const { c, dk } = useAdUi();
  const warn = tone === "warn";
  const bg = warn ? (dk ? "rgba(245,158,11,0.12)" : "#FFF6E8") : (dk ? c.surface : "#EEF4FA");
  const bd = warn ? (dk ? "rgba(245,158,11,0.35)" : "#F3D9AE") : (dk ? c.border : "#D6E4F2");
  const ic = warn ? (dk ? "#FCD34D" : "#B45309") : (dk ? "#9CA3AF" : "#4B6584");
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 10, borderWidth: 1, borderColor: bd, backgroundColor: bg, padding: 10 }}>
      <InfoIcon color={ic} />
      <Text style={{ flex: 1, color: c.textMuted, fontSize: 12.5, lineHeight: 19, textAlign: "left" }}>{children}</Text>
    </View>
  );
}

// مفتاح تبديل (Segmented Toggle): المحدَّد قرص أبيض على مسار رمادى فاتح.
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { key: T; label: string; icon: (p: IconProps) => ReactNode }[] }) {
  const { c, dk, emerald } = useAdUi();
  return (
    <View style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 14, backgroundColor: dk ? c.surface : "#EBEFED" }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingVertical: 11, paddingHorizontal: 8, borderRadius: 11, backgroundColor: on ? (dk ? c.card : "#FFFFFF") : "transparent",
              shadowColor: "#000", shadowOpacity: on && !dk ? 0.08 : 0, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: on && !dk ? 1 : 0 }}>
            {o.icon({ color: on ? emerald : c.textSubtle, size: 18 })}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 1, color: on ? c.text : c.textSubtle, fontSize: 13.5, fontWeight: "900" }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// كبسولة اختيار بأيقونة: المحدَّدة بإطار أخضر رفيع وخلفية فاتحة.
export function Capsule({ on, label, icon, onPress }: { on: boolean; label: string; icon?: (p: IconProps) => ReactNode; onPress: () => void }) {
  const { c, emerald, tint, fieldBorder } = useAdUi();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 9, paddingHorizontal: 14, borderRadius: 999, borderWidth: on ? 1.5 : 1, borderColor: on ? emerald : fieldBorder, backgroundColor: on ? tint : c.surface }}>
      {icon?.({ color: on ? emerald : c.textMuted, size: 17 })}
      <Text style={{ color: on ? emerald : c.text, fontWeight: "900", fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

// عنوان بطاقة مرقَّم + أيقونة فى الطرف المقابل.
export function CardTitle({ text, icon }: { text: string; icon?: ReactNode }) {
  const { c } = useAdUi();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <Text style={{ flexShrink: 1, color: c.text, fontSize: 15, fontWeight: "900", textAlign: "left" }}>{text}</Text>
      {icon}
    </View>
  );
}

// شارة توفير صغيرة: best = أخضر فاتح، غيرها كريمى دافئ.
export function SaveBadge({ text, best }: { text: string; best?: boolean }) {
  const { dk } = useAdUi();
  return (
    <View style={{ borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: best ? (dk ? "rgba(34,197,94,0.18)" : "#E3F4EA") : (dk ? "rgba(245,158,11,0.18)" : "#FDF0DC") }}>
      <Text style={{ fontSize: 11, fontWeight: "800", color: best ? (dk ? "#86EFAC" : "#1B6B4A") : (dk ? "#FCD34D" : "#B45309") }}>{text}</Text>
    </View>
  );
}

// حقل إدخال بعنوان فوق الحقل (تسمية واضحة) وحواف ناعمة.
export function LabeledField({ label, children }: { label: string; children: ReactNode }) {
  const { c } = useAdUi();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.text, fontSize: 13.5, fontWeight: "900", textAlign: "left" }}>{label}</Text>
      {children}
    </View>
  );
}
