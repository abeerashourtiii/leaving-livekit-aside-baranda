import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { supabase } from "./supabase";
import { bunnyHlsUrl, bunnyMp4Url, bunnyVideoId } from "./bunny";

// ↔ حالة ترميز فيديو Bunny (الدالة bunny-create-video mode "status": للمالك أو الأدمن). تُستخدم فى لوحة الأدمن لمعرفة الجاهزية وأفضل MP4 حقيقى
//   (بدل افتراض 720p الذى قد لا يوجد لفيديو أصغر/عمودى فيظهر مشغّل أسود).
export type BunnyStatus = {
  status: number;
  hlsReady: boolean;
  mp4Ready: boolean;
  bestMp4: number | null;
  failed: boolean;
  encodeProgress: number | null;
};

export async function fetchBunnyStatus(videoId: string): Promise<BunnyStatus | null> {
  try {
    const { data, error } = await supabase.functions.invoke<BunnyStatus>("bunny-create-video", { body: { mode: "status", videoId } });
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

/** أفضل رابط MP4 جاهز للتحميل/الويب (أو null لو غير جاهز). يرجّع "unknown" لو تعذّر الاستعلام (فنجرّب الرابط الافتراضى). */
export async function resolveBunnyMp4(url: string): Promise<{ state: "ready" | "processing" | "failed" | "unknown"; url: string }> {
  const id = bunnyVideoId(url);
  if (!id) return { state: "ready", url };
  const st = await fetchBunnyStatus(id);
  if (!st) return { state: "unknown", url };
  if (st.failed) return { state: "failed", url };
  if (st.mp4Ready && st.bestMp4) return { state: "ready", url: bunnyMp4Url(url, st.bestMp4) ?? url };
  return { state: "processing", url };
}

export type PlayableSource = { state: "ready" | "processing" | "failed"; uri: string };

/**
 * مصدر تشغيل جاهز لمعاينة الأدمن: روابط غير Bunny كما هى. فيديو Bunny ← نسأل الحالة كل 5 ثوانٍ (حتى ~15 دقيقة) إلى أن يجهز، ثم
 * أندرويد/آيفون: HLS، ويب: أفضل MP4 متاح فعليًا (720→480→360). أثناء الترميز state = "processing" (تعرض الواجهة رسالة المعالجة بدل شاشة سوداء).
 * لو تعذّر الاستعلام (مثلًا الدالة غير منشورة) نجرّب الرابط الافتراضى بدل أن نمنع المعاينة.
 */
export function useBunnyPlayableUri(url: string): PlayableSource {
  const id = bunnyVideoId(url);
  const [src, setSrc] = useState<PlayableSource>(() => (id ? { state: "processing", uri: url } : { state: "ready", uri: url }));
  const attempts = useRef(0);

  useEffect(() => {
    if (!id) { setSrc({ state: "ready", uri: url }); return; }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    attempts.current = 0;
    setSrc({ state: "processing", uri: url });
    const tick = async () => {
      attempts.current += 1;
      const st = await fetchBunnyStatus(id);
      if (cancelled) return;
      if (!st) { setSrc({ state: "ready", uri: Platform.OS === "web" ? (bunnyMp4Url(url, 720) ?? url) : (bunnyHlsUrl(url) ?? url) }); return; }
      if (st.failed) { setSrc({ state: "failed", uri: url }); return; }
      if (Platform.OS === "web" ? st.mp4Ready && st.bestMp4 : st.hlsReady) {
        setSrc({ state: "ready", uri: Platform.OS === "web" ? (bunnyMp4Url(url, st.bestMp4!) ?? url) : (bunnyHlsUrl(url) ?? url) });
        return;
      }
      if (attempts.current < 180) timer = setTimeout(tick, 5000);
    };
    void tick();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [id, url]);

  return src;
}
