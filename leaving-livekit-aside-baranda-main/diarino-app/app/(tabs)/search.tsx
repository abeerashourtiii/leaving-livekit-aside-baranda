import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { logSearchFilters } from "../../lib/analyticsTracking";
import { trackSearch } from "../../lib/recommendation/store";
import { openNotificationItem } from "../../lib/notificationNavigation";
import { router } from "expo-router";
import { Animated, View, Text, TextInput, Pressable, FlatList, StyleSheet, ActivityIndicator } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { barsHidden, createBarsScrollHandler, resetBars } from "../../lib/barsVisibility";
import Svg, { Circle, Path } from "react-native-svg";
import { usePaginatedProperties, usePropertiesInRadius, usePropertiesInBounds, PropertyPageFilters } from "../../lib/hooks/useProperties";
import { useDebouncedValue } from "../../lib/hooks/useDebouncedValue";
import { useCompareSelection } from "../../lib/hooks/useCompareSelection";
import { showToast } from "../../components/shared/Toast";
import { Property } from "../../lib/types";
import { PageTopBar } from "../../components/shared/PageTopBar";
import { openSettingsDrawer } from "../../lib/settingsDrawer";
import { useOffersTopBar } from "../../lib/hooks/useOffersTopBar";
import { SearchFilterModal, SearchFilters, DEFAULT_SEARCH_FILTERS } from "../../components/search/SearchFilterModal";
import { SaveAlertModal } from "../../components/search/SaveAlertModal";
import { useSavedSearchAlerts } from "../../lib/hooks/useSavedSearchAlerts";
import { GeoSearchModal, GeoPoint } from "../../components/search/GeoSearchModal";
// ↔ IMPORTANT: no ".native" suffix — an explicit ".native" import forces
// Metro to bundle PropertiesMapView.native.tsx into the WEB build too,
// which used to pull react-native-maps into the web bundle and break it.
// The extensionless import lets Metro resolve the right platform file
// (.native.tsx on Android/iOS, .web.tsx on web) automatically.
import { PropertiesMapView } from "../../components/search/PropertiesMapView";
import { NotificationsDropdown } from "../../components/notifications/NotificationsDropdown";
import { useNotifications } from "../../lib/hooks/useNotifications";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { LatLng, boundingBox, pointInPolygon } from "../../lib/geo";
import { useActiveAdBanners } from "../../lib/hooks/useAdBanners";
import { AdBannerCarousel } from "../../components/menu/AdBannerCarousel";
import { FeaturedAdsStrip } from "../../components/featured/FeaturedAdsStrip";
import { SearchTrustBadges } from "../../components/search/SearchTrustBadges";
import { insertRepeatedAds } from "../../lib/adPackages";
import { useRepeatedAds } from "../../lib/hooks/useRepeatedAds";
import { SponsoredPill } from "../../components/property/SponsoredPill";
import { AdGridCard, AD_GRID_MAX_WIDTH } from "../../components/property/AdGridCard";
import { cardPreviewUri } from "../../lib/cardPreview";
import { usePreviewController } from "../../lib/hooks/usePreviewController";
import { useFeaturedAds } from "../../lib/hooks/useFeaturedAds";
import { matchesSearchFilters } from "../../lib/sponsorMatch";
import { useCardPreviewAllowed } from "../../lib/hooks/useCardPreviewAllowed";
import { setReelPlaylist } from "../../lib/reelPlaylist";
import { SponsoredAd, useActiveSponsoredAds } from "../../lib/hooks/useSponsoredAds";
import { SEARCH_GAPS, insertSponsored, toRows } from "../../lib/sponsoredAds";
import { SponsoredSearchCard } from "../../components/sponsored/SponsoredSearchCard";

// ↔ v69: شبكة «أحدث الإعلانات» بكروت أصغر وأكثر توازنًا: هوامش 12 على الجانبين وفراغ 10 بين الكروت وزوايا ناعمة (14) ونسبة 3:4 بدل 2:3.
const HOME_GRID_GAP = 10;
const HOME_GRID_PAD = 12;
const HOME_CARD_ASPECT = 0.75;

type SearchResultCardProps = {
  previewUri?: string | null;
  featured?: boolean;
  preview: Pick<ReturnType<typeof usePreviewController>, "register" | "play" | "stop" | "finish">;
  item: Property;
  index: number;
  isComparing: boolean;
  onOpenDetails: (propertyId: string) => void;
  onToggleCompare: (propertyId: string) => void;
};

// ↔ v66: طريقة عرض النتائج = الشبكة فقط (كارتان طوليان متلاصقان بأسلوب YouTube Shorts) لجميع المستخدمين؛ أُلغى عرض القائمة وشريط «طريقة العرض» (وإن كان فى الجهاز اختيار قديم محفوظ يُتجاهل).
type ResultsLayout = "grid";

const SearchResultCard = memo(function SearchResultCard({ item, index, isComparing, onOpenDetails, onToggleCompare, layout, previewUri, preview, featured }: SearchResultCardProps & { layout: ResultsLayout }) {
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  const { t } = useLanguage();
  const { register, play, stop, finish } = preview;
  const hasVideo = item.isActive !== false && !item.closedType && !!cardPreviewUri(item);
  const ref = useCallback((node: View | null) => register(item.id, index, hasVideo ? node : null), [register, item.id, index, hasVideo]);
  return (
    <View ref={ref} collapsable={false} style={{ flex: 1, flexDirection: "row" }}>
    <AdGridCard
      item={item}
      index={index}
      variant={layout}
      rounded
      aspect={HOME_CARD_ASPECT}
      previewUri={previewUri}
      onPreviewDone={finish}
      // ↔ v77: اللمس/التركيز يشغّل معاينة هذا الكارت (ثانيتان)؛ الضغط المطوّل معاينة بلا فتح؛ الفتح يوقفها أولًا.
      unstable_pressDelay={120}
      onPressIn={() => { if (hasVideo) play(item.id); }}
      onHoverIn={() => { if (hasVideo) play(item.id); }}
      onFocus={() => { if (hasVideo) play(item.id); }}
      onLongPress={() => {}}
      delayLongPress={450}
      // ↔ الإعلان المميز يظهر هنا كإعلان عادى بلا شارة — الشارة داخل شريط «إعلانات مميزة». أما «الإعلان المكرر» (باقات الإعلانات) فيحمل شارة «ممول» (shared/SponsoredPill).
      onPress={() => { stop(item.id); onOpenDetails(item.id); }}
      bottomStart={(item as { repeatKey?: string }).repeatKey ? <SponsoredPill /> : featured ? <View style={styles.featuredPill}><Text style={styles.featuredPillText}>★ {t("مميز")}</Text></View> : undefined}
      topStart={
        <Pressable
          style={[styles.compareBadge, isComparing && styles.compareBadgeActive]}
          onPress={(e) => {
            e.stopPropagation();
            onToggleCompare(item.id);
          }}
          hitSlop={6}
        >
          <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={isComparing ? "white" : "#111827"} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M4 8a2 2 0 012-2h8a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V8z" />
            <Path d="M8 6V4a2 2 0 012-2h8a2 2 0 012 2v10a2 2 0 01-2 2h-2" />
          </Svg>
        </Pressable>
      }
    />
    </View>
  );
});

export default function SearchScreen() {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_SEARCH_FILTERS);
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [alertModalVisible, setAlertModalVisible] = useState(false);
  const { createAlert } = useSavedSearchAlerts();
  const [geoModalVisible, setGeoModalVisible] = useState(false);
  const [geoPoint, setGeoPoint] = useState<GeoPoint>(null);
  const [notifMenuVisible, setNotifMenuVisible] = useState(false);
  const notifications = useNotifications();
  // ↔ أيقونة «العروض» (🏷️) بجانب الجرس كباقى الصفحات الرئيسية: نفس الوجهة (/offers) ونفس نقطة الرسائل الجديدة، والضيف يُوجَّه لتسجيل الدخول.
  const offersBar = useOffersTopBar();
  const { t, language } = useLanguage();
  const compareSelection = useCompareSelection();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);

  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [drawMode, setDrawMode] = useState(false);
  const [drawnPoints, setDrawnPoints] = useState<LatLng[]>([]);
  const [appliedPolygon, setAppliedPolygon] = useState<LatLng[] | null>(null);

  // ↔ بانرات «المساحة الإعلانية» (ad_banners) تظهر أعلى النتائج. أما «إعلانات مميزة» فمكوّن مستقل (FeaturedAdsStrip) بمصدره الخاص (sponsored_reels نوع in_feed).
  const { data: adBanners } = useActiveAdBanners();

  const debouncedQuery = useDebouncedValue(query, 400);
  const pageFilters: PropertyPageFilters = useMemo(() => ({
    purpose: filters.purpose,
    type: filters.type,
    provinces: filters.provinces,
    regions: filters.regions,
    priceMin: filters.priceMin,
    priceMax: filters.priceMax,
    areaMin: filters.areaMin,
    areaMax: filters.areaMax,
    minRooms: filters.minRooms,
    query: debouncedQuery,
  }), [filters, debouncedQuery]);

  // ↔ البحث يؤثر فى توصيات الريلز: بعد ما يستقر نص البحث/الفلتر ~1.5 ثانية نسجّل (النوع/الغرض/المحافظة + الكلمات المطابقة) كإشارة اهتمام.
  const settledQuery = useDebouncedValue(query, 1500);
  const lastSearchSignalRef = useRef("");
  useEffect(() => {
    const key = JSON.stringify([settledQuery.trim(), filters.type, filters.purpose, filters.provinces]);
    if (key === lastSearchSignalRef.current) return;
    lastSearchSignalRef.current = key;
    trackSearch({ query: settledQuery, type: filters.type, purpose: filters.purpose, provinces: filters.provinces });
  }, [settledQuery, filters.type, filters.purpose, filters.provinces]);

  const normalQuery = usePaginatedProperties(pageFilters);
  const radiusQuery = usePropertiesInRadius(pageFilters, geoPoint);
  const polygonBounds = useMemo(() => (appliedPolygon ? boundingBox(appliedPolygon) : null), [appliedPolygon]);
  // ↔ B9: كل الفلاتر النشطة (pageFilters) تُمرَّر لبحث المضلع، لا purpose/type فقط.
  const { data: boundsResult, isLoading: isLoadingBounds } = usePropertiesInBounds(polygonBounds, pageFilters);
  const boundsProperties = boundsResult?.items;

  const polygonResults = useMemo(() => {
    if (!appliedPolygon || !boundsProperties) return [];
    return boundsProperties.filter((p) => p.lat != null && p.lng != null && pointInPolygon({ lat: p.lat, lng: p.lng }, appliedPolygon));
  }, [boundsProperties, appliedPolygon]);

  // ↔ B9: لو المنطقة فيها أكثر من 500 إعلان نُنبّه (كان القطع صامتًا).
  useEffect(() => {
    if (appliedPolygon && boundsResult?.truncated) showToast(t("تم عرض أول 500 نتيجة فقط فى هذه المنطقة. صغّر المنطقة أو أضف فلاتر لتضييق البحث."));
  }, [appliedPolygon, boundsResult?.truncated]);

  const isLoading = appliedPolygon ? isLoadingBounds : geoPoint ? radiusQuery.isLoading : normalQuery.isLoading;
  const isFetchingNextPage = geoPoint ? radiusQuery.isFetchingNextPage : normalQuery.isFetchingNextPage;
  const hasNextPage = appliedPolygon ? false : geoPoint ? radiusQuery.hasNextPage : normalQuery.hasNextPage;
  const fetchNextPage = geoPoint ? radiusQuery.fetchNextPage : normalQuery.fetchNextPage;

  const results: Property[] = useMemo(() => {
    if (appliedPolygon) return polygonResults;
    if (geoPoint) return radiusQuery.data?.pages.flat() ?? [];
    return normalQuery.data?.pages.flat() ?? [];
  }, [appliedPolygon, polygonResults, geoPoint, radiusQuery.data, normalQuery.data]);

  // ↔ v77: عند البحث/الفلترة بمحافظة أو منطقة أو نص: يختفى شريط «إعلانات مميزة»، وتتصدر مميزات النطاق النتائج ثم العادية.
  const isAreaSearch = !appliedPolygon && !geoPoint && (filters.provinces.length > 0 || filters.regions.length > 0 || !!debouncedQuery.trim());
  const { ads: areaFeatured } = useFeaturedAds({ provinces: filters.provinces, regions: filters.regions, query: debouncedQuery });
  const featuredFirst = useMemo(
    () => (isAreaSearch ? areaFeatured.map((a) => a.property).filter((p) => matchesSearchFilters(p, filters)) : []),
    [isAreaSearch, areaFeatured, filters]
  );
  const featuredIds = useMemo(() => new Set(featuredFirst.map((p) => p.id)), [featuredFirst]);
  const orderedResults = useMemo(
    () => (featuredFirst.length ? [...featuredFirst, ...results.filter((p) => !featuredIds.has(p.id))] : results),
    [featuredFirst, featuredIds, results]
  );

  const mapRegion = useMemo(() => {
    if (geoPoint) return { latitude: geoPoint.lat, longitude: geoPoint.lng, latitudeDelta: (geoPoint.radiusKm / 80) || 0.2, longitudeDelta: (geoPoint.radiusKm / 80) || 0.2 };
    const withCoords = results.find((p) => p.lat != null && p.lng != null);
    return withCoords
      ? { latitude: withCoords.lat!, longitude: withCoords.lng!, latitudeDelta: 0.3, longitudeDelta: 0.3 }
      : { latitude: 30.0444, longitude: 31.2357, latitudeDelta: 3, longitudeDelta: 3 };
  }, [geoPoint, results]);

  function toggleDrawMode() {
    if (drawMode) {
      if (drawnPoints.length >= 3) {
        setAppliedPolygon(drawnPoints);
        setGeoPoint(null);
      } else {
        showToast(t("ارسم ٣ نقاط على الأقل لتحديد منطقة"));
        return;
      }
    } else {
      setAppliedPolygon(null);
      setDrawnPoints([]);
      setViewMode("map");
    }
    setDrawMode((v) => !v);
  }

  function clearPolygon() {
    setAppliedPolygon(null);
    setDrawnPoints([]);
  }

  const activeFilterCount =
    (filters.purpose !== "all" ? 1 : 0) +
    (filters.type !== "all" ? 1 : 0) +
    filters.provinces.length +
    (filters.minRooms > 0 ? 1 : 0) +
    (filters.priceMin > 0 || Number.isFinite(filters.priceMax) ? 1 : 0) +
    (filters.areaMin > 0 || Number.isFinite(filters.areaMax) ? 1 : 0);

  // ↔ تصفّح ريل بريل بين نتائج البحث (زى صفحة المعلن وإعلاناتي): النتائج الحالية بتتحط فى reelPlaylist
  // وشاشة الريل بتفتح بـ ?list=search فتعرض نفس النتائج بسحب رأسى. النتائج بتتحدّث لحظيًا (صفحات أكتر).
  const loadMoreResults = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);
  useEffect(() => {
    setReelPlaylist("search", { items: orderedResults, hasMore: !!hasNextPage, loadMore: hasNextPage ? loadMoreResults : null });
  }, [orderedResults, hasNextPage, loadMoreResults]);
  const handleOpenDetails = useCallback((propertyId: string) => {
    router.push(`/property/${propertyId}/reel?list=search`);
  }, []);
  const handleToggleCompare = useCallback(
    (propertyId: string) => {
      const result = compareSelection.toggle(propertyId);
      if (result === "full") showToast(t(`تقدر تقارن حتى ${compareSelection.max} عقارات بس`));
    },
    [compareSelection, t]
  );
  // ↔ الإعلان المميز يبقى فى قائمة النتائج العادية فى مكانه الطبيعى بدون أى شارة (الشارة داخل شريط «إعلانات مميزة» فقط).
  // ↔ الكارت الأخير المنفرد فى الصف بقى بنص الصف بدل الصف كله (lib/gridPadding.ts).
  // ↔ «الإعلان المكرر» (باقتا سوبر/إيليت): يُدرج مرة كل 15 كارت فى صفحة البحث فقط (ولا يظهر فى الريلز أبدًا) — يتبع محافظة/منطقة/نص البحث الحاليين،
  //   ولا يُدرج مع بحث الخريطة/الدائرة (نفس شرط شريط «إعلانات مميزة»).
  const repeatedAds = useRepeatedAds({ provinces: filters.provinces, regions: filters.regions, query: debouncedQuery }, !appliedPolygon && !geoPoint);
  const displayResults = useMemo(() => insertRepeatedAds(orderedResults, repeatedAds), [orderedResults, repeatedAds]);
  // ↔ «إعلان ممول»: بعد أول 6 كروت ثم كل 4–6 بالتناوب، بعرض الصفحة، ويظهر مع كل الفلاتر (غير مرتبط بالمحافظة أو المنطقة).
  const { ads: searchAds, rotation: adRotation } = useActiveSponsoredAds("search");
  const resultRows = useMemo(() => {
    const complete = !isLoading && !hasNextPage && displayResults.length > 0; // بلا نتائج تبقى رسالة «لا توجد نتائج» كما هى
    return toRows(insertSponsored<Property, SponsoredAd>(displayResults, searchAds, SEARCH_GAPS, adRotation, complete), 2);
  }, [displayResults, searchAds, adRotation, isLoading, hasNextPage]);

  // ↔ v77: معاينة واحدة فقط (usePreviewController)، وتُعطَّل خارج الصفحة أو فى الخريطة أو مع فتح مشغّل/نافذة.
  const previewAllowed = useCardPreviewAllowed();
  const focused = useIsFocused();
  const [featuredOpen, setFeaturedOpen] = useState(false);
  const controller = usePreviewController(previewAllowed && focused && viewMode === "list" && !featuredOpen && !filterModalVisible && !geoModalVisible && !alertModalVisible && !notifMenuVisible);
  const { register, play, stop, finish, active, schedule } = controller;
  const preview = useMemo(() => ({ register, play, stop, finish }), [register, play, stop, finish]); // ثابت حتى لا تُعاد رسم كل الكروت
  useEffect(() => { schedule(600); }, [resultRows, schedule]);

  const renderItem = useCallback(
    ({ item, index }: { item: Property | null; index: number }) => item === null ? (
      <View style={{ flex: 1 }} />
    ) : (
      <SearchResultCard
        item={item}
        index={index}
        layout="grid"
        isComparing={compareSelection.isSelected(item.id)}
        onOpenDetails={handleOpenDetails}
        onToggleCompare={handleToggleCompare}
        preview={preview}
        featured={featuredIds.has(item.id)}
        previewUri={active?.id === item.id ? cardPreviewUri(item) : null}
      />
    ),
    [compareSelection, handleOpenDetails, handleToggleCompare, preview, active, featuredIds]
  );

  // ↔ إخفاء/إظهار الأشرطة أثناء السكرول (بأسلوب YouTube Shorts): الشريط العلوى + شريط البحث والفلترة (+ مؤشرات الموقع) ينزلقون للأعلى،
  //   والشريط السفلى للتطبيق للأسفل، ويعودون فور التمرير للأعلى أو الوصول لبداية القائمة. فى وضع الخريطة تبقى ثابتة.
  const isFocused = useIsFocused();
  const [barsH, setBarsH] = useState(0);
  const barsOverlay = viewMode !== "map";
  const barsHRef = useRef(0);
  barsHRef.current = barsH;
  const onListScroll = useMemo(() => createBarsScrollHandler(() => barsHRef.current), []);
  useEffect(() => { if (!isFocused) resetBars(); }, [isFocused]);
  useEffect(() => { resetBars(); }, [viewMode]);
  useEffect(() => resetBars, []);
  const barsTranslateY = useMemo(() => barsHidden.interpolate({ inputRange: [0, 1], outputRange: [0, -(barsH + 4)] }), [barsH]);

  return (
    <View style={styles.container}>
      <Animated.View
        onLayout={(e) => setBarsH(e.nativeEvent.layout.height)}
        style={barsOverlay ? [styles.barsOverlay, { transform: [{ translateY: barsTranslateY }] }] : undefined}
      >
      <PageTopBar
        title="الرئيسية"
        notifBadgeCount={notifications.totalUnread}
        onOpenNotifications={() => setNotifMenuVisible(true)}
        onOpenOffers={offersBar.onOpenOffers}
        offersBadge={offersBar.offersBadge}
        onOpenSettings={openSettingsDrawer}
      />

      <View style={styles.searchBar}>
        <View style={styles.inputWrap}>
          <View style={styles.inputIcon}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth={2}>
              <Circle cx={11} cy={11} r={7} /><Path d="M21 21l-4.3-4.3" />
            </Svg>
          </View>
          <TextInput
            style={styles.input}
            value={query}
            onChangeText={setQuery}
            placeholder={t("ابحث بالحي أو المنطقة، نوع العقار ...")}
            placeholderTextColor={themeColors.textSubtle}
          />
        </View>
        <Pressable
          style={[styles.geoBtn, geoPoint && styles.geoBtnActive]}
          onPress={() => setGeoModalVisible(true)}
        >
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={geoPoint ? "white" : "#22A652"} strokeWidth={2}>
            <Circle cx={12} cy={12} r={3} /><Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </Svg>
        </Pressable>
        <Pressable style={styles.filterBtn} onPress={() => setFilterModalVisible(true)}>
          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2}>
            <Path d="M4 6h16M7 12h10M10 18h4" />
          </Svg>
          <Text style={styles.filterBtnText}>{t("فلترة")}</Text>
          {activeFilterCount > 0 && (
            <View style={styles.filterCountBadge}><Text style={styles.filterCountText}>{activeFilterCount}</Text></View>
          )}
        </Pressable>
        <Pressable style={styles.alertBtn} onPress={() => setAlertModalVisible(true)}>
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#22A652" strokeWidth={2}>
            <Path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" />
          </Svg>
        </Pressable>
        <Pressable
          style={[styles.mapToggleBtn, viewMode === "map" && styles.mapToggleBtnActive]}
          onPress={() => setViewMode((v) => (v === "list" ? "map" : "list"))}
        >
          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={viewMode === "map" ? "white" : "#22A652"} strokeWidth={2}>
            <Path d="M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4z" /><Path d="M8 2v16M16 6v16" />
          </Svg>
        </Pressable>
      </View>

      {viewMode === "map" && (
        <View style={styles.mapToolbar}>
          <Pressable style={[styles.drawBtn, drawMode && styles.drawBtnActive]} onPress={toggleDrawMode}>
            <Text style={[styles.drawBtnText, drawMode && styles.drawBtnTextActive]}>
              {drawMode
                    ? (language === "en"
                        ? `Done (${drawnPoints.length} ${drawnPoints.length === 1 ? "point" : "points"})` // ↔ EN: مفرد/جمع (1 point / 5 points)
                        : t(`تم الرسم (${drawnPoints.length} نقطة)`))
                    : t("ارسم منطقة اهتمام")}
            </Text>
          </Pressable>
          {appliedPolygon && (
            <Pressable style={styles.drawClearBtn} onPress={clearPolygon}>
              <Text style={styles.drawClearBtnText}>{t("مسح المنطقة")}</Text>
            </Pressable>
          )}
        </View>
      )}

      {geoPoint && !appliedPolygon && (
        <View style={styles.geoIndicatorRow}>
          <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#22A652" strokeWidth={2}>
            <Circle cx={12} cy={12} r={3} /><Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </Svg>
          <Text style={styles.geoIndicatorText}>
            {t("البحث ضمن")} {geoPoint.radiusKm} {t("كم")} {t("من النقطة المحددة")}
          </Text>
          <Pressable onPress={() => setGeoPoint(null)} hitSlop={6}>
            <Text style={styles.geoIndicatorClear}>✕</Text>
          </Pressable>
        </View>
      )}
      {appliedPolygon && (
        <View style={styles.geoIndicatorRow}>
          <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="#22A652" strokeWidth={2}>
            <Path d="M3 3l7 3 4-2 7 4v13l-7-4-4 2-7-3z" />
          </Svg>
          <Text style={styles.geoIndicatorText}>
            {t("البحث ضمن المنطقة المرسومة")} · {results.length} {t("نتيجة")}
          </Text>
          {/* ↔ إصلاح "مفيش طريقة توصل بيها للعقارات جوه المنطقة المرسومة":
              قبل كده بعد إنهاء الرسم كانت الشاشة بتفضل فى وضع الخريطة من
              غير أي زرار يوديك لعرض النتائج — فعليًا مفيش طريقة توصل بيها
              للعقارات. زرار "عرض النتائج" ده بيحوّل لوضع القائمة (نفس
              الاستخدام العادي المُجرَّب والشغّال، بيسمح بالدخول لأي عقار
              عادي)، وبيظهر بس والشاشة لسه فى وضع الخريطة (مفيش داعي له
              فى وضع القائمة أصلًا). */}
          {viewMode === "map" && results.length > 0 && (
            <Pressable style={styles.viewResultsBtn} onPress={() => setViewMode("list")} hitSlop={6}>
              <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.2}>
                <Path d="M4 6h16M4 12h16M4 18h7" />
              </Svg>
              <Text style={styles.viewResultsBtnText}>{t("عرض النتائج")}</Text>
            </Pressable>
          )}
          <Pressable onPress={clearPolygon} hitSlop={6}>
            <Text style={styles.geoIndicatorClear}>✕</Text>
          </Pressable>
        </View>
      )}

      </Animated.View>

      {viewMode === "map" ? (
        <PropertiesMapView
          properties={results}
          initialRegion={mapRegion}
          drawMode={drawMode}
          polygonPoints={drawMode ? drawnPoints : appliedPolygon ?? undefined}
          onMapPress={(point: LatLng) => setDrawnPoints((prev) => [...prev, point])}
        />
      ) : (
        <FlatList
          // ↔ صفوف جاهزة (كارتان للشبكة / كارت للقائمة / بطاقة إعلان ممول بعرض الصفحة) — ويبقى المحتوى الأعلى كما هو عند تبديل العرض.
          data={resultRows}
          keyExtractor={(row, i) => {
            if (row.kind === "ad") return `ad-${row.ad.id}-${row.n}`;
            const p = row.items[0];
            return p ? ((p as { repeatKey?: string }).repeatKey ?? p.id) : `row-${i}`;
          }}
          onScroll={(e) => { onListScroll(e.nativeEvent.contentOffset.y); schedule(); }}
          scrollEventThrottle={16}
          contentContainerStyle={{ gap: HOME_GRID_GAP, paddingTop: barsH + 10, paddingBottom: 110 }}
          onEndReached={() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            <View>
              {/* ↔ ٣ شارات ثقة (صفحة البحث فقط) ثم شريط «إعلانات مميزة» مباشرة بعد شريط البحث والفلترة؛ الشريط يتبع محافظة/منطقة/نص البحث ولا يظهر مع البحث بالخريطة/الموقع. */}
              <SearchTrustBadges />
              {!appliedPolygon && !geoPoint && !isAreaSearch && (
                <FeaturedAdsStrip onOpenChange={setFeaturedOpen} />
              )}
              {/* ↔ إعلانات «المساحة الإعلانية» (من صفحة القائمة) بعرض الصفحة وبنفس مقاسها، وتظهر مع كل الفلاتر. */}
              {adBanners && adBanners.length > 0 ? (
                <View style={{ marginBottom: 2, marginTop: 10 }}>
                  <AdBannerCarousel banners={adBanners} fullBleed />
                </View>
              ) : null}
              {/* ↔ v69: فاصل «أحدث الإعلانات» بين «إعلانات مميزة» وشبكة الإعلانات العادية. */}
              {resultRows.length > 0 && (
                <Text style={[styles.latestTitle, { color: themeColors.text }]}>{isAreaSearch ? t("نتائج البحث") : t("أحدث الإعلانات")}</Text>
              )}
            </View>
          }
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color="#22A652" style={{ marginVertical: 16 }} /> : null}
          ListEmptyComponent={
            isLoading ? (
              <ActivityIndicator color="#22A652" style={{ marginTop: 60 }} />
            ) : (
              <View style={styles.empty}>
                <Svg width={48} height={48} viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth={1.5}>
                  <Circle cx={11} cy={11} r={7} /><Path d="M21 21l-4.3-4.3" />
                </Svg>
                <Text style={styles.emptyText}>{t("لا توجد نتائج")}</Text>
                {/* ↔ البحث بالموقع بلا نتائج: نوضّح أن البحث ضمن النطاق المحدد، ونتيح توسيعه (10/25/50 كم) أو إلغاء البحث بالموقع بنقرة واحدة. */}
                {geoPoint && !appliedPolygon && (
                  <View style={styles.geoEmptyBox}>
                    <Text style={styles.geoEmptyText}>
                      {t("تم البحث ضمن")} {geoPoint.radiusKm} {t("كم")} {t("من النقطة المحددة ولم نجد نتائج مطابقة.")}
                    </Text>
                    <View style={styles.geoEmptyBtns}>
                      {[10, 25, 50].filter((r) => r > geoPoint.radiusKm).map((r) => (
                        <Pressable key={r} style={styles.geoEmptyBtn} onPress={() => setGeoPoint({ ...geoPoint, radiusKm: r })} accessibilityRole="button">
                          <Text style={styles.geoEmptyBtnText}>{t("توسيع إلى")} {r} {t("كم")}</Text>
                        </Pressable>
                      ))}
                      <Pressable style={[styles.geoEmptyBtn, styles.geoEmptyBtnGhost]} onPress={() => setGeoPoint(null)} accessibilityRole="button">
                        <Text style={[styles.geoEmptyBtnText, { color: themeColors.text }]}>{t("إلغاء البحث بالموقع")}</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            )
          }
          renderItem={({ item: row, index: rowIndex }) => row.kind === "ad" ? (
            <View style={{ marginVertical: 12 }}>
              <SponsoredSearchCard ad={row.ad} fullBleed />
            </View>
          ) : (
            <View style={{ flexDirection: "row", gap: HOME_GRID_GAP, width: "100%", maxWidth: AD_GRID_MAX_WIDTH, alignSelf: "center", paddingHorizontal: HOME_GRID_PAD }}>
              {row.items.map((item, col) => (
                <Fragment key={item ? ((item as { repeatKey?: string }).repeatKey ?? item.id) : `filler-${col}`}>
                  {renderItem({ item, index: rowIndex * 2 + col })}
                </Fragment>
              ))}
            </View>
          )}
          extraData={renderItem}
        />
      )}

      <SearchFilterModal
        visible={filterModalVisible}
        value={filters}
        onApply={(f) => { setFilters(f); logSearchFilters(f); }}
        onClose={() => setFilterModalVisible(false)}
      />

      <SaveAlertModal
        visible={alertModalVisible}
        onClose={() => setAlertModalVisible(false)}
        filters={filters}
        onSave={(finishType) => createAlert({
          province: filters.provinces.length === 1 ? filters.provinces[0] : null,
          type: filters.type,
          priceMax: filters.priceMax,
          finishType,
        })}
      />

      <GeoSearchModal
        visible={geoModalVisible}
        value={geoPoint}
        onApply={setGeoPoint}
        onClose={() => setGeoModalVisible(false)}
      />

      <NotificationsDropdown
        visible={notifMenuVisible}
        onClose={() => setNotifMenuVisible(false)}
        filter={notifications.filter}
        onSetFilter={notifications.setFilter}
        items={notifications.visibleItems}
        onMarkAllRead={notifications.markAllRead}
        onItemPress={(index) => {
          const item = notifications.visibleItems[index];
          notifications.markItemRead(notifications.activeCat, index);
          setNotifMenuVisible(false);
          openNotificationItem(item);
        }}
      />

    </View>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    latestTitle: { fontSize: 19, fontWeight: "900", textAlign: "left", paddingHorizontal: 14, marginTop: 18, marginBottom: 12 },
    container: { flex: 1, backgroundColor: themeColors.background },
    barsOverlay: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10, backgroundColor: themeColors.background },
    sponsoredCard: { height: 90, borderRadius: 14, overflow: "hidden", backgroundColor: themeColors.surface },
    sponsoredCardImg: { ...StyleSheet.absoluteFillObject },
    sponsoredCardOverlay: {
      position: "absolute", left: 0, right: 0, bottom: 0, padding: 10,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    sponsoredBadge: {
      alignSelf: "flex-start", backgroundColor: "#22A652", color: "white", fontSize: 10, fontWeight: "900",
      paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, marginBottom: 4, overflow: "hidden",
    },
    sponsoredCardTitle: { color: "white", fontSize: 13, fontWeight: "800" },
    searchBar: { flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
    inputWrap: { flex: 1, position: "relative", justifyContent: "center" },
    inputIcon: { position: "absolute", left: 12, zIndex: 1 },
    input: { backgroundColor: themeColors.surface, borderRadius: 12, paddingVertical: 10, paddingLeft: 34, paddingRight: 12, fontSize: 13, color: themeColors.text },
    filterBtn: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#22A652", borderRadius: 12, paddingHorizontal: 14, position: "relative" },
    filterBtnText: { color: "white", fontSize: 12, fontWeight: "900" },
    alertBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: themeColors.isDark ? "rgba(34,166,82,0.18)" : "#ecfdf5", alignItems: "center", justifyContent: "center" },
    mapToggleBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: themeColors.isDark ? "rgba(34,166,82,0.18)" : "#ECFDF5", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#22A652" },
    mapToggleBtnActive: { backgroundColor: "#22A652" },
    mapToolbar: { flexDirection: "row", gap: 8, paddingHorizontal: 14, marginBottom: 8 },
    drawBtn: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: 10, backgroundColor: themeColors.card, borderWidth: 1, borderColor: "#22A652" },
    drawBtnActive: { backgroundColor: "#22A652" },
    drawBtnText: { fontSize: 12, fontWeight: "800", color: "#22A652" },
    drawBtnTextActive: { color: "white" },
    drawClearBtn: { alignItems: "center", justifyContent: "center", paddingHorizontal: 14, borderRadius: 10, backgroundColor: themeColors.isDark ? "rgba(239,68,68,0.15)" : "#fef2f2" },
    drawClearBtnText: { fontSize: 12, fontWeight: "800", color: "#ef4444" },
    geoBtn: { width: 40, alignItems: "center", justifyContent: "center", backgroundColor: themeColors.isDark ? "rgba(34,166,82,0.18)" : "#ECFDF5", borderRadius: 12, borderWidth: 1, borderColor: "#22A652" },
    geoBtnActive: { backgroundColor: "#22A652" },
    geoIndicatorRow: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: themeColors.isDark ? "rgba(34,166,82,0.18)" : "#ECFDF5", marginHorizontal: 14, marginBottom: 8, borderRadius: 10, paddingVertical: 7, paddingHorizontal: 10 },
    geoIndicatorText: { flex: 1, fontSize: 11, fontWeight: "800", color: themeColors.isDark ? "#6EE7B7" : "#065F46" },
    geoIndicatorClear: { color: themeColors.isDark ? "#6EE7B7" : "#065F46", fontSize: 13, fontWeight: "900" },
    viewResultsBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#22A652", borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 },
    viewResultsBtnText: { color: "white", fontSize: 10.5, fontWeight: "900" },
    filterCountBadge: { position: "absolute", top: -6, right: -6, backgroundColor: "#ef4444", borderRadius: 999, minWidth: 18, height: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, borderWidth: 2, borderColor: themeColors.background },
    filterCountText: { color: "white", fontSize: 9.5, fontWeight: "900" },
    empty: { alignItems: "center", paddingTop: 70, gap: 10 },
    emptyText: { fontSize: 14, fontWeight: "900", color: themeColors.textMuted },
    geoEmptyBox: { alignItems: "center", gap: 10, marginTop: 6, paddingHorizontal: 24 },
    geoEmptyText: { fontSize: 12.5, fontWeight: "700", color: themeColors.textMuted, textAlign: "center", lineHeight: 19 },
    geoEmptyBtns: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
    geoEmptyBtn: { backgroundColor: "#22A652", borderRadius: 999, paddingVertical: 9, paddingHorizontal: 16 },
    geoEmptyBtnGhost: { backgroundColor: "transparent", borderWidth: 1, borderColor: themeColors.border },
    geoEmptyBtnText: { color: "white", fontSize: 12.5, fontWeight: "900" },
    card: { flex: 1, backgroundColor: themeColors.card, borderRadius: 14, overflow: "hidden" },
    cardMedia: { height: 120, position: "relative" },
    purposeBadge: { position: "absolute", top: 8, right: 8, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8 },
    compareBadge: {
      width: 26, height: 26, borderRadius: 8,
      backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center",
    },
    featuredPill: { backgroundColor: "rgba(217,119,6,0.96)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
    featuredPillText: { color: "white", fontSize: 10, fontWeight: "900" },
    compareBadgeActive: { backgroundColor: "#22A652" },
    purposeBadgeText: { color: "white", fontSize: 9.5, fontWeight: "900" },
    cardInfo: { padding: 10 },
    cardType: { fontSize: 10.5, fontWeight: "800", color: themeColors.textSubtle, marginBottom: 3 },
    cardPrice: { fontSize: 13.5, fontWeight: "900", color: "#22A652", marginBottom: 4 },
    cardLocation: { fontSize: 10.5, color: themeColors.textSubtle, marginBottom: 6 },
    cardMetaRow: { flexDirection: "row", gap: 8 },
    cardMeta: { fontSize: 10, fontWeight: "800", color: themeColors.textMuted },
  });
}