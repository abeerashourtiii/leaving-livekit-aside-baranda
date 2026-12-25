import { Platform } from "react-native";
import { bunnyPlaybackUri } from "./bunny";
import type { Property } from "./types";

// ↔ v69: مصدر معاينة الفيديو الصامتة داخل كارت الشبكة. Bunny فقط (HLS على الموبايل / MP4 على الويب)؛ إعلانات الصور وفيديوهات Cloudinary القديمة بلا معاينة (الغلاف فقط).
export function cardPreviewUri(p: Property): string | null {
  const raw = p.bunnyMp4Url || p.bunnyHlsUrl || p.media?.find((m) => m.type === "video")?.url || null;
  return bunnyPlaybackUri(raw, Platform.OS);
}

export const MAX_ACTIVE_PREVIEWS = 2;
