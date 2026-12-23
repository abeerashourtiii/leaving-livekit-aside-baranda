import { useState } from "react";
import { Alert } from "react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { cldCrop, cldOptimized, isVideoUrl, VIDEO_AS_IMAGE_MESSAGE, CloudinaryUploadError } from "../cloudinary";
import { uploadImage } from "../mediaUpload";
import { describeUploadError } from "../uploadErrors";
import type { CropRect } from "../../components/admin/ImageCropModal";
import { useLogMedia } from "./useMedia";
import { useCurrentUser } from "./useCurrentUser";
import { useLanguage } from "./useLanguage";

// ↔ اختيار صورة إعلان ← قصّها بإطار بنسبة المساحة ← رفعها على Cloudinary (نفس مسار حجز المساحة الإعلانية بالظبط) — يُستعمل فى تعديل الإعلان.
//   تعرض الشاشة <ImageCropModal visible={!!cropSource} uri={cropSource} onCancel={cancelCrop} onConfirm={onCropConfirmed} />.
export function useAdImagePicker() {
  const { t } = useLanguage();
  const { user } = useCurrentUser();
  const logMedia = useLogMedia();
  const [imageUrl, setImageUrl] = useState("");
  const [imageInfo, setImageInfo] = useState("");
  const [uploading, setUploading] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);

  async function pickImage() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 0.9 }); // ↔ v68: JPEG مضغوط
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.type === "video" || asset.mimeType?.startsWith("video/") || isVideoUrl(asset.uri)) {
      Alert.alert(t("اختر صورة"), VIDEO_AS_IMAGE_MESSAGE);
      return;
    }
    setCropSource(asset.uri);
  }

  async function onCropConfirmed(rect: CropRect, natural: { width: number; height: number }) {
    const uri = cropSource;
    setCropSource(null);
    if (!uri) return;
    setUploading(true);
    try {
      const up = await uploadImage(uri);
      if (user?.id) logMedia.mutate({ ownerId: user.id, type: "image", context: "other", result: up });
      let sw = up.width ?? natural.width;
      let sh = up.height ?? natural.height;
      const viewAspect = natural.width / natural.height;
      if (Math.abs(sw / sh - viewAspect) > 0.05 && Math.abs(sh / sw - viewAspect) < 0.05) [sw, sh] = [sh, sw];
      const cropped = cldCrop(up.url, rect, sw, sh);
      let finalUrl = cropped.url;
      if (cropped.url !== up.url) {
        let loads = true;
        try { loads = await Image.prefetch(cldOptimized(cropped.url, "w_700,q_auto,f_auto")); } catch { loads = true; }
        if (!loads) finalUrl = up.url;
      }
      setImageUrl(finalUrl);
      setImageInfo(`${cropped.width} × ${cropped.height} px`);
    } catch (e) {
      console.warn("ad image upload failed:", e);
      Alert.alert(t("تعذر رفع الصورة"), describeUploadError(e, t));
    } finally {
      setUploading(false);
    }
  }

  return { imageUrl, setImageUrl, imageInfo, setImageInfo, uploading, cropSource, pickImage, onCropConfirmed, cancelCrop: () => setCropSource(null) };
}
