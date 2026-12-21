import { Property, getReelMode } from "./types";
import { reelPlaybackUri } from "./cloudinary";
import { isBunnyUrl } from "./bunny";
import { WARM_BYTES_BUNNY } from "./reelPreload";

// ↔ تسخين مسبق لأول جزء صغير فقط (≈ 5–10 ثوانٍ: ~2MB لـ Cloudinary، ~1.5MB لـ Bunny MP4 على الويب) من فيديوهات الريلز الجاية (الحالى +1 و+2) أثناء مشاهدة الريل الحالى:
//   طلب HTTP Range (bytes=0-N) بيخلّى شبكة Cloudinary CDN تجهّز الملف وتحطّه فى الـ edge (الطلب الأول لملف كبير/غير مخزّن هو سبب انتظار 5–10 ث)،
//   فلما مشغّل الريل (expo-video) يطلب نفس الملف بيلاقيه جاهز فى الـ CDN ويبدأ فى جزء من الثانية. بيحصل فى الخلفية بدون تأثير على الريل الحالى
//   (حد أقصى طلبين متوازيين، مرة واحدة لكل رابط، بمهلة).
//   ✔ كمان بيتحقق إن الـ moov atom فى بداية الملف (FastStart): لو لقيناه آخر الملف (فيديوهات قديمة من الكاميرا) نسخّن آخر 1MB كمان عشان
//     المشغّل بيحتاجه قبل ما يبدأ؛ وفى وضع التطوير بنطبع تحذير. الفيديوهات الجديدة بتتحوّل بـ Incoming transformation (f_mp4) على Cloudinary
//     اللى بيحطّ الـ moov فى الأول — شوف docs/video-pipeline.md.
//   لا يوجد تحميل للصور هنا (البوسترات: lib/reelPrefetch.ts).
const HEAD_BYTES = 2_000_000;
const TAIL_BYTES = 1_000_000;
const SCAN_BYTES = 1_000_000;
const TIMEOUT_MS = 10_000;
const MAX_PARALLEL = 2;
const MAX_REMEMBERED = 200;

const warmed = new Set<string>();
const queue: string[] = [];
let running = 0;

function hasMoovNearStart(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, SCAN_BYTES) - 3;
  for (let i = 0; i < n; i++) {
    if (bytes[i] === 0x6d && bytes[i + 1] === 0x6f && bytes[i + 2] === 0x6f && bytes[i + 3] === 0x76) return true; // "moov"
  }
  return false;
}

async function ranged(url: string, range: string): Promise<Uint8Array | null> {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { Range: range }, signal: ctrl?.signal });
    if (!res.ok && res.status !== 206) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function warmOne(url: string): Promise<void> {
  // ↔ Bunny: مقدار أصغر (≈ 5–8ث من 720p) لتوفير رصيد Bandwidth، وملفاته FastStart دائمًا فلا نفحص moov ولا نسخّن الذيل. (HLS على الموبايل لا يمر من هنا.)
  const bunny = isBunnyUrl(url);
  const headBytes = bunny ? WARM_BYTES_BUNNY : HEAD_BYTES;
  const head = await ranged(url, `bytes=0-${headBytes - 1}`);
  if (!head) { warmed.delete(url); return; } // نسمح بمحاولة تانية لو فشل (شبكة)
  if (!bunny && head.length >= HEAD_BYTES && !hasMoovNearStart(head)) {
    // moov آخر الملف: نسخّن الذيل كمان (المشغّل هيطلبه قبل البدء).
    if (__DEV__) console.warn("[reelWarmup] moov atom not near start (not FastStart):", url);
    await ranged(url, `bytes=-${TAIL_BYTES}`);
  }
}

function pump() {
  while (running < MAX_PARALLEL && queue.length) {
    const url = queue.shift()!;
    running += 1;
    void warmOne(url).finally(() => { running -= 1; pump(); });
  }
}

export function warmReelVideos(items: Property[], fromIndex: number, count: number): void {
  const end = Math.min(items.length, fromIndex + count);
  for (let i = Math.max(0, fromIndex); i < end; i++) {
    const p = items[i];
    if (!p || getReelMode(p) !== "video") continue;
    const v = p.media.find((m) => m.type === "video");
    if (!v) continue;
    const url = reelPlaybackUri(v.url);
    // ↔ Bunny HLS (.m3u8) على الموبايل: CDN بيخدّمه فورًا وبثّه مقسّم لقطع صغيرة — تسخين أول 2MB غير مفيد فنتخطاه.
    if (!url || !/^https?:/i.test(url) || /\.m3u8(\?|$)/i.test(url) || warmed.has(url)) continue;
    warmed.add(url);
    queue.push(url);
  }
  if (warmed.size > MAX_REMEMBERED) warmed.clear();
  pump();
}
