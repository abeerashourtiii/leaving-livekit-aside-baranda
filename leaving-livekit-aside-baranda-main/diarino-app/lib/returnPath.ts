// ↔ منطق صرف (بلا استيرادات) لوجهة «العودة بعد تسجيل الدخول» — قابل للاختبار فى scripts/test-units.mjs.
//   الوجهات المسموحة فقط (قائمة بيضاء) كى لا يُستعمل التخزين كتحويل مفتوح: أضف شركتك / انشر عقارك / اطلب عقارك.
export const POST_LOGIN_ALLOWED_PATHS = ["/company-form", "/company-plans", "/publish/create-listing", "/publish/create-request"] as const;
// صلاحية الوجهة المحفوظة: ساعة (تكفى لتأكيد البريد بعد إنشاء حساب) ثم تُهمل فلا تفاجئ المستخدم لاحقًا.
export const POST_LOGIN_TTL_MS = 60 * 60 * 1000;

// يُرجع المسار النظيف (بدون query/hash/شرطة أخيرة) لو كان مسموحًا، وإلا null.
export function normalizeReturnPath(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const base = raw.trim().split(/[?#]/)[0].replace(/\/+$/, "");
  return (POST_LOGIN_ALLOWED_PATHS as readonly string[]).includes(base) ? base : null;
}

// يقرأ القيمة المخزّنة JSON {path, savedAt}: يُرجع المسار لو سليم ولم تنتهِ صلاحيته (وغير مستقبلى)، وإلا null.
export function parseStoredReturn(raw: string | null | undefined, now: number): string | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { path?: unknown; savedAt?: unknown };
    if (typeof v?.path !== "string" || typeof v?.savedAt !== "number") return null;
    const age = now - v.savedAt;
    if (age < -60_000 || age > POST_LOGIN_TTL_MS) return null;
    return normalizeReturnPath(v.path);
  } catch {
    return null;
  }
}

// الوجهة المناسبة لنوع نافذة الضيف.
export function returnPathForGuestKind(kind: string): string | null {
  if (kind === "listing") return "/publish/create-listing";
  if (kind === "request") return "/publish/create-request";
  if (kind === "company") return "/company-form";
  return null;
}
