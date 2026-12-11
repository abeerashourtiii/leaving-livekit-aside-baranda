import { useMemo, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { allDistricts, districtsForProvince } from "../../data/locations";
import { dedupeNormalized, includesNormalized } from "../../lib/arabicText";

type Props = {
  // ↔ المحافظات المختارة فى الفلتر: تُعرض أحياؤها فقط؛ لو لا محافظة مختارة تُعرض كل الأحياء.
  provinces: string[];
  selected: string[];
  onChange: (next: string[]) => void;
};

// ↔ فلتر «الحى» (كان «المنطقة»): اختيار متعدد من الدليل المعتمد (data/locations.ts) مع اقتراحات أثناء الكتابة — لا إضافة لأسماء حرة جديدة
//   (القائمة مغلقة لتوحيد الصياغة وضمان دقة عدّاد الحى فى باقات الإعلانات). القيم القديمة المحفوظة فى الفلتر تبقى كشرائح ويمكن حذفها.
//   «المنطقة» الحرة تدخل فى البحث النصى العام (يشمل sub_area) فلا حاجة لخانة منفصلة هنا.
export function RegionAutocompleteField({ provinces, selected, onChange }: Props) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);

  const pool = useMemo(
    () => (provinces.length ? dedupeNormalized(provinces.flatMap((p) => districtsForProvince(p))) : allDistricts()),
    [provinces]
  );
  const suggestions = useMemo(() => {
    const q = query.trim();
    const list = q ? pool.filter((d) => includesNormalized(d, q)) : pool;
    return list.filter((d) => !selected.includes(d)).slice(0, 12);
  }, [pool, query, selected]);

  function addDistrict(name: string) {
    if (!selected.includes(name)) onChange([...selected, name]);
    setQuery("");
  }

  return (
    <View>
      <TextInput
        style={styles.input}
        value={query}
        onChangeText={setQuery}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        placeholder={provinces.length ? t("ابحث عن حي...") : t("ابحث عن حي (اختر المحافظة لتضييق القائمة)...")}
        placeholderTextColor={themeColors.textSubtle}
        returnKeyType="done"
      />
      {/* ↔ الأحياء المختارة (الشارات) فى الأعلى: مباشرةً أسفل خانة البحث وفوق قائمة الاقتراحات، فتبقى ظاهرة ويمكن إزالة أى حى بضغطة (×) دون النزول للأسفل
          أو إغلاق لوحة المفاتيح. */}
      {selected.length > 0 && (
        <View style={[styles.chipsRow, { marginBottom: 6 }]}>
          {selected.map((r) => (
            <Pressable key={r} style={styles.chipActive} onPress={() => onChange(selected.filter((x) => x !== r))} accessibilityRole="button">
              <Text style={styles.chipActiveText}>{t(r)} ×</Text>
            </Pressable>
          ))}
        </View>
      )}
      {focused && suggestions.length > 0 && (
        <View style={styles.list}>
          {suggestions.map((s) => (
            <Pressable key={s} style={styles.row} onPress={() => addDistrict(s)}>
              <Text style={styles.rowText}>{t(s)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    input: { borderWidth: 1, borderColor: themeColors.border, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, fontSize: 13, color: themeColors.text },
    list: { backgroundColor: themeColors.card, borderWidth: 1, borderColor: themeColors.border, borderRadius: 10, marginTop: 4, overflow: "hidden" },
    row: { paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: themeColors.border },
    rowText: { fontSize: 13, color: themeColors.textMuted, fontWeight: "700" },
    rowTextNew: { fontSize: 13, color: "#22A652", fontWeight: "900" },
    chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
    chipActive: { backgroundColor: "#22A652", borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
    chipActiveText: { color: "white", fontWeight: "800", fontSize: 12.5 },
  });
}
