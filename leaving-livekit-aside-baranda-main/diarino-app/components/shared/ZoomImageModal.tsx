import { Modal, View, Text, Pressable, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// ↔ v76: عارض صورة واحدة بملء الشاشة مع تكبير: قرص بإصبعين + سحب، وأزرار +/− (للويب ولمن لا يستخدم القرص).
const MAX = 4;

export function ZoomImageModal({ uri, visible, onClose, closeLabel }: { uri: string; visible: boolean; onClose: () => void; closeLabel: string }) {
  if (!visible) return null;
  return <Viewer uri={uri} onClose={onClose} closeLabel={closeLabel} />;
}

function Viewer({ uri, onClose, closeLabel }: { uri: string; onClose: () => void; closeLabel: string }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scale = useSharedValue(1);
  const start = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onStart(() => { start.value = scale.value; })
    .onUpdate((e) => { scale.value = Math.min(MAX, Math.max(1, start.value * e.scale)); })
    .onEnd(() => { if (scale.value <= 1) { x.value = withTiming(0); y.value = withTiming(0); } });
  const pan = Gesture.Pan()
    .onStart(() => { sx.value = x.value; sy.value = y.value; })
    .onUpdate((e) => {
      const mx = (width * (scale.value - 1)) / 2;
      const my = (height * (scale.value - 1)) / 2;
      x.value = Math.min(mx, Math.max(-mx, sx.value + e.translationX));
      y.value = Math.min(my, Math.max(-my, sy.value + e.translationY));
    });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }] }));

  function zoom(step: number) {
    const next = Math.min(MAX, Math.max(1, scale.value + step));
    scale.value = withTiming(next);
    if (next === 1) { x.value = withTiming(0); y.value = withTiming(0); }
  }
  const btn = { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" } as const;
  const glyph = { color: "white", fontSize: 22, fontWeight: "900" } as const;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.95)" }}>
        <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
          <Animated.View style={[{ flex: 1 }, style]}>
            <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" />
          </Animated.View>
        </GestureDetector>
        <Pressable style={[btn, { position: "absolute", top: insets.top + 12, left: 14 }]} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel}>
          <Text style={glyph}>✕</Text>
        </Pressable>
        <View style={{ position: "absolute", bottom: insets.bottom + 20, left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 16 }}>
          <Pressable style={btn} onPress={() => zoom(-0.75)} accessibilityRole="button" accessibilityLabel="-"><Text style={glyph}>−</Text></Pressable>
          <Pressable style={btn} onPress={() => zoom(0.75)} accessibilityRole="button" accessibilityLabel="+"><Text style={glyph}>+</Text></Pressable>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
