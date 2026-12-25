import { useEffect } from "react";
import type { ComponentProps } from "react";
import { StyleProp, ViewStyle } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { Platform } from "react-native";
import { reelPlaybackUri } from "../../lib/cloudinary";
import { bunnyPlaybackUri } from "../../lib/bunny";
import { isLocalMediaUri } from "../../lib/hooks/useBunnyReady";
import { applyReelBufferOptions } from "../../lib/videoBuffer";

// ↔ مشغّل فيديو الإعلان الممول (يُركَّب فقط حين يلزم التشغيل).
//   v65: يقبل رابطًا محليًا (file://… من جهاز المعلن) لمعاينة فورية قبل انتهاء ترميز Bunny، ويبلّغ onError عند فشل التحميل (404/قيد الترميز) ليعيد الأب المحاولة.
export function SponsoredVideo({ url, playing, muted, contentFit, style, controls, active, onError }: {
  url: string; playing: boolean; active?: boolean; // active=false ← مشغّل جار (+1/+2): buffer صغير ≈5ث فقط لتوفير الرصيد (lib/videoBuffer.ts)
  muted: boolean; contentFit: "cover" | "contain"; style?: StyleProp<ViewStyle>; controls?: boolean; onError?: () => void;
}) {
  const source = isLocalMediaUri(url) ? url : (bunnyPlaybackUri(url, Platform.OS) ?? reelPlaybackUri(url));
  const player = useVideoPlayer(source, (p) => { p.loop = true; p.muted = muted; applyReelBufferOptions(p, active ?? playing); });
  useEffect(() => { applyReelBufferOptions(player, active ?? playing); }, [player, active, playing]);
  useEffect(() => {
    player.muted = muted;
    if (playing) player.play(); else player.pause();
  }, [player, playing, muted]);
  useEffect(() => {
    if (!onError) return;
    const sub = player.addListener("statusChange", (e: { status?: string }) => { if (e?.status === "error") onError(); });
    return () => sub.remove();
  }, [player, onError]);
  return <VideoView player={player as unknown as ComponentProps<typeof VideoView>["player"]} style={style} contentFit={contentFit} nativeControls={!!controls} />;
}
