// ↔ ترجمة نصوص الإشعارات الجاية من قاعدة البيانات (triggers بتكتبها عربى جاهز) +
// الوقت النسبى ("قبل 5 د" ...) لما التطبيق يكون بالإنجليزية. العناوين اللى بعد ":"
// بتعدّى على t() (القاموس للعناوين المعروفة، وأى عنوان كتبه المستخدم بيفضل زي ما هو).
// ↔ مترجم قوالب الإشعارات (فرونت إند، بدون أى تغيير فى قاعدة البيانات): الإشعارات بتتخزّن فى جدول notifications كنص عربى جاهز
//   (triggers/RPCs فى supabase/migrations)، فلما اللغة en بنطابق النص مع قوالبها (القديمة والجديدة سواء — القالب العربى هو نفسه) ونعرضه بإنجليزى سليم.
//   • كل قالب = نمط عربى فيه متغيّرات {name}، والمطابقة متسامحة مع التشكيل (يومًا/يوماً) وأشكال الألف والياء/الألف المقصورة (فى/في).
//   • المتغيّرات اللى هى محتوى مستخدم (عنوان الإعلان، نص تعليق، سبب من الأدمن) بتفضل زى ما هى (العناوين المعروفة بتعدّى على t()).
//   • أى نص مش من القوالب (غالبًا رسالة شات كتبها مستخدم) بيفضل زى ما هو.
//   لما تضيف إشعارًا جديدًا فى SQL: ضيف قالبه هنا (+ اختبار فى scripts/test-units.mjs).
type Tr = (s: string) => string;
type G = Record<string, string>;
type H = { t: Tr; title: (s: string) => string; days: (s: string) => string; tier: (s: string) => string; what: (s: string) => string; label: (s: string) => string; kind: (s: string) => string; dur: (s: string) => string };
type Tpl = { re: RegExp; names: string[]; build: (g: G, h: H) => string };

const DIAC = "[\\u064B-\\u0652\\u0670]*";
function compile(pattern: string): { re: RegExp; names: string[] } {
  const names: string[] = [];
  let src = "";
  for (const part of pattern.split(/(\{\w+\})/)) {
    const m = part.match(/^\{(\w+)\}$/);
    if (m) { names.push(m[1]); src += "([\\s\\S]+?)"; continue; }
    for (const ch of part) {
      if (ch === " ") src += "\\s+";
      else if (ch === "\u0640") src += "\u0640?"; // التطويل اختيارى (لـإظهار / لإظهار)
      else if (ch === "ي" || ch === "ى") src += "[يى]" + DIAC;
      else if ("اأإآ".includes(ch)) src += "[اأإآ]" + DIAC;
      else if (ch === "ة" || ch === "ه") src += "[ةه]" + DIAC;
      else if (/[\u0621-\u064A]/.test(ch)) src += ch + DIAC;
      else src += ch.replace(/[.*+?^${}()[\]\\|]/g, "\\$&");
    }
  }
  return { re: new RegExp("^\\s*" + src + "\\s*$"), names };
}
const TPL: Tpl[] = [];
function T(pattern: string, build: (g: G, h: H) => string) { TPL.push({ ...compile(pattern), build }); }

// ── إعجاب / حفظ / متابعة / تنبيهات البحث / انخفاض السعر / ردود وتعليقات ──
T("تم الإعجاب بإعلانك: {t}", (g, h) => `Your listing was liked: ${h.title(g.t)}`);
T("تم حفظ إعلانك في المفضلة: {t}", (g, h) => `Your listing was saved to favorites: ${h.title(g.t)}`);
T("نشر إعلانا جديدا: {t}", (g, h) => `Posted a new listing: ${h.title(g.t)}`);
T("عقار جديد يطابق تنبيهك: {t}", (g, h) => `New property matching your alert: ${h.title(g.t)}`);
T("انخفض سعر عقار محفوظ لديك: {t}", (g, h) => `Price dropped on a property you saved: ${h.title(g.t)}`);
T("رسالة جديدة من {t}", (g, h) => `New message from ${h.t(g.t)}`);
T("رسالة جديدة: {t}", (g) => `New message: ${g.t}`);
T("رد على تعليقك على طلب: {b}", (g) => `Replied to your comment on a request: ${g.b}`);
T("رد على تعليقك: {b}", (g) => `Replied to your comment: ${g.b}`);
T("علق على إعلانك: {b}", (g) => `Commented on your listing: ${g.b}`);
T("علق على طلبك: {b}", (g) => `Commented on your request: ${g.b}`);
// ── العروض ──
T("قدم عرضا على إعلانك بسعر {p} ج.م", (g) => `Made an offer on your listing at EGP ${g.p}`);
// ── قرارات الأدمن على الإعلان/الطلب/البلاغ/الاقتراح ──
T("تمت الموافقة على إعلانك ونشر للجميع: {t}", (g, h) => `Your listing was approved and is now live: ${h.title(g.t)}`);
T("تم رفض إعلانك: {t} — السبب: {r}", (g, h) => `Your listing was rejected: ${h.title(g.t)} — Reason: ${h.t(g.r)}`);
T("تم رفض إعلانك: {t}", (g, h) => `Your listing was rejected: ${h.title(g.t)}`);
T("تم حذف إعلانك: {t} — السبب: {r}", (g, h) => `Your listing was removed: ${h.title(g.t)} — Reason: ${h.t(g.r)}`);
T("تم حذف إعلانك: {t} لمخالفته سياسات المحتوى", (g, h) => `Your listing was removed: ${h.title(g.t)} for violating the content policies`);
T("تم حذف إعلانك: {t}", (g, h) => `Your listing was removed: ${h.title(g.t)}`);
T("تم حذف طلبك: {t} — السبب: {r}", (g, h) => `Your request was removed: ${h.title(g.t)} — Reason: ${h.t(g.r)}`);
T("تم حذف طلبك: {t} من قبل الإدارة", (g, h) => `Your request was removed by the administration: ${h.title(g.t)}`);
T("تم حذف طلبك: {t}", (g, h) => `Your request was removed: ${h.title(g.t)}`);
T("رد الإدارة على بلاغك عن «{t}»: {x}", (g, h) => `Admin response to your report about «${h.title(g.t)}»: ${g.x}`);
T("رد الإدارة على اقتراحك: {x}", (g) => `Admin response to your suggestion: ${g.x}`);
// ── باقات الإعلانات (get_my_ad_packages / ad_package_notify) ──
T("تم تفعيل الإعلان الافتتاحي على إعلانك «{t}» ليظهر في صدارة صفحة الريلز الرئيسية لمدة {d} حتى {e}.", (g, h) => `The opening ad has been activated on your listing «${h.title(g.t)}» to appear at the top of the main Reels page for ${h.dur(g.d)} until ${g.e}.`);
T("تم تفعيل باقة {k} على إعلانك «{t}» لمدة {n} يوما حتى {e}.", (g, h) => `${h.tier(g.k)} package has been activated on your listing «${h.title(g.t)}» for ${h.days(g.n)} until ${g.e}.`);
T("تم اعتماد طلبك وجدول إعلانك الافتتاحي «{t}» ليفعل تلقائيا فور حلول موعده وتوفر مكان شاغر (الحد الأقصى للإعلانات الافتتاحية النشطة معا مكتمل أو لم يحن موعد البدء).", (g, h) => `Your order has been approved and your opening ad «${h.title(g.t)}» is scheduled — it will activate automatically as soon as its start time arrives and a slot is free (the maximum number of simultaneously active opening ads is full, or the start date hasn't arrived yet).`);
T("تم اعتماد باقتك وجدول إعلانك «{t}» ليفعل تلقائيا فور حلول موعده وتوفر مكان شاغر في حيه.", (g, h) => `Your package has been approved and your listing «${h.title(g.t)}» is scheduled — it will activate automatically as soon as its start time arrives and a slot is free in its district.`);
T("تعذر تفعيل ترقية إعلانك «{t}» لأنه لم يعد منشورا/نشطا. تم إلغاء ترقية هذا الإعلان، ويمكنك اختيار إعلان آخر من رصيد باقتك.", (g, h) => `Couldn't activate the promotion of your listing «${h.title(g.t)}» because it is no longer published/active. This listing's promotion was cancelled, and you can choose another listing from your package balance.`);
// ── ترويج الإعلان القديم / المساحات الإعلانية ──
T("تم تفعيل ترويج إعلانك «{t}» ({k}) لمدة {n} يوما.", (g, h) => `The promotion of your listing «${h.title(g.t)}» (${h.kind(g.k)}) has been activated for ${h.days(g.n)}.`);
T("تم تفعيل إعلانك «{t}» في المساحة الإعلانية لمدة {n} يوما.", (g, h) => `Your ad «${h.title(g.t)}» has been activated in the ad space for ${h.days(g.n)}.`);
// ── الإعلان الممول (admin_update_sponsored_ad / migration 20261217000000) ──
T("تم قبول وتفعيل إعلانك الممول لمدة {d}.", (g) => `Your sponsored ad has been approved and activated for ${g.d === "24 ساعة" ? "24 hours" : g.d.replace(" أيام", " days")}.`);
T("تعذر قبول إعلانك الممول.", () => "Your sponsored ad couldn't be approved.");
T("تعذر قبول إعلانك الممول: {r}", (g) => `Your sponsored ad couldn't be approved: ${g.r}`);
T("تم إيقاف إعلانك الممول.", () => "Your sponsored ad has been stopped.");
T("تم إيقاف إعلانك الممول: {r}", (g) => `Your sponsored ad has been stopped: ${g.r}`);

// ── باقة الريلز ──
T("تم تفعيل باقة الريلز (+{x} ريل) حتى {e}. أصبح حد ريلزك {m}.", (g) => `The Reels package (+${g.x} reels) has been activated until ${g.e}. Your reels limit is now ${g.m}.`);
T("ينتهي اشتراك باقة الريلز (+{x} ريل) بعد {n} أيام ({e}). جدد الآن لضمان استمرار ظهور ريلزك الإضافية.", (g) => `Your Reels package (+${g.x} reels) subscription ends in ${g.n} days (${g.e}). Renew now to keep your extra reels visible.`);
T("انتهى اليوم اشتراك باقة الريلز (+{x} ريل). لديك فترة سماح حتى {e} تستمر خلالها ريلزك الإضافية في الظهور — جدد قبلها لتفادي إيقاف النشر.", (g) => `Your Reels package (+${g.x} reels) subscription ended today. You have a grace period until ${g.e} during which your extra reels stay visible — renew before then to avoid being blocked from publishing.`);
T("تنتهي فترة سماح باقة الريلز (+{x} ريل) بعد {n} أيام ({e}). جدد الآن حتى لا يمنع نشر ريلز جديدة.", (g) => `The grace period of your Reels package (+${g.x} reels) ends in ${g.n} days (${g.e}). Renew now so you aren't blocked from publishing new reels.`);
T("انتهت فترة سماح باقة الريلز (+{x} ريل): عاد حد الريلز إلى {m}، ولن تتمكن من نشر ريلز جديدة حتى تجدد الاشتراك أو تحذف ما يكفي من ريلزك. لم يحذف أي ريل من ريلزك الحالية.", (g) => `The grace period of your Reels package (+${g.x} reels) has ended: your reels limit is back to ${g.m}, and you won't be able to publish new reels until you renew or delete enough of your reels. None of your current reels was deleted.`);
// ── الشركات والمكاتب ──
T("تمت الموافقة على شركتك «{n}» وأصبحت ظاهرة في قسم «الخدمات». أمامك فترة مجانية حتى {e} لإظهار رقم الهاتف وصور الأعمال.", (g) => `Your company «${g.n}» has been approved and is now visible in the «Services» section. You have a free period until ${g.e} to show the phone number and work photos.`);
T("تم رفض تسجيل شركتك «{n}»: {r}. يمكنك تعديل البيانات وإعادة الإرسال من «إدارة شركتي».", (g, h) => `Your company «${g.n}» registration was rejected: ${h.t(g.r)}. You can edit the details and resubmit from «Manage my company».`);
T("تم رفض تسجيل شركتك «{n}». يمكنك تعديل البيانات وإعادة الإرسال من «إدارة شركتي».", (g) => `Your company «${g.n}» registration was rejected. You can edit the details and resubmit from «Manage my company».`);
T("تم إخفاء شركتك «{n}» من قسم «الخدمات» بقرار الإدارة.", (g) => `Your company «${g.n}» has been hidden from the «Services» section by the administration.`);
T("تم تفعيل اشتراك {w} لشركتك «{n}» من {s} حتى {e}.", (g, h) => `The ${h.what(g.w)} subscription has been activated for your company «${g.n}» from ${g.s} until ${g.e}.`);
T("انتهت الفترة المجانية لشركتك «{n}». تم إخفاء رقم الهاتف والصور عن الزوار — اشترك في إحدى باقات الشركات من صفحة «إدارة الحساب» ليعودا للظهور.", (g) => `The free period of your company «${g.n}» has ended. The phone number and photos are now hidden from visitors — subscribe to one of the company packages from the «My Account» page to show them again.`);
T("انتهى اشتراك باقة شركتك «{n}». تم إخفاء رقم الهاتف والصور وعادت الشركة للترتيب العادي — جدد الاشتراك من صفحة «إدارة الحساب».", (g) => `The package subscription of your company «${g.n}» has ended. The phone number and photos are hidden and the company is back to the normal ranking — renew from the «My Account» page.`);
T("تنتهي الفترة المجانية لشركتك «{n}» بتاريخ {e}. اشترك في إحدى باقات الشركات من صفحة «إدارة الحساب» لاستمرار الظهور.", (g) => `The free period of your company «${g.n}» ends on ${g.e}. Subscribe to one of the company packages from the «My Account» page to stay visible.`);
T("ينتهي اشتراك باقة شركتك «{n}» بتاريخ {e}. جدد الاشتراك من صفحة «إدارة الحساب».", (g) => `The package subscription of your company «${g.n}» ends on ${g.e}. Renew from the «My Account» page.`);
T("انتهت الفترة المجانية لـ{l} «{n}». تم إخفاؤه عن الزوار — فعل الاشتراك من «إدارة شركتي» ليعود للظهور.", (g, h) => `The free period for ${h.label(g.l)} «${g.n}» has ended. It is now hidden from visitors — activate the subscription from «Manage my company» to show it again.`);
T("انتهى اشتراك {l} «{n}». تم إخفاؤه عن الزوار — جدد الاشتراك من «إدارة شركتي».", (g, h) => `The subscription for ${h.label(g.l)} «${g.n}» has ended. It is now hidden from visitors — renew the subscription from «Manage my company».`);
T("تنتهي الفترة المجانية لـ{l} «{n}» بتاريخ {e}. فعل الاشتراك من «إدارة شركتي» لاستمرار الظهور.", (g, h) => `The free period for ${h.label(g.l)} «${g.n}» ends on ${g.e}. Activate the subscription from «Manage my company» to stay visible.`);
T("ينتهي اشتراك {l} «{n}» بتاريخ {e}. جدد الاشتراك من «إدارة شركتي».", (g, h) => `The subscription for ${h.label(g.l)} «${g.n}» ends on ${g.e}. Renew the subscription from «Manage my company».`);

const EXACT: [string, string][] = [
  ["أصبح لديك متابع جديد", "You have a new follower"],
  ["رسالة جديدة", "New message"],
  ["أرسل لك صورة", "Sent you a photo"],
  ["نشر إعلانا جديدا", "Posted a new listing"],
  ["عقار جديد يطابق تنبيهك", "New property matching your alert"],
  ["انخفض سعر عقار محفوظ لديك", "Price dropped on a property you saved"],
  ["تم الإعجاب بإعلانك", "Your listing was liked"],
  ["تم حفظ إعلانك في المفضلة", "Your listing was saved to favorites"],
  ["أعجب صاحب الريل بتعليقك", "The reel owner liked your comment"],
  ["أعجب صاحب الطلب بتعليقك", "The request owner liked your comment"],
  ["قدم عرضا على إعلانك", "Made an offer on your listing"],
  ["قبل المعلن عرضك، تواصل معه لإتمام الصفقة", "The advertiser accepted your offer — contact them to complete the deal"],
  ["اعتذر المعلن عن عرضك", "The advertiser declined your offer"],
];
const EXACT_RE = EXACT.map(([ar, en]) => ({ ...compile(ar), en }));

const TIERS: Record<string, string> = { "برو": "Pro", "سوبر": "Super", "إيليت": "Elite", "ايليت": "Elite", "الإعلان المميز": "Featured Ad", "الإعلان الافتتاحي": "Opening Ad" };
const WHAT: [string, string][] = [
  ["باقة برو", "Pro package"], ["باقة سوبر", "Super package"], ["باقة إيليت", "Elite package"],
  ["إظهار رقم الهاتف", "phone number display"], ["معرض صور الأعمال", "work photos gallery"], ["إظهار الهاتف ومعرض الصور", "phone display & photo gallery"],
];
const LABELS: [string, string][] = [["إظهار رقم هاتف شركتك", "your company's phone number display"], ["معرض صور أعمال شركتك", "your company's work photos gallery"]];

const strip = (s: string) => s.replace(/[\u064B-\u0652\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").trim();
const lookup = (table: [string, string][], v: string, fallback: (v: string) => string) => {
  const k = strip(v);
  for (const [ar, en] of table) if (strip(ar) === k) return en;
  return fallback(v);
};
const DAY_WORD = (n: number) => (n === 1 ? "day" : "days");

export function translateNotifText(text: string, t: (s: string) => string, isEn: boolean): string {
  if (!isEn || !text) return text;
  let s = text.trim();
  const h: H = {
    t,
    title: (x) => t(x.trim()),
    days: (x) => { const n = Number(latinDigits(x.trim())); return Number.isFinite(n) ? `${n} ${DAY_WORD(n)}` : x; },
    tier: (x) => TIERS[strip(x)] ?? TIERS[x.trim()] ?? x,
    what: (x) => lookup(WHAT, x, (v) => v),
    label: (x) => lookup(LABELS, x, (v) => v),
    kind: (x) => (/افتتاح/.test(strip(x)) ? "opening ad" : "featured ad"),
    dur: (x) => { const k = strip(x); if (/24/.test(k)) return "24 hours"; const m = latinDigits(k).match(/(\d+)/); return m ? `${m[1]} ${DAY_WORD(Number(m[1]))}` : x; },
  };
  for (const tp of TPL) {
    const m = s.match(tp.re);
    if (!m) continue;
    const g: G = {};
    tp.names.forEach((n, i) => { g[n] = m[i + 1]; });
    return tp.build(g, h);
  }
  // ↔ قوالب بدون عنوان (المتغيّر فاضى): «تم الإعجاب بإعلانك:» ← نشيل النقطتين ونطابق.
  const noColon = s.replace(/[:：]\s*$/, "");
  for (const e of EXACT_RE) if (e.re.test(noColon)) return e.en;
  // نص مش من القوالب المعروفة (غالبًا رسالة شات كتبها مستخدم): يفضل زي ما هو بدل ترجمة بالكلمة تبوّظه.
  return text;
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
function latinDigits(s: string) {
  return s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d))).replace(/[\u200e\u200f]/g, "");
}

export function translateRelativeTime(time: string, isEn: boolean): string {
  if (!isEn || !time) return time;
  if (time === "الآن") return "Just now";
  if (time === "أمس") return "Yesterday";
  let m = time.match(/^قبل (\d+) د$/); if (m) return `${m[1]} min ago`;
  m = time.match(/^قبل (\d+) س$/); if (m) return `${m[1]} h ago`;
  m = time.match(/^قبل (\d+) يوم$/); if (m) return `${m[1]} ${Number(m[1]) === 1 ? "day" : "days"} ago`;
  return latinDigits(time); // تاريخ بصيغة ar-EG → أرقام لاتينية
}
