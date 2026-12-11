import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, View, Text, Pressable, StyleSheet, PanResponder, Platform, useWindowDimensions, ActivityIndicator, GestureResponderEvent, PanResponderGestureState, Image as RNImage } from "react-native";
import { Image } from "expo-image";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { physicalSide } from "../../lib/rtl";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { localizeAdSpecText } from "../../lib/adBannerSpec";

// ↔ نافذة قص الصورة داخل التطبيق (بدل واجهة النظام اللى كان فيها زر "Crop"):
//  * إطار ثابت بنسبة المساحة المطلوبة (aspect)، والمشرف بيحرّك الصورة ويكبّرها جواه:
//    سحب بإصبع، تكبير بإصبعين، عجلة الماوس على الويب، أو أزرار + / −.
//  * الموافقة بعلامة صح ✅ (أعلى اليمين)، والإلغاء بـ ✕ — مفيش زر "Crop".
//  * بترجّع إحداثيات القص نسبية (0..1 من عرض/ارتفاع الصورة) فالرفع والقص الفعلى
//    بيتم بعدها (cldCrop) — نفس السلوك على أندرويد/آيفون/ويب/APK، وبدون أي مكتبة native.
//  * «احتواء كامل (Fit)»: يمكن تصغير الصورة أقل من ملء الإطار (حتى تظهر كاملة داخل الإطار)، فتُملأ الأطراف الفارغة بخلفية ضبابية؛
//    فى هذه الحالة يرجع padAspect (نسبة الإطار) لتُنتج cldCrop (lib/cloudinary.ts) صورة بنفس العرض: قص ثم c_pad مع b_blurred.
//  * أبعاد الصورة الحقيقية تُقرأ بـ Image.getSize (expo-image على أندرويد قد يُصغّر الصورة المخفية فتظهر أبعاد خاطئة مثل 7 × 3).
//  * إزاحة الصورة داخل الإطار تُكتب بـ physicalSide(true) كى لا يقلبها React Native فى الواجهة العربية (RTL) فيتحرك السحب عكسيًا.
export type CropRect = { x: number; y: number; w: number; h: number; padAspect?: number };

type Props = {
  visible: boolean;
  uri: string | null;
  aspect: number; // عرض ÷ ارتفاع الإطار
  specText?: string; // المقاس المطلوب (يتعرض للمشرف)
  onCancel: () => void;
  onConfirm: (rect: CropRect, natural: { width: number; height: number }) => void;
};

const MAX_ZOOM = 6;

export function ImageCropModal({ visible, uri, aspect, specText, onCancel, onConfirm }: Props) {
  // ↔ كل نصوص الشاشة تُترجم (EN/AR) — كانت ثابتة بالعربية.
  const { t, language } = useLanguage();
  const en = language === "en";
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const frameW = Math.min(winW - 32, 680);
  const frameH = frameW / aspect;

  const [rnSize, setRnSize] = useState<{ width: number; height: number } | null>(null);
  const [ex, setEx] = useState<{ width: number; height: number } | null>(null);
  const [gsDone, setGsDone] = useState(false);
  const [view, setView] = useState({ zoom: 1, ox: 0, oy: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;

  // أبعاد الصورة الفعلية: Image.getSize (بكسلات حقيقية) + قياس expo-image (اتجاه الصورة بعد تدوير EXIF كاحتياط).
  useEffect(() => {
    setRnSize(null); setEx(null); setGsDone(false);
    if (!uri) return;
    let alive = true;
    RNImage.getSize(
      uri,
      (width, height) => { if (alive) { if (width > 0 && height > 0) setRnSize({ width, height }); setGsDone(true); } },
      () => { if (alive) setGsDone(true); }
    );
    return () => { alive = false; };
  }, [uri]);
  const nat = useMemo(() => {
    if (!ex) return null; // نستنى القياس المخفى (دايمًا بيحمّل) عشان نتأكد من الاتجاه
    if (!gsDone) return null;
    if (!rnSize) return ex;
    const gA = rnSize.width / rnSize.height;
    const eA = ex.width / ex.height;
    if (((gA > 1.02) !== (eA > 1.02)) && Math.abs(gA - 1) > 0.02 && Math.abs(eA - 1) > 0.02) return { width: rnSize.height, height: rnSize.width };
    return rnSize;
  }, [rnSize, ex, gsDone]);
  const natRef = useRef(nat);
  natRef.current = nat;

  const baseScale = nat ? Math.max(frameW / nat.width, frameH / nat.height) : 1;
  // أقل تكبير = «احتواء كامل»: الصورة كلها داخل الإطار (100% = ملء الإطار).
  const fitZoom = nat ? Math.min(frameW / nat.width, frameH / nat.height) / baseScale : 1;
  const minZoom = Math.min(1, fitZoom);

  function clamp(zoom: number, ox: number, oy: number) {
    const n = natRef.current;
    if (!n) return { zoom, ox, oy };
    const bs = Math.max(frameW / n.width, frameH / n.height);
    const dw = n.width * bs * zoom;
    const dh = n.height * bs * zoom;
    // لو الصورة أصغر من الإطار فى اتجاه تتوسّط فيه (بدون سحب)، وإلا تتحرك حرة من حافة لحافة.
    return {
      zoom,
      ox: dw <= frameW + 0.5 ? (frameW - dw) / 2 : Math.min(0, Math.max(frameW - dw, ox)),
      oy: dh <= frameH + 0.5 ? (frameH - dh) / 2 : Math.min(0, Math.max(frameH - dh, oy)),
    };
  }

  // أول ما الأبعاد تتحمّل: تكبير 1 والصورة متمركزة داخل الإطار.
  useEffect(() => {
    if (!nat) return;
    const dw = nat.width * baseScale;
    const dh = nat.height * baseScale;
    setView({ zoom: 1, ox: (frameW - dw) / 2, oy: (frameH - dh) / 2 });
  }, [nat, frameW, frameH, baseScale]);

  // تكبير/تصغير حول مركز الإطار.
  function zoomTo(newZoom: number) {
    const cur = viewRef.current;
    const z = Math.min(MAX_ZOOM, Math.max(minZoom, newZoom));
    const ratio = z / cur.zoom;
    const cx = frameW / 2;
    const cy = frameH / 2;
    setView(clamp(z, cx - (cx - cur.ox) * ratio, cy - (cy - cur.oy) * ratio));
  }

  // «احتواء كامل»: الصورة كلها داخل الإطار ومتوسّطة.
  function fitAll() {
    const n = natRef.current;
    if (!n) return;
    const dw = n.width * baseScale * fitZoom;
    const dh = n.height * baseScale * fitZoom;
    setView({ zoom: fitZoom, ox: (frameW - dw) / 2, oy: (frameH - dh) / 2 });
  }

  const minZoomRef = useRef(minZoom);
  minZoomRef.current = minZoom;

  const pan = useRef({ ox: 0, oy: 0, dx0: 0, dy0: 0, touches: 0, pinchDist: 0, pinchZoom: 1 });
  const dist = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches;
    if (!t || t.length < 2) return 0;
    return Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
  };
  const rebase = (gs: PanResponderGestureState, e: GestureResponderEvent) => {
    const cur = viewRef.current;
    const p = pan.current;
    p.ox = cur.ox; p.oy = cur.oy; p.dx0 = gs.dx; p.dy0 = gs.dy;
    p.touches = e.nativeEvent.touches?.length ?? 1;
    p.pinchDist = dist(e); p.pinchZoom = cur.zoom;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e, gs) => rebase(gs, e),
        onPanResponderMove: (e, gs) => {
          const count = e.nativeEvent.touches?.length ?? 1;
          if (count !== pan.current.touches) rebase(gs, e);
          const p = pan.current;
          const cur = viewRef.current;
          let zoom = cur.zoom;
          let ox = p.ox + (gs.dx - p.dx0);
          let oy = p.oy + (gs.dy - p.dy0);
          if (count >= 2 && p.pinchDist > 0) {
            const d = dist(e);
            zoom = Math.min(MAX_ZOOM, Math.max(minZoomRef.current, p.pinchZoom * (d / p.pinchDist)));
            const ratio = zoom / cur.zoom;
            const cx = frameW / 2, cy = frameH / 2;
            ox = cx - (cx - ox) * ratio;
            oy = cy - (cy - oy) * ratio;
          }
          setView(clamp(zoom, ox, oy));
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [frameW, frameH]
  );

  function confirm() {
    if (!nat) return;
    const dw = nat.width * baseScale * view.zoom;
    const dh = nat.height * baseScale * view.zoom;
    const padX = dw < frameW - 0.5; // الصورة أصغر من الإطار أفقيًا → تظهر كاملة بعرضها وتُملأ الجوانب بخلفية ضبابية
    const padY = dh < frameH - 0.5;
    const rect: CropRect = {
      x: padX ? 0 : Math.min(1, Math.max(0, -view.ox / dw)),
      y: padY ? 0 : Math.min(1, Math.max(0, -view.oy / dh)),
      w: padX ? 1 : Math.min(1, frameW / dw),
      h: padY ? 1 : Math.min(1, frameH / dh),
    };
    if (padX || padY) rect.padAspect = frameW / frameH;
    onConfirm(rect, nat);
  }

  const dw = nat ? nat.width * baseScale * view.zoom : 0;
  const dh = nat ? nat.height * baseScale * view.zoom : 0;
  const padding = !!nat && (dw < frameW - 0.5 || dh < frameH - 0.5);
  const cropW = nat ? Math.min(nat.width, Math.round((frameW / dw) * nat.width)) : 0;
  const cropH = nat ? Math.min(nat.height, Math.round((frameH / dh) * nat.height)) : 0;

  // عجلة الماوس (ويب فقط).
  const wheelProps =
    Platform.OS === "web"
      ? ({ onWheel: (e: { deltaY: number; preventDefault?: () => void }) => { e.preventDefault?.(); zoomTo(viewRef.current.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } } as object)
      : {};

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onCancel}>
      <View style={[styles.root, { paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.header}>
          <Pressable style={[styles.roundBtn, styles.cancelBtn]} onPress={onCancel} hitSlop={8} accessibilityLabel={t("إلغاء")}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.6} strokeLinecap="round"><Path d="M18 6L6 18M6 6l12 12" /></Svg>
          </Pressable>
          <Text style={styles.title}>{t("ضبط الصورة")}</Text>
          {/* ✅ الموافقة على القص (بدل زر Crop) */}
          <Pressable
            style={[styles.roundBtn, styles.okBtn, !nat && { opacity: 0.4 }]}
            onPress={confirm}
            disabled={!nat}
            hitSlop={8}
            accessibilityLabel={t("موافق")}
          >
            <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><Path d="M20 6L9 17l-5-5" /></Svg>
          </Pressable>
        </View>

        <View style={styles.stage}>
          <View style={{ width: frameW, height: frameH }} {...panResponder.panHandlers} {...wheelProps}>
            <View style={[styles.frame, { width: frameW, height: frameH }]}>
              {uri && nat ? (
                <>
                  {/* خلفية ضبابية تملأ الأطراف الفارغة عند «احتواء كامل» (تظهر نفسها فى الصورة النهائية) */}
                  {padding && <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={35} />}
                  <Image
                    source={{ uri }}
                    style={[{ position: "absolute", top: view.oy, width: dw, height: dh }, physicalSide(true) === "left" ? { left: view.ox } : { right: view.ox }]}
                    contentFit="fill"
                  />
                </>
              ) : (
                <View style={styles.loading}><ActivityIndicator color="#22C55E" /></View>
              )}
              {/* شبكة الأثلاث + حد الإطار */}
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <View style={[styles.gridV, { left: "33.33%" }]} />
                <View style={[styles.gridV, { left: "66.66%" }]} />
                <View style={[styles.gridH, { top: "33.33%" }]} />
                <View style={[styles.gridH, { top: "66.66%" }]} />
              </View>
              <View pointerEvents="none" style={styles.frameBorder} />
            </View>
          </View>
        </View>

        {/* قياس الصورة الفعلى بعد التدوير — عنصر مخفى بيشغّل onLoad */}
        {uri && !ex && (
          <Image
            source={{ uri }}
            style={{ position: "absolute", width: 64, height: 64, opacity: 0 }}
            onLoad={(e) => setEx({ width: e.source.width, height: e.source.height })}
          />
        )}

        <View style={styles.zoomRow}>
          <Pressable style={styles.zoomBtn} onPress={() => zoomTo(viewRef.current.zoom / 1.25)} accessibilityLabel={t("تصغير")}><Text style={styles.zoomBtnText}>−</Text></Pressable>
          <Text style={styles.zoomValue}>{Math.round(view.zoom * 100)}%</Text>
          <Pressable style={styles.zoomBtn} onPress={() => zoomTo(viewRef.current.zoom * 1.25)} accessibilityLabel={t("تكبير")}><Text style={styles.zoomBtnText}>+</Text></Pressable>
          <Pressable style={[styles.fitBtn, !nat && { opacity: 0.4 }]} onPress={fitAll} disabled={!nat} accessibilityLabel={t("احتواء الصورة بالكامل")}><Text style={styles.fitBtnText}>{t("احتواء الصورة بالكامل")}</Text></Pressable>
        </View>

        <View style={styles.info}>
          <Text style={styles.infoLine}>{t("المقاس المطلوب للمساحة الإعلانية:")} {localizeAdSpecText(specText ?? "", en)}</Text>
          {nat && <Text style={styles.infoLine}>{t("الصورة الأصلية:")} {nat.width} × {nat.height} {t("بكسل")} — {padding ? t("تظهر كاملة (احتواء) مع خلفية ضبابية للأطراف") : `${t("المنطقة المقصوصة:")} ${cropW} × ${cropH} ${t("بكسل")}`}</Text>}
          <Text style={styles.hint}>{t("اسحب الصورة لتحريكها، وكبّرها أو صغّرها بإصبعين (أو + / − أو عجلة الماوس)، أو اضغط «احتواء الصورة بالكامل» لإظهارها كاملة، ثم اضغط ✅ للموافقة.")}</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0B0F14" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 10 },
  title: { color: "white", fontSize: 15, fontWeight: "900" },
  roundBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  cancelBtn: { backgroundColor: "rgba(255,255,255,0.14)" },
  okBtn: { backgroundColor: "#22A652" },
  stage: { flex: 1, alignItems: "center", justifyContent: "center" },
  frame: { overflow: "hidden", backgroundColor: "#1F2937", borderRadius: 4 },
  frameBorder: { ...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: "rgba(255,255,255,0.9)", borderRadius: 4 },
  gridV: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.35)" },
  gridH: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.35)" },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  zoomRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 12, paddingVertical: 10 },
  zoomBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  zoomBtnText: { color: "white", fontSize: 24, fontWeight: "700", lineHeight: 28 },
  fitBtn: { height: 42, borderRadius: 21, paddingHorizontal: 14, backgroundColor: "rgba(34,166,82,0.9)", alignItems: "center", justifyContent: "center" },
  fitBtnText: { color: "white", fontSize: 12, fontWeight: "900" },
  zoomValue: { color: "rgba(255,255,255,0.85)", fontSize: 12.5, fontWeight: "800", minWidth: 52, textAlign: "center" },
  info: { paddingHorizontal: 20, paddingBottom: 6, gap: 4 },
  infoLine: { color: "rgba(255,255,255,0.85)", fontSize: 11.5, fontWeight: "700", textAlign: "center" },
  hint: { color: "rgba(255,255,255,0.55)", fontSize: 11, textAlign: "center", marginTop: 2 },
});
