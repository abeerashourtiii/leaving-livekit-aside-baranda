// اختبارات وحدة سريعة للمنطق الصرف (بلا حزم ولا شبكة ولا قاعدة بيانات):
//   adminValidation (A4/A5) · appVersion (الحد الأدنى للإصدار) · videoBuffer (D1) · arabicText (M5)
// الاستخدام:  node --experimental-strip-types scripts/test-units.mjs      (أو: npm run test:units)
// ملاحظة تقنية: ملفات lib تستورد بعضها بلا امتداد (أسلوب TypeScript)، وNode يحتاج الامتداد، فتُنسخ هنا إلى مجلد مؤقت بعد إضافة .ts
//   للاستيرادات النسبية فقط — دون تعديل المصدر.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "shahir-units-"));
const FILES = ["numberInput", "adminValidation", "appVersion", "videoBuffer", "arabicText", "menuRows", "csv", "analyticsFormat", "analyticsExport"];
for (const f of FILES) {
  const src = readFileSync(join(root, "lib", `${f}.ts`), "utf8").replace(/(from\s+["'])(\.\/[^"']+?)(["'])/g, (m, a, p, c) => (p.endsWith(".ts") ? m : `${a}${p}.ts${c}`));
  writeFileSync(join(tmp, `${f}.ts`), src, "utf8");
}
const load = (f) => import(pathToFileURL(join(tmp, `${f}.ts`)).href);
const { parseAdminInt, parseAdminMoney, parseAdminDate, validateSponsoredTargeting: v } = await load("adminValidation");
const { isBelowMinVersion, compareVersions, parseVersion } = await load("appVersion");
const { applyReelBufferOptions, ACTIVE_FORWARD_BUFFER_SEC, NEIGHBOR_FORWARD_BUFFER_SEC } = await load("videoBuffer");
const { normalizeArabic, includesNormalized, dedupeNormalized } = await load("arabicText");
const { buildRows, isServicesMenuItem, isServiceCardItem, serviceCardKey, applyServiceCategories, addCompanyAnchorIndex, rowItems, defaultServiceCardSize } = await load("menuRows");
const { toCsv, csvEscape } = await load("csv");
const { pctChange, fmtHours, shortLabel } = await load("analyticsFormat");
const { buildSummaryRows } = await load("analyticsExport");

let pass = 0;
const failed = [];
const t = (name, cond) => { if (cond) pass++; else failed.push(name); };
const TODAY = "2026-11-16";

// A5: أعداد/مبالغ
t("blank int => null", parseAdminInt("", 1, 10) === null && parseAdminInt("  ", 1, 10) === null);
t("0 rejected when min 1", parseAdminInt("0", 1, 10) === null);
t("decimal rejected", parseAdminInt("2.5", 1, 10) === null);
t("arabic digits ok", parseAdminInt("٧", 1, 10) === 7);
t("out of range", parseAdminInt("91", 1, 90) === null);
t("money blank null", parseAdminMoney("") === null);
t("money 0 is 0 (UI must confirm)", parseAdminMoney("0") === 0);
t("money negative/garbage null", parseAdminMoney("-5") === null && parseAdminMoney("abc") === null);
// تواريخ
t("date ok", parseAdminDate("2026-12-31") === "2026-12-31");
t("date arabic digits", parseAdminDate("٢٠٢٦-١٢-٣١") === "2026-12-31");
t("date invalid day", parseAdminDate("2026-02-30") === null);
t("date bad format", parseAdminDate("31/12/2026") === null && parseAdminDate("") === null);
// A4: الريل المميز
t("no limit rejected (no reach, no end date)", v({ reach: "", ageMin: "", ageMax: "", endDate: "" }, TODAY).ok === false);
t("reach only ok", JSON.stringify(v({ reach: "500", ageMin: "", ageMax: "" }, TODAY)) === '{"ok":true,"reachGoal":500}');
t("end date only ok", JSON.stringify(v({ reach: "", ageMin: "", ageMax: "", endDate: "2026-12-01" }, TODAY)) === '{"ok":true,"endDate":"2026-12-01"}');
t("end date today ok", v({ reach: "", ageMin: "", ageMax: "", endDate: TODAY }, TODAY).ok === true);
t("end date past rejected", v({ reach: "", ageMin: "", ageMax: "", endDate: "2026-11-15" }, TODAY).ok === false);
t("end date garbage rejected", v({ reach: "100", ageMin: "", ageMax: "", endDate: "soon" }, TODAY).ok === false);
t("reach 0 rejected", v({ reach: "0", ageMin: "", ageMax: "", endDate: "2026-12-01" }, TODAY).ok === false);
t("age 17 rejected", v({ reach: "10", ageMin: "17", ageMax: "" }, TODAY).ok === false);
t("min>max rejected", v({ reach: "10", ageMin: "40", ageMax: "30" }, TODAY).ok === false);
t("valid combo", JSON.stringify(v({ reach: "500", ageMin: "25", ageMax: "40", endDate: "2026-12-31" }, TODAY)) === '{"ok":true,"reachGoal":500,"ageMin":25,"ageMax":40,"endDate":"2026-12-31"}');
// الحد الأدنى للإصدار
t("1.0.0 < 1.1.0", isBelowMinVersion("1.0.0", "1.1.0"));
t("equal not below", !isBelowMinVersion("1.1.0", "1.1.0"));
t("1.10.0 not below 1.9.0", !isBelowMinVersion("1.10.0", "1.9.0"));
t("2 vs 1.9.9", !isBelowMinVersion("2", "1.9.9"));
t("0.0.0 => no block", !isBelowMinVersion("1.0.0", "0.0.0"));
t("garbage => no block", !isBelowMinVersion("abc", "1.0.0") && !isBelowMinVersion("1.0.0", "x.y") && !isBelowMinVersion(null, "1.0.0"));
t("parse short", JSON.stringify(parseVersion("1.2")) === "[1,2,0]" && compareVersions("1.0.0", "1.0.1") === -1);
// D1: التخزين المسبق
{
  const p = { bufferOptions: { waitsToMinimizeStalling: true } };
  t("active => 11s & keeps other fields", applyReelBufferOptions(p, true) === true && p.bufferOptions.preferredForwardBufferDuration === ACTIVE_FORWARD_BUFFER_SEC && p.bufferOptions.waitsToMinimizeStalling === true);
  t("neighbor => 2.5s", applyReelBufferOptions(p, false) === true && p.bufferOptions.preferredForwardBufferDuration === NEIGHBOR_FORWARD_BUFFER_SEC);
  t("unsupported player => false (no throw)", applyReelBufferOptions({}, true) === false && applyReelBufferOptions(null, true) === false);
  const bad = {}; Object.defineProperty(bad, "bufferOptions", { set() { throw new Error("nope"); }, get() { return undefined; } });
  const warn = console.warn; console.warn = () => {};
  t("throwing setter => false (no throw)", applyReelBufferOptions(bad, true) === false);
  console.warn = warn;
  t("constants ~11 / ~2.5", ACTIVE_FORWARD_BUFFER_SEC === 11 && NEIGHBOR_FORWARD_BUFFER_SEC === 2.5);
}
// M5: تطبيع عربى
t("اسكندرية matches الإسكندرية", includesNormalized("الإسكندرية", "اسكندرية"));
t("المنوفيه matches المنوفية", includesNormalized("المنوفية", "المنوفيه") && normalizeArabic("المنوفية") === normalizeArabic("المنوفيه"));
t("diacritics & tatweel stripped", normalizeArabic("مَكَّـة") === "مكه");
t("alef/yaa/taa-marbuta unified", normalizeArabic("أإآ ة ى") === "ااا ه ي");
t("empty needle never matches", !includesNormalized("القاهرة", "  "));
t("dedupe keeps first spelling", JSON.stringify(dedupeNormalized(["الإسكندرية", "الاسكندريه", "القاهرة"])) === JSON.stringify(["الإسكندرية", "القاهرة"]));

// صفحة القائمة (Bento): الترتيب الجديد + عنوان «الخدمات» + البطاقات الخمس
//   [انشر/اطلب/ابحث] ← [إدارة الحساب + الإعدادات] ← [احمي استثمارك (full)] ← عنوان «الخدمات» ← [التطوير(tall)+التسويق+التشطيبات] ← [اللوازم + الونش] ← (بث)
const mi = (title, size, actionType = "route", actionValue = "/x", active = true) => ({ id: title, title, size, actionType, actionValue, active });
const svc = (key, size) => mi("شركات " + key, size, "route", "/services/" + key);
const base = [
  mi("انشر عقارك", "half"), mi("اطلب عقارك", "half"), mi("ابحث عن عقار", "tall"),
  mi("إدارة الحساب", "half"), mi("الإعدادات", "half"),
  mi("احمي استثمارك", "full", "whatsapp", "x"),
  mi("الخدمات", "full", "route", "/services"),
  svc("development", "tall"), svc("marketing", "half"), svc("finishing", "half"), svc("supplies", "half"), svc("moving", "half"),
  mi("اطلع اللايف", "full", "route", "/live/broadcast"),
];
const rowsA = buildRows(base);
t("bento order: stackTall, pair(account+settings), full(protect), services, tallPair, pair, full(live)",
  rowsA.map((r) => r.type).join(",") === "stackTall,pair,full,services,tallPair,pair,full");
t("account + settings are side by side in one pair row", rowsA[1].items.map((i) => i.title).join("|") === "إدارة الحساب|الإعدادات");
t("protect investment is its own full-width row", rowsA[2].item.title === "احمي استثمارك");
t("services row = heading only, carries editable title", rowsA[3].type === "services" && rowsA[3].item.title === "الخدمات");
t("five service cards: tall + 2 stacked, then 2 side-by-side",
  rowsA[4].tall.title === "شركات development" && rowsA[4].stack.map((i) => i.title).join("|") === "شركات marketing|شركات finishing"
  && rowsA[5].items.map((i) => i.title).join("|") === "شركات supplies|شركات moving");
t("services: isServicesMenuItem detects the heading row only", isServicesMenuItem(base[6]) && !isServicesMenuItem(base[0]) && !isServicesMenuItem(base[7]) && isServicesMenuItem({ actionType: "route", actionValue: " /services " }));
t("serviceCardKey parses /services/<key> only", serviceCardKey(base[7]) === "development" && serviceCardKey(base[6]) === null && serviceCardKey({ actionType: "route", actionValue: "/services/a/b" }) === null
  && serviceCardKey({ actionType: "whatsapp", actionValue: "/services/development" }) === null && isServiceCardItem(base[11]) && !isServiceCardItem(base[0]));
const rowsB = buildRows([mi("A", "half"), mi("الخدمات", "half", "route", "/services"), mi("B", "half")]);
t("heading never pairs with neighbours even if size=half", rowsB.map((r) => r.type).join(",") === "full,services,full");
t("service card stored as round is treated as half (never a circle)", buildRows([svc("a1", "round"), svc("b1", "half")]).map((r) => r.type).join(",") === "pair");
t("a lone tall service card is a full row (no crash)", buildRows([svc("development", "tall")]).map((r) => r.type).join(",") === "full");
t("rowItems lists every card of a row", rowItems(rowsA[4]).length === 3 && rowItems(rowsA[5]).length === 2 && rowItems(rowsA[3]).length === 1);
t("add-company button sits right after the last service row", addCompanyAnchorIndex(rowsA) === 5);
t("add-company falls back to the heading when all cards are hidden", addCompanyAnchorIndex(buildRows(base.filter((i) => !isServiceCardItem(i)))) === 3);
t("no services section = no add-company anchor", addCompanyAnchorIndex(buildRows(base.filter((i) => !isServiceCardItem(i) && !isServicesMenuItem(i)))) === -1);
t("default sizes: development tall, others half", defaultServiceCardSize("development") === "tall" && ["marketing", "finishing", "supplies", "moving", "svc_x1"].every((k) => defaultServiceCardSize(k) === "half"));

// ربط البطاقات بالتصنيفات: إخفاء تصنيف مخفى + توليد احتياطى قبل تطبيق الـ migration
const cats = [
  { key: "development", label: "شركات التطوير العقاري", active: true }, { key: "marketing", label: "شركات التسويق العقاري", active: true },
  { key: "finishing", label: "شركات التشطيبات والديكور", active: true }, { key: "supplies", label: "شركات لوازم الكهرباء والسباكة والدهانات", active: true },
  { key: "moving", label: "شركات الونش ونقل الأثاث", active: true },
];
t("hidden category hides its card", applyServiceCategories(base, cats.map((c) => (c.key === "moving" ? { ...c, active: false } : c))).every((i) => serviceCardKey(i) !== "moving") && applyServiceCategories(base, cats).length === base.length);
t("card of an unknown category stays", applyServiceCategories(base, cats.slice(0, 2)).length === base.length);
const legacy = base.filter((i) => !isServiceCardItem(i));
const gen = applyServiceCategories(legacy, cats);
t("legacy DB (no cards): five cards generated right after the heading, in order", gen.length === legacy.length + 5 && gen.slice(7, 12).map(serviceCardKey).join(",") === "development,marketing,finishing,supplies,moving");
t("generated cards use the bento default sizes", gen.slice(7, 12).map((i) => i.size).join(",") === "tall,half,half,half,half" && gen.slice(7, 12).every((i) => i.active && i.actionType === "route"));
t("generated cards render as tall+stack then pair", buildRows(gen).map((r) => r.type).join(",") === "stackTall,pair,full,services,tallPair,pair,full");
t("no generation when admin hid the heading on purpose", applyServiceCategories(legacy.map((i) => (isServicesMenuItem(i) ? { ...i, active: false } : i)), cats).length === legacy.length);
t("inactive cards still count as existing (no regeneration)", applyServiceCategories(base.map((i) => (isServiceCardItem(i) ? { ...i, active: false } : i)), cats).length === base.length);
t("generation skips hidden categories", applyServiceCategories(legacy, cats.map((c) => (c.key === "supplies" ? { ...c, active: false } : c))).filter(isServiceCardItem).length === 4);
t("no heading + no cards: generated before the live card", (() => { const r = applyServiceCategories(legacy.filter((i) => !isServicesMenuItem(i)), cats); return serviceCardKey(r[r.length - 2]) === "moving" && r[r.length - 1].title === "اطلع اللايف"; })());

// لوحة التحليلات: CSV بترميز Excel العربى + نسب التغيير + ملخص التصدير
t("csv: BOM + CRLF", toCsv([["أ", 1], ["ب", 2]]) === "\uFEFFأ,1\r\nب,2\r\n");
t("csv: escapes comma/quote/newline", csvEscape('a,"b"\nc') === '"a,""b""\nc"' && csvEscape(null) === "" && csvEscape(5) === "5");
t("csv: blocks formula injection", csvEscape("=SUM(A1)") === "'=SUM(A1)" && csvEscape("@x") === "'@x" && csvEscape("-5") === "-5" && csvEscape("-abc") === "'-abc");
t("pctChange basic", pctChange(110, 100) === 10 && pctChange(50, 100) === -50 && pctChange(0, 0) === 0);
t("pctChange undefined cases", pctChange(5, 0) === null && pctChange(null, 5) === null && pctChange(5, undefined) === null);
t("fmtHours units", fmtHours(0.5).includes("دقيقة") && fmtHours(5).includes("ساعة") && fmtHours(72).includes("يوم") && fmtHours(null) === "—");
t("shortLabel axis labels", shortLabel("2026-12-05") === "5/12" && shortLabel("2026-03") === "3");
const sample = buildSummaryRows("آخر 7 أيام", { growth: { has_prev: true, dau_avg: 12, dau_prev: 10, dau_today: 3, mau: 40, mau_prev: 30, mau_registered: 25, mau_guests: 15, signups: 8, signups_prev: 4, new_guests: 2, new_guests_prev: 2, conversion_pct: 80, new_google: 5, new_email: 3, new_other: 0, total_guests: 20, total_registered: 50, total_google: 30, total_email: 20, account_types: { unset: 1, individual: 2, developer: 3, broker: 4, company_owners: 5 }, series: [] } });
t("summary rows: header + dau change +20%", sample[0][1] === "آخر 7 أيام" && sample[1][0] === "القسم" && sample[2][1].includes("DAU") && sample[2][4] === 20);

rmSync(tmp, { recursive: true, force: true });
console.log(`اختبارات الوحدة: ${pass} نجح، ${failed.length} فشل`);
if (failed.length) { for (const n of failed) console.error("  ✗ " + n); process.exit(1); }
console.log("✓ كلها نجحت");
