import { useEffect, useRef, useState } from "react";
import { Animated, Platform, StyleSheet } from "react-native";
import type { ComponentProps } from "react";
import { useVideoPlayer, VideoView } from "expo-video";
import { applyReelBufferOptions } from "../../lib/videoBuffer";

// ↔ v77: معاينة صامتة لمدة ثانيتين من أول تشغيل فعلى، ثم onDone فيُفكَّك المشغّل (يتوقف التحميل) ويعود الغلاف.
//   شبكة ضعيفة (لم يبدأ خلال 6 ثوانٍ) أو خطأ ← يبقى الغلاف.
export const PREVIEW_MS = 2000;
const START_TIMEOUT_MS = 6000;

export function CardVideoPreview({ uri, onDone }: { uri: string; onDone?: () => void }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const [failed, setFailed] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const player = useVideoPlayer(uri, (p) => {
    p.muted = true;
    p.loop = false;
    applyReelBufferOptions(p, false); // buffer صغير
    p.play();
  });
  useEffect(() => {
    let stopTimer: ReturnType<typeof setTimeout> | null = null;
    const giveUp = setTimeout(() => doneRef.current?.(), START_TIMEOUT_MS);
    const subs = [
      player.addListener("playingChange", (e: { isPlaying?: boolean }) => {
        if (!e?.isPlaying || stopTimer) return;
        clearTimeout(giveUp);
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== "web" }).start();
        stopTimer = setTimeout(() => doneRef.current?.(), PREVIEW_MS);
      }),
      player.addListener("statusChange", (e: { status?: string }) => { if (e?.status === "error") { setFailed(true); doneRef.current?.(); } }),
    ];
    return () => { clearTimeout(giveUp); if (stopTimer) clearTimeout(stopTimer); subs.forEach((s) => s.remove()); };
  }, [player, opacity]);
  if (failed) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
      <VideoView player={player as unknown as ComponentProps<typeof VideoView>["player"]} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
    </Animated.View>
  );
}
