// ↔ تنسيقات لوحة التحليلات (صرفة وقابلة للاختبار): نسبة التغيير، الأرقام العربية، المبالغ، المدد، الأحجام.
export function pctChange(cur: number | null | undefined, prev: number | null | undefined): number | null {
  if (cur === null || cur === undefined || prev === null || prev === undefined) return null;
  if (prev === 0) return cur === 0 ? 0 : null; // لا نسبة معرّفة عند القسمة على صفر
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

export function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Number(n).toLocaleString("ar-EG", { maximumFractionDigits: 1 });
}

export function fmtMoney(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return `${Math.round(Number(n)).toLocaleString("ar-EG")} ج.م`;
}

export function fmtHours(h: number | null | undefined): string {
  if (h === null || h === undefined || !Number.isFinite(h)) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60)).toLocaleString("ar-EG")} دقيقة`;
  if (h < 48) return `${(Math.round(h * 10) / 10).toLocaleString("ar-EG")} ساعة`;
  return `${(Math.round((h / 24) * 10) / 10).toLocaleString("ar-EG")} يوم`;
}

export function fmtBytes(b: number | null | undefined): string {
  if (b === null || b === undefined || !Number.isFinite(b)) return "—";
  const n = Number(b);
  if (n < 1024 * 1024) return `${Math.round(n / 1024).toLocaleString("ar-EG")} ك.ب`;
  if (n < 1024 * 1024 * 1024) return `${(Math.round((n / 1024 / 1024) * 10) / 10).toLocaleString("ar-EG")} م.ب`;
  return `${(Math.round((n / 1024 / 1024 / 1024) * 100) / 100).toLocaleString("ar-EG")} ج.ب`;
}

export function fmtPct(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return "—";
  return `${Number(p).toLocaleString("ar-EG", { maximumFractionDigits: 1 })}٪`;
}

// «12-05» من «2026-12-05» و«2026-12» كما هى (محاور الرسوم).
export function shortLabel(label: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(label);
  if (m) return `${Number(m[2])}/${Number(m[1])}`;
  const y = /^\d{4}-(\d{2})$/.exec(label);
  if (y) return `${Number(y[1])}`;
  return label;
}
