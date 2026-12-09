// ↔ عنوان «طلب عقار» الموحّد (كروت الطلبات، التفاصيل، طلباتى، المفضلة، العروض، المحادثات): «مطلوب [النوع] للتمليك/للإيجار».
//   كان العنوان «شقة للبيع» فيلتبس على المتصفح مع إعلانات البيع؛ الآن الغرض مرتبط دائمًا بالنوع. بالإنجليزية عبر t(): «Wanted: Apartment For Rent».
//   النوع المخصص («أخرى») يُخزَّن نصًّا حرًّا فى عمود type نفسه فيظهر كما كتبه المستخدم (مثل «شاليه») دون أى تغيير فى فلاتر البحث.
export const REQUEST_PURPOSE_OWNERSHIP = "للتمليك";
export const REQUEST_PURPOSE_RENT = "للإيجار";

export function requestPurposeLabel(purpose: string | null | undefined, t: (s: string) => string = (s) => s): string {
  return purpose === "sale" ? t(REQUEST_PURPOSE_OWNERSHIP) : t(REQUEST_PURPOSE_RENT);
}

export function requestTitle(type: string | null | undefined, purpose: string | null | undefined, t: (s: string) => string = (s) => s): string {
  const kind = (type ?? "").trim();
  return [t("مطلوب"), kind ? t(kind) : "", requestPurposeLabel(purpose, t)].filter(Boolean).join(" ");
}
