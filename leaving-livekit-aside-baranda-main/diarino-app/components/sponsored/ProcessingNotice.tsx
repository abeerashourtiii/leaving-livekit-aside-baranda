import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import { useLanguage } from "../../lib/hooks/useLanguage";

// ↔ v65: تنبيه أنيق فوق مشغّل الإعلان الممول أثناء ترميز Bunny (بدل الشاشة السوداء الصامتة) — يزول تلقائيًا حين يجهز الفيديو.
export function ProcessingNotice({ compact }: { compact?: boolean }) {
  const { t } = useLanguage();
  return (
    <View style={styles.wrap} pointerEvents="none">
      <View style={[styles.pill, compact && { paddingVertical: 10 }]}>
        <ActivityIndicator color="#FBBF24" />
        <Text style={styles.text}>{t("جاري تجهيز ومعالجة الفيديو...")}</Text>
        <Text style={styles.sub}>{t("سيعمل تلقائيًا خلال لحظات")}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", padding: 16 },
  pill: { alignItems: "center", gap: 6, backgroundColor: "rgba(17,24,39,0.82)", borderRadius: 18, paddingHorizontal: 20, paddingVertical: 16, maxWidth: 320 },
  text: { color: "white", fontSize: 14.5, fontWeight: "900", textAlign: "center" },
  sub: { color: "rgba(255,255,255,0.8)", fontSize: 12.5, fontWeight: "700", textAlign: "center" },
});
