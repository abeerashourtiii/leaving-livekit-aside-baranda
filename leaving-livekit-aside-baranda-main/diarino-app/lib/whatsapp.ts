// ↔ page-menu / openExternalService() in app-viewer.html — same support
// number and message-building logic, now shared between the menu screen
// and components/menu/AdBannerCarousel.tsx instead of being local to one file.
export const SUPPORT_PHONE = "201117107131";

export function waLink(message: string) {
  return `https://wa.me/${SUPPORT_PHONE}?text=${encodeURIComponent(message)}`;
}

// ↔ رقم واتساب المعلن فى المساحة الإعلانية (اختيارى): المعلن يكتب رقمه فقط (010xxxxxxxx أو بكود الدولة) والتطبيق ينظّفه
//   ويضيف كود مصر (+20) للأرقام المصرية المحلية (01xxxxxxxxx) ثم يولّد رابط https://wa.me/<الرقم>?text=<رسالة ترحيبية> تلقائيًا.
//   النتيجة تُخزَّن أرقامًا فقط بصيغة دولية (8 إلى 15 رقمًا) — وهى نفس قيد قاعدة البيانات.
export type WhatsappPhoneResult = { ok: true; digits: string } | { ok: false };

export function normalizeWhatsappPhone(raw: string | null | undefined): WhatsappPhoneResult {
  const input = (raw ?? "").trim();
  if (!input) return { ok: true, digits: "" };
  // أرقام عربية/فارسية → لاتينية، ثم نحذف كل ما ليس رقمًا (مسافات، شرطات، أقواس، +).
  const latin = input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  let d = latin.replace(/\D/g, "");
  if (!d) return { ok: false };
  if (d.startsWith("00")) d = d.slice(2); // 0020… → 20…
  else if (/^01[0-9]{9}$/.test(d)) d = `20${d.slice(1)}`; // رقم مصرى محلى 01xxxxxxxxx → 201xxxxxxxxx
  else if (/^1[0-9]{9}$/.test(d)) d = `20${d}`; // 1xxxxxxxxx (بدون الصفر) → 201xxxxxxxxx
  else if (d.startsWith("0")) return { ok: false }; // رقم محلى غير مصرى بلا كود دولة: لا نخمّن
  if (d.startsWith("20") && d.length !== 12) return { ok: false }; // مصر: 20 + 10 أرقام
  if (d.length < 8 || d.length > 15) return { ok: false };
  return { ok: true, digits: d };
}

// رابط واتساب المعلن مع رسالة ترحيبية تذكر أن العميل قادم من الإعلان فى تطبيق شهير.
export function adWhatsappLink(phoneDigits: string, adTitle?: string | null): string {
  const title = (adTitle ?? "").trim();
  const msg = title
    ? `مرحبًا، أنا قادم من إعلانك «${title}» في تطبيق شهير وأود الاستفسار.`
    : "مرحبًا، أنا قادم من إعلانك في تطبيق شهير وأود الاستفسار.";
  return `https://wa.me/${phoneDigits.replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`;
}
