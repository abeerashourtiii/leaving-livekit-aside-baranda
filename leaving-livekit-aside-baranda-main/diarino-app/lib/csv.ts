// ↔ بناء ملف CSV يفتحه Excel بالعربية صحيحًا: ترميز UTF-8 مع BOM، فاصل الأسطر CRLF، وتهريب الفواصل والاقتباس والأسطر.
//   خلايا النص التى تبدأ بـ = أو + أو @ (أو - غير الرقمية) تُسبق بـ ' لمنع تنفيذها كمعادلات فى Excel (CSV injection).
//   دالة صرف بلا اعتماد على React Native (مختبَرة فى scripts/test-units.mjs). التنزيل/المشاركة فى lib/csvExport.ts.
export type CsvCell = string | number | null | undefined;

export function csvEscape(v: CsvCell): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : String(v);
  if (typeof v === "string" && /^[=+@]/.test(s)) s = "'" + s;
  else if (typeof v === "string" && /^-(?![0-9.]+$)/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCsv(rows: CsvCell[][]): string {
  return "\uFEFF" + rows.map((r) => r.map(csvEscape).join(",")).join("\r\n") + "\r\n";
}
