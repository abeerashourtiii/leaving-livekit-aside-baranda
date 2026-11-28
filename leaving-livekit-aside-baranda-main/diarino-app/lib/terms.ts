import { Platform, Linking } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { router, type Href } from "expo-router";
import { TERMS_URL } from "../data/policies";

// ↔ فتح الصفحة الموحدة للشروط والأحكام وسياسات الاستخدام (https://shahir.site/terms):
//  • الويب: تبويب جديد (window.open) — المستخدم يرجع لنموذج التسجيل زى ما هو.
//  • أندرويد/آيفون/APK: متصفح داخل التطبيق (Custom Tabs / SFSafariViewController) فيرجع المستخدم لنفس الشاشة بعد القراءة.
//  • لو تعذر الفتح (لا إنترنت/لا متصفح) نعرض نص الشروط المضمّن داخل التطبيق (app/policy/terms) بدل ما يحصل صمت.
//  • anchor (اختيارى): يفتح الصفحة عند قسم بعينه (terms | privacy | sales | media | copyright) — روابط عبارة «الشروط والأحكام» و«سياسات العمل
//    والخصوصية» فى شاشات الدخول والتسجيل (components/shared/PolicyNotice.tsx).
export async function openTermsPage(anchor?: string): Promise<void> {
  const url = anchor ? `${TERMS_URL}#${anchor}` : TERMS_URL;
  try {
    if (Platform.OS === "web") {
      // ملاحظة: مفيش "noopener" فى window.open لأنه بيرجّع null دايمًا (فنفتح تبويبين)؛ بنفصل opener يدويًا.
      const w = typeof window !== "undefined" ? window.open(url, "_blank") : null;
      if (w) { try { w.opener = null; } catch { /* ignore */ } return; }
      await Linking.openURL(url);
      return;
    }
    await WebBrowser.openBrowserAsync(url);
  } catch {
    try {
      await Linking.openURL(url);
    } catch {
      router.push((anchor === "privacy" ? "/policy/privacy" : "/policy/terms") as Href);
    }
  }
}
