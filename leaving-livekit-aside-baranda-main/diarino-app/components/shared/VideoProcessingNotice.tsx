import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "../../lib/hooks/useLanguage";

// ↔ رسالة «جاري معالجة الفيديو» فوق المشغّل أثناء ترميز Bunny Stream (أول دقائق بعد النشر): بدل شاشة سوداء صامتة توحى بعطل.
//   المشغّل يعيد المحاولة تلقائيًا فى الخلفية ويبدأ التشغيل وحده فور جاهزية الفيديو.
export function VideoProcessingNotice({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage();
  return (
    <View style={styles.wrap} pointerEvents="none">
      <View style={[styles.box, compact && styles.boxCompact]}>
        <ActivityIndicator color="#fff" />
        <Text style={[styles.text, compact && styles.textCompact]}>{t("جاري معالجة وتجهيز الفيديو بجودات العرض... سيعمل تلقائياً خلال لحظات")}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)", padding: 16 },
  box: { alignItems: "center", gap: 10, maxWidth: 320, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 16, backgroundColor: "rgba(17,24,39,0.82)" },
  boxCompact: { gap: 6, paddingVertical: 10 },
  text: { color: "#fff", fontSize: 14, fontWeight: "800", textAlign: "center", lineHeight: 22 },
  textCompact: { fontSize: 12.5, lineHeight: 19 },
});
