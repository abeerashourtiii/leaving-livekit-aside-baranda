import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { Image } from "expo-image";
import { bunnyHlsUrl, bunnyThumbnailUrl, isBunnyUrl } from "../bunny";

// ↔ v65: فيديو Bunny الجديد يحتاج 3–5 دقائق ترميز (Encoding) قبل أن يصبح الرابط/الغلاف متاحًا (404 قبلها) فتظهر شاشة سوداء.
//   هذا الـ hook يسأل «هل الفيديو جاهز؟» ويعيد المحاولة تلقائيًا فى الخلفية كل بضع ثوانٍ حتى يكتمل الترميز، فتُظهر الواجهة رسالة «جاري تجهيز ومعالجة الفيديو…» بدل الشاشة السوداء.
//   - غير Bunny (Cloudinary القديم) أو رابط محلى (معاينة المعلن) ← جاهز فورًا.
//   - الفحص: صورة الغلاف thumbnail.jpg عبر Image.prefetch (بلا قيود CORS على الويب)، وعلى أندرويد/آيفون أيضًا ملف playlist.m3u8 (HEAD).
//   - النتائج الناجحة تُخزَّن فى الذاكرة فلا يُعاد الفحص لنفس الفيديو.
const readyCache = new Set<string>();
const POLL_MS = 7000;
const MAX_MS = 30 * 60 * 1000;

export function isLocalMediaUri(u: string | null | undefined): boolean {
  return !!u && /^(file|content|blob|ph|assets-library|data):/i.test(u);
}

async function probe(url: string): Promise<boolean> {
  const bust = `?r=${Date.now()}`;
  try {
    const thumb = bunnyThumbnailUrl(url);
    if (!thumb) return true;
    const ok = await Image.prefetch(thumb + bust);
    if (!ok) return false;
    if (Platform.OS !== "web") {
      const hls = bunnyHlsUrl(url);
      if (hls) {
        const r = await fetch(hls + bust, { method: "HEAD" });
        if (!r.ok) return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function useBunnyReady(url: string | null | undefined, enabled = true): boolean {
  const needs = enabled && !!url && !isLocalMediaUri(url) && isBunnyUrl(url);
  // تفاؤلى: نفترض الجاهزية حتى يفشل أول فحص (فلا يومض تنبيه «جاري التجهيز» للفيديوهات الجاهزة القديمة).
  const [ready, setReady] = useState(true);
  useEffect(() => {
    if (!needs || !url) { setReady(true); return; }
    if (readyCache.has(url)) { setReady(true); return; }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const started = Date.now();
    const tick = async () => {
      const ok = await probe(url);
      if (cancelled) return;
      if (ok) { readyCache.add(url); setReady(true); return; }
      setReady(false);
      if (Date.now() - started > MAX_MS) { setReady(true); return; } // بعد 30 دقيقة نكفّ عن الانتظار ونترك المشغّل يحاول بنفسه
      timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [needs, url]);
  return ready;
}
