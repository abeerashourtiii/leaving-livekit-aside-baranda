import { useMemo, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { PROVINCES, SUB_AREA_MAX, districtsForProvince } from "../../data/locations";
import { OptionPickerModal } from "../companies/OptionPickerModal";
import { FormError, FormInput, FormLabel } from "./FormControls";

// ↔ حقول الموقع الموحّدة فى «انشر عقارك» (وتعديل الإعلان) و«اطلب عقارك»: المحافظة (قائمة منسدلة) ← الحى (قائمة منسدلة تابعة للمحافظة، من الدليل المعتمد
//   data/locations.ts) ← «المنطقة» (نص حر اختيارى داخل الحى — sub_area). «الحى» هو الاسم الجديد لما كان يُسمّى «المنطقة»، ويُخزَّن فى نفس العمود القديم (location)،
//   وحد الإعلانات فى باقات الإعلانات يرتبط بـ (المحافظة + الحى). تغيير المحافظة يفرّغ الحى والمنطقة (فلا يبقى حى من محافظة أخرى).
//   إن كان الإعلان القديم يحمل حيًّا غير موجود فى القائمة المعتمدة (قيمة حرة قديمة) يُعرض كما هو حتى يختار المستخدم حيًّا من القائمة.
export type LocationValue = { province: string; district: string; subArea: string };

export function LocationFields({
  value, onChange, errors, showSubArea = true, subAreaOptional = true,
}: {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  errors?: { province?: boolean; district?: boolean };
  showSubArea?: boolean;
  subAreaOptional?: boolean;
}) {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const [picker, setPicker] = useState<null | "province" | "district">(null);
  const districts = useMemo(() => districtsForProvince(value.province), [value.province]);
  const legacyDistrict = !!value.district && value.province !== "" && !districts.includes(value.district);

  const box = (invalid: boolean) => [
    styles.select,
    { backgroundColor: colors.surface, borderColor: invalid ? "#DC2626" : colors.border },
  ];
  return (
    <View style={{ gap: 6 }}>
      <FormLabel text="المحافظة" required />
      <Pressable style={box(!!errors?.province)} onPress={() => setPicker("province")} accessibilityRole="button">
        <Text style={[styles.selectText, { color: value.province ? colors.text : colors.textSubtle }]}>{value.province ? t(value.province) : t("اختر المحافظة")}</Text>
        <Text style={{ color: colors.textSubtle }}>▾</Text>
      </Pressable>
      <FormError text="من فضلك اختر المحافظة" show={!!errors?.province} />

      <FormLabel text="الحي" required />
      <Pressable
        style={[...box(!!errors?.district), !value.province && { opacity: 0.55 }]}
        onPress={() => value.province && setPicker("district")}
        disabled={!value.province}
        accessibilityRole="button"
      >
        <Text style={[styles.selectText, { color: value.district ? colors.text : colors.textSubtle }]}>
          {value.district ? t(value.district) : value.province ? t("اختر الحي") : t("اختر المحافظة أولًا")}
        </Text>
        <Text style={{ color: colors.textSubtle }}>▾</Text>
      </Pressable>
      {legacyDistrict && <Text style={[styles.hint, { color: colors.textSubtle }]}>{t("الحي الحالي قديم وغير موجود في القائمة المعتمدة — اختر الحي من القائمة لتحديثه.")}</Text>}
      <FormError text="من فضلك اختر الحي" show={!!errors?.district} />

      {showSubArea && !!value.district && (
        <>
          <FormLabel text="المنطقة" optional={subAreaOptional} />
          <FormInput
            value={value.subArea}
            onChangeText={(x) => onChange({ ...value, subArea: x })}
            maxLength={SUB_AREA_MAX}
            placeholder="اكتب اسم المنطقة داخل الحي (اختياري) — مثال: الطوابق"
          />
        </>
      )}

      <OptionPickerModal
        visible={picker === "province"}
        title={t("اختر المحافظة")}
        options={PROVINCES.map((p) => ({ value: p, label: p }))}
        selected={value.province}
        onSelect={(x) => onChange(x === value.province ? value : { province: x, district: "", subArea: "" })}
        onClose={() => setPicker(null)}
        renderLabel={(l) => t(l)}
        searchable
        searchPlaceholder={t("ابحث عن محافظة")}
      />
      <OptionPickerModal
        visible={picker === "district"}
        title={t("اختر الحي")}
        options={districts.map((d) => ({ value: d, label: d }))}
        selected={value.district}
        onSelect={(x) => onChange({ ...value, district: x })}
        onClose={() => setPicker(null)}
        renderLabel={(l) => t(l)}
        searchable={districts.length > 10}
        searchPlaceholder={t("ابحث عن حي")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  select: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12 },
  selectText: { flex: 1, fontSize: 14, textAlign: "left" },
  hint: { fontSize: 12, lineHeight: 18, fontWeight: "600", textAlign: "left" },
});
