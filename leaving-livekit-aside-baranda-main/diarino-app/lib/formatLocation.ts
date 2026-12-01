// ↔ سطر الموقع فى كروت العقارات والشركات والطلبات وتفاصيل العقار/الريل/الشركة: المحافظة ثم الحى ثم المنطقة (لو كتبها المعلن)
//   مثال: «الجيزة - فيصل - الطوابق». أى جزء مكرر بنفس اسم الجزء السابق يُعرض مرة واحدة (مثلًا حى بنفس اسم المحافظة)، والأجزاء الفارغة تُحذف.
//   «الحى» هو الاسم الجديد لما كان يُسمّى «المنطقة» (نفس العمود القديم location/region)، و«المنطقة» الجديدة نص حر اختيارى (sub_area).
export function formatLocationLine(
  province: string | null | undefined,
  district: string | null | undefined,
  t: (s: string) => string,
  separator = " - ",
  subArea?: string | null
): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const raw of [province, district, subArea]) {
    const v = (raw ?? "").trim();
    if (!v || seen.has(v)) continue;
    seen.add(v);
    // نص المنطقة حر (كتبه المستخدم) فلا يُترجم؛ المحافظة والحى من القوائم المعتمدة وقد تُترجم.
    parts.push(raw === subArea && subArea !== province && subArea !== district ? v : t(v));
  }
  return parts.join(separator);
}
