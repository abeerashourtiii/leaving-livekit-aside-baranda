import type { MenuItem } from "./hooks/useMenuItems";

// ↔ تجميع عناصر menu_items فى صفوف صفحة القائمة (منطق صرف قابل للاختبار: scripts/test-units.mjs).
//   قسم «الخدمات» (إعادة التصميم Bento Grid):
//   • صف «الخدمات» (action_type=route و action_value=/services) صار **عنوان القسم فقط** («الخدمات») — لا شريط متحرك ولا حاوية؛
//     يُرسم كصف مستقل بعرض الصفحة فى موضعه من الترتيب (يتحكم فيه الأدمن بأسهم ↑/↓)، ولا يقترن بأى كارت آخر أبدًا.
//   • البطاقات الخمس للشركات صارت **صفوفًا مستقلة فى menu_items** (action_type=route و action_value=/services/<التصنيف>) لها حجمها
//     (full / half / tall) وترتيبها وتفعيلها وصورتها وعنوانها من «أيقونات صفحة القائمة»، وتُرصّ بنفس منطق buildRows مع باقى الكروت:
//     tall + half + half = كارت طويل بجانبه كارتان متوسطان، ثم half + half = كارتان متجاوران.
export function isServicesMenuItem(item: Pick<MenuItem, "actionType" | "actionValue">): boolean {
  return item.actionType === "route" && item.actionValue.trim() === "/services";
}

// ↔ بطاقة نشاط (شركات التطوير العقارى مثلًا): المفتاح التقنى للتصنيف مأخوذ من المسار /services/<key> (نفس مفتاح service_categories.key).
const SERVICE_CARD_ROUTE_RE = /^\/services\/([A-Za-z0-9_]{2,40})\/?$/;
export function serviceCardKey(item: Pick<MenuItem, "actionType" | "actionValue">): string | null {
  if (item.actionType !== "route") return null;
  const m = SERVICE_CARD_ROUTE_RE.exec(item.actionValue.trim());
  return m ? m[1] : null;
}
export function isServiceCardItem(item: Pick<MenuItem, "actionType" | "actionValue">): boolean {
  return serviceCardKey(item) !== null;
}

// ↔ الأحجام الافتراضية للبطاقات الخمس (الترتيب: التطوير ← التسويق ← التشطيبات ← اللوازم ← الونش): التطوير طويل بجانبه التسويق والتشطيبات متكدّسين،
//   ثم اللوازم والونش متجاورين. نفس القيم يزرعها migration 20261130000000_menu_bento_services.sql.
//   (v34: التشطيبات أعلى والتسويق أسفلها فى العمود المتكدّس — migration 20261206000000_services_bento_v34.sql.)
export const SERVICE_CARD_DEFAULT_ORDER = ["development", "finishing", "marketing", "supplies", "moving", "legal"] as const;
export function defaultServiceCardSize(key: string): "tall" | "half" {
  return key === "development" ? "tall" : "half";
}

export type ServiceCategoryLite = { key: string; label: string; active: boolean; imageUrl?: string | null };

function makeServiceCardItem(c: ServiceCategoryLite, index: number): MenuItem {
  return {
    id: `svc-fallback-${c.key}`,
    title: c.label,
    subtitle: null,
    color: "#1E5AA8",
    iconKey: "briefcase",
    size: defaultServiceCardSize(c.key),
    actionType: "route",
    actionValue: `/services/${c.key}`,
    sortOrder: 1000 + index,
    active: true,
    ctaLabel: null,
    imageUrl: c.imageUrl ?? null,
    imageSize: "full",
    imageFit: "cover",
    textLayout: "overlay",
    imageSide: "right",
    fontSize: null,
    fontBold: true,
    fontColor: null,
    textVAlign: "bottom",
    textHAlign: "center",
    imagePadH: null,
    imagePadV: null,
    fontStyle: "normal",
    colorEnd: null,
    badgeLabel: null,
  };
}

// ↔ ربط بطاقات الخدمات بجدول التصنيفات (service_categories):
//   ١) تصنيف أخفاه الأدمن (active=false) تختفى بطاقته من القائمة (حتى لو فعّالة فى menu_items) — البطاقة بلا تصنيف معروف تبقى كما هى.
//   ٢) احتياطى: لو لا توجد أى بطاقة خدمات فى menu_items (migration 20261130000000 لم يُطبَّق بعد على القاعدة) نولّد البطاقات الخمس من التصنيفات
//      الفعّالة بترتيبها وأحجامها الافتراضية ونضعها بعد عنوان «الخدمات» مباشرة (أو قبل بطاقة البث/فى النهاية لو العنوان غير موجود)،
//      فلا يختفى القسم أبدًا ولا تعود الحاوية المتحركة القديمة. لا يُولَّد شىء لو الأدمن أخفى عنوان «الخدمات» عمدًا.
export function applyServiceCategories(items: MenuItem[], categories: ServiceCategoryLite[]): MenuItem[] {
  const byKey = new Map(categories.map((c) => [c.key, c]));
  const filtered = items.filter((i) => {
    const k = serviceCardKey(i);
    if (!k) return true;
    // ↔ لا بطاقة نشاط عامة للنشاط legal أبدًا: بوابته الوحيدة كارت «احمي استثمارك» (يُحدَّد بالأيقونة/العنوان). هذا يخفى الكارت الأزرق المكرر حتى قبل تطبيق
    //   migration 20261206002600 على القاعدة (الذى يحذف الصف نهائيًا).
    if (k === "legal" && !isLegalOfficesCard(i)) return false;
    const c = byKey.get(k);
    return !c || c.active;
  });
  if (items.some(isServiceCardItem)) return filtered;

  const headingIdx = items.findIndex(isServicesMenuItem);
  if (headingIdx >= 0 && !items[headingIdx].active) return filtered; // أخفاه الأدمن عمدًا
  const rank = (k: string) => { const i = (SERVICE_CARD_DEFAULT_ORDER as readonly string[]).indexOf(k); return i < 0 ? 99 : i; };
  const ordered = categories.filter((c) => c.active && c.key !== "legal").map((c, i) => ({ c, i })).sort((a, b) => rank(a.c.key) - rank(b.c.key) || a.i - b.i).map((x) => x.c);
  if (!ordered.length) return filtered;
  const cards = ordered.map((c, i) => makeServiceCardItem(c, i));
  const isLive = (i: MenuItem) => i.actionType === "route" && /^\/live(\/|$|\?)/.test(i.actionValue.trim());
  let at: number;
  if (headingIdx >= 0) at = filtered.findIndex(isServicesMenuItem) + 1;
  else {
    const liveIdx = filtered.findIndex(isLive);
    at = liveIdx >= 0 ? liveIdx : filtered.length;
  }
  return [...filtered.slice(0, at), ...cards, ...filtered.slice(at)];
}

export type Row =
  | { type: "services"; item: MenuItem }
  | { type: "servicesGrid"; start: MenuItem[]; end: MenuItem[] }
  | { type: "full"; item: MenuItem }
  | { type: "pair"; items: [MenuItem, MenuItem] }
  | { type: "tallPair"; tall: MenuItem; stack: [MenuItem, MenuItem] }
  | { type: "stackTall"; tall: MenuItem; stack: [MenuItem, MenuItem] }
  | { type: "roundPair"; round: MenuItem; wide: MenuItem }
  | { type: "wideRound"; wide: MenuItem; round: MenuItem };

export function buildRows(rawItems: MenuItem[]): Row[] {
  // صف «الخدمات» يُعامَل دائمًا كعرض كامل مهما كان size المخزَّن فى القاعدة، فلا يدخل فى أى اقتران مع الكروت المجاورة.
  // وبطاقة نشاط الخدمات لا تكون «دائرية» أبدًا (الدائرة لإدارة الحساب فقط) فتُعامَل كنصف لو خُزّن لها round.
  const menuItems: MenuItem[] = rawItems.map((i) =>
    isServicesMenuItem(i) ? { ...i, size: "full" } : isServiceCardItem(i) && i.size === "round" ? { ...i, size: "half" } : i
  );
  const rows: Row[] = [];
  for (let i = 0; i < menuItems.length; i++) {
    const item = menuItems[i];
    const a = menuItems[i + 1];
    const b = menuItems[i + 2];
    // ↔ صف «الخدمات» دائمًا صف مستقل بعرض الشاشة (لا يقترن بأى كارت).
    if (isServicesMenuItem(item)) {
      rows.push({ type: "services", item });
      continue;
    }
    if (item.size === "tall") {
      if (a?.size === "half" && b?.size === "half") {
        rows.push({ type: "tallPair", tall: item, stack: [a, b] });
        i += 2;
        continue;
      }
      rows.push({ type: "full", item });
      continue;
    }
    if (item.size === "round") {
      if (a?.size === "half") {
        rows.push({ type: "roundPair", round: item, wide: a });
        i += 1;
        continue;
      }
      rows.push({ type: "full", item });
      continue;
    }
    if (item.size === "full") {
      rows.push({ type: "full", item });
      continue;
    }
    // item.size === "half"
    if (a?.size === "half" && b?.size === "tall") {
      rows.push({ type: "stackTall", tall: b, stack: [item, a] });
      i += 2;
      continue;
    }
    if (a?.size === "round") {
      rows.push({ type: "wideRound", wide: item, round: a });
      i += 1;
      continue;
    }
    if (a?.size === "half") {
      rows.push({ type: "pair", items: [item, a] });
      i += 1;
      continue;
    }
    rows.push({ type: "full", item });
  }
  return rows;
}

// ↔ عناصر صف (لتحديد موضع زر «أضف شركتك»).
export function rowItems(row: Row): MenuItem[] {
  switch (row.type) {
    case "servicesGrid":
      return [...row.start, ...row.end];
    case "services":
    case "full":
      return [row.item];
    case "pair":
      return [...row.items];
    case "tallPair":
    case "stackTall":
      return [row.tall, ...row.stack];
    case "roundPair":
    case "wideRound":
      return row.type === "roundPair" ? [row.round, row.wide] : [row.wide, row.round];
  }
}

// ↔ فهرس الصف الذى يُوضع بعده زر «أضف شركتك»: آخر صف فيه بطاقة نشاط؛ وإلا (كل البطاقات مخفية) صف عنوان «الخدمات»؛ وإلا -1 (لا قسم ظاهر = لا زر).
// ↔ كارت «احمي استثمارك» (v34): جزء من قسم الخدمات — يأتى مباشرة بعد بطاقات الأنشطة وقبل زر «أضف شركتك»؛ فإن كان الصف التالى لآخر بطاقة نشاط هو هذا الكارت يُوضع الزر بعده.
export function isProtectInvestmentItem(item: Pick<MenuItem, "title">): boolean {
  const n = item.title.replace(/[\u064B-\u065F\u0640]/g, "").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
  return n === "احمي استثمارك" || n === "وكيلك القانوني";
}
// ↔ النشاط السادس «مكاتب الاستشارات القانونية العقارية المتخصصة» (service_categories.key = legal): كارت «احمي استثمارك» صار بوابته — يفتح /services/legal
//   (دليل المكاتب المسجّلة) بدل واتساب. يُحدَّد الكارت بعنوانه أو بأيقونة الميزان scale (نفس منطق الصورة الجاهزة)، فيعمل حتى قبل تطبيق migration القاعدة.
export const LEGAL_CATEGORY_KEY = "legal";
export const LEGAL_OFFICES_ROUTE = "/services/legal";
export function isLegalOfficesCard(item: { title: string; iconKey?: string | null }): boolean {
  return item.iconKey === "scale" || isProtectInvestmentItem(item);
}
export function addCompanyAnchorIndex(rows: Row[]): number {
  let last = -1;
  rows.forEach((r, i) => {
    if (rowItems(r).some(isServiceCardItem)) last = i;
  });
  if (last >= 0) {
    const next = rows[last + 1];
    if (next && next.type === "full" && isProtectInvestmentItem(next.item)) return last + 1;
    return last;
  }
  return rows.findIndex((r) => r.type === "services");
}

// ↔ تصميم v58: بطاقات الأنشطة (بلا «احمي استثمارك») تُجمَّع فى صف واحد بعمودين: العمود الأول (يمين فى العربية) = التطوير ثم التشطيبات (كارتان كبيران)،
//   والثانى = التسويق ثم اللوازم ثم الونش (3 كروت). يحدَّد العمود من مفتاح النشاط (لا من حجم/ترتيب الصف)، وأى نشاط جديد يضيفه الأدمن يُضاف للعمود الثانى
//   بترتيبه فى القاعدة. يحلّ الصف الجامع محل أول صف فيه بطاقة نشاط ويُحذف باقى صفوفها.
export const SERVICES_GRID_START_KEYS = ["development", "finishing"] as const;
export function groupServiceGrid(rows: Row[]): Row[] {
  const cards: MenuItem[] = [];
  let firstAt = -1;
  const rest: Row[] = [];
  for (const row of rows) {
    const items = rowItems(row);
    const isCardRow = row.type !== "services" && items.length > 0 && items.every((i) => isServiceCardItem(i) && !isLegalOfficesCard(i));
    if (isCardRow) {
      if (firstAt < 0) firstAt = rest.length;
      cards.push(...items);
    } else {
      rest.push(row);
    }
  }
  if (!cards.length) return rows;
  const startRank = (k: string | null) => (k ? (SERVICES_GRID_START_KEYS as readonly string[]).indexOf(k) : -1);
  const start = cards.filter((c) => startRank(serviceCardKey(c)) >= 0).sort((a, b) => startRank(serviceCardKey(a)) - startRank(serviceCardKey(b)));
  const end = cards.filter((c) => startRank(serviceCardKey(c)) < 0);
  rest.splice(firstAt, 0, { type: "servicesGrid", start, end });
  return rest;
}
