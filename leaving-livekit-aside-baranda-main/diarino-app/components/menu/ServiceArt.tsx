import type { ComponentType, PropsWithChildren } from "react";
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient as SvgGradient, Path, Polygon, Rect, Stop } from "react-native-svg";

const SvgDefs = Defs as unknown as ComponentType<PropsWithChildren>;

// ↔ رسومات قسم «الخدمات» (تصميم v58): رسوم مسطّحة مرسومة بالكود (SVG) — نفس الشكل على أندرويد/آيفون/ويب/APK، وبلا ملفات صور ثقيلة.
//   كل رسمة فى لوحة 240×150 وتُمدَّد بحفظ النسبة داخل مساحتها. الأدمن يقدر يستبدلها بصورة لأى كارت من «أيقونات صفحة القائمة» (image_url).
export type ServiceArtKey = "development" | "finishing" | "marketing" | "supplies" | "moving";

const VB = "0 0 240 150";

function Development() {
  return (
    <Svg width="100%" height="100%" viewBox={VB} preserveAspectRatio="xMidYMid meet">
      <SvgDefs>
        <SvgGradient id="devGround" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#7FB8E0" />
          <Stop offset="1" stopColor="#3E7FB3" />
        </SvgGradient>
      </SvgDefs>
      {/* مخطط أرضى مائل */}
      <Polygon points="30,118 150,92 232,112 112,142" fill="url(#devGround)" stroke="#CFE6F5" strokeWidth={1.5} />
      <Path d="M62,112 L172,98 M80,122 L190,104 M96,132 L206,108 M52,106 L140,126 M80,100 L168,119 M110,95 L196,114" stroke="#E9F4FB" strokeOpacity={0.55} strokeWidth={1} />
      {/* مبنى */}
      <Polygon points="104,96 134,90 134,52 104,58" fill="#F4F8FB" />
      <Polygon points="134,90 160,96 160,58 134,52" fill="#C9DCEB" />
      <Polygon points="104,58 134,52 160,58 130,64" fill="#9CC0DC" />
      <G fill="#2E7BB8">
        {[0, 1, 2, 3].map((r) => (
          <G key={r}>
            <Polygon points={`109,${64 + r * 7} 119,${62 + r * 7} 119,${66 + r * 7} 109,${68 + r * 7}`} />
            <Polygon points={`122,${61.5 + r * 7} 130,${60 + r * 7} 130,${64 + r * 7} 122,${65.5 + r * 7}`} />
            <Polygon points={`138,${60 + r * 7} 146,${62 + r * 7} 146,${66 + r * 7} 138,${64 + r * 7}`} />
            <Polygon points={`149,${62.5 + r * 7} 156,${64 + r * 7} 156,${68 + r * 7} 149,${66.5 + r * 7}`} />
          </G>
        ))}
      </G>
      <Polygon points="80,104 104,98 104,78 80,84" fill="#E4EEF6" />
      <Polygon points="104,98 118,102 118,82 104,78" fill="#B6CFE2" />
      {/* رافعة */}
      <Rect x={178} y={32} width={5} height={70} fill="#E9A23B" />
      <Path d="M178,34 L183,34 M178,46 L183,46 M178,58 L183,58 M178,70 L183,70 M178,82 L183,82" stroke="#B9771B" strokeWidth={1.2} />
      <Rect x={140} y={28} width={86} height={5} fill="#E9A23B" />
      <Polygon points="183,28 183,18 192,28" fill="#E9A23B" />
      <Line x1={150} y1={33} x2={150} y2={56} stroke="#3B3B3B" strokeWidth={1.4} />
      <Rect x={146} y={55} width={8} height={5} fill="#444" />
      <Rect x={214} y={33} width={9} height={7} fill="#6B6B6B" />
      {/* فرجار */}
      <Path d="M44,28 L62,98" stroke="#E0B25A" strokeWidth={4} strokeLinecap="round" />
      <Path d="M62,28 L48,98" stroke="#E0B25A" strokeWidth={4} strokeLinecap="round" />
      <Circle cx={53} cy={22} r={6} fill="#C9962F" />
      <Rect x={48} y={14} width={10} height={6} rx={2} fill="#E6C06B" />
      {/* مسطرة */}
      <Rect x={72} y={38} width={10} height={70} rx={2} fill="#F3D27C" stroke="#C9A24A" strokeWidth={1} />
      <Path d="M72,48 L77,48 M72,58 L77,58 M72,68 L77,68 M72,78 L77,78 M72,88 L77,88 M72,98 L77,98" stroke="#8E6B1E" strokeWidth={1} />
    </Svg>
  );
}

function Finishing() {
  return (
    <Svg width="100%" height="100%" viewBox={VB} preserveAspectRatio="xMidYMid meet">
      {/* إطار صورة */}
      <Rect x={38} y={34} width={28} height={36} rx={2} fill="#7B6B4F" />
      <Rect x={42} y={38} width={20} height={28} rx={1} fill="#C9B88F" />
      <Path d="M44,60 L52,50 L58,57 L62,52" stroke="#8C7B55" strokeWidth={2} fill="none" />
      {/* نبتة */}
      <Path d="M32,138 L40,116 L62,116 L68,138 Z" fill="#5C6B4F" />
      <Path d="M50,116 C42,98 36,92 30,86 M50,116 C52,96 56,90 62,82 M50,116 C58,100 70,98 76,94" stroke="#355A2C" strokeWidth={3} fill="none" strokeLinecap="round" />
      <Ellipse cx={30} cy={86} rx={7} ry={4} fill="#4C8B3B" />
      <Ellipse cx={63} cy={82} rx={7} ry={4} fill="#4C8B3B" />
      <Ellipse cx={77} cy={94} rx={7} ry={4} fill="#4C8B3B" />
      {/* مصباح معلّق */}
      <Line x1={132} y1={0} x2={132} y2={34} stroke="#2F2F2F" strokeWidth={1.6} />
      <Path d="M114,52 C116,40 124,34 132,34 C140,34 148,40 150,52 Z" fill="#3A3A3A" />
      <Ellipse cx={132} cy={52} rx={18} ry={3.5} fill="#1F1F1F" />
      <Path d="M122,56 L142,56 L152,100 L112,100 Z" fill="#F6E08A" fillOpacity={0.28} />
      {/* أريكة */}
      <Rect x={86} y={96} width={104} height={34} rx={8} fill="#5E7A55" />
      <Rect x={80} y={84} width={16} height={46} rx={7} fill="#4F6947" />
      <Rect x={180} y={84} width={16} height={46} rx={7} fill="#4F6947" />
      <Rect x={96} y={86} width={36} height={22} rx={7} fill="#6D8C63" />
      <Rect x={136} y={86} width={36} height={22} rx={7} fill="#6D8C63" />
      <Rect x={92} y={124} width={5} height={10} fill="#2F2F2F" />
      <Rect x={178} y={124} width={5} height={10} fill="#2F2F2F" />
      {/* لوحة ألوان */}
      <G transform="translate(194,40) rotate(12)">
        <Rect x={0} y={0} width={14} height={44} rx={2} fill="#FFFFFF" />
        <Rect x={2} y={2} width={10} height={9} fill="#E58FA1" />
        <Rect x={2} y={12} width={10} height={9} fill="#F2C94C" />
        <Rect x={2} y={22} width={10} height={9} fill="#9BD1A5" />
        <Rect x={2} y={32} width={10} height={9} fill="#8EC5E8" />
      </G>
      {/* مثلث هندسى */}
      <Polygon points="196,136 232,136 232,100" fill="#E7B948" stroke="#B88A1F" strokeWidth={1.5} />
      <Polygon points="209,132 227,132 227,114" fill="#8F9C82" />
    </Svg>
  );
}

function Marketing() {
  return (
    <Svg width="100%" height="100%" viewBox={VB} preserveAspectRatio="xMidYMid meet">
      {/* لوحة رسم بيانى */}
      <Rect x={134} y={14} width={92} height={62} rx={5} fill="#FFFFFF" stroke="#E6D2C7" strokeWidth={2} />
      <Rect x={146} y={52} width={10} height={16} fill="#3F7FBF" />
      <Rect x={162} y={44} width={10} height={24} fill="#3F7FBF" />
      <Rect x={178} y={36} width={10} height={32} fill="#3F7FBF" />
      <Rect x={194} y={28} width={10} height={40} fill="#3F7FBF" />
      <Path d="M146,46 L168,36 L184,28 L210,18" stroke="#3FA45B" strokeWidth={3} fill="none" strokeLinecap="round" />
      <Polygon points="214,16 202,15 208,26" fill="#3FA45B" />
      {/* بوق */}
      <Path d="M104,38 L128,26 L128,52 L104,44 Z" fill="#E0463A" />
      <Rect x={98} y={37} width={9} height={9} rx={2} fill="#F5F5F5" />
      <Path d="M114,45 L118,58" stroke="#B9342B" strokeWidth={3} strokeLinecap="round" />
      {/* منزل */}
      <Rect x={74} y={78} width={78} height={54} fill="#F4D9A8" />
      <Polygon points="66,80 113,46 160,80" fill="#33527A" />
      <Rect x={104} y={100} width={18} height={32} rx={2} fill="#D9503B" />
      <Rect x={82} y={92} width={16} height={16} fill="#8EC5E8" stroke="#fff" strokeWidth={2} />
      <Rect x={130} y={92} width={16} height={16} fill="#8EC5E8" stroke="#fff" strokeWidth={2} />
      <Rect x={134} y={50} width={10} height={20} fill="#C2553B" />
      <Ellipse cx={74} cy={132} rx={12} ry={8} fill="#4C8B3B" />
      <Ellipse cx={154} cy={132} rx={12} ry={8} fill="#4C8B3B" />
      {/* عدسة */}
      <Circle cx={52} cy={62} r={22} fill="#CFE8F7" fillOpacity={0.85} stroke="#8C5A3C" strokeWidth={6} />
      <Path d="M38,83 L20,118" stroke="#C25A63" strokeWidth={9} strokeLinecap="round" />
      <Path d="M40,52 C44,46 52,44 58,46" stroke="#fff" strokeWidth={3} fill="none" strokeLinecap="round" />
      {/* ورقة */}
      <G transform="translate(168,104) rotate(-8)">
        <Rect x={0} y={0} width={52} height={36} rx={3} fill="#FFFFFF" stroke="#D9C7BB" strokeWidth={1.5} />
        <Path d="M6,10 L30,10 M6,18 L36,18 M6,26 L26,26" stroke="#B9A89B" strokeWidth={2} />
        <Rect x={36} y={22} width={12} height={10} fill="#3F7FBF" />
      </G>
    </Svg>
  );
}

function Supplies() {
  return (
    <Svg width="100%" height="100%" viewBox={VB} preserveAspectRatio="xMidYMid meet">
      {/* لمبة + قابس */}
      <Path d="M34,18 C16,18 10,44 24,58 C28,62 30,66 30,72 L52,72 C52,66 54,62 58,58 C72,44 66,18 48,18 Z" transform="translate(-4,2)" fill="#F6E27A" stroke="#E7C340" strokeWidth={2} />
      <Path d="M32,52 L36,40 L42,52 L46,40" stroke="#C99A1A" strokeWidth={2} fill="none" strokeLinecap="round" />
      <Rect x={22} y={72} width={26} height={10} rx={3} fill="#D7DCE0" />
      <Rect x={26} y={82} width={18} height={5} rx={2} fill="#9AA3AA" />
      <Path d="M35,88 L35,106 C35,118 52,114 56,124 L62,124" stroke="#EDEDED" strokeWidth={4} fill="none" strokeLinecap="round" />
      <Rect x={58} y={116} width={26} height={16} rx={4} fill="#F3F3F3" stroke="#BDBDBD" strokeWidth={1.5} />
      <Rect x={84} y={119} width={8} height={3} fill="#8A8A8A" />
      <Rect x={84} y={126} width={8} height={3} fill="#8A8A8A" />
      {/* صنبور + نقطة ماء */}
      <Path d="M104,60 L104,34 C104,24 112,18 124,18 L150,18 L150,32 L128,32 C122,32 120,36 120,40 L120,60 Z" fill="#CBD2D8" stroke="#9FA8AF" strokeWidth={2} />
      <Rect x={96} y={58} width={32} height={10} rx={3} fill="#AEB7BE" />
      <Rect x={140} y={32} width={12} height={12} rx={2} fill="#AEB7BE" />
      <Rect x={146} y={10} width={16} height={8} rx={2} fill="#E0463A" />
      <Path d="M146,56 C140,66 138,72 146,76 C154,72 152,66 146,56 Z" fill="#3FA0E0" />
      {/* رولة دهان */}
      <Rect x={178} y={20} width={50} height={22} rx={7} fill="#F2E4B6" stroke="#D7C48A" strokeWidth={2} />
      <Path d="M228,31 L236,31 L236,64 L206,64 L206,74" stroke="#7A7F85" strokeWidth={3.5} fill="none" strokeLinejoin="round" />
      <Rect x={198} y={74} width={16} height={46} rx={5} fill="#E0463A" />
    </Svg>
  );
}

function Moving() {
  return (
    <Svg width="100%" height="100%" viewBox={VB} preserveAspectRatio="xMidYMid meet">
      {/* ونش يرفع أريكة */}
      <Rect x={150} y={8} width={6} height={58} fill="#8A97A6" />
      <Polygon points="150,8 156,8 134,30 128,30" fill="#8A97A6" />
      <Line x1={136} y1={26} x2={118} y2={26} stroke="#C7D0D9" strokeWidth={4} />
      <Line x1={124} y1={26} x2={124} y2={54} stroke="#2F2F2F" strokeWidth={1.5} />
      <Rect x={96} y={52} width={56} height={22} rx={6} fill="#F1E3C3" stroke="#C9B58A" strokeWidth={1.5} />
      <Rect x={92} y={50} width={10} height={26} rx={4} fill="#E2CFA2" />
      <Rect x={146} y={50} width={10} height={26} rx={4} fill="#E2CFA2" />
      {/* شاحنة */}
      <Rect x={74} y={84} width={100} height={42} rx={5} fill="#F2F2EE" stroke="#C9CCC5" strokeWidth={1.5} />
      <Path d="M174,100 L196,100 L212,116 L212,126 L174,126 Z" fill="#F2C94C" />
      <Path d="M182,103 L194,103 L204,114 L182,114 Z" fill="#9BD0EA" />
      <Rect x={74} y={124} width={138} height={5} fill="#5E6A75" />
      <Circle cx={100} cy={132} r={10} fill="#2B2B2B" /><Circle cx={100} cy={132} r={4.5} fill="#B8BEC4" />
      <Circle cx={192} cy={132} r={10} fill="#2B2B2B" /><Circle cx={192} cy={132} r={4.5} fill="#B8BEC4" />
      {/* خطوط سرعة */}
      <Path d="M58,92 L72,92 M52,102 L72,102 M58,112 L72,112" stroke="#9FB4C7" strokeWidth={2.5} strokeLinecap="round" />
      {/* صناديق */}
      <Rect x={14} y={104} width={32} height={26} fill="#D69A55" stroke="#A8702F" strokeWidth={1.5} />
      <Rect x={14} y={104} width={32} height={7} fill="#E6B572" />
      <Rect x={26} y={80} width={26} height={24} fill="#C98B4B" stroke="#A8702F" strokeWidth={1.5} />
      <Rect x={26} y={80} width={26} height={6} fill="#E0AC68" />
    </Svg>
  );
}

export function ServiceArt({ k }: { k: string }) {
  switch (k as ServiceArtKey) {
    case "development": return <Development />;
    case "finishing": return <Finishing />;
    case "marketing": return <Marketing />;
    case "supplies": return <Supplies />;
    case "moving": return <Moving />;
    default: return null;
  }
}
