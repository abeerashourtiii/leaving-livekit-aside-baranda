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
const FILES = ["types", "reelPreload", "bunny", "cleanupPreview", "notificationText", "numberInput", "whatsapp", "requestTitle", "adBannerSpec", "mapTiles", "adminValidation", "appVersion", "videoBuffer", "arabicText", "menuRows", "csv", "analyticsFormat", "analyticsExport", "returnPath", "packagesWallet", "adPackages", "formatLocation", "manageLabel", "reelLayout", "adSlots", "adSpaceManage", "sponsoredAds", "bunnyImage", "mediaLimits", "sponsorMatch"];
const DATA_FILES = ["locations"]; // data/*.ts بلا استيرادات
for (const f of FILES) {
  const src = readFileSync(join(root, "lib", `${f}.ts`), "utf8").replace(/(from\s+["'])(\.\/[^"']+?)(["'])/g, (m, a, p, c) => (p.endsWith(".ts") ? m : `${a}${p}.ts${c}`));
  writeFileSync(join(tmp, `${f}.ts`), src, "utf8");
}
for (const f of DATA_FILES) writeFileSync(join(tmp, `${f}.ts`), readFileSync(join(root, "data", `${f}.ts`), "utf8"), "utf8");
const load = (f) => import(pathToFileURL(join(tmp, `${f}.ts`)).href);
const { parseAdminInt, parseAdminMoney, parseAdminDate, validateSponsoredTargeting: v } = await load("adminValidation");
const { isBelowMinVersion, compareVersions, parseVersion } = await load("appVersion");
const { applyReelBufferOptions, ACTIVE_FORWARD_BUFFER_SEC, NEIGHBOR_FORWARD_BUFFER_SEC } = await load("videoBuffer");
const { normalizeArabic, includesNormalized, dedupeNormalized } = await load("arabicText");
const { buildRows, groupServiceGrid, isServicesMenuItem, isServiceCardItem, serviceCardKey, applyServiceCategories, addCompanyAnchorIndex, rowItems, defaultServiceCardSize, isLegalOfficesCard, LEGAL_OFFICES_ROUTE } = await load("menuRows");
const { toCsv, csvEscape } = await load("csv");
const { adPriceFor, adPriceKey, DEFAULT_AD_PRICES, AD_TIERS, AD_QTYS, AD_DAYS, cairoToday, addDaysYmd, scheduleChoices, insertRepeatedAds, adItemStatusLabel, adRemaining, AD_OPENING_DAYS, AD_OPENING_WEEKEND_DAYS, openingCompareAtPrice, openingScheduleChoices, ymdWeekday, rotateIntro, adDurationLabel , sponsoredAdInfo, normalizeRenewChoice } = await load("adPackages");
const { PROVINCES, DISTRICTS_BY_PROVINCE, districtsForProvince, allDistricts, isKnownDistrict } = await load("locations");
const { formatLocationLine } = await load("formatLocation");
const { normalizeWhatsappPhone, adWhatsappLink } = await load("whatsapp");
const { requestTitle } = await load("requestTitle");
const { AD_BANNER_SPEC_TEXT, localizeAdSpecText } = await load("adBannerSpec");
const { mapTileConfig, vertexMarkerHtml } = await load("mapTiles");
const { manageActivityLabel, isOfficeCategory } = await load("manageLabel");
const { computeReelVideoBox } = await load("reelLayout");
const { adSlotPrice, parseAdSlot, adSlotAspect, slot2Geometry, AD_BANNER2_ASPECT } = await load("adSlots");
const { adSpacePhase, adSpaceDaysRemaining, adSpaceCanEdit, adSpaceCanRenew, sortAdSpaceOrders } = await load("adSpaceManage");
const { companyWalletState, adsWalletItems, daysLeftUntil } = await load("packagesWallet");
const { normalizeReturnPath, parseStoredReturn, returnPathForGuestKind, POST_LOGIN_TTL_MS } = await load("returnPath");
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
  const p = { bufferOptions: { maxBufferBytes: 0 } };
  t("active => 11s, fast-start & keeps other fields", applyReelBufferOptions(p, true) === true && p.bufferOptions.preferredForwardBufferDuration === ACTIVE_FORWARD_BUFFER_SEC && p.bufferOptions.waitsToMinimizeStalling === false && p.bufferOptions.minBufferForPlayback === 1 && p.bufferOptions.maxBufferBytes === 0);
  t("neighbor => 5s", applyReelBufferOptions(p, false) === true && p.bufferOptions.preferredForwardBufferDuration === NEIGHBOR_FORWARD_BUFFER_SEC);
  t("unsupported player => false (no throw)", applyReelBufferOptions({}, true) === false && applyReelBufferOptions(null, true) === false);
  const bad = {}; Object.defineProperty(bad, "bufferOptions", { set() { throw new Error("nope"); }, get() { return undefined; } });
  const warn = console.warn; console.warn = () => {};
  t("throwing setter => false (no throw)", applyReelBufferOptions(bad, true) === false);
  console.warn = warn;
  t("constants ~11 / ~5", ACTIVE_FORWARD_BUFFER_SEC === 11 && NEIGHBOR_FORWARD_BUFFER_SEC === 5);
}
// M5: تطبيع عربى
t("اسكندرية matches الإسكندرية", includesNormalized("الإسكندرية", "اسكندرية"));
t("المنوفيه matches المنوفية", includesNormalized("المنوفية", "المنوفيه") && normalizeArabic("المنوفية") === normalizeArabic("المنوفيه"));
t("diacritics & tatweel stripped", normalizeArabic("مَكَّـة") === "مكه");
t("alef/yaa/taa-marbuta unified", normalizeArabic("أإآ ة ى") === "ااا ه ي");
t("empty needle never matches", !includesNormalized("القاهرة", "  "));
t("dedupe keeps first spelling", JSON.stringify(dedupeNormalized(["الإسكندرية", "الاسكندريه", "القاهرة"])) === JSON.stringify(["الإسكندرية", "القاهرة"]));

// صفحة القائمة (Bento): الترتيب الجديد + عنوان «الخدمات» + البطاقات الخمس
//   [انشر/اطلب/ابحث] ← [إدارة الحساب + الإعدادات] ← عنوان «الخدمات» ← [التطوير(tall)+التسويق+التشطيبات] ← [اللوازم + الونش] ← [احمي استثمارك (full — آخر كارت فى القسم)] ← (بث)
const mi = (title, size, actionType = "route", actionValue = "/x", active = true) => ({ id: title, title, size, actionType, actionValue, active });
const svc = (key, size) => mi("شركات " + key, size, "route", "/services/" + key);
const base = [
  mi("انشر عقارك", "half"), mi("اطلب عقارك", "half"), mi("ابحث عن عقار", "tall"),
  mi("إدارة الحساب", "half"), mi("الإعدادات", "half"),
  mi("الخدمات", "full", "route", "/services"),
  svc("development", "tall"), svc("finishing", "half"), svc("marketing", "half"), svc("supplies", "half"), svc("moving", "half"),
  mi("احمي استثمارك", "full", "whatsapp", "x"),
  mi("اطلع اللايف", "full", "route", "/live/broadcast"),
];
const rowsA = buildRows(base);
t("bento order: stackTall, pair(account+settings), services, tallPair, pair, full(protect), full(live)",
  rowsA.map((r) => r.type).join(",") === "stackTall,pair,services,tallPair,pair,full,full");
t("account + settings are side by side in one pair row", rowsA[1].items.map((i) => i.title).join("|") === "إدارة الحساب|الإعدادات");
t("protect investment is the LAST card of the services section: its own full-width row after the five cards", rowsA[5].item.title === "احمي استثمارك" && rowsA[4].items.map(serviceCardKey).join(",") === "supplies,moving");
t("services row = heading only, carries editable title", rowsA[2].type === "services" && rowsA[2].item.title === "الخدمات");
t("five service cards: tall + 2 stacked, then 2 side-by-side",
  rowsA[3].tall.title === "شركات development" && rowsA[3].stack.map((i) => i.title).join("|") === "شركات finishing|شركات marketing"
  && rowsA[4].items.map((i) => i.title).join("|") === "شركات supplies|شركات moving");
t("services: isServicesMenuItem detects the heading row only", isServicesMenuItem(base[5]) && !isServicesMenuItem(base[0]) && !isServicesMenuItem(base[6]) && isServicesMenuItem({ actionType: "route", actionValue: " /services " }));
t("serviceCardKey parses /services/<key> only", serviceCardKey(base[6]) === "development" && serviceCardKey(base[5]) === null && serviceCardKey({ actionType: "route", actionValue: "/services/a/b" }) === null
  && serviceCardKey({ actionType: "whatsapp", actionValue: "/services/development" }) === null && isServiceCardItem(base[10]) && !isServiceCardItem(base[0]));
const rowsB = buildRows([mi("A", "half"), mi("الخدمات", "half", "route", "/services"), mi("B", "half")]);
t("heading never pairs with neighbours even if size=half", rowsB.map((r) => r.type).join(",") === "full,services,full");
t("service card stored as round is treated as half (never a circle)", buildRows([svc("a1", "round"), svc("b1", "half")]).map((r) => r.type).join(",") === "pair");
t("a lone tall service card is a full row (no crash)", buildRows([svc("development", "tall")]).map((r) => r.type).join(",") === "full");
t("rowItems lists every card of a row", rowItems(rowsA[3]).length === 3 && rowItems(rowsA[4]).length === 2 && rowItems(rowsA[2]).length === 1);
t("add-company button sits after the protect card (v34: protect is part of the services section, before add-company)", addCompanyAnchorIndex(rowsA) === 5);
t("add-company sits right after the last service-card row when there is no protect card", addCompanyAnchorIndex(buildRows(base.filter((i) => i.title !== "احمي استثمارك"))) === 4);
t("add-company falls back to the heading when all cards are hidden", addCompanyAnchorIndex(buildRows(base.filter((i) => !isServiceCardItem(i)))) === 2);
t("no services section = no add-company anchor", addCompanyAnchorIndex(buildRows(base.filter((i) => !isServiceCardItem(i) && !isServicesMenuItem(i)))) === -1);
// النشاط السادس (مكاتب الاستشارات القانونية): كارت «احمي استثمارك» يفتح /services/legal بدل واتساب
t("legal offices card: detected by title or scale icon, never a normal service card", isLegalOfficesCard({ title: "احمي استثمارك" }) && isLegalOfficesCard({ title: "x", iconKey: "scale" }) && !isLegalOfficesCard({ title: "شركات development", iconKey: "home" }) && LEGAL_OFFICES_ROUTE === "/services/legal");
const baseLegal = base.map((i) => (i.title === "احمي استثمارك" ? { ...i, actionType: "route", actionValue: "/services/legal" } : i));
const rowsL = buildRows(baseLegal);
t("legal card as route /services/legal keeps the same layout and the add-company anchor right after it", rowsL.map((r) => r.type).join(",") === rowsA.map((r) => r.type).join(",") && serviceCardKey(rowsL[5].item) === "legal" && addCompanyAnchorIndex(rowsL) === 5);
const catsL = [...["development", "finishing", "marketing", "supplies", "moving"].map((key) => ({ key, label: key, active: true })), { key: "legal", label: "مكاتب الاستشارات القانونية العقارية المتخصصة", active: true }];
t("manage label adapts to activity: legal offices = «إدارة المكتب»، any company activity = «إدارة الشركة»", manageActivityLabel("legal") === "إدارة المكتب" && ["development", "marketing", "finishing", "supplies", "moving", "svc_x1", "", null, undefined].every((k) => manageActivityLabel(k) === "إدارة الشركة") && isOfficeCategory("legal") && !isOfficeCategory("moving"));
// صندوق الفيديو الرأسى: يُمَدّ لأسفل (حدّه أعلى صف الـ seek) بحدّ تكبير 1.1، ولا يتجاوز الكارت، والعريض/المجهول بلا تغيير
const rvb = (o) => computeReelVideoBox({ cardW: 360, videoAspect: 9 / 16, reelHeight: 840, bottomOffset: 58, rowHeight: 44, maxZoom: 1.1, ...o });
t("reel video box: 9:16 on a tall phone is extended toward the seek row (capped by zoom), bigger than natural", (() => { const b = rvb({}); return b.extended && Math.abs(b.base - 640) < 1e-6 && b.height > 640 && b.height <= 640 * 1.1 + 1e-6 && b.height <= 840 - 102 + 1e-6; })());
t("reel video box: never exceeds the card, and not extended when the natural height already reaches the seek row", (() => { const b = rvb({ reelHeight: 700 }); return !b.extended && b.height === 640 && rvb({ reelHeight: 600 }).height === 600; })());
t("reel video box: zoom 1 = no extension; landscape/unknown aspect = unchanged (null)", rvb({ maxZoom: 1 }).extended === false && rvb({ videoAspect: 16 / 9 }).height === null && rvb({ videoAspect: null }).height === null && rvb({ cardW: 0 }).height === null);
// المساحة الإعلانية الثانية (menu_beside_account): تسعير مستقل، مقاس مستقل، وهندسة الصف لا تمس خانة «إدارة الحساب»
const adPrices = { banner7PriceEgp: 1500, banner14PriceEgp: 2500, banner30PriceEgp: 4000, banner2_7PriceEgp: 700, banner2_14PriceEgp: 1200, banner2_30PriceEgp: 2000 };
t("ad slots: independent prices per slot and duration; unknown slot falls back to top", adSlotPrice(adPrices, "menu_top", 7) === 1500 && adSlotPrice(adPrices, "menu_top", 30) === 4000 && adSlotPrice(adPrices, "menu_beside_account", 7) === 700 && adSlotPrice(adPrices, "menu_beside_account", 14) === 1200 && adSlotPrice(adPrices, "menu_beside_account", 30) === 2000 && parseAdSlot("zzz") === "menu_top" && parseAdSlot(undefined) === "menu_top" && parseAdSlot("menu_beside_account") === "menu_beside_account");
t("ad slots: slot 2 has its own aspect (1.6), top keeps the passed aspect", adSlotAspect("menu_beside_account", 2.258) === AD_BANNER2_ASPECT && AD_BANNER2_ASPECT === 1.6 && adSlotAspect("menu_top", 2.258) === 2.258);
t("ad slots: slot 2 fills from the page edge to the account circle (account cell never moves)", (() => {
  const g = slot2Geometry({ rowWidth: 362, cellWidth: 175, circle: 124, rowGap: 12, gapToCircle: 10 });
  // inset = 25.5 ; overlap = 25.5 - 10 + 12 = 27.5 ; width = 362 - 175 - 12 + 27.5 = 202.5
  return Math.abs(g.marginStart + 27.5) < 1e-9 && Math.abs(g.width - 202.5) < 1e-9 && g.width > 175;
})());
t("ad slots: slot 2 geometry never overlaps the circle (gap kept) and degrades to a plain half cell when there is no slack", (() => {
  const inset = (175 - 124) / 2;
  const g = slot2Geometry({ rowWidth: 362, cellWidth: 175, circle: 124, rowGap: 12, gapToCircle: 10 });
  const gapToCircleActual = inset - (-g.marginStart - 12) ; // المسافة الفعلية بين حافة المساحة الثانية ودائرة الحساب
  const tight = slot2Geometry({ rowWidth: 362, cellWidth: 175, circle: 175, rowGap: 12, gapToCircle: 10 });
  return Math.abs(gapToCircleActual - 10) < 1e-9 && tight.marginStart <= 0 && tight.width >= 362 - 175 - 12;
})());
// ───── باقة الإعلان الافتتاحى (الرابعة): أسعار/مدد/خصم/جدولة الخميس/تناوب عادل ─────
t("opening package: 4th tier after elite with the agreed default prices (250 / 650 / 1500) and 3 durations", AD_TIERS.length === 4 && AD_TIERS[3].key === "opening" && AD_TIERS[2].key === "elite"
  && adPriceFor(DEFAULT_AD_PRICES, "opening", 1, 1) === 250 && adPriceFor(DEFAULT_AD_PRICES, "opening", 1, 3) === 650 && adPriceFor(DEFAULT_AD_PRICES, "opening", 1, 7) === 1500
  && AD_OPENING_DAYS.join() === "1,3,7" && AD_OPENING_WEEKEND_DAYS === 3 && adPriceFor(DEFAULT_AD_PRICES, "pro", 1, 7) === 100);
t("opening package: «instead of» price is day price × days (750 / 1750), none for the single day", openingCompareAtPrice(250, 1, 250) === null && openingCompareAtPrice(250, 3, 650) === 750 && openingCompareAtPrice(250, 7, 1500) === 1750 && openingCompareAtPrice(250, 3, 900) === null);
t("opening package: duration labels (24 hours / 3 days weekend / 7 days) and regular tiers unchanged", adDurationLabel("opening", 1) === "24 ساعة" && adDurationLabel("opening", 3).includes("عطلة نهاية الأسبوع") && adDurationLabel("opening", 7) === "7 أيام" && adDurationLabel("pro", 30) === "30 يومًا");
t("opening weekend: only Thursdays (no «now» unless today is Thursday); 4 upcoming Thursdays", (() => {
  // 2026-12-06 = Sunday (0) ؛ 2026-12-10 = Thursday (4)
  const fromSun = openingScheduleChoices("2026-12-06", 3, false, null);
  const thu = openingScheduleChoices("2026-12-10", 3, false, null);
  return ymdWeekday("2026-12-06") === 0 && ymdWeekday("2026-12-10") === 4
    && fromSun.length === 4 && fromSun.every((c) => c.date && ymdWeekday(c.date) === 4) && fromSun[0].date === "2026-12-10"
    && thu[0].date === null && thu.length === 5 && thu.slice(1).every((c) => ymdWeekday(c.date) === 4);
})());
t("opening weekend: when 3/3 is full no immediate option and the first Thursday is on/after the nearest free time; other durations behave like normal tiers", (() => {
  const full = openingScheduleChoices("2026-12-10", 3, true, "2026-12-13T09:00:00Z");
  const day = openingScheduleChoices("2026-12-06", 1, false, null);
  const wk = openingScheduleChoices("2026-12-06", 7, true, null);
  return full.every((c) => c.date && ymdWeekday(c.date) === 4) && full[0].date >= "2026-12-14" && day[0].date === null && wk[0].date !== null;
})());
t("opening rotation: fair round-robin — every ad leads the same number of opens; stable for 0/1 ads; negative offsets safe", (() => {
  const ads = ["A", "B", "C"]; const leads = { A: 0, B: 0, C: 0 };
  for (let o = 0; o < 30; o++) leads[rotateIntro(ads, o)[0]]++;
  const two = [rotateIntro(["A", "B"], 0)[0], rotateIntro(["A", "B"], 1)[0], rotateIntro(["A", "B"], 2)[0]];
  return leads.A === 10 && leads.B === 10 && leads.C === 10 && rotateIntro(ads, 1).join("") === "BCA" && rotateIntro(ads, 2).join("") === "CAB" && rotateIntro(ads, 3).join("") === "ABC"
    && rotateIntro(ads, -1).join("") === "CAB" && two.join("") === "ABA" && rotateIntro(["X"], 5).join("") === "X" && rotateIntro([], 3).length === 0 && ads.join("") === "ABC";
})());
// ───── إدارة المساحة الإعلانية لصاحب الإعلان: مراحل الحجز، الأيام المتبقية، التعديل/التجديد، الترتيب ─────
const ASM_NOW = Date.UTC(2026, 11, 7, 12, 0, 0);
const asmIso = (d) => new Date(ASM_NOW + d * 86_400_000).toISOString();
t("ad space phases: payment / review / scheduled / active / ended / rejected / cancelled", (() => {
  const ph = (o) => adSpacePhase(o, ASM_NOW);
  return ph({ status: "pending_payment", startsAt: null, endsAt: null }) === "awaiting_payment" && ph({ status: "submitted", startsAt: null, endsAt: null }) === "in_review"
    && ph({ status: "active", startsAt: asmIso(-2), endsAt: asmIso(5) }) === "active" && ph({ status: "active", startsAt: asmIso(3), endsAt: asmIso(10) }) === "scheduled"
    && ph({ status: "active", startsAt: asmIso(-9), endsAt: asmIso(-2) }) === "ended" && ph({ status: "expired", startsAt: asmIso(-9), endsAt: asmIso(-2) }) === "ended"
    && ph({ status: "rejected", startsAt: null, endsAt: null }) === "rejected" && ph({ status: "cancelled", startsAt: null, endsAt: null }) === "cancelled";
})());
t("ad space days remaining: ceil to days, 0 when ended/unknown", adSpaceDaysRemaining({ startsAt: asmIso(-2), endsAt: asmIso(5) }, ASM_NOW) === 5 && adSpaceDaysRemaining({ startsAt: asmIso(-2), endsAt: new Date(ASM_NOW + 3_600_000).toISOString() }, ASM_NOW) === 1
  && adSpaceDaysRemaining({ startsAt: asmIso(-9), endsAt: asmIso(-2) }, ASM_NOW) === 0 && adSpaceDaysRemaining({ startsAt: null, endsAt: null }, ASM_NOW) === 0);
t("ad space actions: edit while not ended, renew only when ended/rejected/cancelled", ["awaiting_payment", "in_review", "scheduled", "active"].every((p) => adSpaceCanEdit(p) && !adSpaceCanRenew(p))
  && ["ended", "rejected", "cancelled"].every((p) => !adSpaceCanEdit(p) && adSpaceCanRenew(p)));
t("ad space list order: current first (active → scheduled → review → payment), then past newest first", (() => {
  const mk = (id, status, s, e, c) => ({ id, status, startsAt: s, endsAt: e, createdAt: c });
  const list = [mk("old-ended", "expired", asmIso(-30), asmIso(-23), asmIso(-31)), mk("review", "submitted", null, null, asmIso(-1)), mk("active", "active", asmIso(-1), asmIso(6), asmIso(-2)),
    mk("new-ended", "expired", asmIso(-12), asmIso(-5), asmIso(-13)), mk("sched", "active", asmIso(4), asmIso(11), asmIso(-3))];
  return sortAdSpaceOrders(list, ASM_NOW).map((o) => o.id).join(",") === "active,sched,review,new-ended,old-ended";
})());
t("legal category active: protect card shown", applyServiceCategories(baseLegal, catsL).some(isLegalOfficesCard));
t("legal category hidden by admin: protect card disappears with it (same as other cards)", !applyServiceCategories(baseLegal, catsL.map((c) => (c.key === "legal" ? { ...c, active: false } : c))).some(isLegalOfficesCard));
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
t("legacy DB (no cards): five cards generated right after the heading, in order", gen.length === legacy.length + 5 && gen[5].actionValue === "/services" && gen.slice(6, 11).map(serviceCardKey).join(",") === "development,finishing,marketing,supplies,moving");
t("generated cards use the bento default sizes", gen.slice(6, 11).map((i) => i.size).join(",") === "tall,half,half,half,half" && gen.slice(6, 11).every((i) => i.active && i.actionType === "route"));
t("generated cards render as tall+stack then pair", buildRows(gen).map((r) => r.type).join(",") === "stackTall,pair,services,tallPair,pair,full,full");
t("no generation when admin hid the heading on purpose", applyServiceCategories(legacy.map((i) => (isServicesMenuItem(i) ? { ...i, active: false } : i)), cats).length === legacy.length);
t("inactive cards still count as existing (no regeneration)", applyServiceCategories(base.map((i) => (isServiceCardItem(i) ? { ...i, active: false } : i)), cats).length === base.length);
t("generation skips hidden categories", applyServiceCategories(legacy, cats.map((c) => (c.key === "supplies" ? { ...c, active: false } : c))).filter(isServiceCardItem).length === 4);
t("no heading + no cards: generated before the live card", (() => { const r = applyServiceCategories(legacy.filter((i) => !isServicesMenuItem(i)), cats); return serviceCardKey(r[r.length - 2]) === "moving" && r[r.length - 1].title === "اطلع اللايف"; })());

// العودة بعد تسجيل الدخول (Redirect Back): قائمة بيضاء + صلاحية الوجهة
t("returnPath: the allowed destinations pass", ["/company-form", "/company-plans", "/publish/create-listing", "/publish/create-request"].every((p) => normalizeReturnPath(p) === p));
t("returnPath: query/hash/trailing slash are stripped", normalizeReturnPath("/publish/create-listing?draft=1") === "/publish/create-listing" && normalizeReturnPath("/company-form/") === "/company-form" && normalizeReturnPath("/company-form#x") === "/company-form");
t("returnPath: anything else is rejected (no open redirect)", [null, undefined, "", "/admin", "//evil.com", "https://evil.com", "/publish", "/publish/create-listing/../../admin", "/company-formx", "javascript:alert(1)"].every((p) => normalizeReturnPath(p) === null));
const NOW = 1_800_000_000_000;
const stored = (path, savedAt) => JSON.stringify({ path, savedAt });
t("returnPath: fresh stored target is returned", parseStoredReturn(stored("/company-form", NOW - 5_000), NOW) === "/company-form");
t("returnPath: expired target (> 1h) is ignored", parseStoredReturn(stored("/company-form", NOW - POST_LOGIN_TTL_MS - 1), NOW) === null && parseStoredReturn(stored("/company-form", NOW - POST_LOGIN_TTL_MS + 1000), NOW) === "/company-form");
t("returnPath: corrupted / foreign / far-future storage is ignored", [null, "", "not json", "{}", stored("/admin", NOW), JSON.stringify({ path: 5, savedAt: NOW }), stored("/company-form", NOW + 3_600_000)].every((r) => parseStoredReturn(r, NOW) === null));
t("returnPath: guest prompt kinds map to the right destination", returnPathForGuestKind("company") === "/company-form" && returnPathForGuestKind("listing") === "/publish/create-listing" && returnPathForGuestKind("request") === "/publish/create-request" && returnPathForGuestKind("generic") === null);

// محفظة الباقات: حالة باقة الشركة + حالة إعلانات الترويج
const DAY = 86_400_000, N0 = 1_800_000_000_000;
const iso = (ms) => new Date(ms).toISOString();
const co = (over = {}) => ({ status: "approved", tier: null, tierSource: null, tierUntil: null, orders: [], ...over });
t("wallet: paid tier shows name, end date and days left", (() => { const s = companyWalletState(co({ tier: "super", tierSource: "paid", tierUntil: iso(N0 + 10 * DAY) }), N0); return s.phase === "paid" && s.tier === "super" && s.daysLeft === 10 && !s.expiringSoon; })());
t("wallet: ≤ 7 days left = expiring soon", companyWalletState(co({ tier: "pro", tierSource: "paid", tierUntil: iso(N0 + 5 * DAY) }), N0).expiringSoon === true);
t("wallet: free period = pro-level 'free' phase", (() => { const s = companyWalletState(co({ tier: "pro", tierSource: "free", tierUntil: iso(N0 + 30 * DAY) }), N0); return s.phase === "free" && s.tier === "pro"; })());
t("wallet: approved company without tier = expired (features hidden)", (() => { const s = companyWalletState(co(), N0); return s.phase === "expired" && s.tier === null && s.until === null && s.daysLeft === null; })());
t("wallet: pending / rejected / hidden company phases", companyWalletState(co({ status: "pending" }), N0).phase === "pending_review" && companyWalletState(co({ status: "rejected" }), N0).phase === "blocked" && companyWalletState(co({ status: "hidden" }), N0).phase === "blocked");
t("wallet: submitted order = waiting for admin (no dates), pending_payment kept separate", (() => {
  const a = companyWalletState(co({ orders: [{ plan: "elite", status: "submitted", startsAt: null, endsAt: null }] }), N0);
  const b = companyWalletState(co({ orders: [{ plan: "pro", status: "cancelled", startsAt: null, endsAt: null }, { plan: "super", status: "pending_payment", startsAt: null, endsAt: null }] }), N0);
  return a.pendingOrder?.status === "submitted" && a.pendingOrder.plan === "elite" && b.pendingOrder?.status === "pending_payment" && b.pendingOrder.plan === "super";
})());
t("wallet: future-start active order = queued (scheduled)", (() => { const s = companyWalletState(co({ tier: "pro", tierSource: "paid", tierUntil: iso(N0 + 5 * DAY), orders: [{ plan: "pro", status: "active", startsAt: iso(N0 + 5 * DAY), endsAt: iso(N0 + 35 * DAY) }, { plan: "pro", status: "active", startsAt: iso(N0 - 25 * DAY), endsAt: iso(N0 + 5 * DAY) }] }), N0); return s.queuedOrders.length === 1 && s.queuedOrders[0].startsAt === iso(N0 + 5 * DAY); })());
t("wallet: daysLeftUntil handles null / garbage", daysLeftUntil(null, N0) === null && daysLeftUntil("not a date", N0) === null && daysLeftUntil(iso(N0 + DAY), N0) === 1);
const pr = (id, status, startsAt, endsAt) => ({ id, propertyId: "p" + id, propertyTitle: "إعلان " + id, kind: "featured", status, startsAt, endsAt });
t("ads wallet: active / scheduled / pending only, ordered active→scheduled→pending", (() => {
  const items = adsWalletItems([pr("1", "submitted", null, null), pr("2", "active", iso(N0 + 3 * DAY), iso(N0 + 10 * DAY)), pr("3", "active", iso(N0 - DAY), iso(N0 + 6 * DAY)), pr("4", "rejected", null, null), pr("5", "expired", null, null), pr("6", "cancelled", null, null), pr("7", "pending_payment", null, null)], N0);
  return items.map((i) => i.id + ":" + i.state).join(",") === "3:active,2:scheduled,1:pending,7:pending";
})());
t("ads wallet: an 'active' promotion past its end date is dropped; undefined list is empty", adsWalletItems([pr("9", "active", iso(N0 - 9 * DAY), iso(N0 - DAY))], N0).length === 0 && adsWalletItems(undefined, N0).length === 0);

// باقات الإعلانات (المرحلة الثانية): الأسعار، أنواع الترقية، الجدولة، الإعلان المكرر كل 15 كارت
t("ad prices match the agreed table (12 combinations for pro/super/elite + 3 for opening)", [
  ["pro", 1, 7, 100], ["pro", 1, 14, 200], ["pro", 1, 30, 350], 
  ["super", 1, 7, 200], ["super", 1, 30, 700], 
  ["elite", 1, 7, 600], ["elite", 1, 30, 2200], 
].every(([tier, q, d, p]) => adPriceFor(undefined, tier, q, d) === p) && Object.keys(DEFAULT_AD_PRICES).length === 7 /* pro×3 + super×2 + elite×2 */ + 3 /* الافتتاحى: يوم/عطلة/أسبوع */);
t("ad prices: server value overrides default", adPriceFor({ [adPriceKey("pro", 1, 7)]: 123 }, "pro", 1, 7) === 123 && adPriceFor({}, "elite", 1, 30) === 2200);
t("tiers carry the right kinds: pro=featured, super=+repeated, elite=+reel, opening=opening", AD_TIERS.map((x) => x.kinds.join("+")).join("|") === "featured|featured+repeated|featured+repeated+reel|opening");
t("cairo date helpers", cairoToday(Date.UTC(2026, 11, 1, 22, 30)) === "2026-12-02" && cairoToday(Date.UTC(2026, 11, 1, 10, 0)) === "2026-12-01" && addDaysYmd("2026-12-30", 3) === "2027-01-02");
t("schedule: free district offers 'now' first then future dates", (() => { const c = scheduleChoices("2026-12-01", false, null); return c[0].date === null && c.length === 5 && c[1].date === "2026-12-04"; })());
t("schedule: full district has NO immediate option; starts at nearest slot date (never today)", (() => {
  const c = scheduleChoices("2026-12-01", true, "2026-12-10T08:00:00Z");
  const past = scheduleChoices("2026-12-01", true, "2026-11-20T08:00:00Z");
  const none = scheduleChoices("2026-12-01", true, null);
  return c.every((x) => x.date !== null) && c[0].date === "2026-12-10" && past[0].date === "2026-12-02" && none[0].date === "2026-12-02";
})());
const mkAd = (id) => ({ id, title: id });
const base40 = Array.from({ length: 40 }, (_, i) => mkAd("a" + i));
const rep = [mkAd("r1"), mkAd("r2")];
t("repeated ads: one after every 15 real cards, cycling, with unique keys", (() => {
  const out = insertRepeatedAds(base40, rep);
  const idx = out.map((x, i) => (x.repeatKey ? i : -1)).filter((i) => i >= 0);
  return out.length === 42 && idx.join(",") === "15,31" && out[15].id === "r1" && out[31].id === "r2" && new Set(out.map((x) => x.repeatKey ?? x.id)).size === 42;
})());
t("repeated ads: none when list ≤ 15, none when no repeated ads, never trailing", insertRepeatedAds(base40.slice(0, 15), rep).length === 15 && insertRepeatedAds(base40, []).length === 40 && !insertRepeatedAds(base40.slice(0, 30), rep).at(-1).repeatKey);
t("ad item labels + remaining credit", adItemStatusLabel("active", null) === "نشط" && adItemStatusLabel("scheduled", "2026-12-10") === "مجدول بتاريخ مستقبلي" && adItemStatusLabel("pending", null) === "بانتظار موافقة الأدمن" && adRemaining(3, 1) === 2 && adRemaining(1, 3) === 0);

// نظام الموقع: المحافظة ← الحى (دليل معتمد) + المنطقة (نص حر)
t("locations: 27 governorates and 373 approved district rows from the official sheet", PROVINCES.length === 27 && Object.values(DISTRICTS_BY_PROVINCE).flat().length === 373);
t("locations: districts follow the governorate; unknown governorate = empty list", districtsForProvince("الجيزة").includes("فيصل") && districtsForProvince("القاهرة").includes("مدينة نصر") && districtsForProvince("x").length === 0 && districtsForProvince(undefined).length === 0);
t("locations: isKnownDistrict is per governorate and rejects free text", isKnownDistrict("الجيزة", "فيصل") && !isKnownDistrict("القاهرة", "فيصل") && !isKnownDistrict("الجيزة", "كمبوند بالم هيلز") && !isKnownDistrict(null, "فيصل") && !isKnownDistrict("الجيزة", ""));
t("locations: no duplicate district inside a governorate; allDistricts is de-duplicated", Object.values(DISTRICTS_BY_PROVINCE).every((ds) => new Set(ds).size === ds.length) && new Set(allDistricts()).size === allDistricts().length);
const idt = (x) => x;
t("address line: governorate - district - area", formatLocationLine("الجيزة", "فيصل", idt, " - ", "الطوابق") === "الجيزة - فيصل - الطوابق");
t("address line: area optional, empty parts dropped, duplicates shown once", formatLocationLine("الجيزة", "فيصل", idt) === "الجيزة - فيصل" && formatLocationLine("القاهرة", "", idt, " - ", "  ") === "القاهرة" && formatLocationLine("القاهرة", "القاهرة", idt, " - ", "التجمع") === "القاهرة - التجمع");
t("address line: governorate/district are translated, the free-text area is not", formatLocationLine("الجيزة", "فيصل", (s) => "T:" + s, " - ", "الطوابق") === "T:الجيزة - T:فيصل - الطوابق");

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

// رقم واتساب المعلن (المساحة الإعلانية): تنظيف + كود مصر + رابط wa.me تلقائى
t("whatsapp: empty is allowed (no redirect)", normalizeWhatsappPhone("").ok && normalizeWhatsappPhone("").digits === "" && normalizeWhatsappPhone(null).digits === "" && normalizeWhatsappPhone("   ").digits === "");
t("whatsapp: local Egyptian 01xxxxxxxxx gets +20", normalizeWhatsappPhone("01012345678").digits === "201012345678" && normalizeWhatsappPhone("010 1234-5678").digits === "201012345678");
t("whatsapp: country code forms (+20 / 0020 / 20) are cleaned", normalizeWhatsappPhone("+20 10 1234 5678").digits === "201012345678" && normalizeWhatsappPhone("00201012345678").digits === "201012345678" && normalizeWhatsappPhone("201012345678").digits === "201012345678");
t("whatsapp: Arabic-Indic digits are converted", normalizeWhatsappPhone("٠١٠١٢٣٤٥٦٧٨").digits === "201012345678");
t("whatsapp: other countries with country code are kept", normalizeWhatsappPhone("+966 50 123 4567").digits === "966501234567" && normalizeWhatsappPhone("00971501234567").digits === "971501234567");
t("whatsapp: invalid numbers are rejected", !normalizeWhatsappPhone("abc").ok && !normalizeWhatsappPhone("12345").ok && !normalizeWhatsappPhone("0123").ok && !normalizeWhatsappPhone("2010123").ok && !normalizeWhatsappPhone("0501234567").ok && !normalizeWhatsappPhone("1234567890123456").ok);
t("whatsapp: wa.me link with welcome message", adWhatsappLink("201012345678", "شقة للبيع").startsWith("https://wa.me/201012345678?text=") && decodeURIComponent(adWhatsappLink("201012345678", "شقة للبيع").split("text=")[1]).includes("شهير") && decodeURIComponent(adWhatsappLink("201012345678", "شقة للبيع").split("text=")[1]).includes("شقة للبيع"));
t("whatsapp: wa.me link without title still has the welcome message", decodeURIComponent(adWhatsappLink("+20 101 234 5678").split("text=")[1]).includes("شهير") && adWhatsappLink("+20 101 234 5678").startsWith("https://wa.me/201012345678?"));

// عنوان الطلب الموحّد: «مطلوب [النوع] للتمليك/للإيجار» دائمًا مع الغرض، والنوع المخصص يظهر كما كُتب
t("requestTitle: buy → مطلوب … للتمليك", requestTitle("شقة", "sale") === "مطلوب شقة للتمليك" && requestTitle("طبي", "sale") === "مطلوب طبي للتمليك");
t("requestTitle: rent → مطلوب … للإيجار", requestTitle("طبي", "rent") === "مطلوب طبي للإيجار" && requestTitle("إداري", "rent") === "مطلوب إداري للإيجار");
t("requestTitle: custom type is shown as typed", requestTitle("شاليه", "sale") === "مطلوب شاليه للتمليك" && requestTitle("مخزن", "rent") === "مطلوب مخزن للإيجار");
t("requestTitle: English via t()", requestTitle("Apartment", "rent", (s) => ({ "مطلوب": "Wanted:", "للإيجار": "For Rent" }[s] ?? s)) === "Wanted: Apartment For Rent");

// الكارت الأزرق المكرر لـ legal: يُحذف دائمًا ويبقى كارت «احمي استثمارك» فقط
{
  const protectCard = { id: "p", title: "احمي استثمارك", iconKey: "scale", actionType: "route", actionValue: "/services/legal", active: true };
  const dupCard = { id: "d", title: "مكاتب الاستشارات القانونية العقارية المتخصصة", iconKey: "briefcase", actionType: "route", actionValue: "/services/legal", active: true };
  const other = { id: "s", title: "شركات الونش", iconKey: "briefcase", actionType: "route", actionValue: "/services/moving", active: true };
  const out = applyServiceCategories([other, dupCard, protectCard], [{ key: "moving", label: "m", active: true }, { key: "legal", label: "l", active: true }]);
  t("legal duplicate generic card removed, protect card kept", out.length === 2 && out.some((i) => i.id === "p") && !out.some((i) => i.id === "d") && out.some((i) => i.id === "s"));
  const fb = applyServiceCategories([], [{ key: "development", label: "d", active: true }, { key: "legal", label: "l", active: true }]);
  t("fallback never generates a generic legal card", fb.length === 1 && fb[0].actionValue === "/services/development");
}

// نص مقاس صورة الإعلان بالإنجليزية (بدون كلمات عربية)
t("adBannerSpec: EN text has no Arabic", localizeAdSpecText(AD_BANNER_SPEC_TEXT, true) === "1400 × 620 pixels (aspect ratio 70 : 31 ≈ 2.26 : 1)" && localizeAdSpecText("960 × 600 بكسل (نسبة 8 : 5 = 1.6 : 1)", true) === "960 × 600 pixels (aspect ratio 8 : 5 = 1.6 : 1)" && localizeAdSpecText(AD_BANNER_SPEC_TEXT, false) === AD_BANNER_SPEC_TEXT);

// طبقة الخريطة حسب اللغة (EN: أسماء إنجليزية CARTO / AR: OSM) + علامة الرأس المرقّمة
t("mapTiles: EN uses CARTO Voyager with attribution, AR keeps OSM", mapTileConfig("en").url.includes("basemaps.cartocdn.com") && mapTileConfig("en").attribution.includes("CARTO") && mapTileConfig("ar").url === "https://tile.openstreetmap.org/{z}/{x}/{y}.png" && mapTileConfig(undefined).url.includes("openstreetmap"));
t("mapTiles: vertex marker shows its number", vertexMarkerHtml(3).includes(">3<") && vertexMarkerHtml(12).includes(">12<"));


// تفاصيل الإعلان الممول (قائمة •••): اختيار أفضل حالة للإعلان من طلبات الباقات + الترويج القديم، وعدّاد الأيام والرصيد
{
  const NOW = Date.parse("2026-12-12T10:00:00Z");
  const day = 86_400_000;
  const iso = (ms) => new Date(ms).toISOString();
  const order = (over, items) => ({ id: "o1", tier: "elite", qty: 3, days: 30, status: "active", expiresAt: iso(NOW + 60 * day), used: 1, items, ...over });
  const item = (over) => ({ propertyId: "p1", status: "active", wantStart: null, startsAt: iso(NOW - 8 * day), endsAt: iso(NOW + 22 * day), ...over });
  const a = sponsoredAdInfo("p1", [order({}, [item({})])], [], NOW);
  t("sponsored: active 22 of 30 days + credit 1 of 3", !!a && a.phase === "active" && a.daysLeft === 22 && a.days === 30 && a.used === 1 && a.remaining === 2 && a.creditUntil === iso(NOW + 60 * day) && a.kinds.join() === "featured,repeated,reel" && a.source === "package");
  t("sponsored: not sponsored => null", sponsoredAdInfo("p2", [order({}, [item({})])], [], NOW) === null && sponsoredAdInfo("p1", [], [], NOW) === null && sponsoredAdInfo("p1", undefined, undefined, NOW) === null);
  t("sponsored: scheduled by future startsAt", sponsoredAdInfo("p1", [order({}, [item({ status: "scheduled", startsAt: iso(NOW + 3 * day), endsAt: iso(NOW + 33 * day) })])], [], NOW)?.phase === "scheduled");
  t("sponsored: pending item", sponsoredAdInfo("p1", [order({ status: "submitted" }, [item({ status: "pending", startsAt: null, endsAt: null })])], [], NOW)?.phase === "pending");
  t("sponsored: ended active item => expired, no daysLeft", (() => { const x = sponsoredAdInfo("p1", [order({}, [item({ endsAt: iso(NOW - day) })])], [], NOW); return x?.phase === "expired" && x.daysLeft === null; })());
  t("sponsored: cancelled/rejected ignored", sponsoredAdInfo("p1", [order({ status: "rejected" }, [item({})]), order({}, [item({ status: "cancelled" })])], [], NOW) === null);
  t("sponsored: active beats expired", sponsoredAdInfo("p1", [order({ id: "old" }, [item({ status: "expired", endsAt: iso(NOW - 40 * day) })]), order({ id: "new" }, [item({})])], [], NOW)?.orderId === "new");
  t("sponsored: single-ad package has no credit line", (() => { const x = sponsoredAdInfo("p1", [order({ qty: 1, used: 1, tier: "pro", days: 7 }, [item({ endsAt: iso(NOW + 5 * day) })])], [], NOW); return x?.daysLeft === 5 && x.remaining === 0 && x.creditUntil === null && x.kinds.join() === "featured"; })());
  t("sponsored: opening 24h => remainingMs under a day", (() => { const x = sponsoredAdInfo("p1", [order({ tier: "opening", qty: 1, days: 1 }, [item({ endsAt: iso(NOW + 5 * 3600_000) })])], [], NOW); return x?.remainingMs === 5 * 3600_000 && x.daysLeft === 1 && x.tier === "opening"; })());
  t("sponsored: legacy intro promo fallback", (() => { const x = sponsoredAdInfo("p9", [], [{ propertyId: "p9", placement: "intro", startDate: iso(NOW - day), endDate: iso(NOW + 2 * day), active: true }], NOW); return x?.source === "legacy" && x.phase === "active" && x.kinds.join() === "opening" && x.daysLeft === 2; })());
  t("sponsored: legacy pkg_* placements not double counted", sponsoredAdInfo("p9", [], [{ propertyId: "p9", placement: "pkg_featured", startDate: iso(NOW - day), endDate: null, active: true }], NOW) === null);
  t("renew choice: validated", normalizeRenewChoice("elite", "3", "30")?.qty === 1 && normalizeRenewChoice("pro", "1", "14")?.days === 14 && normalizeRenewChoice("opening", "1", "3")?.days === 3 && normalizeRenewChoice("opening", "3", "7")?.qty === 1
    && normalizeRenewChoice("pro", "2", "7") === null && normalizeRenewChoice("pro", "1", "3") === null && normalizeRenewChoice("x", "1", "7") === null && normalizeRenewChoice(undefined, "1", "7") === null);
}


// ترجمة قوالب الإشعارات (الإنجليزية): كل قالب عربى مكتوب فى supabase/migrations يجب أن يُترجَم كاملًا (لا حروف عربية متبقية فى نص النتيجة)
{
  const { translateNotifText } = await load("notificationText");
  const id = (x) => x;
  const AR = /[\u0600-\u06FF]/;
  const T = "Villa A";
  const cases = [
    ["تم الإعجاب بإعلانك: " + T, "Your listing was liked: Villa A"],
    ["تم حفظ إعلانك في المفضلة: " + T, "Your listing was saved to favorites: Villa A"],
    ["نشر إعلانًا جديدًا: " + T, "Posted a new listing: Villa A"],
    ["نشر إعلانًا جديدًا", "Posted a new listing"],
    ["عقار جديد يطابق تنبيهك: " + T, "New property matching your alert: Villa A"],
    ["انخفض سعر عقار محفوظ لديك", "Price dropped on a property you saved"],
    ["أصبح لديك متابع جديد", "You have a new follower"],
    ["أرسل لك صورة", "Sent you a photo"],
    ["ردّ على تعليقك: hi", "Replied to your comment: hi"],
    ["علّق على إعلانك: hi", "Commented on your listing: hi"],
    ["أعجب صاحب الريل بتعليقك", "The reel owner liked your comment"],
    ["ردّ على تعليقك على طلب: hi", "Replied to your comment on a request: hi"],
    ["علّق على طلبك: hi", "Commented on your request: hi"],
    ["أعجب صاحب الطلب بتعليقك", "The request owner liked your comment"],
    ["قدّم عرضًا على إعلانك", "Made an offer on your listing"],
    ["قدّم عرضًا على إعلانك بسعر 1,800,000 ج.م", "Made an offer on your listing at EGP 1,800,000"],
    ["قبل المعلن عرضك، تواصل معه لإتمام الصفقة", "The advertiser accepted your offer — contact them to complete the deal"],
    ["اعتذر المعلن عن عرضك", "The advertiser declined your offer"],
    ["تمت الموافقة على إعلانك ونُشر للجميع: " + T, "Your listing was approved and is now live: Villa A"],
    ["تم رفض إعلانك: " + T, "Your listing was rejected: Villa A"],
    ["تم رفض إعلانك: " + T + " — السبب: bad", "Your listing was rejected: Villa A — Reason: bad"],
    ["تم حذف إعلانك: " + T + " لمخالفته سياسات المحتوى", "Your listing was removed: Villa A for violating the content policies"],
    ["تم حذف إعلانك: " + T + " — السبب: spam", "Your listing was removed: Villa A — Reason: spam"],
    ["تم حذف طلبك: " + T + " من قبل الإدارة", "Your request was removed by the administration: Villa A"],
    ["تم حذف طلبك: " + T + " — السبب: dup", "Your request was removed: Villa A — Reason: dup"],
    ["رد الإدارة على بلاغك عن «" + T + "»: done", "Admin response to your report about «Villa A»: done"],
    ["رد الإدارة على اقتراحك: thanks", "Admin response to your suggestion: thanks"],
    // باقات الإعلانات (بصيغتى التشكيل: يومًا / يوماً)
    ["تم تفعيل باقة إيليت على إعلانك «" + T + "» لمدة 7 يومًا حتى 2026-12-11.", "Elite package has been activated on your listing «Villa A» for 7 days until 2026-12-11."],
    ["تم تفعيل باقة برو على إعلانك «" + T + "» لمدة 30 يوماً حتى 11-12-2026.", "Pro package has been activated on your listing «Villa A» for 30 days until 11-12-2026."],
    ["تم تفعيل باقة سوبر على إعلانك «" + T + "» لمدة 7 يومًا حتى 2026-12-11.", "Super package has been activated on your listing «Villa A» for 7 days until 2026-12-11."],
    ["تم تفعيل الإعلان الافتتاحي على إعلانك «" + T + "» ليظهر في صدارة صفحة الريلز الرئيسية لمدة 24 ساعة حتى 2026-12-11 10:00.", "The opening ad has been activated on your listing «Villa A» to appear at the top of the main Reels page for 24 hours until 2026-12-11 10:00."],
    ["تم تفعيل الإعلان الافتتاحي على إعلانك «" + T + "» ليظهر في صدارة صفحة الريلز الرئيسية لمدة 3 أيام حتى 2026-12-11 10:00.", "The opening ad has been activated on your listing «Villa A» to appear at the top of the main Reels page for 3 days until 2026-12-11 10:00."],
    ["تم اعتماد باقتك وجُدول إعلانك «" + T + "» ليُفعَّل تلقائيًا فور حلول موعده وتوفر مكان شاغر فى حيّه.", null],
    ["تم اعتماد طلبك وجُدول إعلانك الافتتاحي «" + T + "» ليُفعَّل تلقائيًا فور حلول موعده وتوفر مكان شاغر (الحد الأقصى للإعلانات الافتتاحية النشطة معًا مكتمل أو لم يحن موعد البدء).", null],
    ["تعذر تفعيل ترقية إعلانك «" + T + "» لأنه لم يعد منشورًا/نشطًا. تم إلغاء ترقية هذا الإعلان، ويمكنك اختيار إعلان آخر من رصيد باقتك.", null],
    // ترويج قديم / مساحات
    ["تم تفعيل ترويج إعلانك «" + T + "» (إعلان افتتاحي) لمدة 3 يومًا.", "The promotion of your listing «Villa A» (opening ad) has been activated for 3 days."],
    ["تم تفعيل ترويج إعلانك «" + T + "» (إعلان مميز) لمدة 1 يومًا.", "The promotion of your listing «Villa A» (featured ad) has been activated for 1 day."],
    ["تم تفعيل إعلانك «" + T + "» في المساحة الإعلانية لمدة 7 يومًا.", "Your ad «Villa A» has been activated in the ad space for 7 days."],
    // باقة الريلز
    ["تم تفعيل باقة الريلز (+5 ريل) حتى 2026-12-30. أصبح حد ريلزك 25.", "The Reels package (+5 reels) has been activated until 2026-12-30. Your reels limit is now 25."],
    ["ينتهي اشتراك باقة الريلز (+5 ريل) بعد 7 أيام (2026-12-30). جدّد الآن لضمان استمرار ظهور ريلزك الإضافية.", null],
    ["ينتهي اشتراك باقة الريلز (+5 ريل) بعد 3 أيام (2026-12-30). جدّد الآن لضمان استمرار ظهور ريلزك الإضافية.", null],
    ["انتهى اليوم اشتراك باقة الريلز (+5 ريل). لديك فترة سماح حتى 2027-01-06 تستمر خلالها ريلزك الإضافية في الظهور — جدّد قبلها لتفادي إيقاف النشر.", null],
    ["تنتهي فترة سماح باقة الريلز (+5 ريل) بعد 7 أيام (2027-01-06). جدّد الآن حتى لا يُمنع نشر ريلز جديدة.", null],
    ["انتهت فترة سماح باقة الريلز (+5 ريل): عاد حد الريلز إلى 20، ولن تتمكن من نشر ريلز جديدة حتى تجدد الاشتراك أو تحذف ما يكفي من ريلزك. لم يُحذف أي ريل من ريلزك الحالية.", null],
    // الشركات
    ["تمت الموافقة على شركتك «Co» وأصبحت ظاهرة فى قسم «الخدمات». أمامك فترة مجانية حتى 2027-01-01 لإظهار رقم الهاتف وصور الأعمال.", null],
    ["تم رفض تسجيل شركتك «Co»: incomplete. يمكنك تعديل البيانات وإعادة الإرسال من «إدارة شركتي».", null],
    ["تم رفض تسجيل شركتك «Co». يمكنك تعديل البيانات وإعادة الإرسال من «إدارة شركتي».", null],
    ["تم إخفاء شركتك «Co» من قسم «الخدمات» بقرار الإدارة.", null],
    ["تم تفعيل اشتراك باقة إيليت لشركتك «Co» من 2026-12-01 حتى 2027-01-01.", "The Elite package subscription has been activated for your company «Co» from 2026-12-01 until 2027-01-01."],
    ["تم تفعيل اشتراك إظهار رقم الهاتف لشركتك «Co» من 2026-12-01 حتى 2027-01-01.", "The phone number display subscription has been activated for your company «Co» from 2026-12-01 until 2027-01-01."],
    ["تم تفعيل اشتراك معرض صور الأعمال لشركتك «Co» من 2026-12-01 حتى 2027-01-01.", null],
    ["تم تفعيل اشتراك إظهار الهاتف ومعرض الصور لشركتك «Co» من 2026-12-01 حتى 2027-01-01.", null],
    ["انتهت الفترة المجانية لشركتك «Co». تم إخفاء رقم الهاتف والصور عن الزوار — اشترك في إحدى باقات الشركات من صفحة «إدارة الحساب» ليعودا للظهور.", null],
    ["انتهى اشتراك باقة شركتك «Co». تم إخفاء رقم الهاتف والصور وعادت الشركة للترتيب العادي — جدّد الاشتراك من صفحة «إدارة الحساب».", null],
    ["تنتهي الفترة المجانية لشركتك «Co» بتاريخ 2027-01-01. اشترك في إحدى باقات الشركات من صفحة «إدارة الحساب» لاستمرار الظهور.", null],
    ["ينتهي اشتراك باقة شركتك «Co» بتاريخ 2027-01-01. جدّد الاشتراك من صفحة «إدارة الحساب».", null],
    ["انتهت الفترة المجانية لـإظهار رقم هاتف شركتك «Co». تم إخفاؤه عن الزوار — فعّل الاشتراك من «إدارة شركتي» ليعود للظهور.", "The free period for your company's phone number display «Co» has ended. It is now hidden from visitors — activate the subscription from «Manage my company» to show it again."],
    ["انتهى اشتراك معرض صور أعمال شركتك «Co». تم إخفاؤه عن الزوار — جدّد الاشتراك من «إدارة شركتي».", null],
    ["تنتهي الفترة المجانية لمعرض صور أعمال شركتك «Co» بتاريخ 2027-01-01. فعّل الاشتراك من «إدارة شركتي» لاستمرار الظهور.", null],
    ["ينتهي اشتراك إظهار رقم هاتف شركتك «Co» بتاريخ 2027-01-01. جدّد الاشتراك من «إدارة شركتي».", null],
  ];
  for (const [ar, expected] of cases) {
    const out = translateNotifText(ar, id, true);
    t("notif EN: " + ar.slice(0, 44), expected ? out === expected : !AR.test(out) && out !== ar);
  }
  // مثال الصورة المرفقة (عنوان الإعلان نفسه محتوى مستخدم فيفضل كما هو)
  t("notif EN: screenshot example", translateNotifText("تم تفعيل باقة إيليت على إعلانك «للبيع من المالك بحدائق الاهرام سعر مميز» لمدة 7 يوماً حتى 11-12-2026.", id, true) === "Elite package has been activated on your listing «للبيع من المالك بحدائق الاهرام سعر مميز» for 7 days until 11-12-2026.");
  t("notif EN: user chat text untouched", translateNotifText("السلام عليكم", id, true) === "السلام عليكم");
  t("notif AR: untouched in Arabic", translateNotifText("تم الإعجاب بإعلانك: x", id, false) === "تم الإعجاب بإعلانك: x");
  t("notif EN: titles go through t()", translateNotifText("تم الإعجاب بإعلانك: شقة", (x) => (x === "شقة" ? "Apartment" : x), true) === "Your listing was liked: Apartment");
}


// معاينة تنظيف Cloudinary (لوحة الأدمن): مصغّرات + مفاتيح + تنسيق
{
  const { cleanupThumbUrl, cleanupKey, formatBytesAr, formatDurationAr, formatDimensions, sumBytes } = await load("cleanupPreview");
  const img = "https://res.cloudinary.com/demo/image/upload/v123/folder/abc.jpg";
  const vid = "https://res.cloudinary.com/demo/video/upload/v123/folder/clip.mp4";
  t("cleanup thumb: image", cleanupThumbUrl(img, "image", 120) === "https://res.cloudinary.com/demo/image/upload/c_fill,w_120,h_120,q_auto,f_auto/v123/folder/abc.jpg");
  t("cleanup thumb: video => first-frame jpg", cleanupThumbUrl(vid, "video") === "https://res.cloudinary.com/demo/video/upload/so_0,c_fill,w_160,h_160,q_auto,f_jpg/v123/folder/clip.jpg");
  t("cleanup thumb: video without extension", cleanupThumbUrl("https://res.cloudinary.com/demo/video/upload/clip", "video")?.endsWith("/clip.jpg") === true);
  t("cleanup thumb: raw/null/foreign => null", cleanupThumbUrl(img, "raw") === null && cleanupThumbUrl(null, "image") === null && cleanupThumbUrl("https://example.com/a.jpg", "image") === null);
  t("cleanup key", cleanupKey({ resource_type: "video", public_id: "a/b" }) === "video/a/b");
  t("cleanup format", formatBytesAr(300 * 1024) === "300.0 KB" && formatBytesAr(null) === "—" && formatDurationAr(82) === "1:22" && formatDurationAr(0) === null && formatDimensions(1080, 1920) === "1080×1920" && formatDimensions(null, 5) === null && sumBytes([{ bytes: 10 }, { bytes: null }, { bytes: 5 }]) === 15);
}


// Bunny Stream: اشتقاق الروابط/التمييز عن Cloudinary + ترويسات TUS
{
  const { bunnyQualityUri, parseBunnyUrl, isBunnyUrl, bunnyHlsUrl, bunnyMp4Url, bunnyThumbnailUrl, bunnyPlaybackUri, bunnyNextMp4Step, bunnyVideoId, tusMetadata, base64Utf8, bunnyAuthHeaders } = await load("bunny");
  const id = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  const mp4 = `https://vz-abc123.b-cdn.net/${id}/play_720p.mp4`;
  t("bunny: detect + id", isBunnyUrl(mp4) && bunnyVideoId(mp4) === id && parseBunnyUrl(mp4).host === "vz-abc123.b-cdn.net");
  t("bunny: custom CDN domain works", isBunnyUrl(`https://video.shahir.site/${id}/playlist.m3u8`));
  t("bunny: cloudinary/other urls are not bunny", !isBunnyUrl("https://res.cloudinary.com/demo/video/upload/v1/a/b.mp4") && !isBunnyUrl("https://x.b-cdn.net/not-a-guid/play_720p.mp4") && !isBunnyUrl(null) && !isBunnyUrl("http://vz.b-cdn.net/" + id + "/play_720p.mp4"));
  t("bunny: derived urls", bunnyHlsUrl(mp4) === `https://vz-abc123.b-cdn.net/${id}/playlist.m3u8` && bunnyMp4Url(mp4, 480) === `https://vz-abc123.b-cdn.net/${id}/play_480p.mp4` && bunnyThumbnailUrl(mp4) === `https://vz-abc123.b-cdn.net/${id}/thumbnail.jpg` && bunnyHlsUrl("https://a.com/x.mp4") === null);
  t("bunny: playback uri per platform", bunnyPlaybackUri(mp4, "android") === bunnyHlsUrl(mp4) && bunnyPlaybackUri(mp4, "ios") === bunnyHlsUrl(mp4) && bunnyPlaybackUri(mp4, "web") === mp4 && bunnyPlaybackUri(bunnyHlsUrl(mp4), "web") === mp4 && bunnyPlaybackUri("https://a.com/x.mp4", "web") === null);
  t("bunny: mp4 step-down chain", bunnyNextMp4Step(720) === 480 && bunnyNextMp4Step(480) === 360 && bunnyNextMp4Step(360) === 240 && bunnyNextMp4Step(240) === null && bunnyNextMp4Step(1080) === null);
  t("bunny: quality uri", bunnyQualityUri(mp4, "android", "auto") === bunnyHlsUrl(mp4) && bunnyQualityUri(mp4, "web", "auto") === mp4 && bunnyQualityUri(mp4, "ios", 480) === bunnyMp4Url(mp4, 480) && bunnyQualityUri(bunnyHlsUrl(mp4), "web", 240) === bunnyMp4Url(mp4, 240) && bunnyQualityUri("https://a.com/x.mp4", "ios", 480) === null);
  t("tus: base64/metadata", base64Utf8("video.mp4") === "dmlkZW8ubXA0" && base64Utf8("a") === "YQ==" && base64Utf8("ab") === "YWI=" && base64Utf8("ريل") === Buffer.from("ريل", "utf8").toString("base64") && tusMetadata({ filetype: "video/mp4", title: "x" }) === "filetype dmlkZW8vbXA0,title eA==");
  t("tus: auth headers", JSON.stringify(bunnyAuthHeaders({ authorizationSignature: "sig", authorizationExpire: 1700000000, videoId: "v", libraryId: "9" })) === JSON.stringify({ AuthorizationSignature: "sig", AuthorizationExpire: "1700000000", VideoId: "v", LibraryId: "9" }));
}


// التحميل المسبق الموفّر: الريل التالى فورًا، +2 بعد الاستقرار، ولا تحميل للسابق أو لما بعد +2
{
  const { isNearActiveIndex, PRELOAD_AHEAD, PRELOAD_BEHIND, WARM_BYTES_BUNNY } = await load("reelPreload");
  t("preload: constants", PRELOAD_AHEAD === 2 && PRELOAD_BEHIND === 0 && WARM_BYTES_BUNNY <= 2_000_000);
  t("preload: active + next always", isNearActiveIndex(5, 5, 0) && isNearActiveIndex(6, 5, 0));
  t("preload: +2 only after dwell (settled)", !isNearActiveIndex(7, 5, 3) && isNearActiveIndex(7, 5, 5));
  t("preload: previous & beyond +2 never", !isNearActiveIndex(4, 5, 5) && !isNearActiveIndex(8, 5, 5) && !isNearActiveIndex(0, 5, 5));
  // حارس: كل شاشات الريلز تستعمل نفس نافذة التحميل المسبق (كان عارض نتائج البحث/المعلن يركّب 7 مشغّلات ±3)
  {
    const { readFileSync } = await import("node:fs");
    const viewer = readFileSync(new URL("../app/property/[id]/reel.tsx", import.meta.url), "utf8");
    t("preload: viewer uses isNearActiveIndex (not ±3)", viewer.includes("isNearActiveIndex(index, activeIndex, settledIndex)") && !/Math\.abs\(index - activeIndex\) <= 3/.test(viewer));
    t("preload: viewer warms next 2", viewer.includes("warmReelVideos(items, activeIndex + 1, 2)"));
    const sp = readFileSync(new URL("../components/sponsored/SponsoredVideo.tsx", import.meta.url), "utf8");
    t("preload: sponsored video limits neighbor buffer", sp.includes("applyReelBufferOptions"));
  }
  t("preload: first open (settled=active=0) => 0,1,2", isNearActiveIndex(0, 0, 0) && isNearActiveIndex(1, 0, 0) && isNearActiveIndex(2, 0, 0) && !isNearActiveIndex(3, 0, 0));
}


// السعر اختيارى: «السعر عند التواصل» بدل 0، وعنوان حتى 12 كلمة
{
  const { hasPrice, priceText, priceShareSuffix, MAX_TITLE_WORDS } = await load("types");
  const id = (x) => x;
  t("price: hasPrice", hasPrice(1) && hasPrice(2280000) && !hasPrice(0) && !hasPrice(null) && !hasPrice(undefined) && !hasPrice(NaN) && !hasPrice(-5));
  t("price: priceText with price", priceText(2280000, "sale", id) === "2,280,000 ج.م" && priceText(37000, "rent", id) === "37,000 ج.م / شهر");
  t("price: priceText on request (never 0/null/undefined)", ["sale", "rent", undefined].every((p) => priceText(0, p, id) === "السعر عند التواصل" && priceText(null, p, id) === "السعر عند التواصل" && priceText(undefined, p, id) === "السعر عند التواصل"));
  t("price: share suffix", priceShareSuffix(100) === " — 100 ج.م" && priceShareSuffix(0) === "" && priceShareSuffix(null) === "");
  t("title: max 12 words", MAX_TITLE_WORDS === 12);
}

// الإعلان الممول (migration 20261217000000): الأسعار، وجهة التحويل، ووتيرة الظهور فى البحث (6 ثم 4–6) والريلز (6 ثم 7–8)
{
  const m = await load("sponsoredAds");
  const P = m.DEFAULT_SPONSORED_PRICES;
  t("sponsored: video prices 300/750/1400", P["video:1"] === 300 && P["video:3"] === 750 && P["video:7"] === 1400);
  t("sponsored: image post prices 200/500/1000", P["image:1"] === 200 && P["image:3"] === 500 && P["image:7"] === 1000);
  t("sponsored: types video+image", m.SPONSORED_TYPES.join() === "video,image" && m.sponsoredPriceKey("video", 3) === "video:3");
  t("sponsored: url normalize", m.normalizeAdUrl("example.com") === "https://example.com" && m.normalizeAdUrl("https://a.co/x?y=1") === "https://a.co/x?y=1" && m.normalizeAdUrl("javascript:alert(1)") === null && m.normalizeAdUrl("http://a.com") === null && m.normalizeAdUrl("a b.com") === null && m.normalizeAdUrl("") === null);
  t("sponsored: cta choices", m.ctaChoices("whatsapp").join() === "contact" && m.ctaChoices("phone").join() === "contact" && m.ctaChoices("url").join() === "signup,install,visit,contact" && m.ctaChoices("property").join() === "details");
  t("sponsored: install label", m.CTA_LABELS.install === "تثبيت" && m.parseCtaLabel("install") === "install");
  t("sponsored: cta label parse", m.parseCtaLabel("signup") === "signup" && m.parseCtaLabel("x") === "contact");
  const items = (n) => Array.from({ length: n }, (_, i) => i);
  const adIdx = (slots) => slots.map((s, i) => (s.kind === "ad" ? i : -1)).filter((i) => i >= 0);
  const feed = (n, gaps, ads = ["A", "B"]) => m.insertSponsored(items(n), ads, gaps, 0, true);
  // البحث: أول إعلان بعد 6 كروت، ثم 4 ثم 6 (داخل 4–6)
  const search = feed(30, m.SEARCH_GAPS);
  const sIdx = adIdx(search);
  t("sponsored: search first ad after 6 cards", sIdx[0] === 6);
  t("sponsored: search gaps within 4..6", sIdx.slice(1).every((x, i) => { const g = x - sIdx[i] - 1; return g >= 4 && g <= 6; }) && sIdx.length >= 4);
  // الريلز: 6 ثم 7–8
  const reels = feed(40, m.REEL_GAPS);
  const rIdx = adIdx(reels);
  t("sponsored: reels first ad after 6", rIdx[0] === 6);
  t("sponsored: reels gaps within 7..8", rIdx.slice(1).every((x, i) => { const g = x - rIdx[i] - 1; return g >= 7 && g <= 8; }) && rIdx.length >= 4);
  t("sponsored: alternates between active ads", search.filter((s) => s.kind === "ad").map((s) => s.ad).join("") .startsWith("ABAB"));
  t("sponsored: rotation start", m.insertSponsored(items(10), ["A", "B"], [4, 6], 1, true).find((s) => s.kind === "ad").ad === "B");
  t("sponsored: no ads => untouched", m.insertSponsored(items(9), [], [4, 6], 0, true).every((s) => s.kind === "item") && m.insertSponsored(items(9), [], [4, 6], 0, true).length === 9);
  t("sponsored: short list shows one ad at end only when complete", adIdx(m.insertSponsored(items(3), ["A"], [4, 6], 0, true)).join() === "3" && adIdx(m.insertSponsored(items(3), ["A"], [4, 6], 0, false)).length === 0);
  t("sponsored: exactly 6 items => ad after 6", adIdx(m.insertSponsored(items(6), ["A"], [4, 6], 0, true)).join() === "6");
  t("sponsored: all items kept in order", search.filter((s) => s.kind === "item").map((s) => s.item).join() === items(30).join());
  // صفوف الشبكة (عمودان): الإعلان بعرض كامل ولا صفوف ناقصة قبله
  const rows = m.toRows(search, 2);
  t("sponsored: grid rows full before ads", rows.every((r, i) => r.kind === "ad" || r.items.length === 2) && rows.filter((r) => r.kind === "ad").length === sIdx.length);
  t("sponsored: grid first ad after 3 rows (6 cards)", rows.findIndex((r) => r.kind === "ad") === 3);
  t("sponsored: list rows one per card", m.toRows(search, 1).filter((r) => r.kind === "cards").length === 30);
}

// صور «ريلز الصور» على Bunny (migration 20261218000000): تمييز الرابط، التصغير عبر Optimizer، فحص نوع الملف
{
  const m = await load("bunnyImage");
  const U = "0a1b2c3d-1111-4222-8333-444455556666", I = "9f8e7d6c-5555-4444-8333-222211110000";
  const url = `https://shahir-img.b-cdn.net/ri/${U}/${I}.jpg`;
  t("bunnyImage: recognizes image url", m.isBunnyImageUrl(url) && m.bunnyImageId(url) === I && m.parseBunnyImageUrl(url).ownerId === U);
  t("bunnyImage: custom domain + query ok", m.isBunnyImageUrl(`https://img.shahir.site/ri/${U}/${I}.webp?width=800`));
  t("bunnyImage: rejects others", !m.isBunnyImageUrl("https://res.cloudinary.com/x/image/upload/v1/a.jpg") && !m.isBunnyImageUrl(`http://x.b-cdn.net/ri/${U}/${I}.jpg`) && !m.isBunnyImageUrl(`https://x.b-cdn.net/ri/${U}/${I}.gif`) && !m.isBunnyImageUrl(`https://x.b-cdn.net/${I}/playlist.m3u8`) && !m.isBunnyImageUrl(null));
  t("bunnyImage: default transform => width+quality", m.bunnyImageVariant(url, "w_800,q_auto,f_auto") === `${url}?width=800&quality=80`);
  t("bunnyImage: thumbnail fill => aspect ratio", m.bunnyImageVariant(url, "w_400,h_400,c_fill,q_auto,f_auto") === `${url}?width=400&height=400&aspect_ratio=400:400&quality=80`);
  t("bunnyImage: numeric quality + no double query", m.bunnyImageVariant(`${url}?width=1`, "w_640,q_70") === `${url}?width=640&quality=70`);
  t("bunnyImage: non-bunny url untouched", m.bunnyImageVariant("https://a.com/x.jpg", "w_800") === "https://a.com/x.jpg");
  t("bunnyImage: sniff", m.sniffImageMime([0xff, 0xd8, 0xff, 0xe0]) === "image/jpeg" && m.sniffImageMime([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]) === "image/png"
    && m.sniffImageMime([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]) === "image/webp" && m.sniffImageMime([0, 1, 2, 3]) === null && m.sniffImageMime([]) === null);
  const { readFileSync } = await import("node:fs");
  const card = readFileSync(new URL("../components/reel/ReelCard.tsx", import.meta.url), "utf8");
  t("slideshow: manual swipe + crossfade wired", card.includes("SlideshowSwipeLayer") && card.includes("SlideCrossfade"));
}

// كل الرفوعات الجديدة على Bunny (migration 20261219000000): قص الصور عند العرض + حارس يمنع عودة رفع الصور إلى Cloudinary
{
  const m = await load("bunnyImage");
  const U = "0a1b2c3d-1111-4222-8333-444455556666", I = "9f8e7d6c-5555-4444-8333-222211110000";
  const url = `https://img.b-cdn.net/ri/${U}/${I}.jpg`;
  const cu = m.bunnyCropUrl(url, { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }, 2000, 1000, false);
  t("crop: url keeps recognizable shape", m.isBunnyImageUrl(cu) && cu === `${url}?cr=0.1,0.2,0.5,0.25,2000,1000`);
  const c = m.parseBunnyCrop(cu);
  t("crop: parse round trip", c && c.x === 0.1 && c.y === 0.2 && c.w === 0.5 && c.h === 0.25 && c.sw === 2000 && c.sh === 1000 && c.pad === false);
  t("crop: pad flag", m.parseBunnyCrop(m.bunnyCropUrl(url, { x: 0, y: 0, w: 1, h: 1 }, 800, 600, true)).pad === true);
  t("crop: none/invalid => null", m.parseBunnyCrop(url) === null && m.parseBunnyCrop(`${url}?cr=1,2`) === null && m.parseBunnyCrop("https://a.com/x.jpg?cr=0,0,1,1,10,10") === null);
  t("crop: variant drops crop params (plain consumers)", m.bunnyImageVariant(cu, "w_800,q_auto") === `${url}?width=800&quality=80`);
  // تخطيط القص: إطار 300×100 (3:1) على صورة 2000×1000 والمستطيل (0.1,0.2,0.5,0.25) = 1000×250 (4:1) ← cover يملأ الإطار
  const lay = m.cropLayout(c, 300, 100);
  const sx = 300 / 1000, sy = 100 / 250, sc = Math.max(sx, sy);
  t("crop: cover layout scale", Math.abs(lay.width - 2000 * sc) < 1e-6 && Math.abs(lay.height - 1000 * sc) < 1e-6);
  t("crop: region centered in frame", Math.abs(lay.left + (0.1 + 0.25) * lay.width - 150) < 1e-6 && Math.abs(lay.top + (0.2 + 0.125) * lay.height - 50) < 1e-6);
  const padLay = m.cropLayout({ ...c, pad: true }, 300, 100);
  t("crop: pad layout fits whole region (contain)", padLay.width * c.w <= 300 + 1e-6 && padLay.height * c.h <= 100 + 1e-6);
  // حارس: لا uploadToCloudinary للصور خارج lib/cloudinary وlib/mediaUpload (الصور = Bunny حصريًا). الصوت/الفيديو الاحتياطى مسموح.
  const { readdirSync, statSync } = await import("node:fs");
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : []; });
  const bad = [];
  for (const dir of ["app", "components", "lib"]) for (const f of walk(join(root, dir))) {
    if (f.endsWith("lib/cloudinary.ts") || f.endsWith("lib/mediaUpload.ts")) continue;
    const src = readFileSync(f, "utf8");
    if (/uploadToCloudinary\([^)]*"image"/.test(src)) bad.push(f);
  }
  t("bunny-only: no direct Cloudinary image uploads outside mediaUpload", bad.length === 0, bad.join(", "));
}

// تصميم v58 لصفحة القائمة: شبكة الخدمات بعمودين (التطوير+التشطيبات | التسويق+اللوازم+الونش) و«احمي استثمارك» يبقى صفًا مستقلًا
{
  const order = ["development", "finishing", "marketing", "supplies", "moving"];
  const items = [mi("الخدمات", "full", "route", "/services"), ...order.map((k, i) => svc(k, i === 0 ? "tall" : "half")), mi("احمي استثمارك", "full", "route", LEGAL_OFFICES_ROUTE)];
  const rows = groupServiceGrid(buildRows(items));
  const grid = rows.filter((r) => r.type === "servicesGrid");
  t("grid: exactly one services grid row", grid.length === 1);
  t("grid: start column = development, finishing", grid[0].start.map(serviceCardKey).join() === "development,finishing");
  t("grid: end column = marketing, supplies, moving", grid[0].end.map(serviceCardKey).join() === "marketing,supplies,moving");
  t("grid: heading first, legal card stays its own full row after the grid", rows[0].type === "services" && rows.indexOf(grid[0]) === 1 && rows[rows.length - 1].type === "full" && isLegalOfficesCard(rows[rows.length - 1].item));
  t("grid: add-company anchor sits after legal card", addCompanyAnchorIndex(rows) === rows.length - 1 || rows[addCompanyAnchorIndex(rows)].type === "full");
  const shuffled = groupServiceGrid(buildRows([items[0], ...["moving", "finishing", "supplies", "development", "marketing"].map((k) => svc(k, "half")), items[6]])).find((r) => r.type === "servicesGrid");
  t("grid: column placement follows activity key, not DB order", shuffled.start.map(serviceCardKey).join() === "development,finishing" && shuffled.end.map(serviceCardKey).join() === "moving,supplies,marketing");
  const hidden = groupServiceGrid(buildRows([items[0], svc("marketing", "half"), svc("moving", "half")])).find((r) => r.type === "servicesGrid");
  t("grid: works when some activities are hidden", hidden.start.length === 0 && hidden.end.length === 2);
  t("grid: no card rows => rows unchanged", groupServiceGrid(buildRows([mi("A", "half"), mi("B", "half")])).every((r) => r.type !== "servicesGrid"));
}

// الحد الأقصى لمدة أى فيديو/ريل = 3 دقائق (migration 20261221000000)
{
  const m = await load("mediaLimits");
  t("video limit: 180 seconds", m.MAX_VIDEO_SEC === 180 && m.MAX_VIDEO_MS === 180000);
  t("video limit: boundary", !m.videoTooLong(180000) && m.videoTooLong(180001) && m.videoTooLong(300000));
  t("video limit: unknown duration is not judged client-side", !m.videoTooLong(undefined) && !m.videoTooLong(null) && !m.videoTooLong(0));
  const { readFileSync } = await import("node:fs");
  const listing = readFileSync(new URL("../app/publish/create-listing.tsx", import.meta.url), "utf8");
  t("video limit: listing no longer uses the old 5-minute constant", !listing.includes("5 * 60") && listing.includes("videoTooLong(asset.duration)"));
  const sp = readFileSync(new URL("../app/sponsored-ad.tsx", import.meta.url), "utf8");
  t("video limit: sponsored uses the shared limit (no 60s)", !sp.includes("60_000") && sp.includes("videoTooLong(asset.duration)"));
  const fn = readFileSync(new URL("../supabase/functions/bunny-create-video/index.ts", import.meta.url), "utf8");
  t("video limit: edge function verifies length + rejects declared overlength", fn.includes('mode === "verify"') && fn.includes("too_long") && fn.includes("BUNNY_MAX_VIDEO_SEC"));
}

{
  const src = await load("sponsorMatch");
  const f = { purpose: "all", type: "all", priceMin: 0, priceMax: Infinity, areaMin: 0, areaMax: Infinity, minRooms: 0 };
  const p = { purpose: "rent", type: "شقة", price: 100, area: 90, rooms: 2 };
  t("featured-first respects the other search filters", src.matchesSearchFilters(p, f) && !src.matchesSearchFilters(p, { ...f, purpose: "sale" }) && !src.matchesSearchFilters(p, { ...f, priceMax: 50 }) && !src.matchesSearchFilters(p, { ...f, minRooms: 3 }));
}
rmSync(tmp, { recursive: true, force: true });
console.log(`اختبارات الوحدة: ${pass} نجح، ${failed.length} فشل`);
if (failed.length) { for (const n of failed) console.error("  ✗ " + n); process.exit(1); }
console.log("✓ كلها نجحت");
