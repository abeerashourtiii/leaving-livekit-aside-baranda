import { Platform } from "react-native";
import * as FileSystem from "expo-file-system";
import { supabase } from "./supabase";
import { UploadQuotaError } from "./cloudinary";
import { BunnyUploadInfo, bunnyAuthHeaders, tusMetadata } from "./bunny";

// ↔ Bunny Stream لفيديوهات الريلز الجديدة (Cloudinary يبقى للصور والفيديوهات القديمة).
//   التدفق (نفس الكود على أندرويد/آيفون/الويب/APK):
//     1) edge function `bunny-create-video` (بعد التحقق من الجلسة والحد اليومى) تنشئ الفيديو فى المكتبة وترجّع توقيع رفع TUS قصير العمر + الروابط —
//        مفتاح Bunny لا يصل التطبيق أبدًا (BUNNY_STREAM_API_KEY فى Supabase Secrets فقط).
//     2) التطبيق يرفع الملف مباشرةً إلى Bunny بروتوكول TUS مع تقدّم الرفع (نفس شريط التقدم الحالى):
//          موبايل: FileSystem.createUploadTask (بث نيتف من الملف دون تحميله فى الذاكرة) — ويب: XHR PATCH على الـ Blob.
//     3) Bunny يضغط ويعالج HDR ويولّد HLS (360/480/720) + MP4 fallback + الصورة المصغّرة تلقائيًا (إعدادات المكتبة: docs/bunny-stream.md).
//   مفعّل فقط مع EXPO_PUBLIC_BUNNY_STREAM=1. لو الخادم غير مهيّأ (501) أو تعذّر إنشاء الفيديو نرجع لمسار Cloudinary القديم (الفيديو لا يضيع)، إلا مع
//   EXPO_PUBLIC_BUNNY_STREAM_STRICT=1 (لا رجوع). تجاوز الحد اليومى لا يرجع لـ Cloudinary أبدًا.
// ↔ افتراضيًا مفعّل (كل الفيديوهات الجديدة على Bunny Stream)؛ EXPO_PUBLIC_BUNNY_STREAM=0 يرجعها لـ Cloudinary (للطوارئ فقط).
export const BUNNY_ENABLED = process.env.EXPO_PUBLIC_BUNNY_STREAM !== "0";
export const BUNNY_STRICT = process.env.EXPO_PUBLIC_BUNNY_STREAM_STRICT === "1";

/** Bunny غير متاح الآن (غير مهيّأ/تعذّر الاتصال بالدالة) — المُستدعى يقرّر الرجوع لـ Cloudinary. */
export class BunnyUnavailableError extends Error {
  constructor(message = "bunny_unavailable") {
    super(message);
    this.name = "BunnyUnavailableError";
  }
}

export type BunnyUploadResult = BunnyUploadInfo & { bytes: number };

export class VideoTooLongError extends Error {
  constructor(message = "video_too_long") {
    super(message);
    this.name = "VideoTooLongError";
  }
}

async function createVideo(title: string, durationSec?: number): Promise<BunnyUploadInfo> {
  const { data, error } = await supabase.functions.invoke<BunnyUploadInfo>("bunny-create-video", { body: { title, ...(durationSec ? { durationSec: Math.round(durationSec) } : {}) } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 429) throw new UploadQuotaError();
    if (status === 422) throw new VideoTooLongError(); // المدة المعلنة > 3 دقائق (الخادم يرفض قبل إنشاء الفيديو)
    throw new BunnyUnavailableError(`bunny-create-video failed${status ? ` (${status})` : ""}`);
  }
  if (!data?.videoId || !data.tusEndpoint || !data.authorizationSignature) throw new BunnyUnavailableError("incomplete bunny-create-video response");
  return data;
}

function guessMime(uri: string, fallback = "video/mp4"): string {
  const ext = (uri.split("?")[0].split(".").pop() || "").toLowerCase();
  const map: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", webm: "video/webm", "3gp": "video/3gpp", mkv: "video/x-matroska", avi: "video/x-msvideo" };
  return map[ext] ?? fallback;
}

const TUS_VERSION = { "Tus-Resumable": "1.0.0" };

async function tusCreate(info: BunnyUploadInfo, size: number, mime: string, title: string): Promise<string> {
  const res = await fetch(info.tusEndpoint, {
    method: "POST",
    headers: {
      ...TUS_VERSION,
      "Upload-Length": String(size),
      "Upload-Metadata": tusMetadata({ filetype: mime, title }),
      ...bunnyAuthHeaders(info),
    },
  });
  if (res.status !== 201 && res.status !== 200) throw new Error(`TUS create failed (${res.status})`);
  const loc = res.headers.get("Location") || res.headers.get("location");
  if (!loc) return `${info.tusEndpoint}/${info.videoId}`;
  try { return new URL(loc, info.tusEndpoint).toString(); } catch { return loc; }
}

function patchHeaders(info: BunnyUploadInfo): Record<string, string> {
  return { ...TUS_VERSION, "Upload-Offset": "0", "Content-Type": "application/offset+octet-stream", ...bunnyAuthHeaders(info) };
}

// ويب: XHR PATCH على الـ Blob (الوحيد اللى بيدّى upload progress) — يرجّع Upload-Offset النهائى.
function patchWeb(location: string, blob: Blob, info: BunnyUploadInfo, onProgress?: (r: number) => void): Promise<number> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PATCH", location);
    for (const [k, v] of Object.entries(patchHeaders(info))) xhr.setRequestHeader(k, v);
    if (xhr.upload && onProgress) xhr.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 0) onProgress(Math.min(1, e.loaded / e.total)); };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(Number(xhr.getResponseHeader("Upload-Offset") ?? blob.size));
      else reject(new Error(`TUS upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("انقطع الاتصال أثناء الرفع"));
    xhr.ontimeout = () => reject(new Error("انتهت مهلة الرفع"));
    xhr.onabort = () => reject(new Error("تم إلغاء الرفع"));
    xhr.send(blob);
  });
}

// موبايل: رفع نيتف بالبث من الملف (لا تحميل للفيديو فى الذاكرة) مع تقدّم فعلى.
async function patchNative(location: string, uri: string, size: number, info: BunnyUploadInfo, onProgress?: (r: number) => void): Promise<number> {
  const task = FileSystem.createUploadTask(
    location,
    uri,
    { httpMethod: "PATCH", uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, headers: patchHeaders(info) },
    (p) => { if (onProgress && p.totalBytesExpectedToSend > 0) onProgress(Math.min(1, p.totalBytesSent / p.totalBytesExpectedToSend)); },
  );
  const res = await task.uploadAsync();
  if (!res || res.status < 200 || res.status >= 300) throw new Error(`TUS upload failed (${res?.status ?? "no response"})`);
  const h = res.headers ?? {};
  const off = Number(h["Upload-Offset"] ?? h["upload-offset"] ?? size);
  return Number.isFinite(off) ? off : size;
}

/**
 * يرفع فيديو (file:// على الموبايل، blob:/data: على الويب) إلى Bunny Stream ويرجّع معرّفه وروابطه.
 * يرمى UploadQuotaError عند تجاوز الحد اليومى، وBunnyUnavailableError عند عدم التهيئة/تعذّر الإنشاء (الرجوع لـ Cloudinary قرار المستدعى).
 */
export async function uploadVideoToBunny(uri: string, onProgress?: (ratio: number) => void, opts?: { durationMs?: number | null }): Promise<BunnyUploadResult> {
  const title = `reel-${Date.now()}`;
  const info = await createVideo(title, opts?.durationMs ? opts.durationMs / 1000 : undefined);

  let size = 0;
  let blob: Blob | null = null;
  let mime = guessMime(uri);
  if (Platform.OS === "web") {
    blob = await (await fetch(uri)).blob();
    size = blob.size;
    if (blob.type.startsWith("video/")) mime = blob.type;
  } else {
    const fi = await FileSystem.getInfoAsync(uri, { size: true });
    if (!fi.exists || fi.isDirectory || !fi.size) throw new Error("ملف الفيديو غير موجود");
    size = fi.size;
  }
  if (!size) throw new Error("ملف الفيديو فارغ");

  // محاولتان: أول فشل (شبكة) نعيد إنشاء جلسة TUS ونرفع من جديد (الفيديو نفسه يبقى بنفس المعرّف).
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const location = await tusCreate(info, size, mime, title);
      const offset = blob ? await patchWeb(location, blob, info, onProgress) : await patchNative(location, uri, size, info, onProgress);
      if (offset < size) throw new Error(`TUS incomplete (${offset}/${size})`);
      onProgress?.(1);
      // ↔ تحقق فعلى من مدة الفيديو على Bunny (لو > 3 دقائق يُحذف ويُرفض) — لا يمنع الرفع لو لم تتوفر المدة بعد (يعيد الفحص الدورى لاحقًا).
      await assertVideoWithinLimit(info.videoId);
      return { ...info, bytes: size };
    } catch (e) {
      lastErr = e;
      console.warn(`bunny upload attempt ${attempt + 1} failed:`, e);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("تعذر رفع الفيديو إلى Bunny");
}

export type BunnyVerifyResult = { known: boolean; length: number | null; ok: boolean };

/** يسأل الخادم عن مدة فيديو Bunny (mode "verify"): يحدّث السجل، ولو تجاوز الحد وكان deleteIfTooLong يحذفه من Bunny. أخطاء الشبكة/الدالة ← known:false (لا نمنع). */
export async function verifyBunnyVideo(videoId: string, deleteIfTooLong: boolean): Promise<BunnyVerifyResult> {
  try {
    const { data, error } = await supabase.functions.invoke<BunnyVerifyResult>("bunny-create-video", { body: { mode: "verify", videoId, deleteIfTooLong } });
    if (error || !data) return { known: false, length: null, ok: true };
    return data;
  } catch {
    return { known: false, length: null, ok: true };
  }
}

/** بعد اكتمال رفع TUS: Bunny يحتاج ثوانى ليعرف المدة — نستعلم حتى ~24ث. > 3 دقائق ← يُحذف الفيديو ويُرمى VideoTooLongError. */
export async function assertVideoWithinLimit(videoId: string): Promise<void> {
  for (let i = 0; i < 8; i++) {
    const r = await verifyBunnyVideo(videoId, true);
    if (r.known && !r.ok) throw new VideoTooLongError();
    if (r.known) return;
    await new Promise((res) => setTimeout(res, 3000));
  }
}
