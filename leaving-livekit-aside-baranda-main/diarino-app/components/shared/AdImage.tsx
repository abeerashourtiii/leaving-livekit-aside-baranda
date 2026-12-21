import { useState } from "react";
import { View, StyleSheet, type StyleProp, type ViewStyle, type LayoutChangeEvent } from "react-native";
import { Image } from "expo-image";
import { cldOptimized } from "../../lib/cloudinary";
import { cropLayout, parseBunnyCrop, bunnyImageVariant } from "../../lib/bunnyImage";

// ↔ صورة إعلان/بانر: لو الرابط عليه مواصفات قص Bunny (?cr=…) تُرسم الصورة الأصلية مُزاحة/مكبّرة داخل الإطار فيظهر الجزء المقصوص فقط
//   (وpad=1: احتواء كامل بخلفية ضبابية). بغير ذلك = صورة عادية بنفس مسار cldOptimized القديم (Cloudinary أو Bunny).
export function AdImage({ url, transform = "w_700,q_auto,f_auto", style, contentFit = "cover" }: {
  url: string | null | undefined; transform?: string; style?: StyleProp<ViewStyle>; contentFit?: "cover" | "contain";
}) {
  const crop = parseBunnyCrop(url);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  if (!crop || !url) return <Image source={{ uri: cldOptimized(url, transform) }} style={style as object} contentFit={contentFit} />;
  const onLayout = (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const full = bunnyImageVariant(url, "w_1600,q_80");
  const lay = box ? cropLayout(crop, box.w, box.h) : null;
  return (
    <View style={[style, { overflow: "hidden" }]} onLayout={onLayout}>
      {crop.pad && <Image source={{ uri: bunnyImageVariant(url, "w_400,q_60") }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={25} />}
      {lay && <Image source={{ uri: full }} style={{ position: "absolute", width: lay.width, height: lay.height, left: lay.left, top: lay.top }} contentFit="fill" />}
    </View>
  );
}
