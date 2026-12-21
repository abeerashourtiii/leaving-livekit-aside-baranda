import { openExternalUrl } from "../../lib/linking";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { KeyboardAvoid } from "../../components/shared/KeyboardAvoid";
import { View, Text, TextInput, Pressable, StyleSheet, Modal, StyleProp, ViewStyle, Switch } from "react-native";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { useAdminDB, setReelStatus, deleteReel, getAdminLoadError, refetchAdminDB } from "../../lib/hooks/useAdminDB";
import { useReelApprovalRequired, useSetReelApprovalRequired } from "../../lib/hooks/useModerationSettings";
import { cldOptimized, cldThumbnail } from "../../lib/cloudinary";
import { isBunnyUrl } from "../../lib/bunny";
import { resolveBunnyMp4, useBunnyPlayableUri } from "../../lib/bunnyStatus";
import { VideoProcessingNotice } from "../shared/VideoProcessingNotice";
import { StatusChip } from "./StatusChip";
import { ConfirmModal } from "../shared/ConfirmModal";
import { showToast } from "../shared/Toast";
import { AdminReel, ReelStatus } from "../../data/mock-admin";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";

// ↔ «قديمة»: أقدم من 30 يومًا — صاحب الإعلان يحذف إعلانه فى أى وقت (migration 20261121000300)، وللمشرفين حذف الإعلانات القديمة/غير الفعّالة.
const OLD_CUTOFF = () => new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const FILTERS: { key: "all" | "old" | ReelStatus; label: string }[] = [
  { key: "all", label: "الكل" }, { key: "pending", label: "قيد المراجعة" },
  { key: "approved", label: "منشورة" }, { key: "rejected", label: "مرفوضة" },
  { key: "old", label: "قديمة (+30 يومًا)" },
];

// ↔ "وسّع انتشار إعلانك" في شاشة النشر — نفس الأربع منصات، معروضة هنا
// كشارات على كل ريلز طلب صاحبه إعادة نشره على قناة/صفحة/حساب Shahir.
const PLATFORM_LABELS: Record<string, string> = {
  youtube: "YouTube", facebook: "Facebook", tiktok: "TikTok", instagram: "Instagram",
};

export function AdminReels() {
  const db = useAdminDB();
  const [filter, setFilter] = useState<"all" | "old" | ReelStatus>("all");
  const [query, setQuery] = useState("");
  const [previewReel, setPreviewReel] = useState<AdminReel | null>(null);
  // ↔ قبول/رفض/حذف: الرفض والحذف بيطلبوا سببًا اختياريًا (بيوصل المعلن فى إشعار وعلى كارت إعلانه).
  const [reasonFor, setReasonFor] = useState<{ id: string; action: "reject" | "delete"; title: string } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmTurnOff, setConfirmTurnOff] = useState(false);
  const { required: approvalRequired } = useReelApprovalRequired();
  const setApprovalRequired = useSetReelApprovalRequired();
  const loadError = getAdminLoadError();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);

  const rows = useMemo(() => {
    // ↔ الإعلانات "قيد المراجعة" لازم تكون فى قمة الصفحة دايمًا — قبل كده
    // كان الترتيب بس حسب تاريخ الإنشاء (الأحدث أولاً) بغض النظر عن
    // الحالة، فإعلان معلّق من ٣ أيام ممكن يظهر تحت عشرات الإعلانات
    // المقبولة الأحدث منه، والأدمن يفوّته بسهولة.
    return db.reels
      .filter((r) => filter === "all" || (filter === "old" ? r.date < OLD_CUTOFF() : r.status === filter))
      .filter((r) => !query || r.title.includes(query) || r.owner.includes(query))
      .sort((a, b) => {
        if (a.status === b.status) return 0;
        if (a.status === "pending") return -1;
        if (b.status === "pending") return 1;
        return 0;
      });
  }, [db.reels, filter, query]);

  // ↔ "قم بعمل احصائية للخاصية الجديدة" — how many listings (open right
  // now, regardless of the status/search filters above) asked for each
  // platform, so an admin can gauge demand before manually reposting.
  const platformStats = useMemo(() => {
    const counts: Record<string, number> = { youtube: 0, facebook: 0, tiktok: 0, instagram: 0 };
    let withAny = 0;
    for (const r of db.reels) {
      if (r.sharePlatforms.length) withAny += 1;
      for (const p of r.sharePlatforms) counts[p] = (counts[p] ?? 0) + 1;
    }
    return { counts, withAny };
  }, [db.reels]);

  const pendingCount = useMemo(() => db.reels.filter((r) => r.status === "pending").length, [db.reels]);

  async function approve(id: string) {
    const res = await setReelStatus(id, "approved");
    showToast(res.ok ? "✓ تم قبول الريلز ونُشر للجميع وأُشعر المعلن" : `تعذر القبول: ${res.error ?? ""}`);
  }
  function askReason(r: { id: string; title: string }, action: "reject" | "delete") {
    setReason("");
    setReasonFor({ id: r.id, action, title: r.title });
  }
  async function confirmReason() {
    if (!reasonFor || busy) return;
    setBusy(true);
    const { id, action } = reasonFor;
    const res = action === "reject" ? await setReelStatus(id, "rejected", reason) : await deleteReel(id, reason);
    setBusy(false);
    if (res.ok) {
      showToast(action === "reject" ? "✕ تم رفض الريلز وأُشعر المعلن" : "🗑️ تم حذف الريلز وأُشعر المعلن");
      setReasonFor(null);
      if (action === "delete") setPreviewReel(null);
    } else {
      showToast(`تعذر التنفيذ: ${res.error ?? ""}`);
    }
  }
  function toggleApproval(next: boolean) {
    // التعطيل يغيّر سلوك كل الإعلانات الجديدة => نطلب تأكيد. التفعيل مباشر.
    if (!next) { setConfirmTurnOff(true); return; }
    setApprovalRequired.mutate(true, {
      onSuccess: () => showToast("✓ الموافقة مطلوبة قبل النشر: الإعلانات الجديدة تُراجَع أولًا"),
      onError: () => showToast("تعذر تغيير الإعداد (صلاحية إدارة الريلز؟)"),
    });
  }
  function confirmTurnOffApproval() {
    setConfirmTurnOff(false);
    setApprovalRequired.mutate(false, {
      onSuccess: () => showToast("✓ تم تعطيل الموافقة: الإعلانات الجديدة تُنشر فورًا"),
      onError: () => showToast("تعذر تغيير الإعداد (صلاحية إدارة الريلز؟)"),
    });
  }
  async function downloadVideo(url: string | null) {
    if (!url) { showToast("لا يوجد فيديو لهذا الريلز"); return; }
    // ↔ فيديو Bunny: نحمّل أفضل MP4 موجود فعليًا (720→480→360) من حالة الترميز، لا رابط 720p الافتراضى الذى قد لا يوجد.
    if (isBunnyUrl(url)) {
      const r = await resolveBunnyMp4(url);
      if (r.state === "processing") { showToast("الفيديو ما زال قيد المعالجة على Bunny — حاول بعد لحظات"); return; }
      if (r.state === "failed") { showToast("فشل ترميز الفيديو على Bunny"); return; }
      openExternalUrl(r.url, "تعذر فتح الفيديو");
      return;
    }
    openExternalUrl(url, "تعذر فتح الفيديو");
  }

  return (
    <View style={{ gap: 12 }}>
      {/* ↔ مفتاح اشتراط الموافقة قبل النشر + عدّاد المنتظر مراجعة */}
      <View style={styles.statsCard}>
        <View style={styles.approvalRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.statsTitle}>اشتراط موافقة الأدمن قبل نشر الريلز</Text>
            <Text style={styles.approvalHint}>
              {approvalRequired
                ? "مفعَّل: كل إعلان جديد يظهر للمعلن «قيد المراجعة» ولا يُنشر للجميع إلا بعد قبولك. تعديل المعلن لمحتوى إعلانه المنشور يعيده للمراجعة."
                : "معطَّل: كل إعلان جديد يُنشر فورًا للجميع دون انتظار موافقتك (ما زال بإمكانك رفض أو حذف أي ريلز)."}
            </Text>
          </View>
          <Switch
            value={approvalRequired}
            onValueChange={toggleApproval}
            disabled={setApprovalRequired.isPending}
            trackColor={{ false: "#cbd5e1", true: "#86efac" }}
            thumbColor={approvalRequired ? "#16a34a" : "#f8fafc"}
          />
        </View>
        {pendingCount > 0 && <Text style={styles.pendingNote}>⏳ {pendingCount} ريلز بانتظار مراجعتك</Text>}
      </View>

      {loadError && (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>تعذر تحميل بعض بيانات لوحة التحكم ({loadError}). قد لا تظهر قائمة الريلز كاملة.</Text>
          <Pressable style={styles.errorBtn} onPress={() => { void refetchAdminDB(); }}>
            <Text style={styles.errorBtnText}>إعادة المحاولة</Text>
          </Pressable>
        </View>
      )}

      {platformStats.withAny > 0 && (
        <View style={styles.statsCard}>
          <Text style={styles.statsTitle}>طلبات النشر على منصات Shahir</Text>
          <View style={styles.statsRow}>
            {Object.entries(PLATFORM_LABELS).map(([key, label]) => (
              <View key={key} style={styles.statChip}>
                <Text style={styles.statChipValue}>{platformStats.counts[key] ?? 0}</Text>
                <Text style={styles.statChipLabel}>{label}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <View style={styles.filterRow}>
        {FILTERS.map((f) => (
          <Pressable key={f.key} style={filter === f.key ? styles.chipActive : styles.chip} onPress={() => setFilter(f.key)}>
            <Text style={filter === f.key ? styles.chipActiveText : styles.chipText}>{f.label}{f.key === "pending" && pendingCount > 0 ? ` (${pendingCount})` : ""}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput style={styles.search} value={query} onChangeText={setQuery} placeholder="🔍 ابحث بالعنوان أو المالك..." placeholderTextColor={themeColors.textSubtle} />

      {rows.length === 0 ? (
        <Text style={styles.empty}>لا يوجد ريلز مطابق</Text>
      ) : (
        rows.map((r) => (
          <Pressable key={r.id} style={styles.row} onPress={() => setPreviewReel(r)}>
            {r.coverUrl ? (
              <Image source={{ uri: cldThumbnail(r.coverUrl) }} style={styles.thumb} contentFit="cover" transition={150} />
            ) : (
              <View style={[styles.thumb, { backgroundColor: r.color }]} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>{r.title}</Text>
              <Text style={styles.sub}>{r.owner} · {r.price} · 👁 {r.views.toLocaleString("ar-EG")}</Text>
              <View style={styles.rowFooter}>
                <StatusChip status={r.status} />
                {r.sharePlatforms.map((p) => (
                  <View key={p} style={styles.platformBadge}><Text style={styles.platformBadgeText}>{PLATFORM_LABELS[p] ?? p}</Text></View>
                ))}
              </View>
            </View>
            <View style={styles.actions}>
              {r.status !== "approved" && <ActionBtn label="قبول" bg="#dcfce7" fg="#166534" onPress={() => { void approve(r.id); }} />}
              {r.status !== "rejected" && <ActionBtn label="رفض" bg="#fee2e2" fg="#991b1b" onPress={() => askReason(r, "reject")} />}
              <ActionBtn label="حذف" bg={themeColors.isDark ? "#334155" : "#0f172a"} fg="white" onPress={() => askReason(r, "delete")} />
            </View>
          </Pressable>
        ))
      )}

      <Modal visible={!!previewReel} transparent animationType="fade" onRequestClose={() => setPreviewReel(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setPreviewReel(null)} />
        {previewReel && (
          <View style={styles.modalCard}>
            {/* ↔ الأدمن كان بيشوف الريلز فى المعاينة دي عن طريق <Video> من
                expo-av (المكتبة القديمة) — بينما باقي التطبيق (فيد الريلز
                الرئيسي، وشاشة إعادة بث اللايف) اتترقّى لـ expo-video من
                زمان بالظبط عشان يحل مشاكل التقطيع والتشغيل الغير سلس في
                expo-av (شوف تعليق الترقية فى ReelVideoPlayer.tsx). المعاينة
                هنا كانت الحتة الوحيدة المتبقية على المكتبة القديمة، فكان
                طبيعي إن تشغيلها هنا يبان أبطأ/مش سلس زي باقي التطبيق. */}
            {previewReel.videoUrl ? (
              <AdminReelVideo uri={previewReel.videoUrl} posterUrl={previewReel.coverUrl} style={styles.previewBox} />
            ) : previewReel.coverUrl ? (
              <Image source={{ uri: cldOptimized(previewReel.coverUrl) }} style={styles.previewBox} contentFit="cover" transition={150} />
            ) : (
              <View style={[styles.previewBox, { backgroundColor: previewReel.color, alignItems: "center", justifyContent: "center" }]}>
                <Text style={{ fontSize: 40 }}>🏠</Text>
              </View>
            )}
            <KV k="العنوان" v={previewReel.title} />
            <KV k="المالك" v={previewReel.owner} />
            <KV k="السعر" v={previewReel.price} />
            <KV k="المشاهدات" v={previewReel.views.toLocaleString("ar-EG")} />
            <KV k="الإعجابات" v={previewReel.likes.toLocaleString("ar-EG")} />
            <KV k="تحويلات واتساب" v={String(previewReel.wa)} />
            {previewReel.sharePlatforms.length > 0 && (
              <View style={{ marginTop: 6 }}>
                <Text style={styles.kvKey}>طلب النشر على</Text>
                <View style={[styles.rowFooter, { marginTop: 6 }]}>
                  {previewReel.sharePlatforms.map((p) => (
                    <View key={p} style={styles.platformBadge}><Text style={styles.platformBadgeText}>{PLATFORM_LABELS[p] ?? p}</Text></View>
                  ))}
                </View>
              </View>
            )}
            <View style={styles.modalActions}>
              {previewReel.sharePlatforms.length > 0 && (
                <ActionBtn label="تحميل الفيديو" bg="#eef2ff" fg="#4338ca" onPress={() => void downloadVideo(previewReel.videoUrl)} />
              )}
              {/* ↔ على iOS ما ينفعش Modal فوق Modal: نقفل المعاينة الأول ثم نفتح نافذة السبب بعد ما تتقفل. */}
              <ActionBtn label="قبول" bg="#dcfce7" fg="#166534" onPress={() => { const id = previewReel.id; setPreviewReel(null); void approve(id); }} />
              <ActionBtn label="رفض" bg="#fee2e2" fg="#991b1b" onPress={() => { const r = previewReel; setPreviewReel(null); setTimeout(() => askReason(r, "reject"), 350); }} />
              <ActionBtn label="حذف" bg={themeColors.isDark ? "#334155" : "#0f172a"} fg="white" onPress={() => { const r = previewReel; setPreviewReel(null); setTimeout(() => askReason(r, "delete"), 350); }} />
            </View>
          </View>
        )}
      </Modal>

      {/* ↔ نافذة السبب (اختيارى) للرفض والحذف — السبب بيوصل المعلن فى إشعار وبيظهر على كارت إعلانه (الرفض). */}
      <Modal visible={!!reasonFor} transparent animationType="fade" onRequestClose={() => setReasonFor(null)}><KeyboardAvoid style={{ flex: 1 }} mode="center">
        <Pressable style={styles.modalBackdrop} onPress={() => !busy && setReasonFor(null)} />
        {reasonFor && (
          <View style={styles.reasonCard}>
            <Text style={styles.reasonTitle}>{reasonFor.action === "reject" ? "رفض الريلز" : "حذف الريلز نهائيًا"}</Text>
            <Text style={styles.reasonSub} numberOfLines={2}>{reasonFor.title}</Text>
            <TextInput
              style={styles.reasonInput}
              value={reason}
              onChangeText={setReason}
              placeholder="اكتب السبب — يصل للمعلن في إشعار"
              placeholderTextColor={themeColors.textSubtle}
              multiline
              maxLength={300}
            />
            <View style={styles.reasonActions}>
              <Pressable style={styles.reasonCancel} onPress={() => setReasonFor(null)} disabled={busy}>
                <Text style={styles.reasonCancelText}>تراجع</Text>
              </Pressable>
              <Pressable style={[styles.reasonConfirm, busy && { opacity: 0.6 }]} onPress={() => { void confirmReason(); }} disabled={busy}>
                <Text style={styles.reasonConfirmText}>{busy ? "..." : reasonFor.action === "reject" ? "رفض" : "حذف"}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoid></Modal>

      <ConfirmModal
        visible={confirmTurnOff}
        title="تعطيل الموافقة المسبقة"
        text="بعد التعطيل سيُنشر كل إعلان جديد فورًا للجميع دون مراجعتك. يمكنك دائمًا رفض أو حذف أي ريلز لاحقًا. هل تريد المتابعة؟"
        confirmLabel="تعطيل"
        danger
        onCancel={() => setConfirmTurnOff(false)}
        onConfirm={confirmTurnOffApproval}
      />
    </View>
  );
}

function ActionBtn({ label, bg, fg, onPress }: { label: string; bg: string; fg: string; onPress: () => void }) {
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  return (
    <Pressable style={[styles.actionBtn, { backgroundColor: bg }]} onPress={onPress}>
      <Text style={[styles.actionBtnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

// ↔ عنصر منفصل (مش جوه AdminReels نفسه) لنفس السبب المكتوب فى
// ReelVideoPlayer.tsx: useVideoPlayer() هوك، ومينفعش يتنده شرطيًا — عزله
// هنا بيخليه يتعمله mount فقط لما previewReel.videoUrl يبقى موجود
// (المودال مفتوح على ريلز فيه فيديو فعلاً) وunmount تلقائيًا لما المودال
// يتقفل، فمفيش player شغال فى الخلفية من غير داعي.
//
// صورة الغلاف (posterUrl) بتتحط تحت الفيديو مباشرة (نفس أسلوب
// ReelCard.tsx بالظبط) عشان تبان فورًا من أول لحظة المودال يفتح بدل
// مربع فاضي لحد ما أول فريم من الفيديو يوصل.
function AdminReelVideo({ uri, posterUrl, style }: { uri: string; posterUrl: string | null; style: StyleProp<ViewStyle> }) {
  // ↔ فيديو Bunny: نتأكد من جاهزية الترميز ونختار المصدر الصحيح (HLS على الموبايل، أفضل MP4 متاح فعليًا على الويب)؛ أثناء المعالجة نعرض رسالة
  //   واضحة فوق صورة الغلاف بدل مشغّل أسود، ويبدأ التشغيل تلقائيًا فور الجاهزية. غير Bunny (Cloudinary القديم) كما كان.
  const playable = useBunnyPlayableUri(uri);
  if (playable.state !== "ready") {
    return (
      <View style={[style, { backgroundColor: "#000", overflow: "hidden" }]}>
        {!!posterUrl && <Image source={{ uri: cldOptimized(posterUrl) }} style={StyleSheet.absoluteFill} contentFit="cover" />}
        {playable.state === "processing" ? (
          <VideoProcessingNotice compact />
        ) : (
          <View style={{ ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)", padding: 16 }}>
            <Text style={{ color: "#fff", fontWeight: "900", textAlign: "center" }}>فشل ترميز الفيديو على Bunny</Text>
          </View>
        )}
      </View>
    );
  }
  return <AdminReelPlayer key={playable.uri} uri={playable.uri} posterUrl={posterUrl} style={style} />;
}

function AdminReelPlayer({ uri, posterUrl, style }: { uri: string; posterUrl: string | null; style: StyleProp<ViewStyle> }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });

  useEffect(() => {
    player.play();
  }, [player]);

  return (
    <View style={style}>
      {!!posterUrl && (
        <Image source={{ uri: cldOptimized(posterUrl) }} style={StyleSheet.absoluteFill} contentFit="cover" />
      )}
      <VideoView
        player={player as unknown as ComponentProps<typeof VideoView>["player"]}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
      />
    </View>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  return (
    <View style={styles.kvRow}>
      <Text style={styles.kvKey}>{k}</Text>
      <Text style={styles.kvVal}>{v}</Text>
    </View>
  );
}

// ↔ قاعدة تثيم الوسائط: previewBox (معاينة فيديو/صورة الإعلان قبل
// التحميل) لونها الاحتياطي بييجي من previewReel.color (بيانات، مش
// ثيم) — تفضل زي ما هي عمدًا.
function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { backgroundColor: themeColors.surface, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
    chipText: { fontSize: 12, fontWeight: "700", color: themeColors.textMuted },
    chipActive: { backgroundColor: themeColors.isDark ? "#334155" : "#0f172a", borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
    chipActiveText: { fontSize: 12, fontWeight: "700", color: "white" },
    search: { backgroundColor: themeColors.surface, borderWidth: 1, borderColor: themeColors.border, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 14, fontSize: 13, color: themeColors.text },
    empty: { textAlign: "center", color: themeColors.textSubtle, fontSize: 13, padding: 30 },
    row: { flexDirection: "row", gap: 10, backgroundColor: themeColors.card, borderRadius: 14, padding: 12, borderWidth: 1, borderColor: themeColors.border },
    thumb: { width: 44, height: 56, borderRadius: 8 },
    title: { fontSize: 12.5, fontWeight: "900", color: themeColors.text, marginBottom: 3 },
    sub: { fontSize: 11, color: themeColors.textSubtle, marginBottom: 6 },
    actions: { justifyContent: "center", gap: 6 },
    actionBtn: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 },
    actionBtnText: { fontSize: 10.5, fontWeight: "800" },
    modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(15,23,42,0.6)" },
    modalCard: { position: "absolute", left: 20, right: 20, top: "18%", backgroundColor: themeColors.card, borderRadius: 20, padding: 20, maxHeight: "70%" },
    previewBox: { width: "100%", aspectRatio: 1.4, borderRadius: 12, alignItems: "center", justifyContent: "center", marginBottom: 12, overflow: "hidden" },
    kvRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: themeColors.border },
    kvKey: { fontSize: 12, color: themeColors.textSubtle },
    kvVal: { fontSize: 12, fontWeight: "900", color: themeColors.text },
    modalActions: { flexDirection: "row", gap: 8, justifyContent: "flex-end", marginTop: 16, flexWrap: "wrap" },
    statsCard: { backgroundColor: themeColors.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: themeColors.border },
    approvalRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    approvalHint: { fontSize: 11.5, lineHeight: 18, color: themeColors.textSubtle, marginTop: -4 },
    pendingNote: { marginTop: 10, fontSize: 12.5, fontWeight: "900", color: "#B45309" },
    errorCard: { backgroundColor: themeColors.isDark ? "rgba(220,38,38,0.15)" : "#fef2f2", borderRadius: 12, padding: 12, gap: 8, borderWidth: 1, borderColor: "#fecaca" },
    errorText: { fontSize: 12, lineHeight: 19, color: "#991b1b", fontWeight: "700" },
    errorBtn: { alignSelf: "flex-start", backgroundColor: "#991b1b", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 7 },
    errorBtnText: { color: "white", fontSize: 12, fontWeight: "900" },
    reasonCard: { position: "absolute", left: 20, right: 20, top: "28%", backgroundColor: themeColors.card, borderRadius: 18, padding: 16, gap: 10 },
    reasonTitle: { fontSize: 15, fontWeight: "900", color: themeColors.text },
    reasonSub: { fontSize: 12.5, color: themeColors.textSubtle, lineHeight: 19 },
    reasonInput: { minHeight: 80, textAlignVertical: "top", backgroundColor: themeColors.surface, borderRadius: 12, padding: 12, fontSize: 13, color: themeColors.text, borderWidth: 1, borderColor: themeColors.border },
    reasonActions: { flexDirection: "row", gap: 10 },
    reasonCancel: { flex: 1, borderRadius: 999, paddingVertical: 11, alignItems: "center", borderWidth: 1, borderColor: themeColors.border },
    reasonCancelText: { fontSize: 13, fontWeight: "900", color: themeColors.textMuted },
    reasonConfirm: { flex: 1, borderRadius: 999, paddingVertical: 11, alignItems: "center", backgroundColor: "#dc2626" },
    reasonConfirmText: { fontSize: 13, fontWeight: "900", color: "white" },
    statsTitle: { fontSize: 12.5, fontWeight: "900", color: themeColors.text, marginBottom: 10 },
    statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    statChip: { backgroundColor: themeColors.surface, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14, alignItems: "center", minWidth: 74 },
    statChipValue: { fontSize: 16, fontWeight: "900", color: "#4338ca" },
    statChipLabel: { fontSize: 10.5, color: themeColors.textSubtle, marginTop: 2, fontWeight: "700" },
    rowFooter: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 2 },
    platformBadge: { backgroundColor: themeColors.isDark ? "rgba(99,102,241,0.18)" : "#eef2ff", borderRadius: 999, paddingVertical: 2, paddingHorizontal: 8 },
    platformBadgeText: { fontSize: 9.5, fontWeight: "900", color: "#4338ca" },
  });
}
