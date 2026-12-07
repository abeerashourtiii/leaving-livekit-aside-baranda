// ↔ خانتا «المساحة الإعلانية» فى صفحة القائمة (دالة/ثوابت نقية قابلة للاختبار):
//   • menu_top            : البانر أعلى القائمة (وفى صفحة البحث) — بعرض الصفحة بنسبة 1400×620.
//   • menu_beside_account : المساحة الثانية بجانب بطاقة «إدارة الحساب» — تملأ المسافة من بطاقة الحساب حتى حافة الصفحة بنسبة 960×600 (1.6 : 1).
//   كل خانة لها بانراتها وطلبات حجزها وأسعارها المستقلة (migration 20261206001400_ad_slot_menu_beside_account.sql).
export type AdSlot = "menu_top" | "menu_beside_account";
export const AD_SLOT_TOP: AdSlot = "menu_top";
export const AD_SLOT_BESIDE_ACCOUNT: AdSlot = "menu_beside_account";
export const AD_SLOTS: AdSlot[] = [AD_SLOT_TOP, AD_SLOT_BESIDE_ACCOUNT];

export function parseAdSlot(v: unknown): AdSlot {
  return v === AD_SLOT_BESIDE_ACCOUNT ? AD_SLOT_BESIDE_ACCOUNT : AD_SLOT_TOP;
}

export const AD_SLOT_LABELS: Record<AdSlot, string> = {
  menu_top: "المساحة الإعلانية العلوية (أعلى القائمة والبحث)",
  menu_beside_account: "المساحة الإعلانية الثانية (بجانب إدارة الحساب)",
};
export const AD_SLOT_SHORT_LABELS: Record<AdSlot, string> = {
  menu_top: "العلوية",
  menu_beside_account: "الثانية (بجانب إدارة الحساب)",
};

// مقاس صورة المساحة الثانية (يُقصّ داخل التطبيق بهذه النسبة).
export const AD_BANNER2_WIDTH = 960;
export const AD_BANNER2_HEIGHT = 600;
export const AD_BANNER2_ASPECT = AD_BANNER2_WIDTH / AD_BANNER2_HEIGHT; // 1.6
export const AD_BANNER2_SPEC_TEXT = `${AD_BANNER2_WIDTH} × ${AD_BANNER2_HEIGHT} بكسل (نسبة 8 : 5 = 1.6 : 1)`;

export type AdSpacePrices = {
  banner7PriceEgp: number; banner14PriceEgp: number; banner30PriceEgp: number;
  banner2_7PriceEgp: number; banner2_14PriceEgp: number; banner2_30PriceEgp: number;
};

// سعر الحجز حسب الخانة والمدة (7/14/30).
export function adSlotPrice(settings: AdSpacePrices, slot: AdSlot, days: 7 | 14 | 30): number {
  if (slot === AD_SLOT_BESIDE_ACCOUNT) {
    return days === 30 ? settings.banner2_30PriceEgp : days === 14 ? settings.banner2_14PriceEgp : settings.banner2_7PriceEgp;
  }
  return days === 30 ? settings.banner30PriceEgp : days === 14 ? settings.banner14PriceEgp : settings.banner7PriceEgp;
}

// مقاس/نسبة صورة الإعلان حسب الخانة (للقص والعرض).
export function adSlotAspect(slot: AdSlot, topAspect: number): number {
  return slot === AD_SLOT_BESIDE_ACCOUNT ? AD_BANNER2_ASPECT : topAspect;
}

// ↔ هندسة صف «إدارة الحساب + المساحة الثانية»: بطاقة الحساب (دائرة قطرها circle فى خانة عرضها cell بنصف الصف) لا تتحرك أبدًا؛
//   المساحة الثانية تمتد من حافة الصفحة حتى حافة دائرة الحساب بفاصل gapToCircle (تتداخل مع الفراغ الفارغ داخل خانة الحساب فقط).
//   rowGap = فاصل الصف الأصلى بين الخانتين. تُرجع marginStart السالب للمساحة الثانية وعرضها الناتج.
export function slot2Geometry(p: { rowWidth: number; cellWidth: number; circle: number; rowGap: number; gapToCircle: number }): { marginStart: number; width: number } {
  const inset = Math.max(0, (p.cellWidth - p.circle) / 2);
  const overlap = Math.max(0, inset - p.gapToCircle + p.rowGap);
  const width = Math.max(0, p.rowWidth - p.cellWidth - p.rowGap + overlap);
  return { marginStart: -overlap, width };
}
