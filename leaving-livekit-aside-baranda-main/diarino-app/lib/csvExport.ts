import { Platform, Share } from "react-native";

// ↔ تصدير نص CSV: الويب = تنزيل ملف مباشر (Blob)، أندرويد/آيفون = قائمة المشاركة النظامية بنص الـ CSV (تحفظه فى ملفات/واتساب/إيميل...).
//   لا مكتبات إضافية (expo-sharing غير مثبتة) فلا يحتاج بناءً أصليًا جديدًا. لو أردنا مشاركة كملف حقيقى على الموبايل لاحقًا نضيف expo-sharing.
export async function exportCsv(filename: string, csv: string): Promise<void> {
  if (Platform.OS === "web" && typeof document !== "undefined" && typeof Blob !== "undefined") {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  await Share.share({ title: filename, message: csv.replace(/^\uFEFF/, "") });
}
