import { useEffect, useRef, useState } from "react";
import { Animated, Platform, StyleSheet } from "react-native";
import type { ComponentProps } from "react";
import { useVideoPlayer, VideoView } from "expo-video";
import { applyReelBufferOptions } from "../../lib/videoBuffer";

// ↔ v69: معاينة فيديو صامتة قصيرة داخل كارت الشبكة بأسلوب YouTube Shorts Preview.
//   تُركَّب فقط للكارت «النشط» (ظاهر بوضوح، وبحد أقصى كارتين فى الشاشة) وتُفكَّك فور خروجه من الرؤية فيتوقف التحميل.
//   صامتة، تعيد أول PREVIEW_SECONDS ثوانٍ، وبعد PREVIEW_LOOPS دورات تتوقف وتعود صورة الغلاف (لتوفير باندويث Bunny).
//   تظهر فوق صورة الغلاف بتلاشٍ بعد أول إطار فعلى (لا شاشة سوداء)، وأى خطأ تحميل ← يبقى الغلاف فقط.
const PREVIEW_SECONDS = 4;
const PREVIEW_LOOPS = 3;

export function CardVideoPreview({ uri }: { uri: string }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const [failed, setFailed] = useState(false);
  const loops = useRef(0);
  const player = useVideoPlayer(uri, (p) => {
    p.muted = true;
    p.loop = false;
    p.timeUpdateEventInterval = 0.25;
    applyReelBufferOptions(p, false); // buffer صغير (~5ث)
    p.play();
  });
  useEffect(() => {
    const subs = [
      player.addListener("playingChange", (e: { isPlaying?: boolean }) => {
        if (e?.isPlaying) Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== "web" }).start();
      }),
      player.addListener("timeUpdate", (e: { currentTime?: number }) => {
        if ((e?.currentTime ?? 0) >= PREVIEW_SECONDS) {
          loops.current += 1;
          if (loops.current >= PREVIEW_LOOPS) {
            player.pause();
            Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: Platform.OS !== "web" }).start();
          } else {
            player.currentTime = 0;
            player.play();
          }
        }
      }),
      player.addListener("statusChange", (e: { status?: string }) => { if (e?.status === "error") setFailed(true); }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [player, opacity]);
  if (failed) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
      <VideoView player={player as unknown as ComponentProps<typeof VideoView>["player"]} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
    </Animated.View>
  );
}
