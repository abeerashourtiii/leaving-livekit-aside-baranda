// ↔ مسمّى شاشة/بطاقة الإدارة يتكيّف مع نوع النشاط المسجَّل على الحساب (قسم «الخدمات»):
//   مكاتب الاستشارات القانونية العقارية المتخصصة (service_categories.key = legal) ← «إدارة المكتب» / Manage Office،
//   أى نشاط شركات آخر ← «إدارة الشركة» / Manage Company. الإنجليزية من القاموس (t()). منطق عرض فقط — لا يمس الوظائف.
export const LEGAL_OFFICE_CATEGORY = "legal";

export function isOfficeCategory(category: string | null | undefined): boolean {
  return category === LEGAL_OFFICE_CATEGORY;
}

export function manageActivityLabel(category: string | null | undefined): "إدارة المكتب" | "إدارة الشركة" {
  return isOfficeCategory(category) ? "إدارة المكتب" : "إدارة الشركة";
}
