import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { trackSignal } from "../../../lib/recommendation/store";
import { DeepLinkSessionGate } from "../../../components/shared/DeepLinkSessionGate";
import { buildReelLink } from "../../../lib/shareLinks";
import { router, useLocalSearchParams } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { usePiPActive, usePiPTransition, isPiPTransition } from "../../../lib/pipState";
import { logShare } from "../../../lib/analyticsTracking";
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Share, FlatList, ViewToken, ListRenderItemInfo } from "react-native";
import Svg, { Path } from "react-native-svg";
import { MAX_PINNED_PROPERTIES, useMyProperties, usePropertyDetail } from "../../../lib/hooks/useProperties";
import { Property, priceShareSuffix } from "../../../lib/types";
import { demoProperties } from "../../../lib/demoData";
import { orderSellerListings } from "../../../lib/listingOrder";
import { reelPagingProps } from "../../../lib/reelPaging";
import { SnapCell } from "../../../components/reel/SnapCell";
import { useReelHeight } from "../../../lib/uiConstants";
import { useReelPreferences } from "../../../lib/hooks/useReelPreferences";
import { useReelSheetLocked } from "../../../lib/reelSheetLock";
import { ReelCard } from "../../../components/reel/ReelCard";
import { useFollows } from "../../../lib/hooks/useFollows";
import { useFavorites } from "../../../lib/hooks/useFavorites";
import { useLikes } from "../../../lib/hooks/useLikes";
import { useCompareSelection } from "../../../lib/hooks/useCompareSelection";
import { showToast } from "../../../components/shared/Toast";
import { ReelOptionsSheet } from "../../../components/reel/ReelOptionsSheet";
import { isBunnyUrl } from "../../../lib/bunny";
import { ReportModal } from "../../../components/shared/ReportModal";
import { useLanguage } from "../../../lib/hooks/useLanguage";
import { useReelPlaylist } from "../../../lib/reelPlaylist";
import { PRELOAD_DWELL_MS, WARM_DEBOUNCE_MS, isNearActiveIndex } from "../../../lib/reelPreload";
import { warmReelVideos } from "../../../lib/reelWarmup";
import { useThemeColors, ThemeColors } from "../../../lib/hooks/useThemeColors";

// ↔ إصلاح "الضغط على عقار فى صفحة البحث كان بيودّي لصفحة التفاصيل
// العادية (تمرير + وصف + أزرار تواصل) بدل تجربة الريل الكاملة (فيديو
// بشاشة كاملة + الأيقونات الجانبية زي اللايك/المشاركة/المتابعة + شريط
// الـ seek) اللي موجودة فى تبويب الريلز": بدل ما نغيّر شاشة
// app/property/[id].tsx نفسها (مستخدمة فى أكتر من 15 مكان فى التطبيق
// كصفحة تفاصيل عادية — تغييرها كان هيكسر كل الاستخدامات التانية دي)،
// عملنا شاشة جديدة منفصلة هنا بتعرض نفس مكوّن <ReelCard> المستخدم
// بالظبط فى تبويب الريلز (app/(tabs)/index.tsx) لعقار واحد بس — نفس
// الشكل والتفاعل بالظبط، من غير ما نلمس أي استخدام قديم لصفحة التفاصيل
// العادية فى باقي الشاشات. ReelCard نفسه بيحدد ارتفاعه الكامل لوحده
// (useReelHeight) فمحتاجينش أي FlatList أو حاوية بارتفاع محسوب يدويًا.
//
// ↔ تصفّح ريلات معلن (من صفحة المعلن أو «إعلاناتي» فى إدارة الحساب): لو
// اتبعت ?sellerId=<id> الشاشة بتعرض ريلات المعلن ده كلها فى قائمة رأسية بتبدأ
// من الريل اللى اتضغط عليه — السحب لأعلى بينقل للريل اللى بعده مباشرة والسحب
// لأسفل للى قبله، من غير تخطّى (lib/reelPaging.ts). من غير sellerId (مثلًا من
// البحث) بتعرض ريل واحد زى الأول.
export default function PropertyReelScreen() {
  // ↔ رابط المشاركة بيفتح الريل مباشرة: نضمن جلسة (ضيف لو لزم) قبل قراءة البيانات.
  return (
    <DeepLinkSessionGate>
      <PropertyReelContent />
    </DeepLinkSessionGate>
  );
}

function PropertyReelContent() {
  const { id, sellerId, list, details, comments } = useLocalSearchParams<{ id: string; sellerId?: string; list?: string; details?: string; comments?: string }>();
  const sellerIdParam = Array.isArray(sellerId) ? sellerId[0] : sellerId;
  const listParam = Array.isArray(list) ? list[0] : list;
  // ↔ تصفّح نتائج البحث ريل بريل (?list=search) — القائمة بتيجي من lib/reelPlaylist.ts.
  if (listParam === "search" && id) return <PlaylistReelsViewer listKey="search" startId={id} />;
  if (sellerIdParam && id) return <SellerReelsViewer sellerId={sellerIdParam} startId={id} />;
  // ↔ ?details=1 (من إشعارات الإعجاب/الحفظ): الريل يفتح شغّال ولوحة التفاصيل مفتوحة تحته.
  const detailsParam = Array.isArray(details) ? details[0] : details;
  // ↔ ?comments=1 (من إشعارات التعليقات/الردود): الريل يفتح شغّال ولوحة التعليقات مفتوحة تحته.
  const commentsParam = Array.isArray(comments) ? comments[0] : comments;
  return <SingleReelScreen id={id} openDetails={detailsParam === "1"} openComments={commentsParam === "1"} />;
}

function goBackOrHome() {
  if (router.canGoBack()) router.back();
  else router.replace("/(tabs)/search");
}

function SellerReelsViewer({ sellerId, startId }: { sellerId: string; startId: string }) {
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const { data, isLoading } = useMyProperties(sellerId);
  const items = useMemo(
    () => orderSellerListings([...(data ?? []), ...demoProperties.filter((p) => p.seller.id === sellerId)], MAX_PINNED_PROPERTIES),
    [data, sellerId]
  );
  // ↔ نثبّت نقطة البداية عند أول تحميل — غير كده أى refetch (ترتيب أو حذف) كان هيقفز بالقائمة.
  const initialIndexRef = useRef<number | null>(null);
  if (initialIndexRef.current === null && items.length > 0) {
    initialIndexRef.current = items.findIndex((p) => p.id === startId);
  }

  if (isLoading && items.length === 0) {
    return (
      <View style={styles.notFound}>
        <ActivityIndicator size="large" color="#22A652" />
      </View>
    );
  }
  // الريل مش ضمن قائمة المعلن (غير معتمد/محذوف...) ← نرجع للعرض المنفرد.
  if (initialIndexRef.current === null || initialIndexRef.current < 0) return <SingleReelScreen id={startId} />;
  return <ReelsPager items={items} startIndex={initialIndexRef.current} />;
}

// ↔ تصفّح قائمة تشغيل (نتائج البحث): الترتيب بيتثبّت لحظة الفتح (فأى تحديث/إعادة جلب مايحرّكش الريل النشط)،
// والنتائج الجديدة (الصفحات التالية) بتتضاف فى الآخر فقط. لو القائمة مش موجودة (مثلًا تحديث صفحة الويب)
// أو العقار مش فيها، بيفتح الريل المنفرد زى الأول.
function PlaylistReelsViewer({ listKey, startId }: { listKey: string; startId: string }) {
  const playlist = useReelPlaylist(listKey);
  const orderRef = useRef<string[]>([]);
  const byIdRef = useRef<Map<string, Property>>(new Map());
  const startIndexRef = useRef<number | null>(null);

  for (const p of playlist.items) {
    byIdRef.current.set(p.id, p);
    if (!orderRef.current.includes(p.id)) orderRef.current.push(p.id);
  }
  const items = orderRef.current.map((pid) => byIdRef.current.get(pid)!).filter(Boolean);
  if (startIndexRef.current === null && items.length > 0) {
    startIndexRef.current = items.findIndex((p) => p.id === startId);
  }
  if (startIndexRef.current === null || startIndexRef.current < 0) return <SingleReelScreen id={startId} />;
  return <ReelsPager items={items} startIndex={startIndexRef.current} onEndReached={playlist.loadMore ?? undefined} />;
}

function ReelsPager({ items, startIndex, onEndReached }: { items: Property[]; startIndex: number; onEndReached?: () => void }) {
  const { t } = useLanguage();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const reelHeight = useReelHeight();
  const { autoAdvance } = useReelPreferences();
  const { followedIds, toggleFollow } = useFollows();
  const { favoriteProperties, toggleFavoriteProperty } = useFavorites();
  const { likedIds, toggleLike } = useLikes();
  const compareSelection = useCompareSelection();
  const commentsLocked = useReelSheetLocked();
  // ↔ إصلاح "الريل بيكمّل شغال لما أفتح صفحة المعلن": شاشة الريل بتفضل متركّبة تحت صفحة المعلن (Stack)، فالريل النشط
  // لازم يوقف (فيديو + موسيقى + سلايد شو) لما الشاشة تفقد التركيز ويكمّل من نفس النقطة لما نرجع (نفس أسلوب تبويب الريلز).
  const isFocused = useIsFocused();
  const pipUi = usePiPActive(); // ↔ PiP: نخفى زر الإغلاق من النافذة العائمة
  const pipTransition = usePiPTransition();
  // ↔ سحب المستخدم أثناء فترة استقرار PiP يُحترم (لا نشدّه للريل القديم)؛ بتتصفّر عند دخول PiP وتُستهلك عند أول إعادة ضبط.
  const userScrolledRef = useRef(false);
  useEffect(() => { if (pipTransition) userScrolledRef.current = false; }, [pipTransition]);

  const [activeIndex, setActiveIndex] = useState(startIndex);
  const activeIndexRef = useRef(startIndex);
  const [detailsOpenId, setDetailsOpenId] = useState<string | null>(null);
  const [reportProperty, setReportProperty] = useState<Property | null>(null);
  const [optionsProperty, setOptionsProperty] = useState<Property | null>(null);
  const listRef = useRef<FlatList<Property>>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    // ↔ أثناء PiP وفترة استقرار الأبعاد بعد الخروج منه: نتجاهل تغيّر الريل «المرئى» (النافذة بتصغّر/بتوسّع الشاشة) فيفضل نفس الريل نشط.
    if (isPiPTransition() && !userScrolledRef.current) return;
    if (viewableItems.length > 0 && viewableItems[0].index != null) {
      activeIndexRef.current = viewableItems[0].index;
      setActiveIndex(viewableItems[0].index);
    }
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;

  // ↔ إعادة ضبط المحاذاة بعد تغيّر الارتفاع/الرجوع من PiP: الريل النشط يستقر تمامًا فى منتصف الشاشة بلا انقسام بين ريلين.
  useEffect(() => {
    if (pipTransition || reelHeight <= 0) return;
    if (userScrolledRef.current) { userScrolledRef.current = false; return; }
    const go = () => listRef.current?.scrollToOffset({ offset: reelHeight * activeIndexRef.current, animated: false });
    go();
    const t1 = setTimeout(go, 120);
    const t2 = setTimeout(go, 450);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [pipTransition, reelHeight]);

  // ↔ التحميل المسبق الموفّر لرصيد Bunny (نفس قواعد تبويب الريلز — lib/reelPreload.ts): مشغّل الريل التالى (+1) والذى يليه (+2) فقط، +2 بعد أن
  //   يستقر المستخدم على الريل الحالى PRELOAD_DWELL_MS، ولا مشغّل للريلز السابقة ولا لما بعد +2 (كانت النافذة ±3 أى 7 مشغّلات).
  //   وتسخين الـ CDN لأول ~5–8ث من +1 و+2 بعد WARM_DEBOUNCE_MS (أول تشغيل بلا تأخير). باقى الفيديو لا يُسحب إلا عند المشاهدة الفعلية.
  const [settledIndex, setSettledIndex] = useState(activeIndex);
  useEffect(() => {
    if (settledIndex === activeIndex) return;
    const id = setTimeout(() => setSettledIndex(activeIndex), PRELOAD_DWELL_MS);
    return () => clearTimeout(id);
  }, [activeIndex, settledIndex]);
  const warmedOnceRef = useRef(false);
  useEffect(() => {
    if (!items.length) return;
    const id = setTimeout(() => {
      warmedOnceRef.current = true;
      warmReelVideos(items, activeIndex + 1, 2);
    }, warmedOnceRef.current ? WARM_DEBOUNCE_MS : 0);
    return () => clearTimeout(id);
  }, [items, activeIndex]);

  const handleReelFinished = useCallback(() => {
    if (!autoAdvance) return;
    const idx = activeIndexRef.current;
    if (idx >= itemsRef.current.length - 1) return;
    listRef.current?.scrollToOffset({ offset: reelHeight * (idx + 1), animated: true });
  }, [autoAdvance, reelHeight]);

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<Property>) => (
      <SnapCell height={reelHeight}>
        <ReelCard
          property={item}
          index={index}
          isActive={isFocused && index === activeIndex}
          isNearActive={isNearActiveIndex(index, activeIndex, settledIndex)}
          isFollowing={followedIds.has(item.seller.id)}
          isFavorite={favoriteProperties.has(item.id)}
          isLiked={likedIds.has(item.id)}
          isComparing={compareSelection.isSelected(item.id)}
          detailsOpen={index === activeIndex && detailsOpenId === item.id}
          onCloseDetails={() => setDetailsOpenId(null)}
          onOpenDetails={(propertyId) => setDetailsOpenId(propertyId)}
          onOpenSeller={(sid) => router.push(`/seller/${sid}`)}
          onToggleFollow={(sid) => toggleFollow(sid)}
          onToggleFavorite={(propertyId) => toggleFavoriteProperty(propertyId)}
          onToggleLike={(propertyId) => toggleLike(propertyId)}
          onToggleCompare={(propertyId) => {
            const result = compareSelection.toggle(propertyId);
            if (result === "full") showToast(t(`تقدر تقارن حتى ${compareSelection.max} عقارات بس`));
          }}
          onShare={(p) => { trackSignal("share", p); logShare(p.id); Share.share({ message: `${p.title}${priceShareSuffix(p.price)}\n${buildReelLink(p.id)}` }); }}
          onReport={(p) => setOptionsProperty(p)}
          onFinished={handleReelFinished}
        />
      </SnapCell>
    ),
    [isFocused, reelHeight, activeIndex, settledIndex, detailsOpenId, followedIds, favoriteProperties, likedIds, compareSelection, toggleFollow, toggleFavoriteProperty, toggleLike, handleReelFinished, t]
  );

  return (
    <View style={styles.container}>
      <FlatList
        ref={listRef}
        data={items}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        extraData={{ isFocused, activeIndex, settledIndex, detailsOpenId, followedIds, favoriteProperties, likedIds, ids: compareSelection.ids }}
        {...reelPagingProps(reelHeight)}
        scrollEnabled={!detailsOpenId && !commentsLocked}
        showsVerticalScrollIndicator={false}
        initialScrollIndex={startIndex}
        onScrollBeginDrag={() => { if (isPiPTransition()) userScrolledRef.current = true; }}
        onEndReached={onEndReached}
        onEndReachedThreshold={1.5}
        getItemLayout={(_, index) => ({ length: reelHeight, offset: reelHeight * index, index })}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        // ↔ نفس نافذة تبويب الريلز (البوستر/الواجهة ± 3؛ أما مشغّلات الفيديو فبـ isNearActiveIndex: +1 و+2 فقط)، وبدون removeClippedSubviews (كان بيسبّب ريلز سودا/معلّقة على أندرويد).
        windowSize={7}
        initialNumToRender={2}
        maxToRenderPerBatch={3}
        removeClippedSubviews={false}
      />

      {!pipUi && <Pressable style={styles.closeBtn} onPress={goBackOrHome} hitSlop={8}>
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.5}>
          <Path d="M6 6l12 12M18 6L6 18" />
        </Svg>
      </Pressable>}

      <ReelOptionsSheet
        visible={!!optionsProperty}
        onClose={() => setOptionsProperty(null)}
        onOpenReport={() => setReportProperty(optionsProperty)}
        hasMusic={!!optionsProperty?.music}
        showQuality={isBunnyUrl(optionsProperty?.media?.find((m) => m.type === "video")?.url)}
      />
      <ReportModal
        visible={!!reportProperty}
        onClose={() => setReportProperty(null)}
        quickMode
        targetType="property"
        targetId={reportProperty?.id ?? ""}
        targetTitle={reportProperty?.title ?? ""}
      />
    </View>
  );
}

function SingleReelScreen({ id, openDetails = false, openComments = false }: { id: string | undefined; openDetails?: boolean; openComments?: boolean }) {
  const { t } = useLanguage();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const { data: property, isLoading } = usePropertyDetail(id);

  const { followedIds, toggleFollow } = useFollows();
  const { favoriteProperties, toggleFavoriteProperty } = useFavorites();
  const { likedIds, toggleLike } = useLikes();
  const compareSelection = useCompareSelection();
  const isFocused = useIsFocused();
  const pipUi = usePiPActive(); // ↔ PiP: نخفى زر الإغلاق من النافذة العائمة // ↔ نفس إصلاح ReelsPager: الريل يقف لما صفحة المعلن (أو أى صفحة) تتفتح فوقه

  const [detailsOpen, setDetailsOpen] = useState(openDetails);
  const [reportVisible, setReportVisible] = useState(false);
  const [optionsVisible, setOptionsVisible] = useState(false); // ↔ v78: ••• يفتح القائمة أولًا

  if (isLoading) {
    return (
      <View style={styles.notFound}>
        <ActivityIndicator size="large" color="#22A652" />
      </View>
    );
  }

  if (!property) {
    return (
      <View style={styles.notFound}>
        <Text style={styles.notFoundText}>{t("هذا العقار لم يعد متاحًا")}</Text>
        <Pressable style={styles.backBtn} onPress={goBackOrHome}>
          <Text style={styles.backBtnText}>{t("رجوع")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ReelCard
        property={property}
        index={0}
        isActive={isFocused}
        isNearActive
        isFollowing={followedIds.has(property.seller.id)}
        isFavorite={favoriteProperties.has(property.id)}
        isLiked={likedIds.has(property.id)}
        isComparing={compareSelection.isSelected(property.id)}
        detailsOpen={detailsOpen}
        onCloseDetails={() => setDetailsOpen(false)}
        onOpenDetails={() => setDetailsOpen(true)}
        initialCommentsOpen={openComments}
        onOpenSeller={(sellerId) => router.push(`/seller/${sellerId}`)}
        onToggleFollow={(sellerId) => toggleFollow(sellerId)}
        onToggleFavorite={(propertyId) => toggleFavoriteProperty(propertyId)}
        onToggleLike={(propertyId) => toggleLike(propertyId)}
        onToggleCompare={(propertyId) => {
          const result = compareSelection.toggle(propertyId);
          if (result === "full") showToast(t(`تقدر تقارن حتى ${compareSelection.max} عقارات بس`));
        }}
        onShare={(p) => { trackSignal("share", p); logShare(p.id); Share.share({ message: `${p.title}${priceShareSuffix(p.price)}\n${buildReelLink(p.id)}` }); }}
        onReport={() => setOptionsVisible(true)}
      />

      {!pipUi && <Pressable style={styles.closeBtn} onPress={goBackOrHome} hitSlop={8}>
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.5}>
          <Path d="M6 6l12 12M18 6L6 18" />
        </Svg>
      </Pressable>}

      <ReelOptionsSheet
        visible={optionsVisible}
        onClose={() => setOptionsVisible(false)}
        onOpenReport={() => setReportVisible(true)}
        hasMusic={!!property.music}
        showQuality={isBunnyUrl(property.media?.find((m) => m.type === "video")?.url)}
      />
      <ReportModal
        visible={reportVisible}
        onClose={() => setReportVisible(false)}
        quickMode
        targetType="property"
        targetId={property.id}
        targetTitle={property.title}
      />
    </View>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: "#000" },
    notFound: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, backgroundColor: themeColors.background },
    notFoundText: { fontSize: 14, fontWeight: "800", color: themeColors.textMuted },
    backBtn: { backgroundColor: "#22A652", borderRadius: 999, paddingVertical: 10, paddingHorizontal: 24 },
    backBtnText: { color: "white", fontWeight: "900" },
    // ↔ zIndex 60: أعلى من أي عنصر داخلي فى ReelCard (أعلى قيمة عندهم 50
    // فى ReelCard.tsx نفسه) عشان زرار الإغلاق يفضل ظاهر فوق كل حاجة.
    closeBtn: {
      position: "absolute", top: 50, left: 14, width: 32, height: 32, borderRadius: 16,
      backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center", zIndex: 60,
    },
  });
}
