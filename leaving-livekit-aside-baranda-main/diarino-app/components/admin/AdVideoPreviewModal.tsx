import { useEffect } from "react";
import { View, Text, Pressable, Modal, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import type { ComponentProps } from "react";
import { cldOptimized } from "../../lib/cloudinary";
import { useThemeColors } from "../../lib/hooks/useThemeColors";

// ↔ معاينة فيديو الإعلان/الريل داخل لوحة الأدمن عند مراجعة طلبات «باقات الإعلانات» (نفس مكتبة expo-video المستعملة فى معاينة «الريلز»).
//   المشغّل يُنشأ فقط عند فتح النافذة (AdPreviewPlayer مكوّن مستقل — useVideoPlayer هوك لا يُنادى شرطيًا) ويُهدم تلقائيًا بإغلاقها.
//   contentFit="contain" فى صندوق 9:16 ليظهر الريل كاملًا بلا قصّ (وأى فيديو أفقى يظهر كاملًا أيضًا). الإغلاق بالضغط خارج البطاقة أو زر الرجوع.
export type AdVideoPreview = { title: string; videoUrl: string; posterUrl: string | null; priceLabel: string; placeLabel: string };

function AdPreviewPlayer({ uri, posterUrl, w, h }: { uri: string; posterUrl: string | null; w: number; h: number }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  useEffect(() => { player.play(); }, [player]);
  return (
    <View style={{ width: w, height: h, borderRadius: 12, overflow: "hidden", backgroundColor: "#000", alignSelf: "center" }}>
      {!!posterUrl && <Image source={{ uri: cldOptimized(posterUrl) }} style={StyleSheet.absoluteFill} contentFit="contain" />}
      <VideoView
        player={player as unknown as ComponentProps<typeof VideoView>["player"]}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
      />
    </View>
  );
}

export function AdVideoPreviewModal({ preview, onClose }: { preview: AdVideoPreview | null; onClose: () => void }) {
  const colors = useThemeColors();
  const { height: winH, width: winW } = useWindowDimensions();
  const boxH = Math.max(240, Math.min(winH * 0.58, 560));
  const boxW = Math.min(winW - 72, Math.round((boxH * 9) / 16));
  return (
    <Modal visible={!!preview} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="إغلاق المعاينة" />
        {preview && (
          <View style={[styles.card, { backgroundColor: colors.card }]}>
            <AdPreviewPlayer key={preview.videoUrl} uri={preview.videoUrl} posterUrl={preview.posterUrl} w={boxW} h={boxH} />
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{preview.title || "إعلان"}</Text>
            <Text style={[styles.meta, { color: colors.textSubtle }]} numberOfLines={2}>{[preview.priceLabel, preview.placeLabel].filter(Boolean).join(" · ")}</Text>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityRole="button">
              <Text style={styles.closeText}>إغلاق</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.7)", alignItems: "center", justifyContent: "center", padding: 16 },
  card: { width: "100%", maxWidth: 420, borderRadius: 20, padding: 16, gap: 8, alignItems: "stretch" },
  title: { fontSize: 15, fontWeight: "900", textAlign: "left", marginTop: 4 },
  meta: { fontSize: 12.5, fontWeight: "700", textAlign: "left" },
  closeBtn: { alignSelf: "stretch", marginTop: 4, borderRadius: 999, paddingVertical: 11, alignItems: "center", backgroundColor: "#111827" },
  closeText: { color: "#fff", fontSize: 13.5, fontWeight: "900" },
});
