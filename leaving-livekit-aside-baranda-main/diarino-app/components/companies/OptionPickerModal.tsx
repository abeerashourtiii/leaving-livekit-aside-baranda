import { useEffect, useMemo, useState } from "react";
import { Modal, Text, Pressable, FlatList, TextInput } from "react-native";
import { includesNormalized } from "../../lib/arabicText";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors } from "../../lib/hooks/useThemeColors";
import { createCompanyStyles } from "./companyStyles";

// قائمة اختيار منسدلة (Bottom sheet) بسيطة تعمل على الويب والموبايل — للمحافظة/الحى/النشاط (قسم «الخدمات» ونشر العقار وطلبه والبحث).
// searchable: خانة بحث أعلى القائمة (للأحياء الكثيرة: حتى 55 حيًّا فى المحافظة) بمطابقة عربية مُطبَّعة.
export function OptionPickerModal<T extends string>({ visible, title, options, selected, onSelect, onClose, allowClear, clearLabel, renderLabel, searchable, searchPlaceholder }: {
  visible: boolean;
  title: string;
  options: { value: T; label: string }[];
  selected: T | "" | undefined;
  onSelect: (value: T | "") => void;
  onClose: () => void;
  allowClear?: boolean;
  clearLabel?: string;
  renderLabel?: (label: string) => string;
  searchable?: boolean;
  searchPlaceholder?: string;
}) {
  const { t } = useLanguage();
  const colors = useThemeColors();
  const styles = createCompanyStyles(colors);
  const [query, setQuery] = useState("");
  useEffect(() => { if (!visible) setQuery(""); }, [visible]);
  const filtered = useMemo(() => (searchable && query.trim() ? options.filter((o) => includesNormalized(o.label, query) || includesNormalized(renderLabel ? renderLabel(o.label) : o.label, query)) : options), [options, query, searchable, renderLabel]);
  const data: { value: T | ""; label: string }[] = allowClear && !query.trim() ? [{ value: "", label: clearLabel ?? t("الكل") }, ...filtered] : filtered;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Pressable style={styles.modalSheet} onPress={() => {}}>
          <Text style={styles.modalTitle}>{title}</Text>
          {searchable && (
            <TextInput
              style={[styles.input, { marginBottom: 8 }]}
              value={query}
              onChangeText={setQuery}
              placeholder={searchPlaceholder ?? t("ابحث...")}
              placeholderTextColor={colors.textSubtle}
              autoCorrect={false}
            />
          )}
          <FlatList
            data={data}
            keyExtractor={(o) => o.value || "__all"}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const on = (selected ?? "") === item.value;
              return (
                <Pressable style={styles.modalItem} onPress={() => { onSelect(item.value); onClose(); }} accessibilityRole="button">
                  <Text style={[styles.modalItemText, on && styles.modalItemOn]}>{renderLabel ? renderLabel(item.label) : item.label}</Text>
                  {on && <Text style={styles.modalItemOn}>✓</Text>}
                </Pressable>
              );
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}
