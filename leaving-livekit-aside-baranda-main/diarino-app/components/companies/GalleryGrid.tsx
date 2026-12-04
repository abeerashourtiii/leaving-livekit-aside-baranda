import { Children, type ReactNode } from "react";
import { View } from "react-native";

// ↔ شبكة «معرض الأعمال» الموحّدة: 3 صور فى كل صف تملأ عرض البطاقة بالتساوى (مسافة ثابتة بين الصور، بلا فراغ جانبى)،
//   ثم تنزل الصور الزائدة تلقائيًا للصف التالى (6 صور = صفان، 12 = 4 صفوف …). كل خلية مربعة (aspectRatio 1) وتملأ عرضها بـ flex:1
//   بدل حساب عرض ثابت بالبكسل (كان يتجاوز العرض المتاح بفارق بسيط فيتكسر لصورتين) — فيثبت الشكل على أندرويد/آيفون/APK/الويب.
//   الصف الأخير الناقص يُكمَّل بخلايا فارغة بنفس المقاس فتبقى كل الصور بنفس الحجم. يُستعمل فى صفحة الشركة (للعملاء) وشاشة تعديل صور الشركة.
//   يعرض أى عناصر أبناء (صورة، أو صورة + زر حذف، أو زر «+ إضافة»)؛ على كل ابن أن يملأ الخلية (width/height: 100%).
export const GALLERY_COLUMNS = 3;
export const GALLERY_GAP = 8;

export function GalleryGrid({ children, columns = GALLERY_COLUMNS, gap = GALLERY_GAP }: { children: ReactNode; columns?: number; gap?: number }) {
  const items = Children.toArray(children);
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += columns) rows.push(items.slice(i, i + columns));
  return (
    <View style={{ gap }}>
      {rows.map((row, ri) => (
        <View key={ri} style={{ flexDirection: "row", gap }}>
          {row.map((child, ci) => (
            <View key={ci} style={{ flex: 1, aspectRatio: 1, minWidth: 0 }}>{child}</View>
          ))}
          {Array.from({ length: columns - row.length }).map((_, k) => (<View key={`e${k}`} style={{ flex: 1, aspectRatio: 1, minWidth: 0 }} />))}
        </View>
      ))}
    </View>
  );
}
