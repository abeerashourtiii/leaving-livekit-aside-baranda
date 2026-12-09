import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ChipRow, FormError, FormInput, FormLabel } from "./FormControls";

// ↔ «نوع العقار» لصفحتى «اطلب عقارك» و«انشر عقارك» (والتعديل): الأزرار المعتمدة + «أخرى». عند اختيار «أخرى» يظهر حقل نصى إجبارى «اكتب نوع العقار»
//   وتُخزَّن قيمته نفسها كنوع للعقار/الطلب (عمود type النصّى الحرّ فى Supabase — لا عمود جديد ولا تأثير على الفلاتر)، فيظهر «شاليه» أو «مخزن»
//   فى الكروت والريلز والبحث بدل كلمة «أخرى». القيمة الراجعة onChange = النوع النهائى ('' لو «أخرى» واتركت الحقل فارغًا فيرفض validate النشر).
export const PROPERTY_TYPE_PRESETS = ["شقة", "فيلا", "بنتهاوس", "تاون هاوس", "تجاري", "إداري", "طبي", "أرض"];
export const OTHER_TYPE = "أخرى";
export const CUSTOM_TYPE_MAX = 40;

export function PropertyTypeField({ value, onChange, showError }: { value: string; onChange: (type: string) => void; showError: boolean }) {
  const isCustomValue = (v: string) => !!v && !PROPERTY_TYPE_PRESETS.includes(v);
  const [other, setOther] = useState(() => isCustomValue(value));
  const [custom, setCustom] = useState(() => (isCustomValue(value) ? value : ""));
  const lastEmitted = useRef(value);

  // قيمة جاءت من الخارج (تحميل مسودة/تعديل إعلان أو طلب): نزامن الأزرار والحقل معها.
  useEffect(() => {
    if (value === lastEmitted.current) return;
    lastEmitted.current = value;
    if (!value) return;
    if (PROPERTY_TYPE_PRESETS.includes(value)) setOther(false);
    else { setOther(true); setCustom(value); }
  }, [value]);

  function emit(next: string) {
    lastEmitted.current = next;
    onChange(next);
  }
  function normalize(text: string) {
    return text.replace(/\s+/g, " ").trim().slice(0, CUSTOM_TYPE_MAX);
  }
  function pick(opt: string) {
    if (opt === OTHER_TYPE) {
      setOther(true);
      emit(normalize(custom));
    } else {
      setOther(false);
      emit(opt);
    }
  }

  const selected = other ? OTHER_TYPE : value;
  // «أخرى» نفسها ليست نوعًا صالحًا.
  const emptyCustom = other && (!normalize(custom) || normalize(custom) === OTHER_TYPE);
  return (
    <View>
      <FormLabel text="نوع العقار" required />
      <ChipRow options={[...PROPERTY_TYPE_PRESETS, OTHER_TYPE]} value={selected} onChange={pick} />
      {other && (
        <View>
          <FormLabel text="اكتب نوع العقار" required />
          <FormInput
            value={custom}
            onChangeText={(v) => { setCustom(v); const n = normalize(v); emit(n === OTHER_TYPE ? "" : n); }}
            placeholder="مثال: شاليه، دوبلكس، مخزن، مصنع، عمارة..."
            maxLength={CUSTOM_TYPE_MAX}
            error={showError && emptyCustom}
          />
        </View>
      )}
      <FormError text={other ? "من فضلك اكتب نوع العقار" : "من فضلك اختر نوع العقار"} show={showError} />
    </View>
  );
}
