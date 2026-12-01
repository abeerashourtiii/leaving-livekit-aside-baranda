import { useEffect, useState } from "react";
import { View, Text, TextInput, Pressable, Modal, KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, StyleSheet } from "react-native";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { useProfile } from "../../lib/hooks/useProfile";
import { useSubmitOpeningAdRequest } from "../../lib/hooks/useAdPackages";
import { showToast } from "../shared/Toast";

// ↔ نموذج طلب «الإعلان الافتتاحى» (الذى يظهر فى صدارة صفحة الريلز الرئيسية): تفاصيل الطلب + رقم الهاتف للتواصل ← يصل مباشرة للوحة الأدمن
//   (قسم «باقات الإعلانات» ← «طلبات الإعلان الافتتاحى») ليتواصل المشرف مع العميل ويفعّله. لا دفع هنا. (opening_ad_requests — migration 20261202000000)
export function OpeningAdRequestModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const { profile } = useProfile();
  const submit = useSubmitOpeningAdRequest();
  const [details, setDetails] = useState("");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    if (visible) setPhone((p) => p || profile?.phoneE164 || "");
  }, [visible, profile?.phoneE164]);

  function send() {
    if (submit.isPending) return;
    if (details.trim().length < 10) return showToast(t("اكتب تفاصيل طلبك (10 أحرف على الأقل)"));
    if (phone.replace(/\D/g, "").length < 7) return showToast(t("اكتب رقم هاتف صحيحًا للتواصل"));
    submit.mutate({ details, phone }, {
      onSuccess: () => {
        showToast(t("تم إرسال طلبك للإدارة وسنتواصل معك قريبًا"));
        setDetails("");
        onClose();
      },
      onError: (err) => {
        const code = err instanceof Error ? err.message : "";
        showToast(code === "too_many" ? t("أرسلت عدة طلبات اليوم، حاول غدًا") : code === "bad_details" ? t("اكتب تفاصيل طلبك (10 أحرف على الأقل)") : code === "bad_phone" ? t("اكتب رقم هاتف صحيحًا للتواصل") : t("تعذر إرسال الطلب، حاول مرة أخرى"));
      },
    });
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t("إغلاق")} />
        <View style={[styles.sheet, { backgroundColor: colors.card }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
            <Text style={[styles.title, { color: colors.text }]}>{t("طلب إعلان افتتاحي")}</Text>
            <Text style={[styles.hint, { color: colors.textSubtle }]}>{t("اكتب تفاصيل ما تريد الإعلان عنه واترك رقم هاتفك، وستتواصل معك الإدارة لإتمام الطلب وتفعيله.")}</Text>
            <Text style={[styles.label, { color: colors.text }]}>{t("تفاصيل الطلب")}</Text>
            <TextInput
              style={[styles.input, styles.multi, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              value={details}
              onChangeText={setDetails}
              multiline
              maxLength={1500}
              placeholder={t("مثال: مشروع سكني جديد — الموقع، عدد الوحدات، المدة المطلوبة...")}
              placeholderTextColor={colors.textSubtle}
            />
            <Text style={[styles.label, { color: colors.text }]}>{t("رقم الهاتف للتواصل")}</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border }]}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              maxLength={30}
              placeholder="01xxxxxxxxx"
              placeholderTextColor={colors.textSubtle}
            />
            <Pressable style={[styles.primary, submit.isPending && { opacity: 0.6 }]} onPress={send} disabled={submit.isPending} accessibilityRole="button">
              {submit.isPending ? <ActivityIndicator color="white" /> : <Text style={styles.primaryText}>{t("إرسال الطلب للإدارة")}</Text>}
            </Pressable>
            <Pressable onPress={onClose} style={{ alignItems: "center", paddingVertical: 6 }}><Text style={{ color: colors.textSubtle, fontWeight: "800" }}>{t("إلغاء")}</Text></Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, maxHeight: "88%", width: "100%", maxWidth: 560, alignSelf: "center" },
  title: { fontSize: 17, fontWeight: "900", textAlign: "left" },
  hint: { fontSize: 12.5, lineHeight: 19, fontWeight: "600", textAlign: "left" },
  label: { fontSize: 13, fontWeight: "800", textAlign: "left" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  multi: { minHeight: 110, textAlignVertical: "top" },
  primary: { backgroundColor: "#7C3AED", borderRadius: 999, paddingVertical: 13, alignItems: "center", marginTop: 4 },
  primaryText: { color: "white", fontWeight: "900", fontSize: 15 },
});
