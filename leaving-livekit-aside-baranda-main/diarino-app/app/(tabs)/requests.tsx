import { useOffersTopBar } from "../../lib/hooks/useOffersTopBar";
import { requestTitle } from "../../lib/requestTitle";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { openNotificationItem } from "../../lib/notificationNavigation";
import { router, useLocalSearchParams } from "expo-router";
import { useHideOnScroll } from "../../lib/hooks/useHideOnScroll";
import { HideOnScrollHeader } from "../../components/shared/HideOnScrollHeader";
import { View, Text, Pressable, FlatList, StyleSheet, Alert, ActivityIndicator } from "react-native";
import Svg, { Path } from "react-native-svg";
import { PropertyRequest } from "../../data/mock-requests";
import { fmtPrice } from "../../lib/types";
import { PageTopBar } from "../../components/shared/PageTopBar";
import { openSettingsDrawer } from "../../lib/settingsDrawer";
import { RequestFilterModal, RequestFilters, DEFAULT_REQUEST_FILTERS } from "../../components/requests/RequestFilterModal";
import { MakeOfferModal } from "../../components/requests/MakeOfferModal";
import { RequestCommentsModal } from "../../components/requests/RequestCommentsModal";
import { NotificationsDropdown } from "../../components/notifications/NotificationsDropdown";
import { useNotifications } from "../../lib/hooks/useNotifications";
import { useFavorites } from "../../lib/hooks/useFavorites";
import { usePaginatedRequests, RequestPageFilters, useRequestById } from "../../lib/hooks/useRequests";
import { useSubmitRequestOffer, offerErrorCode } from "../../lib/hooks/usePropertyOffers";
import { showToast } from "../../components/shared/Toast";
import { useChatOnRequestsMap } from "../../lib/hooks/useContentSettings";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useThemeColors, ThemeColors } from "../../lib/hooks/useThemeColors";
import { ActionSheet } from "../../components/shared/ActionSheet";
import { ReportModal } from "../../components/shared/ReportModal";
import { formatLocationLine } from "../../lib/formatLocation";

// ↔ perf audit fix #2 (applied here per audit follow-up) — extracted +
// memoized card, id/item-parameterized callbacks, same pattern as
// app/(tabs)/index.tsx's ReelCard.
type RequestCardProps = {
  item: PropertyRequest;
  isFavorite: boolean;
  chatEnabled: boolean;
  onToggleFavorite: (requestId: string) => void;
  onReport: (item: PropertyRequest) => void;
  onMakeOffer: (item: PropertyRequest) => void;
  onOpenComments: (item: PropertyRequest) => void;
};

// ↔ v70: أيقونة صغيرة بجانب عنوان الطلب حسب نوع العقار (كما فى التصميم المعتمد).
const TYPE_ICON: Record<string, string> = { "شقة": "🏠", "فيلا": "🏡", "بنتهاوس": "🏙️", "تاون هاوس": "🏘️", "تجاري": "🏬", "إداري": "🏢", "طبي": "🏥", "أرض": "🌱" };

const RequestCard = memo(function RequestCard({ item, isFavorite, chatEnabled, onToggleFavorite, onReport, onMakeOffer, onOpenComments }: RequestCardProps) {
  const { t } = useLanguage();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);
  return (
    <Pressable
      style={styles.card}
      onLongPress={() => onReport(item)}
      delayLongPress={500}
    >
      {/* شريط أخضر رأسى عند بداية البطاقة (يمين فى العربية / يسار فى الإنجليزية) يبرز بداية كل طلب */}
      <View style={styles.accentBar} pointerEvents="none" />
      <View style={styles.cardTop}>
        <Text style={styles.cardTitle}>{TYPE_ICON[item.type] ?? "🏠"} {requestTitle(item.type, item.purpose, t)}</Text>
        <View style={styles.pricePill}>
          <Text style={styles.cardPrice}>{t("حتى")} {item.priceMax ? fmtPrice(item.priceMax) : "—"} {t("ج.م")} {item.purpose === "rent" ? t("/ شهر") : ""}</Text>
        </View>
      </View>
      <Text style={styles.cardLoc}>📍 {formatLocationLine(item.province, item.location, t, " - ", item.subArea)}</Text>
      <View style={styles.specsRow}>
        {item.rooms !== "-" && !!item.rooms && <Text style={styles.spec}>🛏 {item.rooms}</Text>}
        {item.baths !== "-" && !!item.baths && <Text style={styles.spec}>🛁 {item.baths}</Text>}
        {!!item.area && <Text style={styles.spec}>📐 {item.area} {t("م²")}</Text>}
      </View>
      <View style={styles.descRow}>
        <Text style={styles.desc}>{t(item.description)}</Text>
        <Pressable onPress={() => onToggleFavorite(item.id)} hitSlop={6}>
          <Svg width={16} height={16} viewBox="0 0 24 24" fill={isFavorite ? "#FBBF24" : "none"} stroke={isFavorite ? "#FBBF24" : "#9ca3af"} strokeWidth={2}>
            <Path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z" />
          </Svg>
        </Pressable>
      </View>
      {/* ↔ زر «تقديم عرض» (flex:1، النص بدون أى اقتصاص أو تقليم: numberOfLines=1 + flexShrink:0 + حشو أفقى) + زر «التعليقات». */}
      <View style={styles.actionsRow}>
        {chatEnabled ? (
          <Pressable style={styles.offerBtn} onPress={() => onMakeOffer(item)} accessibilityRole="button" accessibilityLabel={t("تقديم عرض")}>
            <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2}>
              <Path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
            </Svg>
            <Text style={styles.offerBtnText} numberOfLines={1}>{t("تقديم عرض")}</Text>
          </Pressable>
        ) : (
          <Text style={[styles.offersClosedText, { flex: 1 }]}>{t("صاحب الطلب مغلق للدردشة حاليًا")}</Text>
        )}
        <Pressable style={styles.commentsBtn} onPress={() => onOpenComments(item)} accessibilityRole="button" accessibilityLabel={t("التعليقات")}>
          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={themeColors.textMuted} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M21 11.5a8.4 8.4 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.4 8.4 0 01-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.4 8.4 0 013.8-.9h.5a8.5 8.5 0 018 8v.5z" />
          </Svg>
          <Text style={styles.commentsBtnText} numberOfLines={1}>{t("التعليقات")}{item.comments ? ` (${item.comments})` : ""}</Text>
        </Pressable>
      </View>
      <Text style={styles.offersCount}>{item.offers || 0} {t("عروض")}</Text>
    </Pressable>
  );
});

// ↔ page-requests / renderRequests() in app-viewer.html.
export default function RequestsScreen() {
  const hide = useHideOnScroll({ withTabBar: true });
  const { user } = useCurrentUser();
  const [filters, setFilters] = useState<RequestFilters>(DEFAULT_REQUEST_FILTERS);

  // ↔ real pagination (agreed plan) — filtering now happens server-side
  // via usePaginatedRequests, page size 20; useRequests() (the capped-at-300
  // list) is no longer used here on purpose.
  const pageFilters: RequestPageFilters = useMemo(() => ({
    province: filters.province || undefined,
    location: filters.location || undefined,
    type: filters.type,
    purpose: filters.purpose,
  }), [filters]);
  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage } = usePaginatedRequests(pageFilters);
  const filtered = useMemo(() => data?.pages.flat() ?? [], [data]);

  const submitRequestOffer = useSubmitRequestOffer();
  const { favoriteRequests, toggleFavoriteRequest } = useFavorites();
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [offerRequest, setOfferRequest] = useState<PropertyRequest | null>(null);
  // ↔ تعليقات الطلب: تُفتح من زر «التعليقات»، أو من إشعار تعليق/رد على طلب (…/requests?comments=<id>).
  const [commentsRequest, setCommentsRequest] = useState<PropertyRequest | null>(null);
  const { comments: commentsParam } = useLocalSearchParams<{ comments?: string }>();
  const { data: deepLinkedRequest } = useRequestById(commentsParam || null);
  useEffect(() => { if (deepLinkedRequest) setCommentsRequest(deepLinkedRequest); }, [deepLinkedRequest?.id]);
  // ↔ long-press on a request card → quick "الإبلاغ عن المحتوى" (reason
  // only, no link) that lands in the admin support center's "الإبلاغات" tab.
  const [reportSheetRequest, setReportSheetRequest] = useState<PropertyRequest | null>(null);
  const [reportModalRequest, setReportModalRequest] = useState<PropertyRequest | null>(null);

  const [notifMenuVisible, setNotifMenuVisible] = useState(false);
  const notifications = useNotifications();
  // ↔ أيقونة «العروض» جنب جرس الإشعارات + نقطتها الحمراء (منفصلة عن الجرس).
  const offersBar = useOffersTopBar();
  const { t } = useLanguage();
  const themeColors = useThemeColors();
  const styles = createStyles(themeColors);

  const { data: chatOnRequestsMap } = useChatOnRequestsMap(filtered.map((r) => r.requesterId));

  // ↔ perf audit fix #2 — stable callbacks + extracted renderItem.
  const handleToggleFavoriteRequest = useCallback((requestId: string) => toggleFavoriteRequest(requestId), [toggleFavoriteRequest]);
  const handleReportRequest = useCallback((item: PropertyRequest) => setReportSheetRequest(item), []);
  const handleMakeOffer = useCallback((item: PropertyRequest) => setOfferRequest(item), []);
  const handleOpenComments = useCallback((item: PropertyRequest) => setCommentsRequest(item), []);
  const renderItem = useCallback(
    ({ item }: { item: PropertyRequest }) => (
      <RequestCard
        item={item}
        isFavorite={favoriteRequests.has(item.id)}
        chatEnabled={chatOnRequestsMap?.get(item.requesterId) ?? true}
        onToggleFavorite={handleToggleFavoriteRequest}
        onReport={handleReportRequest}
        onMakeOffer={handleMakeOffer}
        onOpenComments={handleOpenComments}
      />
    ),
    [favoriteRequests, chatOnRequestsMap, handleToggleFavoriteRequest, handleReportRequest, handleMakeOffer, handleOpenComments]
  );

  // ↔ submitOffer(): العرض على الطلب بقى بيتسجّل على الخادم (request_offers) وبيفتح المحادثة ويبعت الرسالة الأولى —
  //   فيظهر فى صفحة «العروض» (عروض الطلبات) ولدى الأدمن. الواتساب/السعر/الرسالة بيتحققوا على الخادم كمان.
  async function submitOffer(message: string, price: string, whatsapp: string) {
    if (!offerRequest || !user) return;
    const r = offerRequest;

    if (r.requesterId === user.id) {
      Alert.alert(t("لا يمكنك تقديم عرض على طلبك الخاص"));
      setOfferRequest(null);
      return;
    }

    const num = price ? Number(price) : null;
    submitRequestOffer.mutate(
      { targetId: r.id, price: num && Number.isFinite(num) && num > 0 ? num : null, message, whatsapp },
      {
        onSuccess: ({ chatId }) => {
          setOfferRequest(null);
          showToast(t("تم إرسال عرضك لصاحب الطلب"));
          if (chatId) router.push(`/chat/${chatId}`);
        },
        onError: (err) => {
          const code = offerErrorCode(err);
          if (code === "rate_limited") Alert.alert(t("قدّمت عروضًا كثيرة، انتظر قليلًا ثم حاول مرة أخرى"));
          else if (code === "own_request") Alert.alert(t("لا يمكنك تقديم عرض على طلبك الخاص"));
          else Alert.alert(t("تعذر إرسال العرض"), t("حاول مرة أخرى."));
        },
      }
    );
  }

  return (
    <View style={styles.container}>
      <HideOnScrollHeader hide={hide}>
      <PageTopBar
        title="الطلبات"
        notifBadgeCount={notifications.totalUnread}
        onOpenNotifications={() => setNotifMenuVisible(true)}
        onOpenOffers={offersBar.onOpenOffers}
        offersBadge={offersBar.offersBadge}
        onOpenSettings={openSettingsDrawer}
      />

      <View style={styles.filterBar}>
        <Pressable style={styles.filterPill} onPress={() => setFilterModalVisible(true)}>
          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2}>
            <Path d="M4 6h16M7 12h10M10 18h4" />
          </Svg>
          <Text style={styles.filterPillText}>{t("فلترة")}</Text>
        </Pressable>
      </View>
      </HideOnScrollHeader>

      <FlatList
        data={filtered}
        keyExtractor={(r) => r.id}
        onScroll={hide.onScroll}
        scrollEventThrottle={16}
        style={hide.scrollStyle}
        contentContainerStyle={[{ padding: 14, gap: 14, paddingBottom: 120 }, hide.contentStyle]}
        onEndReached={() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color="#22A652" style={{ marginVertical: 16 }} /> : null}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator color="#22A652" style={{ marginTop: 60 }} />
          ) : (
            <View style={styles.empty}><Text style={styles.emptyText}>{t("لا توجد طلبات")}</Text></View>
          )
        }
        renderItem={renderItem}
      />

      <RequestFilterModal
        visible={filterModalVisible}
        value={filters}
        onApply={setFilters}
        onClose={() => setFilterModalVisible(false)}
      />

      <RequestCommentsModal request={commentsRequest} onClose={() => { setCommentsRequest(null); if (commentsParam) router.setParams({ comments: undefined }); }} />

      <MakeOfferModal
        visible={!!offerRequest}
        request={offerRequest}
        onClose={() => setOfferRequest(null)}
        onSubmit={submitOffer}
      />

      <ActionSheet
        visible={!!reportSheetRequest}
        onClose={() => setReportSheetRequest(null)}
        items={[
          {
            key: "report",
            label: t("الإبلاغ عن هذا الطلب"),
            danger: true,
            icon: (props) => <Svg {...props}><Path d="M4 22V4" /><Path d="M4 4h13l-2 4 2 4H4" /></Svg>,
            onPress: () => setReportModalRequest(reportSheetRequest),
          },
        ]}
      />
      <ReportModal
        visible={!!reportModalRequest}
        onClose={() => setReportModalRequest(null)}
        quickMode
        targetType="request"
        targetId={reportModalRequest?.id ?? ""}
        targetTitle={reportModalRequest ? `${reportModalRequest.type} - ${reportModalRequest.location}` : ""}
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
    container: { flex: 1, backgroundColor: themeColors.background },
    filterBar: { paddingHorizontal: 14, paddingTop: 12 },
    filterPill: { flexDirection: "row", alignSelf: "flex-start", alignItems: "center", gap: 6, backgroundColor: "#22A652", borderRadius: 999, paddingVertical: 8, paddingHorizontal: 16 },
    filterPillText: { color: "white", fontSize: 12, fontWeight: "900" },
    empty: { alignItems: "center", paddingTop: 60 },
    emptyText: { color: themeColors.textSubtle, fontSize: 13, fontWeight: "800" },
    // ↔ v70: بطاقة منفصلة وواضحة: أبيض نقى + حد ناعم + ظل خفيف + زوايا 16 (لا تندمج مع خلفية الصفحة).
    card: {
      backgroundColor: themeColors.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: themeColors.isDark ? themeColors.border : "#E2E8F0",
      shadowColor: "#000", shadowOpacity: themeColors.isDark ? 0 : 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: themeColors.isDark ? 0 : 2, overflow: "hidden",
    },
    accentBar: { position: "absolute", start: 0, top: 14, width: 5, height: 34, backgroundColor: "#22A652", borderTopEndRadius: 4, borderBottomEndRadius: 4 },
    pricePill: { backgroundColor: themeColors.isDark ? "rgba(34,197,94,0.16)" : "#E8F6EC", borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12 },
    cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
    cardTitle: { flexShrink: 1, fontSize: 14.5, fontWeight: "900", color: themeColors.text, textAlign: "left" },
    cardPrice: { fontSize: 12, fontWeight: "900", color: themeColors.isDark ? "#86EFAC" : "#15803D" },
    cardLoc: { fontSize: 11.5, color: themeColors.textSubtle, marginBottom: 8 },
    specsRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
    spec: { fontSize: 10.5, fontWeight: "800", color: themeColors.textMuted, backgroundColor: themeColors.surface, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 8 },
    descRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 12 },
    desc: { flex: 1, fontSize: 12, color: themeColors.textMuted, lineHeight: 18 },
    actionsRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    // ↔ إصلاح اقتصاص «تقديم عرض»: الزر flex:1 بحد أدنى للعرض، والنص flexShrink:0 مع حشو أفقى وارتفاع سطر صريح (خطوط عربية ثقيلة 900 كانت تُقتطع حرفها الأخير على بعض الأجهزة).
    offerBtn: { flex: 1, minWidth: 130, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#22A652", borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14 },
    offerBtnText: { color: "white", fontWeight: "900", fontSize: 13, lineHeight: 20, paddingHorizontal: 4, flexShrink: 0, textAlign: "center" },
    commentsBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: themeColors.surface, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14 },
    commentsBtnText: { color: themeColors.textMuted, fontWeight: "800", fontSize: 12.5, lineHeight: 20, paddingHorizontal: 2 },
    offersClosedText: { textAlign: "center", fontSize: 11, color: themeColors.textSubtle, fontWeight: "700", paddingVertical: 10 },
    offersCount: { textAlign: "center", fontSize: 10.5, color: themeColors.textSubtle, marginTop: 8 },
  });
}
