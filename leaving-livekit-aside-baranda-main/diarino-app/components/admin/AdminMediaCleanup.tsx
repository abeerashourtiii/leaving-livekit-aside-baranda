import { useCallback, useEffect, useMemo, useState, type ComponentProps } from "react";
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Alert, Modal, ScrollView } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { supabase } from "../../lib/supabase";
import { showToast } from "../shared/Toast";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { CleanupItem, cleanupKey, cleanupThumbUrl, formatBytesAr, formatDimensions, formatDurationAr, sumBytes } from "../../lib/cleanupPreview";

// ↔ تنظيف ملفات Cloudinary اليتيمة (المشرف الرئيسى فقط). كل العمليات تُنفَّذ على الخادم عبر Edge Function `cloudinary-cleanup`
//   (الـ API Secret هناك فقط) — هذه الشاشة تستدعيها بجلسة المشرف:
//   • الطابور: ملفات حُذفت/استُبدلت وتنتظر الحذف الفعلى (تُعالج تلقائيًا إن فُعِّلت الجدولة، أو من زر «تشغيل التنظيف الآن»).
//   • فحص اليتامى (معاينة): ملفات رُفعت ولم يعد لها أى سجل نشط بعد مهلة أمان ≥ 24 ساعة — لا يُحذف شيء قبل أن تؤكد.
//   ↔ معاينة بصرية قبل الحذف: لكل ملف مصغّرة (صورة/إطار فيديو) + زر «معاينة» يفتح نافذة بالصورة كاملة أو مشغّل فيديو مع التاريخ والحجم والأبعاد
//     وصاحب الرفع، + مربع تحديد (محدَّد افتراضيًا) فيُضاف للطابور المحدَّد فقط. نفس المعاينة لعناصر الطابور المعلّقة. آلية الحذف/التحقق على الخادم لم تتغير.
type Stats = { pending: number; failing: number; gaveUp: number; done: number; deleted: number; skippedInUse: number };
type ScanResult = { count: number; totalBytes: number; shown?: number; sample: CleanupItem[] };

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;
const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("ar-EG", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const typeLabel = (t: string) => (t === "image" ? "صورة" : t === "video" ? "فيديو/صوت" : "ملف");

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("cloudinary-cleanup", { body });
  if (error) throw error;
  if (data && typeof data === "object" && "error" in (data as object)) throw new Error(String((data as { error: unknown }).error));
  return data as T;
}

export function AdminMediaCleanup() {
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const [stats, setStats] = useState<Stats | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<CleanupItem | null>(null);
  const [queueItems, setQueueItems] = useState<CleanupItem[] | null>(null);

  const loadStats = useCallback(async () => {
    try {
      setStats(await call<Stats>({ mode: "stats" }));
    } catch {
      setStats(null);
    }
  }, []);
  useEffect(() => { void loadStats(); }, [loadStats]);

  const run = async (label: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      Alert.alert("تعذر تنفيذ العملية", `${String((e as Error)?.message ?? e)}\n\nتأكد من نشر الدالة cloudinary-cleanup وتطبيق migration 20261121000200 وضبط أسرار Cloudinary، وأنك المشرف الرئيسي.`);
    } finally {
      setBusy(null);
      void loadStats();
    }
  };

  const processNow = () => run("process", async () => {
    const r = await call<{ claimed: number; deleted: number; notFound: number; skippedInUse: number; retry: number; gaveUp: number }>({ mode: "process", limit: 50 });
    setLastRun(`عولج ${r.claimed}: حُذف ${r.deleted + r.notFound}، متروك لأنه مستخدم ${r.skippedInUse}، سيُعاد ${r.retry}`);
    showToast("تم تشغيل التنظيف");
  });

  const scanPreview = () => run("scan", async () => {
    const r = await call<ScanResult>({ mode: "scan", source: "ledger", dryRun: true });
    setScan(r);
    setSelected(new Set((r.sample ?? []).map(cleanupKey))); // الكل محدَّد افتراضيًا — ألغِ تحديد ما تريد الإبقاء عليه
  });

  const loadQueue = () => run("queue_list", async () => {
    const r = await call<{ items: CleanupItem[] }>({ mode: "queue_list", limit: 100 });
    setQueueItems(r.items ?? []);
  });

  const toggle = (c: CleanupItem) => setSelected((prev) => {
    const next = new Set(prev);
    const k = cleanupKey(c);
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });
  const chosen = useMemo(() => (scan?.sample ?? []).filter((c) => selected.has(cleanupKey(c))), [scan, selected]);

  const queueOrphans = () => {
    if (!chosen.length) return;
    Alert.alert(
      "إضافة الملفات المحدَّدة لقائمة الحذف؟",
      `${chosen.length} ملفًا محدَّدًا (${mb(sumBytes(chosen))}) لم يعد لها أي سجل نشط. ستُحذف نهائيًا من Cloudinary عند تشغيل التنظيف، مع إعادة التحقق من عدم استخدامها وقت الحذف. الملفات غير المحدَّدة لن تُمس.`,
      [
        { text: "إلغاء", style: "cancel" },
        {
          text: "إضافة للحذف", style: "destructive",
          onPress: () => run("queue", async () => {
            const r = await call<{ queued: number }>({ mode: "scan", source: "ledger", dryRun: false, only: chosen.map(cleanupKey) });
            showToast(`أُضيف ${r.queued} ملفًا للطابور`);
            setScan(null);
            setSelected(new Set());
          }),
        },
      ],
    );
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={styles.card}>
        <Text style={styles.title}>طابور الحذف من Cloudinary</Text>
        <Text style={styles.hint}>الملفات التى حُذف أو استُبدل ما يرتبط بها تُحذف فعليًا من Cloudinary فور حذفها (أو من الجدولة) بعد التأكد أنها غير مستخدمة.</Text>
        {stats ? (
          <View style={styles.statsRow}>
            <Stat styles={styles} label="بالانتظار" value={stats.pending} />
            <Stat styles={styles} label="تعثّرت" value={stats.failing} warn={stats.failing > 0} />
            <Stat styles={styles} label="تم حذفها" value={stats.deleted} />
            <Stat styles={styles} label="تُركت (مستخدمة)" value={stats.skippedInUse} />
          </View>
        ) : (
          <Text style={styles.hint}>تعذر تحميل الإحصاءات (انشر الدالة وطبّق الـ migration).</Text>
        )}
        {stats && stats.gaveUp > 0 ? <Text style={[styles.hint, { color: "#B91C1C" }]}>{stats.gaveUp} ملفًا استنفد المحاولات — راجع last_error فى الجدول cloudinary_cleanup_queue.</Text> : null}
        {lastRun ? <Text style={styles.hint}>{lastRun}</Text> : null}
        <Pressable style={[styles.btn, busy ? styles.btnDisabled : null]} onPress={processNow} disabled={!!busy}>
          {busy === "process" ? <ActivityIndicator color="white" /> : <Text style={styles.btnText}>تشغيل التنظيف الآن</Text>}
        </Pressable>
        <Pressable style={[styles.btnAlt, busy ? styles.btnDisabled : null]} onPress={loadQueue} disabled={!!busy}>
          {busy === "queue_list" ? <ActivityIndicator color={themeColors.text} /> : <Text style={styles.btnAltText}>معاينة الملفات المعلّقة بالانتظار 👁️</Text>}
        </Pressable>
        {queueItems ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.result}>{queueItems.length === 0 ? "لا توجد ملفات معلّقة" : `${queueItems.length} ملفًا بالانتظار`}</Text>
            {queueItems.map((c) => (
              <MediaRow key={`q-${c.id ?? cleanupKey(c)}`} styles={styles} colors={themeColors} item={c} onPreview={() => setPreview(c)} />
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>فحص الملفات اليتيمة</Text>
        <Text style={styles.hint}>يقارن الملفات المرفوعة (سجل الرفع) بالسجلات النشطة (إعلانات، أفاتار، موسيقى، بانرات، شات...) ويعرض ما لم يعد مرتبطًا بشيء بعد 24 ساعة على الأقل. معاينة فقط — لا يُحذف شيء قبل تأكيدك.</Text>
        <Pressable style={[styles.btnAlt, busy ? styles.btnDisabled : null]} onPress={scanPreview} disabled={!!busy}>
          {busy === "scan" ? <ActivityIndicator color={themeColors.text} /> : <Text style={styles.btnAltText}>فحص ومعاينة</Text>}
        </Pressable>
        {scan ? (
          <View style={{ gap: 8, marginTop: 6 }}>
            <Text style={styles.result}>{scan.count === 0 ? "لا توجد ملفات يتيمة 🎉" : `${scan.count} ملفًا يتيمًا — ${mb(scan.totalBytes)}`}</Text>
            {scan.count > scan.sample.length ? (
              <Text style={styles.hint}>يعرض أول {scan.sample.length} ملفًا للمراجعة. بعد إضافة المحدَّد أعد الفحص لعرض الباقى.</Text>
            ) : null}
            {scan.sample.length > 0 ? (
              <View style={styles.selectBar}>
                <Text style={styles.hint}>محدَّد {chosen.length} من {scan.sample.length}</Text>
                <View style={{ flexDirection: "row", gap: 14 }}>
                  <Pressable onPress={() => setSelected(new Set(scan.sample.map(cleanupKey)))} hitSlop={8}><Text style={styles.link}>تحديد الكل</Text></Pressable>
                  <Pressable onPress={() => setSelected(new Set())} hitSlop={8}><Text style={styles.link}>إلغاء التحديد</Text></Pressable>
                </View>
              </View>
            ) : null}
            {scan.sample.map((c) => (
              <MediaRow
                key={cleanupKey(c)}
                styles={styles}
                colors={themeColors}
                item={c}
                checked={selected.has(cleanupKey(c))}
                onToggle={() => toggle(c)}
                onPreview={() => setPreview(c)}
              />
            ))}
            {scan.count > 0 ? (
              <Pressable style={[styles.btn, { backgroundColor: "#B91C1C" }, busy || !chosen.length ? styles.btnDisabled : null]} onPress={queueOrphans} disabled={!!busy || !chosen.length}>
                <Text style={styles.btnText}>{chosen.length ? `إضافة المحدَّد لقائمة الحذف (${chosen.length})` : "حدّد ملفًا واحدًا على الأقل"}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
      <PreviewModal item={preview} onClose={() => setPreview(null)} styles={styles} />
    </View>
  );
}

// صف ملف: [مربع تحديد] + مصغّرة (تضغط لفتح المعاينة) + بيانات + زر معاينة
function MediaRow({ styles, colors, item, checked, onToggle, onPreview }: {
  styles: ReturnType<typeof createStyles>; colors: ThemeColors; item: CleanupItem; checked?: boolean; onToggle?: () => void; onPreview: () => void;
}) {
  const thumb = cleanupThumbUrl(item.url, item.resource_type);
  const [thumbFailed, setThumbFailed] = useState(false);
  const meta = [formatBytesAr(item.bytes), formatDimensions(item.width, item.height), formatDurationAr(item.duration)].filter(Boolean).join(" · ");
  return (
    <View style={[styles.row, onToggle && !checked ? { opacity: 0.55 } : null]}>
      {onToggle ? (
        <Pressable onPress={onToggle} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: !!checked }} style={[styles.check, checked ? styles.checkOn : null]}>
          {checked ? <Text style={styles.checkMark}>✓</Text> : null}
        </Pressable>
      ) : null}
      <Pressable onPress={onPreview} style={styles.thumbBox} accessibilityRole="button" accessibilityLabel="معاينة الملف">
        {thumb && !thumbFailed ? (
          <Image source={{ uri: thumb }} style={styles.thumb} contentFit="cover" onError={() => setThumbFailed(true)} />
        ) : (
          <Text style={{ fontSize: 22 }}>{item.resource_type === "video" ? "🎞️" : item.resource_type === "image" ? "🖼️" : "📄"}</Text>
        )}
        {item.resource_type === "video" ? <View style={styles.playBadge}><Text style={{ color: "white", fontSize: 9 }}>▶</Text></View> : null}
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>{typeLabel(item.resource_type)} · {item.public_id}</Text>
        <Text style={styles.item} numberOfLines={1}>{meta || "—"}</Text>
        <Text style={styles.item} numberOfLines={1}>رُفع: {fmtDate(item.uploaded_at)}{item.owner_name ? ` · ${item.owner_name}` : ""}</Text>
        {item.last_error ? <Text style={[styles.item, { color: "#B91C1C" }]} numberOfLines={1}>{item.last_error}</Text> : null}
      </View>
      <Pressable onPress={onPreview} hitSlop={6} style={styles.previewBtn}><Text style={styles.previewBtnText}>معاينة 👁️</Text></Pressable>
    </View>
  );
}

// نافذة المعاينة الكاملة: صورة بحجمها الكامل، أو مشغّل فيديو للتشغيل قبل الحذف
function PreviewModal({ item, onClose, styles }: { item: CleanupItem | null; onClose: () => void; styles: ReturnType<typeof createStyles> }) {
  if (!item) return null;
  const rows: [string, string][] = [
    ["النوع", `${typeLabel(item.resource_type)}${item.format ? ` (${item.format})` : ""}`],
    ["المعرّف", item.public_id],
    ["الحجم", formatBytesAr(item.bytes)],
    ["الأبعاد", formatDimensions(item.width, item.height) ?? "—"],
    ...(formatDurationAr(item.duration) ? [["المدة", formatDurationAr(item.duration)!] as [string, string]] : []),
    ["تاريخ الرفع", fmtDate(item.uploaded_at)],
    ["رفعه", item.owner_name || item.owner_id || "غير مسجَّل"],
    ...(item.context ? [["المصدر", item.context] as [string, string]] : []),
  ];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="إغلاق" />
        <View style={styles.modalCard}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.modalClose} accessibilityRole="button" accessibilityLabel="إغلاق"><Text style={{ color: "white", fontSize: 18, fontWeight: "900" }}>✕</Text></Pressable>
          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
            <View style={styles.mediaBox}>
              {!item.url ? (
                <Text style={styles.modalMuted}>لا يوجد رابط للمعاينة</Text>
              ) : item.resource_type === "image" ? (
                <Image source={{ uri: item.url }} style={styles.fullImage} contentFit="contain" />
              ) : item.resource_type === "video" ? (
                <VideoPreview url={item.url} styles={styles} />
              ) : (
                <Text style={styles.modalMuted}>ملف غير مرئى (raw) — لا توجد معاينة</Text>
              )}
            </View>
            <View style={{ gap: 6 }}>
              {rows.map(([k, v]) => (
                <View key={k} style={styles.metaRow}>
                  <Text style={styles.metaKey}>{k}</Text>
                  <Text style={styles.metaVal} selectable numberOfLines={2}>{v}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function VideoPreview({ url, styles }: { url: string; styles: ReturnType<typeof createStyles> }) {
  const player = useVideoPlayer(url, (p) => { p.loop = false; });
  return <VideoView player={player as unknown as ComponentProps<typeof VideoView>["player"]} style={styles.fullVideo} nativeControls contentFit="contain" allowsFullscreen />;
}

function Stat({ styles, label, value, warn }: { styles: ReturnType<typeof createStyles>; label: string; value: number; warn?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, warn ? { color: "#B91C1C" } : null]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function createStyles(c: ThemeColors) {
  return StyleSheet.create({
    card: { backgroundColor: c.card, borderRadius: 16, padding: 16, gap: 10 },
    title: { fontSize: 15, fontWeight: "900", color: c.text },
    hint: { fontSize: 12, color: c.textSubtle, lineHeight: 19 },
    statsRow: { flexDirection: "row", gap: 8 },
    stat: { flex: 1, backgroundColor: c.background, borderRadius: 12, paddingVertical: 10, alignItems: "center" },
    statValue: { fontSize: 18, fontWeight: "900", color: c.text },
    statLabel: { fontSize: 10.5, color: c.textSubtle, marginTop: 2, textAlign: "center" },
    btn: { backgroundColor: "#22A652", borderRadius: 12, paddingVertical: 12, alignItems: "center" },
    btnText: { color: "white", fontWeight: "900", fontSize: 13.5 },
    btnAlt: { borderRadius: 12, paddingVertical: 12, alignItems: "center", borderWidth: 1, borderColor: c.border },
    btnAltText: { color: c.text, fontWeight: "800", fontSize: 13.5 },
    btnDisabled: { opacity: 0.6 },
    result: { fontSize: 13, fontWeight: "800", color: c.text },
    item: { fontSize: 11, color: c.textSubtle },
    link: { fontSize: 12, fontWeight: "900", color: "#15803D" },
    selectBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
    check: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: c.border, alignItems: "center", justifyContent: "center", backgroundColor: c.background },
    checkOn: { backgroundColor: "#B91C1C", borderColor: "#B91C1C" },
    checkMark: { color: "white", fontSize: 14, fontWeight: "900", lineHeight: 16 },
    thumbBox: { width: 56, height: 56, borderRadius: 10, overflow: "hidden", backgroundColor: c.background, alignItems: "center", justifyContent: "center" },
    thumb: { width: 56, height: 56 },
    playBadge: { position: "absolute", right: 3, bottom: 3, width: 16, height: 16, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center" },
    rowTitle: { fontSize: 12, fontWeight: "800", color: c.text },
    previewBtn: { borderRadius: 8, borderWidth: 1, borderColor: c.border, paddingHorizontal: 8, paddingVertical: 6 },
    previewBtnText: { fontSize: 11, fontWeight: "800", color: c.text },
    modalWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", alignItems: "center", justifyContent: "center", padding: 14 },
    modalCard: { width: "100%", maxWidth: 640, maxHeight: "92%", backgroundColor: c.card, borderRadius: 18, padding: 14 },
    modalClose: { alignSelf: "flex-start", width: 34, height: 34, borderRadius: 17, backgroundColor: "#B91C1C", alignItems: "center", justifyContent: "center", marginBottom: 8 },
    mediaBox: { backgroundColor: "#000", borderRadius: 12, overflow: "hidden", alignItems: "center", justifyContent: "center", minHeight: 160 },
    fullImage: { width: "100%", height: 420 },
    fullVideo: { width: "100%", height: 380 },
    modalMuted: { color: "#9CA3AF", fontSize: 13, padding: 24, textAlign: "center" },
    metaRow: { flexDirection: "row", gap: 10 },
    metaKey: { width: 84, fontSize: 12, fontWeight: "800", color: c.textSubtle },
    metaVal: { flex: 1, fontSize: 12.5, color: c.text },
  });
}
