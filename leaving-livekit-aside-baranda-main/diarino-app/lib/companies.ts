import type { ImageSourcePropType } from "react-native";

// ↔ قسم «الخدمات» (دليل الشركات والخدمات العقارية) — migration 20261123000000_companies_directory.sql، وصار قابلًا للإدارة بالكامل من
//   لوحة الأدمن (تبويب «إدارة قسم الخدمات») — migration 20261125000000_services_admin.sql: جدول public.service_categories
//   (الاسم + الصورة + الترتيب + التفعيل) هو المصدر، وcompanies.category مرتبط به بمفتاح أجنبى (key).
//   * COMPANY_CATEGORIES أدناه = القائمة الثابتة الاحتياطية (التصنيفات الخمسة الأصلية بالترتيب الجديد: التطوير ← التسويق ← التشطيبات والديكور
//     ← اللوازم ← الونش — نفس ترتيب بطاقات القائمة Bento — ثم السادس: مكاتب الاستشارات القانونية) وتُستخدم فقط لو الجدول لم يُنشأ بعد أو تعذّر جلبه، فلا يفرغ القسم أبدًا.
//   * lib/hooks/useServiceCategories.ts يجلب القائمة الحقيقية ويسجّلها هنا (setServiceCategoriesRegistry) لتعمل دوال الاسم/التحقق
//     أدناه فى أى مكان بدون hook (قوائم الأدمن، صفحة الشركة...).
export type CompanyCategory = string;

export const COMPANY_CATEGORIES: { key: CompanyCategory; label: string; image: ImageSourcePropType }[] = [
  { key: "development", label: "شركات التطوير العقاري", image: require("../assets/services/development.jpg") },
  { key: "marketing", label: "شركات التسويق العقاري", image: require("../assets/services/marketing.jpg") },
  { key: "finishing", label: "شركات التشطيبات والديكور", image: require("../assets/services/finishing.jpg") },
  { key: "supplies", label: "شركات لوازم الكهرباء والسباكة والدهانات", image: require("../assets/services/supplies.jpg") },
  { key: "moving", label: "شركات الونش ونقل الأثاث", image: require("../assets/services/moving.jpg") },
  // ↔ النشاط السادس (migration 20261206000600_service_category_legal.sql): مكاتب الاستشارات القانونية العقارية المتخصصة — يفتحه كارت «احمي استثمارك».
  { key: "legal", label: "مكاتب الاستشارات القانونية العقارية المتخصصة", image: require("../assets/menu-icons/ref_scales.png") },
];

// ↔ تصنيف خدمة كما يُعرض/يُدار. imageUrl = صورة مرفوعة من الأدمن (Cloudinary)؛ null = الصورة المضمّنة فى التطبيق للتصنيفات الأصلية.
export type ServiceCategory = {
  id: string;
  key: CompanyCategory;
  label: string;
  imageUrl: string | null;
  sortOrder: number;
  active: boolean;
  usesPropertyPhotos: boolean;
};

export function staticServiceCategories(): ServiceCategory[] {
  return COMPANY_CATEGORIES.map((c, i) => ({
    id: `static-${c.key}`,
    key: c.key,
    label: c.label,
    imageUrl: null,
    sortOrder: i,
    active: true,
    usesPropertyPhotos: c.key === "marketing" || c.key === "development",
  }));
}

// الصورة المعروضة لتصنيف: صورة الأدمن لو موجودة، وإلا المضمّنة بنفس المفتاح، وإلا null (يرسم المكوّن بديلًا بحرف الاسم).
export function serviceCategoryImage(c: Pick<ServiceCategory, "key" | "imageUrl">): ImageSourcePropType | null {
  if (c.imageUrl) return { uri: c.imageUrl };
  return COMPANY_CATEGORIES.find((x) => x.key === c.key)?.image ?? null;
}

let serviceCategoriesRegistry: ServiceCategory[] | null = null;
export function setServiceCategoriesRegistry(list: ServiceCategory[]) {
  serviceCategoriesRegistry = list;
}
function knownCategories(): ServiceCategory[] {
  return serviceCategoriesRegistry && serviceCategoriesRegistry.length ? serviceCategoriesRegistry : staticServiceCategories();
}

// تصنيف معروف (ظاهر أو مخفى) — للتحقق من القيم القادمة من الخادم. الخادم هو الحَكَم النهائى.
export function isCompanyCategory(v: unknown): v is CompanyCategory {
  return typeof v === "string" && v.length > 0 && knownCategories().some((c) => c.key === v);
}

export function companyCategoryLabel(key: string | null | undefined): string {
  if (!key) return "";
  return knownCategories().find((c) => c.key === key)?.label ?? COMPANY_CATEGORIES.find((c) => c.key === key)?.label ?? "";
}

// ↔ الشركات التى تعرض «صور تسويق شقة / عقار / كمبوند» بدل صور الأعمال (تسويق + تطوير عقارى + أى تصنيف يفعّله الأدمن) — للنص التوضيحى فقط.
export function companyUsesPropertyPhotos(key: string | null | undefined): boolean {
  if (!key) return false;
  const known = knownCategories().find((c) => c.key === key);
  return known ? known.usesPropertyPhotos : key === "marketing" || key === "development";
}

// ↔ باقات الشركات (المرحلة الأولى — migration 20261201000000_company_tiers.sql): برو / سوبر / إيليت (شهرية 30 يومًا من تفعيل الأدمن).
//   القديمة phone/photos/both تبقى فى النوع للسجل فقط (طلبات قديمة) ولا يمكن إنشاء طلب جديد بها.
export type CompanyTierKey = "pro" | "super" | "elite";
export type CompanyPlanKey = CompanyTierKey | "phone" | "photos" | "both";
export type CompanyPlanStatus = "pending_payment" | "submitted" | "active" | "rejected" | "cancelled" | "expired";
export type CompanyStatus = "pending" | "approved" | "rejected" | "hidden";

// أسماء الباقات الثلاث (العرض). الأسعار وحدود الصور تأتى من company_settings (يعدّلها المشرف الرئيسى) والقيم هنا افتراضية.
export const COMPANY_TIERS: { key: CompanyTierKey; label: string; badge?: string; defaultPriceEgp: number; defaultMaxPhotos: number; provinceFirst: boolean; allProvincesFirst: boolean }[] = [
  { key: "pro", label: "باقة برو (Pro)", defaultPriceEgp: 250, defaultMaxPhotos: 6, provinceFirst: false, allProvincesFirst: false },
  { key: "super", label: "باقة سوبر (Super)", badge: "الأفضل", defaultPriceEgp: 500, defaultMaxPhotos: 12, provinceFirst: true, allProvincesFirst: false },
  { key: "elite", label: "باقة إيليت (Elite)", defaultPriceEgp: 700, defaultMaxPhotos: 18, provinceFirst: true, allProvincesFirst: true },
];

export function isCompanyTierKey(v: unknown): v is CompanyTierKey {
  return v === "pro" || v === "super" || v === "elite";
}

// ↔ الباقات القديمة (للعرض فى سجل الطلبات فقط).
export const COMPANY_PLANS: { key: CompanyPlanKey; label: string }[] = [
  ...COMPANY_TIERS.map((t) => ({ key: t.key as CompanyPlanKey, label: t.label })),
  { key: "phone", label: "إظهار رقم الهاتف (قديمة)" },
  { key: "photos", label: "معرض صور الأعمال (قديمة)" },
  { key: "both", label: "الهاتف + معرض الصور (قديمة)" },
];

export const COMPANY_STATUS_LABELS: Record<CompanyStatus, string> = {
  pending: "قيد مراجعة الإدارة",
  approved: "معتمدة وظاهرة للجميع",
  rejected: "مرفوضة",
  hidden: "مخفية بقرار الإدارة",
};

export const COMPANY_PLAN_STATUS_LABELS: Record<CompanyPlanStatus, string> = {
  pending_payment: "بانتظار السداد",
  submitted: "تم إرسال تأكيد السداد وقيد المراجعة",
  active: "مفعّل",
  rejected: "مرفوض",
  cancelled: "ملغى",
  expired: "منتهٍ",
};

export function isCompanyPlanKey(v: unknown): v is CompanyPlanKey {
  return v === "phone" || v === "photos" || v === "both" || isCompanyTierKey(v);
}

export function isCompanyPlanStatus(v: unknown): v is CompanyPlanStatus {
  return v === "pending_payment" || v === "submitted" || v === "active" || v === "rejected" || v === "cancelled" || v === "expired";
}

export function isCompanyStatus(v: unknown): v is CompanyStatus {
  return v === "pending" || v === "approved" || v === "rejected" || v === "hidden";
}

export function companyPlanLabel(plan: string | null | undefined): string {
  return COMPANY_PLANS.find((p) => p.key === plan)?.label ?? "";
}

// تحقق الهاتف (نفس شرط الخادم: 7 إلى 15 رقمًا).
export function isValidCompanyPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 && phone.trim().length <= 30;
}

// عدد الأيام المتبقية حتى تاريخ (للتنبيهات). null لو لا يوجد تاريخ.
export function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  return Math.ceil(ms / 86_400_000);
}

export function formatCompanyDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
  } catch {
    return "";
  }
}

// رقم واتساب دولى مبسّط من رقم محلى مصرى (01xxxxxxxxx → 20 1xxxxxxxxx). ما يبدأ بـ + أو 00 يُترك كما هو.
export function companyWhatsappNumber(phone: string): string {
  const raw = phone.trim();
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `20${digits.slice(1)}`;
  return digits;
}
