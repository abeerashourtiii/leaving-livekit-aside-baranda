import { useEffect } from "react";
import { StyleProp, ViewStyle } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import { Platform } from "react-native";
import { reelPlaybackUri } from "../../lib/cloudinary";
import { bunnyPlaybackUri } from "../../lib/bunny";
import { applyReelBufferOptions } from "../../lib/videoBuffer";

// ↔ مشغّل فيديو الإعلان الممول (يُركَّب فقط حين يلزم التشغيل).
export function SponsoredVideo({ url, playing, muted, contentFit, style, controls, active }: {
  url: string; playing: boolean; active?: boolean; // active=false ← مشغّل جار (+1/+2): buffer صغير ≈5ث فقط لتوفير الرصيد (lib/videoBuffer.ts)
  muted: boolean; contentFit: "cover" | "contain"; style?: StyleProp<ViewStyle>; controls?: boolean;
}) {
  const player = useVideoPlayer(bunnyPlaybackUri(url, Platform.OS) ?? reelPlaybackUri(url), (p) => { p.loop = true; p.muted = muted; applyReelBufferOptions(p, active ?? playing); });
  useEffect(() => { applyReelBufferOptions(player, active ?? playing); }, [player, active, playing]);
  useEffect(() => {
    player.muted = muted;
    if (playing) player.play(); else player.pause();
  }, [player, playing, muted]);
  return <VideoView player={player} style={style} contentFit={contentFit} nativeControls={!!controls} />;
}
