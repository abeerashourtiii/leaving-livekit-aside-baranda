import { VideoDataMeterBadge } from "../../components/admin/VideoDataMeterBadge";
import { useOffersTopBar } from "../../lib/hooks/useOffersTopBar";
import { buildReelLink } from "../../lib/shareLinks";
import { FILTER_RESET_AFTER_MS, clearResumeReel, peekResumeReel, saveResumeReel, shouldRestoreReelNow } from "../../lib/sessionRestore";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openNotificationItem } from "../../lib/notificationNavigation";
import { router } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { View, FlatList, StyleSheet, ViewToken, Share, ListRenderItemInfo, AppState, NativeSyntheticEvent, NativeScrollEvent, Platform } from "react-native";
import { useEdgeToEdgeStatusBarOnFocus } from "../../lib/hooks/useEdgeToEdgeStatusBar";
import { usePaginatedProperties, usePropertiesByIds, PropertyPageFilters } from "../../lib/hooks/useProperties";
import { priceShareSuffix } from "../../lib/types";
import { ReelCard } from "../../components/reel/ReelCard";
import { ReelsHeader } from "../../components/reel/ReelsHeader";
import { ReelFilterModal, ReelFilter } from "../../components/reel/ReelFilterModal";
import { NotificationsDropdown } from "../../components/notifications/NotificationsDropdown";
import { useNotifications } from "../../lib/hooks/useNotifications";
import { useFavorites } from "../../lib/hooks/useFavorites";
import { useFollows } from "../../lib/hooks/useFollows";
import { useLikes } from "../../lib/hooks/useLikes";
import { useCompareSelection } from "../../lib/hooks/useCompareSelection";
import { showToast } from "../../components/shared/Toast";
import { useActiveSponsoredReels, useIncrementSponsoredReach } from "../../lib/hooks/useSponsoredReels";
import { matchesLocationFilter } from "../../lib/sponsorMatch";
import { ReportModal } from "../../components/shared/ReportModal";
import { ReelOptionsSheet } from "../../components/reel/ReelOptionsSheet";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { Property } from "../../lib/types";
import { useReelHeight, useReelControlsBottomOffset, REEL_SEEK_ROW_HEIGHT } from "../../lib/uiConstants";
import { reelPagingProps } from "../../lib/reelPaging";
import { SnapCell } from "../../components/reel/SnapCell";
import { isPiPActive, isPiPTransition, usePiPTransition, noteActiveReel, noteReelFilter, peekPiPResumeReelId, peekPiPResumeFilter, consumePiPDismissed, syncNativeDismissed, notifyPiPSessionReset } from "../../lib/pipState";
import { logShare } from "../../lib/analyticsTracking";
import { useReelPreferences } from "../../lib/hooks/useReelPreferences";
import { useReelSheetLocked } from "../../lib/reelSheetLock";
import { prefetchReelPosters } from "../../lib/reelPrefetch";
import { warmReelVideos } from "../../lib/reelWarmup";
import { isBunnyUrl } from "../../lib/bunny";
import { PRELOAD_DWELL_MS, WARM_DEBOUNCE_MS, isNearActiveIndex } from "../../lib/reelPreload";
import { useForYouFeed } from "../../lib/hooks/useForYouFeed";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { initRecommendation, markNotInterested, trackSignal } from "../../lib/recommendation/store";
import { fetchIntroRotationOffset } from "../../lib/hooks/useAdPackages";
import { rotateIntro } from "../../lib/adPackages";
import { SponsoredAd, useActiveSponsoredAds } from "../../lib/hooks/useSponsoredAds";
import { REEL_GAPS, insertSponsored } from "../../lib/sponsoredAds";
import { SponsoredReelSlide } from "../../components/sponsored/SponsoredReelSlide";

// ↔ نافذة التحميل: بيتجهّز (player فيديو + بوستر + بيانات) 3 ريلز قبل الريل الشغّال و3 بعده بالظبط — مش كل الريلز.
// أى ريل برّه النافذة دى بيتفك تمامًا (مفيش player ولا ذاكرة)، وكل ما الريل النشط يتغيّر النافذة بتتحرك معاه.
// لو ظهر ضغط ذاكرة/تهنيج على أجهزة ضعيفة جدًا قلّل القيمتين (مثلًا 2).
// ↔ D2 (استهلاك بيانات الفيديو): كانت 3 قدّام + 3 ورا = حتى 7 مشغّلات، وexpo-video 2.0.6 على أندرويد بيحمّل كل مشغّل حتى ~25 ثانية فورًا حتى وهو متوقف
//   (قبل D1 لم نكن نستخدم bufferOptions) — فكل ريل يتخطّاه المستخدم بسرعة كان بيستهلك بيانات هدر. الآن: ريل واحد قدّام وواحد ورا (≤3 مشغّلات)،
//   وD1: expo-video يدعم player.bufferOptions (VideoPlayer.types.ts / VideoModule.kt) فنضبط preferredForwardBufferDuration لكل مشغّل:
//   النشط ~11ث والجيران ~5ث (≈1–2MB؛ lib/videoBuffer.ts، بحارس إن لم تتوفر الخاصية فى النسخة المثبّتة).
// ↔ تشغيل فورى: PRELOAD_AHEAD = 2 (الريل +1 و+2 جاهزين قبل الوصول إليهم) + تسخين أول ~2MB منهم على الـ CDN (lib/reelWarmup.ts).
//   البوسترات (صور صغيرة) تظل تُحمَّل أبعد (POSTER_PREFETCH_*) فالظهور الفورى للريل التالى لا يتأثر. لو لاحظت تأخرًا عند التنقل السريع على
//   جهاز ضعيف قلّل PRELOAD_AHEAD إلى 1.
const SPONSOR_DWELL_MS = 1500; // B11: مكث لازم قبل احتساب مشاهدة الإعلان الممول
// ↔ نافذة مشغّلات الفيديو (PRELOAD_AHEAD/BEHIND + مهلة الاستقرار) فى lib/reelPreload.ts: الريل +1 فورًا، +2 بعد استقرار المستخدم، ولا تحميل للسابق.
const POSTER_PREFETCH_AHEAD = 4;
const VIDEO_WARM_AHEAD = 2;
const POSTER_PREFETCH_BEHIND = 2;

// ↔ «إعلان ممول» داخل الخلاصة: عنصر بشكل Property (حتى تعمل القائمة والتحميل المسبق كما هى) ويُرسم بشريحة SponsoredReelSlide.
type FeedItem = Property & { sponsoredAd?: SponsoredAd };
const isSponsoredSlot = (id: string) => id.startsWith("sp:");
function sponsoredFeedItem(ad: SponsoredAd, n: number): FeedItem {
  return {
    id: `sp:${ad.id}:${n}`, sponsoredAd: ad, purpose: "sale", type: "", title: ad.title, province: "", location: "",
    price: 0, area: 0, rooms: 0, baths: 0, reception: 0, features: [], description: ad.caption,
    likes: 0, saves: 0, views: 0, chats: 0, createdAt: 0, music: null, coverImage: ad.thumbUrl,
    media: ad.mediaUrl ? [{ type: ad.mediaType, url: ad.mediaUrl }] : [], seller: { id: `sp:${ad.id}`, name: ad.advertiserName },
  } as unknown as FeedItem;
}

// ↔ getOrderedReels() sorts by engagementScore then shuffles the rest.
// Deferred: real engagement-based ordering + shuffle, and the `lives`
// row prepended to the feed (renderLiveReel) — comes with wiring live
// discovery into the feed itself (separate from the live screens already built).
export default function ReelsScreen() {
  const isFocused = useIsFocused();
  // ↔ كلما أصبحت صفحة الريلز نشطة: شريط الحالة شفاف (translucent) والفيديو يمتد من أعلى الشاشة — لا شريط علوى مقصوص أبدًا.
  useEdgeToEdgeStatusBarOnFocus();
  const reelHeight = useReelHeight();
  const { t } = useLanguage();
  // ↔ #4 (تمرير تلقائي): FlatList ref لازم نقدر ننده عليها نتنقل للريل
  // اللي بعده برمجيًا (scrollToOffset) لما ReelCard يبلّغ onFinished.
  const flatListRef = useRef<FlatList<FeedItem>>(null);
  const { autoAdvance } = useReelPreferences();
  // ↔ لوحة التعليقات مفتوحة جوه ReelCard => تمرير قائمة الريلز متعطّل (lib/reelSheetLock.ts).
  const commentsLocked = useReelSheetLocked();

  // ↔ reelProvinceFilters / reelRegionFilters
  // ↔ لو الشاشة أُعيد بناؤها أثناء PiP (إعادة إنشاء الـ Activity على أندرويد) نرجع بنفس الفلتر الذى كان نشطًا لحظة الدخول (لقطة فى الذاكرة)،
  //   وإلا فالقائمة تختلف ويضيع الريل. فى التشغيل العادى peekPiPResumeFilter() = null فالفلتر فاضى كالمعتاد.
  const [filter, setFilter] = useState<ReelFilter>(() => peekPiPResumeFilter() ?? { provinces: [], regions: [] });
  const clearFilter = useCallback(() => setFilter({ provinces: [], regions: [] }), []);
  // ↔ إعادة تعيين الفلتر تلقائيًا عند الخروج من التطبيق (الخلفية). الفلتر محفوظ فى الذاكرة فقط (ليس على الجهاز أو الخادم)،
  // فبيتصفّر كمان لما التطبيق يتقفل تمامًا. استثناء: أثناء نافذة PiP ما نغيّرش القائمة اللى بيتفرج عليها المستخدم.
  // ↔ استئناف من حيث توقف: الفلتر ما بيتصفّرش بمجرد الخروج من التطبيق؛ بيتصفّر بس لو غاب المستخدم أكتر من FILTER_RESET_AFTER_MS
  // (lib/sessionRestore.ts) — فلما يرجع بعد دقائق يلاقى نفس القائمة والريل اللى كان فيه.
  useEffect(() => {
    let leftAt = 0;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" && !isPiPActive()) {
        leftAt = Date.now();
      } else if (state === "active" && leftAt) {
        const away = Date.now() - leftAt;
        leftAt = 0;
        if (away > FILTER_RESET_AFTER_MS) clearFilter();
      }
    });
    return () => sub.remove();
  }, [clearFilter]);

  // ↔ real pagination (agreed plan) — filtering by province/region now
  // happens server-side; useProperties() (the unbounded/capped list) is
  // no longer used here on purpose. See usePropertiesByIds below for how
  // sponsored-reel injection still works without needing the full list.
  const pageFilters: PropertyPageFilters = useMemo(
    () => ({ provinces: filter.provinces, regions: filter.regions }),
    [filter]
  );
  const { data, isFetchingNextPage, hasNextPage, fetchNextPage } = usePaginatedProperties(pageFilters);
  // ↔ state.followedSellers — now the real `follows` table (shared with app/seller/[id].tsx's follow button).
  const { followedIds, toggleFollow } = useFollows();
  const filteredProperties = useMemo(() => data?.pages.flat() ?? [], [data]);

  // ↔ ريلز «لك» (خوارزمية التوصية — lib/recommendation): تُرتَّب الريلز العادية بحسب اهتمامات المستخدم وسلوكه، وتأتى **بعد** الإعلانات
  //   الافتتاحية المفعّلة (تُوضع قبلها فى feedItems أدناه). التخصيص يعمل دائمًا وتلقائيًا (بلا مفتاح إيقاف).
  const { user: recoUser } = useCurrentUser();
  useEffect(() => { void initRecommendation(recoUser?.id ?? null); }, [recoUser?.id]);
  // نجمع «مجموعة مرشّحة» أكبر من الصفحة الأولى (حتى POOL_PAGES صفحات) فى الخلفية ليكون للترتيب ما يختار منه؛ لا ننتظرها لعرض أول ريل.
  const POOL_PAGES = 4;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && (data?.pages.length ?? 0) > 0 && (data?.pages.length ?? 0) < POOL_PAGES) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, data?.pages.length, fetchNextPage]);
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const rankedProperties = useForYouFeed(filteredProperties, { anchorId, followedIds });

  const [activeIndex, setActiveIndex] = useState(0);

  // ↔ #1/#2/#3: تفاصيل العقار بقت لوحة (bottom sheet) تفتح جوه شاشة
  // الريلز نفسها بدل الانتقال لصفحة تانية — عشان الريل يفضل شغال ومسموع
  // وهو متصغّر لفوق أثناء عرضها (نفس فكرة تعليقات يوتيوب شورتس). بنخزن
  // بس الـ id لأن الكارت النشط هو الوحيد المفروض يقدر يفتحها.
  const [detailsOpenId, setDetailsOpenId] = useState<string | null>(null);

  // ↔ state.followedSellers — now the real `follows` table (shared with
  // app/seller/[id].tsx's follow button instead of two separate local states).
  const { favoriteProperties, toggleFavoriteProperty } = useFavorites();
  const { likedIds, toggleLike } = useLikes();
  const compareSelection = useCompareSelection();

  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [notifMenuVisible, setNotifMenuVisible] = useState(false);
  const notifications = useNotifications();
  // ↔ أيقونة «العروض» جنب جرس الإشعارات + نقطتها الحمراء (منفصلة عن الجرس).
  const offersBar = useOffersTopBar();

  // ↔ long-press on a reel's info card → quick "الإبلاغ عن هذا الريل"
  // (reason only, no link) — lands in the admin support center's
  // "الإبلاغات" tab alongside the full-link report from /property/[id].
  const [reportSheetProperty, setReportSheetProperty] = useState<Property | null>(null);
  // ↔ «غير مهتم»: ريلز تُخفى فورًا من القائمة الحالية (وتُسجَّل فى ملف التوصية لتقليل المشابه مستقبلًا وعدم عودتها: lib/recommendation).
  const [hiddenNowIds, setHiddenNowIds] = useState<Set<string>>(() => new Set());
  const [reportModalProperty, setReportModalProperty] = useState<Property | null>(null);

  // ↔ admin "الريلز المميزة" feature — an intro reel shown first on a
  // fresh (unfiltered) entry into the feed, plus featured reels inserted
  // periodically while browsing. Both reuse a REAL existing listing —
  // usePropertiesByIds fetches just those specific sponsor properties
  // directly (they may not be on whichever page is currently loaded, now
  // that the full list isn't fetched anymore) — sponsoredIdByPropertyId
  // lets the viewability tracker below know which feed position to bump
  // reach for.
  const { data: sponsoredReels, status: sponsoredReelsStatus } = useActiveSponsoredReels();
  // ↔ التناوب العادل بين الإعلانات الافتتاحية (حتى 3 معًا): عدّاد عام من الخادم يُجلب مع كل فتحة للتطبيق (وعند العودة له بعد غياب طويل وأنت فى بداية الصفحة)،
  //   ويُدوَّر به ترتيب الافتتاحيات (lib/adPackages.ts → rotateIntro) فيتصدّر كل إعلان بالتساوى. null = لم يصل بعد (مهلة 1.5 ث ثم عدّاد محلى).
  const [introOffset, setIntroOffset] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchIntroRotationOffset().then((o) => { if (alive) setIntroOffset(o); });
    const timer = setTimeout(() => { if (alive) setIntroOffset((cur) => cur ?? 0); }, 1500);
    return () => { alive = false; clearTimeout(timer); };
  }, []);
  const incrementReach = useIncrementSponsoredReach();
  const sponsorPropertyIds = useMemo(
    () => [...new Set((sponsoredReels ?? []).map((s) => s.propertyId))],
    [sponsoredReels]
  );
  const { data: sponsorProperties, status: sponsorPropertiesStatus } = usePropertiesByIds(sponsorPropertyIds);

  const { feedItems: baseItems, sponsoredIdByPropertyId, introCount } = useMemo(() => {
    const byId = new Map((sponsorProperties ?? []).map((p) => [p.id, p]));
    // ↔ الافتتاحي: **كل** الإعلانات الافتتاحية المفعّلة تظهر فى بداية الصفحة الرئيسية، الأحدث تفعيلًا أولًا ثم الأقدم
    //   (sponsoredReels مرتبة من الأحدث تفعيلًا — activated_at — وحسب الفئة المستهدفة وهدف الوصول، متحقق منهما فى useActiveSponsoredReels).
    //   عند الفلترة بمحافظة/منطقة يظهر فقط الافتتاحي الواقع فيها؛ ولو عقاره خارج الفلتر لا يظهر. وبعد بلوغ هدف الوصول يخرج من القائمة
    //   الممولة فيرجع إعلانًا عاديًا يظهر أثناء التصفح مع باقي الريلز.
    const inFilter = (propertyId: string) => {
      const p = byId.get(propertyId);
      return !!p && matchesLocationFilter(p, filter.provinces, filter.regions);
    };
    // ↔ ترتيب ثابت (الأقدم تفعيلًا أولًا) ثم تدوير بعدّاد الفتحات — تناوب عادل (Round-Robin) بدل «الأحدث دائمًا أولًا».
    const introSponsors = rotateIntro(
      (sponsoredReels?.filter((s) => s.placement === "intro" && inFilter(s.propertyId)) ?? [])
        .slice()
        .sort((a, b) => Date.parse(a.activatedAt) - Date.parse(b.activatedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      introOffset ?? 0
    );
    const introPropertyIds = new Set<string>();
    const inFeedSponsors = sponsoredReels?.filter((s) => (s.placement === "in_feed" || s.placement === "pkg_reel") && inFilter(s.propertyId)) ?? []; // ↔ pkg_reel = «إعلان ريلز» من باقة إيليت (ولا يدخل هنا pkg_featured/pkg_repeated أبدًا)

    const sponsoredIdByPropertyId = new Map<string, string>();
    let items = [...rankedProperties];

    const introProperties: Property[] = [];
    for (const sponsor of introSponsors) {
      if (introPropertyIds.has(sponsor.propertyId)) continue; // عقار واحد = مرة واحدة (الأحدث تفعيلًا)
      const introProperty = byId.get(sponsor.propertyId);
      if (!introProperty) continue;
      introPropertyIds.add(introProperty.id);
      introProperties.push(introProperty);
      sponsoredIdByPropertyId.set(introProperty.id, sponsor.id);
    }
    if (introProperties.length) items = [...introProperties, ...items.filter((p) => !introPropertyIds.has(p.id))];

    const FEATURED_EVERY = 6;
    inFeedSponsors.forEach((sponsor, sIdx) => {
      if (introPropertyIds.has(sponsor.propertyId)) return; // لا نُنزل الافتتاحي من أعلى القائمة
      const sponsorProperty = byId.get(sponsor.propertyId);
      if (!sponsorProperty) return;
      const insertAt = Math.min(items.length, Math.max(FEATURED_EVERY * (sIdx + 1), introProperties.length));
      items = items.filter((p) => p.id !== sponsorProperty.id);
      items.splice(insertAt, 0, sponsorProperty);
      sponsoredIdByPropertyId.set(sponsorProperty.id, sponsor.id);
    });

    // ↔ «غير مهتم»: الريل لا يُحجب — يُؤخَّر لآخر القائمة الحالية (فيظهر التالى مكانه فورًا)، وفى الترتيب القادم يُؤخَّر نسبيًا بعقوبة تتضاءل مع الوقت.
    if (hiddenNowIds.size) items = [...items.filter((p) => !hiddenNowIds.has(p.id)), ...items.filter((p) => hiddenNowIds.has(p.id))];
    return { feedItems: items, sponsoredIdByPropertyId, introCount: introProperties.length };
  }, [rankedProperties, sponsorProperties, sponsoredReels, filter.provinces, filter.regions, hiddenNowIds, introOffset]);

  // ↔ الإعلان الممول (البحث + الريلز): بعد أول 6 ريلز ثم كل 7–8، بالتناوب، لكل المحافظات (بلا أى فلترة).
  const { ads: reelAds, rotation: adRotation } = useActiveSponsoredAds("reels");
  const feedItems = useMemo<FeedItem[]>(() => {
    // أثناء تحميل الصفحة الأولى لا نعرض إعلانًا وحيدًا قبل وصول الريلز.
    const complete = !hasNextPage && data !== undefined;
    return insertSponsored<FeedItem, SponsoredAd>(baseItems as FeedItem[], reelAds, REEL_GAPS, adRotation, complete)
      .map((s) => (s.kind === "item" ? s.item : sponsoredFeedItem(s.ad, s.n)));
  }, [baseItems, reelAds, adRotation, hasNextPage, data]);

  // ↔ هل انتهى تحميل الإعلانات الممولة (وعقاراتها)؟ لا نستأنف آخر ريل قبل ذلك حتى لا تتزحزح القائمة تحت المستخدم عند وصول الافتتاحي.
  const sponsorsReady = introOffset !== null && sponsoredReelsStatus !== "pending" && (sponsorPropertyIds.length === 0 || sponsorPropertiesStatus !== "pending");
  const introCountRef = useRef(introCount);
  introCountRef.current = introCount;
  // ↔ فتحة جديدة للتطبيق = عودة من الخلفية بعد أكثر من دقيقتين: نجلب إزاحة تناوب جديدة (لو المستخدم فى بداية الصفحة فقط حتى لا يتحرك ريل يشاهده).
  const backgroundedAtRef = useRef<number | null>(null);
  const freshReelAfterPiPDismissRef = useRef<((dismissedId: string | null) => void) | null>(null);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "background" || st === "inactive") { backgroundedAtRef.current = Date.now(); return; }
      // ↔ المستخدم أغلق نافذة PiP بزر ✕ ثم رجع للتطبيق: الجلسة السابقة انتهت — نبدأ بريل جديد من 0:00 (لا استئناف للريل القديم ولا لموضعه).
      if (st === "active") {
        // ↔ أولًا نقرا علامة native (أندرويد: MainActivity.kt سجّلت إن النافذة اتقفلت بـ ✕ حتى لو JS كان متجمّد) ثم نبدأ الجلسة الجديدة.
        //   (على آيفون/الويب الإنهاء اتسجّل فى JS من حدث الإيقاف فالقراءة دى بترجّع false وتكمّل فورًا.)
        void syncNativeDismissed().catch(() => false).then(() => {
          const dismissed = consumePiPDismissed();
          if (!dismissed) return;
          freshReelAfterPiPDismissRef.current?.(dismissed.reelId);
          // بعد ما React يثبّت الريل النشط الجديد (isActive اتحدّث) نبلّغ مشغّله ليبدأ من 0:00 ويشتغل.
          setTimeout(notifyPiPSessionReset, 120);
        });
      }
      if (st === "active" && backgroundedAtRef.current && Date.now() - backgroundedAtRef.current > 120_000 && activeIndexRef.current < Math.max(1, introCountRef.current)) {
        backgroundedAtRef.current = null;
        void fetchIntroRotationOffset().then((o) => setIntroOffset(o));
      }
    });
    return () => sub.remove();
  }, []);
  // ↔ الريل النشط = «مرساة» الترتيب: كل ما قبله وبعده مباشرةً مقفول (useForYouFeed) والتغيير للذيل فقط.
  // المرساة تتجاهل شرائح الإعلان الممول (ليست ضمن ريلز التوصية): نأخذ أقرب ريل حقيقى قبلها.
  useEffect(() => { setAnchorId(feedItems.slice(0, activeIndex + 1).reverse().find((p) => !p.sponsoredAd)?.id ?? null); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  // ↔ سرعة التنقل (الإصلاح الأهم): قبل كده handleOpenDetails/handleReelFinished
  // كانوا بيعتمدوا على activeIndex، وuseCompareSelection() بيرجّع object جديد
  // فى كل render، وuseLikes().toggleLike دالة جديدة كل مرة — فكل دوال الكروت
  // كانت بتتغيّر مع كل سحب لريل جديد وReact.memo(ReelCard) كان بيفشل، يعني
  // *كل* الكروت المرسومة كانت بتتعمل لها re-render كامل أثناء السحب (تقطيع).
  // دلوقتي كل الدوال ثابتة (deps فاضية) وبتقرا القيم الحالية من refs، فالسحب
  // بيعيد رسم الكارتين/التلاتة اللي isActive/isNearActive بتاعتهم اتغيّر بس.
  const activeIndexRef = useRef(0);
  activeIndexRef.current = activeIndex;
  // ↔ بعد «غير مهتم» على آخر ريل: القائمة تقصر فنثبّت المؤشر على آخر ريل متاح بدل فراغ.
  useEffect(() => {
    if (feedItems.length > 0 && activeIndex >= feedItems.length) {
      const last = feedItems.length - 1;
      activeIndexRef.current = last;
      setActiveIndex(last);
      flatListRef.current?.scrollToOffset({ offset: reelHeight * last, animated: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedItems.length]);

  // ↔ إعادة ضبط محاذاة التمرير (الريل النشط يستقر 100% فى منتصف الشاشة بلا انقسام بين ريلين):
  //   الـ FlatList بتحتفظ بـ contentOffset بالبكسل، فلما ارتفاع الريل (reelHeight) أو ارتفاع الحاوية الفعلى (onLayout) يتغيّر —
  //   وده بيحصل عند الرجوع من نافذة PiP — الإزاحة القديمة ما بقتش من مضاعفات الارتفاع الجديد فبيظهر آخر ريل ونص اللى بعده.
  //   فكل ما الارتفاع يتغيّر (وبعد انتهاء فترة انتقال PiP) نعمل scrollToOffset(الارتفاع × الفهرس النشط, animated:false)،
  //   ونكرره مرتين متأخرتين لأن حجم المحتوى الجديد بيتطبّق على الـ FlatList بعد إطار أو اتنين. أثناء الانتقال نفسه لا نحرّك شيئًا.
  const pipTransition = usePiPTransition();
  const [containerH, setContainerH] = useState(0);
  // ↔ لو المستخدم سحب بنفسه أثناء فترة استقرار PiP، سحبته هى الصح: نحترمها (نحسب الريل من موضع التمرير) ولا نعيد الضبط على الفهرس القديم.
  //   بتتصفّر لحظة دخول PiP، وتتسجّل فقط لو السحب حصل أثناء فترة الانتقال، وتُستهلك عند أول إعادة ضبط بعدها. (آيفون: PiP لا يغيّر أبعاد التطبيق أصلًا، فده يمنع أى «شدّ للخلف» غير لازم بعد الرجوع.)
  const userScrolledRef = useRef(false);
  useEffect(() => { if (pipTransition) userScrolledRef.current = false; }, [pipTransition]);
  useEffect(() => {
    if (pipTransition || reelHeight <= 0) return;
    if (userScrolledRef.current) { userScrolledRef.current = false; return; }
    const go = () => flatListRef.current?.scrollToOffset({ offset: reelHeight * activeIndexRef.current, animated: false });
    go();
    const t1 = setTimeout(go, 120);
    const t2 = setTimeout(go, 450);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [pipTransition, reelHeight, containerH]);

  // ↔ تثبيت الريل النشط بالمعرّف (currentReelId) لا بالفهرس فقط: لو القائمة اتغيّرت تحت المستخدم (إعادة جلب البيانات بعد الغياب أكتر
  //   من 30ث — invalidateQueries فى app/_layout.tsx — أو وصول إعلانات/ريلز جديدة) ونفس الفهرس بقى يشير لريل تانى، ننقله لمكان
  //   نفس الريل الجديد بدل ما "يرجع لأول ريل" أو يظهر ريل مختلف. لا يعمل على الريل الأول (الافتتاحى له منطقه الخاص أدناه).
  const activeIdRef = useRef<string | null>(null);
  useEffect(() => {
    const id = feedItemsRef.current[activeIndex]?.id ?? null;
    if (id) { activeIdRef.current = id; noteActiveReel(id); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);
  useEffect(() => { noteReelFilter(filter); }, [filter]);
  useEffect(() => {
    const id = activeIdRef.current;
    const cur = activeIndexRef.current;
    if (!id) {
      const first = feedItems[cur]?.id ?? null;
      if (first) { activeIdRef.current = first; noteActiveReel(first); }
      return;
    }
    if (cur <= 0 || feedItems[cur]?.id === id) return;
    const idx = feedItems.findIndex((p) => p.id === id);
    if (idx < 0) return; // الريل اتشال (غير مهتم/انتهى) — منطق التقصير أدناه بيتولى
    activeIndexRef.current = idx;
    setActiveIndex(idx);
    setTimeout(() => flatListRef.current?.scrollToOffset({ offset: latest.current.reelHeight * idx, animated: false }), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedItems]);
  const feedItemsRef = useRef<FeedItem[]>([]);
  feedItemsRef.current = feedItems;
  // ↔ بدء جلسة جديدة بعد إغلاق PiP بـ ✕: نمسح الريل المحفوظ، نجلب إزاحة تناوب جديدة للإعلانات الافتتاحية، نصفّر مرساة الترتيب، وننتقل لأول ريل
  //   (أو الثانى لو كان الأول هو نفسه الريل الذى أُغلق) من بدايته 0:00 — بدل استئناف الريل القديم من الثانية التى توقف عندها.
  freshReelAfterPiPDismissRef.current = (dismissedId) => {
    void clearResumeReel();
    void fetchIntroRotationOffset().then((o) => setIntroOffset(o)).catch(() => {});
    setAnchorId(null);
    const items = feedItemsRef.current;
    const target = dismissedId && items[0]?.id === dismissedId && items.length > 1 ? 1 : 0;
    activeIndexRef.current = target;
    setActiveIndex(target);
    setTimeout(() => flatListRef.current?.scrollToOffset({ offset: latest.current.reelHeight * target, animated: false }), 0);
  };
  const latest = useRef({
    toggleFollow, toggleFavoriteProperty, toggleLike,
    compareToggle: compareSelection.toggle, compareMax: compareSelection.max,
    t, autoAdvance, reelHeight,
  });
  latest.current = {
    toggleFollow, toggleFavoriteProperty, toggleLike,
    compareToggle: compareSelection.toggle, compareMax: compareSelection.max,
    t, autoAdvance, reelHeight,
  };
  const compareIdSet = useMemo(() => new Set(compareSelection.ids), [compareSelection.ids]);

  // ↔ تغيير/إلغاء الفلتر: نرجع لأول ريل من القائمة الجديدة بدل ما نفضل على مكان قديم.
  const filterKey = `${filter.provinces.join("|")}#${filter.regions.join("|")}`;
  const firstFilterKeyRef = useRef(filterKey);
  useEffect(() => {
    if (firstFilterKeyRef.current === filterKey) return;
    firstFilterKeyRef.current = filterKey;
    activeIndexRef.current = 0;
    setActiveIndex(0);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filterKey]);
  const filterLabel = useMemo(() => {
    const p = filter.provinces.length;
    const r = filter.regions.length;
    if (!p && !r) return "";
    const base = p === 1 ? t(filter.provinces[0]) : p > 1 ? `${p} ${t("محافظات")}` : "";
    const regionsPart = r ? `${r} ${t("حي")}` : "";
    return [base, regionsPart].filter(Boolean).join(" · ");
  }, [filter, t]);

  // ↔ تحميل مسبق لبوسترات/أول صور الريلز الجاية (كاش expo-image) — فلما
  // المستخدم يوصلها بتظهر فورًا من غير انتظار شبكة.
  useEffect(() => {
    prefetchReelPosters(feedItems, activeIndex - POSTER_PREFETCH_BEHIND, POSTER_PREFETCH_AHEAD + POSTER_PREFETCH_BEHIND + 1);
  }, [feedItems, activeIndex]);

  // ↔ تحميل مسبق موفّر لرصيد Bunny (lib/reelPreload.ts): تسخين الـ CDN لأول ~5–8ث من الريلين الجايين (+1 و+2) فقط، وبعد ما المستخدم يستقر على الريل
  //   الحالى WARM_DEBOUNCE_MS (التمرير السريع لا يسخّن شيئًا) — وأول تشغيل بلا تأخير. وهو نفسه توقيت تركيب مشغّل الريل +2 (settledIndex).
  const warmedOnceRef = useRef(false);
  useEffect(() => {
    if (!feedItems.length) return;
    const id = setTimeout(() => {
      warmedOnceRef.current = true;
      warmReelVideos(feedItems, activeIndex + 1, VIDEO_WARM_AHEAD);
    }, warmedOnceRef.current ? WARM_DEBOUNCE_MS : 0);
    return () => clearTimeout(id);
  }, [feedItems, activeIndex]);

  const [settledIndex, setSettledIndex] = useState(0);
  useEffect(() => {
    if (settledIndex === activeIndex) return;
    const id = setTimeout(() => setSettledIndex(activeIndex), PRELOAD_DWELL_MS);
    return () => clearTimeout(id);
  }, [activeIndex, settledIndex]);

  // ↔ استئناف من حيث توقف: لو التطبيق اتقتل فى الخلفية ورجع (أو اتفتح خلال المدة المحددة) نرجّع المستخدم لآخر ريل كان فيه
  // بدل أول ريل (مرة واحدة لكل تشغيل). لو الريل مش فى أول صفحات القائمة بنفضل على الأول. بعد الاستئناف بنحفظ كل ريل جديد يتشاف.
  const reelRestoreDoneRef = useRef(false);
  useEffect(() => {
    if (reelRestoreDoneRef.current || feedItems.length === 0 || !sponsorsReady) return;
    reelRestoreDoneRef.current = true;
    // ↔ رجوع من PiP بعد إعادة بناء الشاشة: نفس الريل اللى كان شغّال (له أولوية على الافتتاحى واستئناف الجلسة).
    const pipReelId = peekPiPResumeReelId();
    if (pipReelId) {
      const pIdx = feedItemsRef.current.findIndex((p) => p.id === pipReelId);
      if (pIdx > 0) {
        activeIndexRef.current = pIdx;
        setActiveIndex(pIdx);
        setTimeout(() => flatListRef.current?.scrollToOffset({ offset: reelHeight * pIdx, animated: false }), 80);
      }
      return;
    }
    // ↔ الإعلان الافتتاحي لازم يكون أول ما يفتح المستخدم الصفحة الرئيسية، فلا نستأنف آخر ريل لو فيه افتتاحي مفعّل.
    if (introCountRef.current > 0) return;
    if (!shouldRestoreReelNow()) return;
    void peekResumeReel().then((id) => {
      if (!id) return;
      const idx = feedItemsRef.current.findIndex((p) => p.id === id);
      if (idx <= 0) return;
      activeIndexRef.current = idx;
      setActiveIndex(idx);
      setTimeout(() => flatListRef.current?.scrollToOffset({ offset: reelHeight * idx, animated: false }), 80);
    });
  }, [feedItems, reelHeight, sponsorsReady]);
  useEffect(() => {
    if (!reelRestoreDoneRef.current) return;
    const id = feedItems[activeIndex]?.id;
    if (!id || isSponsoredSlot(id)) return;
    const t = setTimeout(() => { void saveResumeReel(id); }, 600);
    return () => clearTimeout(t);
  }, [activeIndex, feedItems]);

  // ↔ لو عدد الافتتاحيات تغيّر (وصلت متأخرة أو انتهت) والمستخدم نازل بعيدًا عن الأول، نعدّل موضعه بنفس الفرق ليبقى على نفس الريل.
  const prevIntroCountRef = useRef(0);
  useEffect(() => {
    const prev = prevIntroCountRef.current;
    prevIntroCountRef.current = introCount;
    const delta = introCount - prev;
    const cur = activeIndexRef.current;
    if (delta === 0 || cur <= 0) return;
    const next = Math.max(0, cur + delta);
    activeIndexRef.current = next;
    setActiveIndex(next);
    setTimeout(() => flatListRef.current?.scrollToOffset({ offset: reelHeight * next, animated: false }), 0);
  }, [introCount, reelHeight]);

  const reachedSponsorIds = useRef(new Set<string>());
  const activePropertyIdRef = useRef<string | null>(null);
  const sponsorDwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (sponsorDwellTimerRef.current) clearTimeout(sponsorDwellTimerRef.current); }, []);
  // onViewableItemsChanged below is frozen at mount (FlatList expects a
  // stable reference), so anything it needs that changes over time —
  // sponsoredIdByPropertyId only exists once sponsoredReels has loaded,
  // and incrementReach comes from a hook — has to be read through a ref
  // kept up to date here, not captured directly in that closure.
  const sponsoredMapRef = useRef(sponsoredIdByPropertyId);
  useEffect(() => { sponsoredMapRef.current = sponsoredIdByPropertyId; }, [sponsoredIdByPropertyId]);
  const incrementReachRef = useRef(incrementReach);
  useEffect(() => { incrementReachRef.current = incrementReach; }, [incrementReach]);

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    // ↔ أثناء نافذة PiP: تجاهل أى تغيّر فى الريل "المرئي" (النافذة بتصغّر شاشة التطبيق فبيتغيّر اللى
    // FlatList شايفه) — الريل اللى شغّال فى النافذة هو اللى لازم يفضل نشط.
    if (isPiPTransition() && !userScrolledRef.current) return;
    if (viewableItems.length > 0 && viewableItems[0].index != null) {
      setActiveIndex(viewableItems[0].index);
      const propertyId = viewableItems[0].item?.id;
      activePropertyIdRef.current = propertyId ?? null;
      // ↔ B11: كانت المشاهدة تُحتسب فور ظهور 50% من الريل (حتى للحظة أثناء التمرير السريع) فتتضخّم الإحصاءات وتُستنفد reach_goal أسرع.
      //   الآن لا تُحتسب إلا بعد مكث ≥ 1.5 ثانية على نفس الريل النشط (والخادم يحدّها مرة يوميًا لكل مستخدم/حملة — migration 20261108/09).
      if (sponsorDwellTimerRef.current) { clearTimeout(sponsorDwellTimerRef.current); sponsorDwellTimerRef.current = null; }
      const sponsorId = propertyId ? sponsoredMapRef.current.get(propertyId) : undefined;
      if (sponsorId && !reachedSponsorIds.current.has(sponsorId)) {
        sponsorDwellTimerRef.current = setTimeout(() => {
          sponsorDwellTimerRef.current = null;
          if (activePropertyIdRef.current === propertyId && !reachedSponsorIds.current.has(sponsorId)) {
            reachedSponsorIds.current.add(sponsorId);
            incrementReachRef.current.mutate(sponsorId);
          }
        }, SPONSOR_DWELL_MS);
      }
    }
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;

  // ↔ perf audit fix #2: stable, id-parameterized callbacks (useCallback)
  // shared by every rendered item, instead of a fresh closure per item
  // per render inside renderItem below. This is what actually lets
  // React.memo(ReelCard) bail out of re-rendering unaffected cards — if
  // these were still inline arrow functions capturing `item`, every card
  // would get a brand-new function reference on every parent re-render
  // regardless of memo, since a changed prop reference always fails a
  // shallow-equality check.
  // ↔ #1: قبل كده كان فتح التفاصيل بيعمل navigation كامل لصفحة تانية —
  // وده اللي كان بيوقف الريل فعليًا (الشاشة كلها بتتشال). دلوقتي بيفتح
  // لوحة مصغّرة جوه نفس الشاشة (شوف ReelCard) فالريل يفضل شغال. الشرط
  // على activeIndex عشان لو حصل تاب على كارت مش هو النشط فعليًا (حافة
  // نادرة أثناء السحب) يرجع لسلوك التنقل الكامل القديم كحل احتياطى.
  const handleOpenDetails = useCallback((propertyId: string) => {
    const tappedIndex = feedItemsRef.current.findIndex((p) => p.id === propertyId);
    if (tappedIndex === activeIndexRef.current) {
      trackSignal("detail", propertyId);
      setDetailsOpenId(propertyId);
    } else {
      router.push(`/property/${propertyId}`);
    }
  }, []);
  const handleCloseDetails = useCallback(() => setDetailsOpenId(null), []);
  const handleOpenSeller = useCallback((sellerId: string) => router.push(`/seller/${sellerId}`), []);
  const handleToggleFollow = useCallback((sellerId: string) => latest.current.toggleFollow(sellerId), []);
  const handleToggleFavorite = useCallback((propertyId: string) => latest.current.toggleFavoriteProperty(propertyId), []);
  const handleToggleLike = useCallback((propertyId: string) => latest.current.toggleLike(propertyId), []);
  const handleToggleCompare = useCallback((propertyId: string) => {
    const { compareToggle, compareMax, t: tr } = latest.current;
    const result = compareToggle(propertyId);
    if (result === "full") showToast(tr(`تقدر تقارن حتى ${compareMax} عقارات بس`));
  }, []);
  const handleShare = useCallback((property: Property) => {
    trackSignal("share", property);
    logShare(property.id); // تتبّع المشاركات للوحة التحليلات (صف واحد لكل مستخدم/إعلان/منصة/يوم)
    // ↔ shareProperty()/openShareModal() — the original built a custom
    // share sheet with a copy-link box + social icons. The OS's native
    // share sheet (Share.share) covers the same job on mobile and is the
    // more idiomatic pattern here, so we use that instead of reproducing
    // the custom modal.
    Share.share({
      message: `${property.title}${priceShareSuffix(property.price)}\n${buildReelLink(property.id)}`,
    });
  }, []);
  const handleReport = useCallback((property: Property) => setReportSheetProperty(property), []);

  // ↔ إشعار تأكيد «مهتم / غير مهتم»: أسفل الفيديو مباشرة فوق صف الـ seek بمسافة 10 ويختفى بعد 2.8 ثانية (لا يغطى الأزرار العلوية ولا يتداخل مع الـ seek).
  const reelControlsBottom = useReelControlsBottomOffset();
  const reelToastOpts = { position: "bottom" as const, bottom: reelControlsBottom + REEL_SEEK_ROW_HEIGHT + 10, duration: 2800 };
  // ↔ «مهتم» من قائمة خيارات الريل: إشارة صريحة قوية لخوارزمية «لك» (lib/recommendation: نوع/غرض/محافظة/معلن/سعر هذا الريل) — بصمت بلا أى Toast.
  function handleInterested(property: Property) {
    trackSignal("interested", property);
    showToast(t("تم — سنعرض لك ريلز مشابهة"), reelToastOpts);
  }
  // ↔ «غير مهتم»: يُقلّل ظهور الريلز المشابهة ويؤخّر هذا الريل (بلا حجب نهائى)، ويظهر الريل التالى مكانه فورًا — بصمت بلا أى Toast.
  function handleNotInterested(property: Property) {
    markNotInterested(property);
    setHiddenNowIds((prev) => new Set(prev).add(property.id));
    showToast(t("تم — سيتم تقليل الريلز المشابهة"), reelToastOpts);
  }
  // ↔ #4 (تمرير تلقائي): بينتقل للريل اللي بعده أوتوماتيك لما الريل
  // النشط يخلص (فيديو وصل لنهايته أو سلايدشو خلّص دورة)، بس لو autoAdvance
  // مفعّل ومفيش ريل بعده يقف عنده (آخر عنصر فى القايمة).
  const handleReelFinished = useCallback(() => {
    const { autoAdvance: auto, reelHeight: h } = latest.current;
    if (!auto) return;
    const idx = activeIndexRef.current;
    if (idx >= feedItemsRef.current.length - 1) return;
    flatListRef.current?.scrollToOffset({ offset: h * (idx + 1), animated: true });
  }, []);

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<FeedItem>) => item.sponsoredAd ? (
      <SnapCell height={reelHeight}>
        <SponsoredReelSlide ad={item.sponsoredAd} isActive={isFocused && index === activeIndex} isNear={isNearActiveIndex(index, activeIndex, settledIndex)} />
      </SnapCell>
    ) : (
      <SnapCell height={reelHeight}>
      <ReelCard
        property={item}
        index={index}
        isActive={isFocused && index === activeIndex}
        isNearActive={isNearActiveIndex(index, activeIndex, settledIndex)}
        isFollowing={followedIds.has(item.seller.id)}
        isFavorite={favoriteProperties.has(item.id)}
        isLiked={likedIds.has(item.id)}
        isComparing={compareIdSet.has(item.id)}
        detailsOpen={index === activeIndex && detailsOpenId === item.id}
        onCloseDetails={handleCloseDetails}
        onOpenDetails={handleOpenDetails}
        onOpenSeller={handleOpenSeller}
        onToggleFollow={handleToggleFollow}
        onToggleFavorite={handleToggleFavorite}
        onToggleLike={handleToggleLike}
        onToggleCompare={handleToggleCompare}
        onShare={handleShare}
        onReport={handleReport}
        onFinished={handleReelFinished}
      />
      </SnapCell>
    ),
    [
      // ↔ إصلاح "الريل مش بيقف لما أسيب الصفحة": isFocused كان بيتقرا جوه
      // renderItem من غير ما يبقى فى الـ deps — فالدالة كانت بتفضل نسخة قديمة
      // (isFocused = true للأبد) وFlatList (PureComponent) مكانتش بتعيد رسم
      // الكروت لما الصفحة تفقد التركيز، فالريل يكمّل شغال فى الخلفية بعد
      // الانتقال للبحث/القائمة/الطلبات/المقارنات. دلوقتي لما isFocused يتغيّر
      // الدالة بتتجدد (+ extraData تحت) فالكارت النشط بياخد isActive=false
      // فيقف، وأول ما ترجع بياخد true فيكمّل من نفس النقطة.
      isFocused, reelHeight,
      activeIndex, settledIndex, detailsOpenId, followedIds, favoriteProperties, likedIds, compareIdSet,
      handleCloseDetails, handleOpenDetails, handleOpenSeller, handleToggleFollow,
      handleToggleFavorite, handleToggleLike, handleToggleCompare, handleShare, handleReport,
      handleReelFinished,
    ]
  );

  const handleMomentumEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isPiPTransition() && !userScrolledRef.current) return;
    const h = latest.current.reelHeight;
    if (!h) return;
    const idx = Math.max(0, Math.min(feedItemsRef.current.length - 1, Math.round(e.nativeEvent.contentOffset.y / h)));
    if (idx !== activeIndexRef.current) setActiveIndex(idx);
  }, []);

  return (
    <View style={styles.container} onLayout={(e) => setContainerH(Math.round(e.nativeEvent.layout.height))}>
      <VideoDataMeterBadge />
      <FlatList
        ref={flatListRef}
        data={feedItems}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        // ↔ extraData: يضمن إعادة رسم الكروت لما حالة التركيز (isFocused) تتغيّر
        extraData={isFocused}
        // ↔ التنقل ريل بريل من غير تخطّى (lib/reelPaging.ts): snapToInterval +
        // disableIntervalMomentum على الموبايل، وCSS scroll-snap لكل خلية على الويب.
        {...reelPagingProps(reelHeight)}
        // ↔ #3: لما لوحة التفاصيل فاتحة، بنقفل سحب الريلز (زي قفل التمرير
        // فى شاشة الريلز بيوتيوب لما تفتح الكومنتات) بدل ما نسيب المستخدم
        // يسحب لريل تانى واللوحة لسه فاتحة على ريل مختلف.
        scrollEnabled={!detailsOpenId && !commentsLocked}
        showsVerticalScrollIndicator={false}
        getItemLayout={(_, index) => ({ length: reelHeight, offset: reelHeight * index, index })}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        // ↔ real pagination — a full screen-height item means the
        // default 0.5 (half a viewport) threshold would trigger too
        // late/early relative to normal scroll speed here; 1.5 screens
        // out gives the next page time to arrive before it's needed.
        onEndReached={() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }}
        onEndReachedThreshold={1.5}
        // ↔ perf audit fix #1 — each item is a full-screen video/image;
        // the default windowSize (21, i.e. ~10 screens above/below) would
        // keep far more items mounted than this feed ever needs.
        // windowSize=3 + initialNumToRender=1 caps it to roughly the
        // active card ± 1, matching isNearActive in ReelCard so a real
        // <Video> is never allocated for a card that isn't about to
        // become visible.
        // ↔ سرعة التنقل: windowSize=5 (الريل النشط ± 2) عشان الكروت اللي
        // قدامك بشاشتين تكون مرسومة (بوستر + واجهة) قبل ما توصلها — من غير
        // ده السحب المتتالي السريع كان بيوصل لكارت لسه بيتعمل له render.
        // الـ player الحقيقي للفيديو لسه بيتعمل بس للكروت القريبة
        // (PRELOAD_AHEAD/PRELOAD_BEHIND فى lib/reelPreload.ts) فتكلفة الذاكرة والبيانات محدودة.
        // ↔ windowSize=7 = الكروت (بوستر + واجهة) حتى ± 3 شاشات؛ أما مشغّلات الفيديو فمحدودة بـ PRELOAD_AHEAD/PRELOAD_BEHIND (حاليًا الريل التالى والذى يليه فقط).
        // initialNumToRender=2: عند فتح التطبيق بيترسم ريلين بس، والباقى بيتدرّج لحد حدود النافذة (مش كل القائمة).
        // ↔ إصلاح «بعض الريلز بتتعطل/بتفضل سودا وانا بتنقل»: شلنا removeClippedSubviews — على أندرويد بيفصل واجهة الريل
        // (سطح الفيديو) من الشاشة لما يبعد ويرجّعها فاضية/معلّقة لما نرجع له. الذاكرة محكومة بـ windowSize أصلًا.
        windowSize={7}
        initialNumToRender={2}
        maxToRenderPerBatch={3}
        updateCellsBatchingPeriod={30}
        removeClippedSubviews={false}
        // ↔ شبكة أمان: لو حدث "الريل المرئى" (onViewableItemsChanged) ما اتبعتش وإحنا بنسحب بسرعة، نحسب الريل النشط من موضع
        // التمرير لما الحركة تستقر — فمفيش حالة يبقى فيها ريل ظاهر وهو مش نشط (واقف).
        onMomentumScrollEnd={handleMomentumEnd}
        onScrollBeginDrag={() => { if (isPiPTransition()) userScrolledRef.current = true; }}
      />
      <ReelsHeader
        onOpenFilter={() => setFilterModalVisible(true)}
        onOpenNotifications={() => setNotifMenuVisible(true)}
        notifBadgeCount={notifications.totalUnread}
        onOpenOffers={offersBar.onOpenOffers}
        offersBadge={offersBar.offersBadge}
        filterLabel={filterLabel}
        onClearFilter={clearFilter}
      />

      <ReelFilterModal
        visible={filterModalVisible}
        value={filter}
        onApply={setFilter}
        onClose={() => setFilterModalVisible(false)}
      />

      {/* ↔ #4: بتحل محل الـ ActionSheet البسيط اللي كان بس فيه "الإبلاغ
          عن هذا الريل" — دلوقتي فيها كمان تمرير تلقائي/كتم صوت
          الخلفية/الترجمة النصية/عرض التطبيق فوق التطبيقات الأخرى. */}
      <ReelOptionsSheet
        visible={!!reportSheetProperty}
        onClose={() => setReportSheetProperty(null)}
        onOpenReport={() => setReportModalProperty(reportSheetProperty)}
        hasMusic={!!reportSheetProperty?.music}
        showQuality={isBunnyUrl(reportSheetProperty?.media?.find((m) => m.type === "video")?.url)}
        onInterested={reportSheetProperty ? () => handleInterested(reportSheetProperty) : undefined}
        onNotInterested={reportSheetProperty ? () => handleNotInterested(reportSheetProperty) : undefined}
      />
      <ReportModal
        visible={!!reportModalProperty}
        onClose={() => setReportModalProperty(null)}
        quickMode
        targetType="property"
        targetId={reportModalProperty?.id ?? ""}
        targetTitle={reportModalProperty?.title ?? ""}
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
          // ↔ handleNotifClick() — routes by action.type. `chat` has no
          // destination screen yet, so it's still a TODO; the other three
          // (reel/seller/property) all resolve to real screens now.
          openNotificationItem(item);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // ↔ الويب: ارتفاع الشاشة الديناميكى الكامل (100dvh: يتتبّع شريط عنوان المتصفح) بلا هوامش علوية زائدة.
  container: { flex: 1, backgroundColor: "#000", ...(Platform.OS === "web" ? ({ height: "100dvh" } as unknown as { height: number }) : null) },
});
