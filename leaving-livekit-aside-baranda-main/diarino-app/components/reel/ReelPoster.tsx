import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { Image, ImageLoadEventData } from "expo-image";

// ↔ بوستر الريل فوق الفيديو (بدل الشاشة السودا): بيظهر فورًا ويختفى بنعومة (fade ~180ms) أول ما الفيديو يشتغل فعليًا.
//   • frameUri = أول إطار من الفيديو (Cloudinary so_0) — نفس نسبة الفيديو بالظبط، ومنه بنحسب نسبة الأبعاد (onFrameLoad).
//   • coverUri = صورة غلاف الإعلان (لو موجودة) — بتظهر تحته *فورًا* لحد ما إطار الفيديو يتحمّل (توليده من Cloudinary لأول مرة ممكن ياخد ثوانى
//     مع الفيديوهات الكبيرة، وكان ده سبب الشاشة السودا)، وبتتشال أول ما الإطار يظهر فمفيش حواف غير متطابقة.
export function ReelPoster({
  frameUri, coverUri, fit, hidden, onFrameLoad,
}: {
  frameUri: string;
  coverUri?: string | null;
  fit: "contain" | "cover";
  hidden: boolean;
  onFrameLoad?: (e: ImageLoadEventData) => void;
}) {
  const opacity = useRef(new Animated.Value(1)).current;
  const [gone, setGone] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);

  useEffect(() => {
    if (hidden) {
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setGone(true);
      });
    } else {
      opacity.stopAnimation();
      opacity.setValue(1);
      setGone(false);
    }
  }, [hidden, opacity]);

  useEffect(() => { setFrameLoaded(false); }, [frameUri]);

  if (hidden && gone) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
      {coverUri && !frameLoaded ? (
        <Image source={{ uri: coverUri }} style={StyleSheet.absoluteFill} contentFit={fit} cachePolicy="memory-disk" priority="high" />
      ) : null}
      <View style={StyleSheet.absoluteFill}>
        <Image
          source={{ uri: frameUri }}
          style={StyleSheet.absoluteFill}
          contentFit={fit}
          cachePolicy="memory-disk"
          priority="high"
          onLoad={(e) => { setFrameLoaded(true); onFrameLoad?.(e); }}
        />
      </View>
    </Animated.View>
  );
}
