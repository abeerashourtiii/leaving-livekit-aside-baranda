import { useOffersTopBar } from "../../lib/hooks/useOffersTopBar";
import { useState, type ReactNode } from "react";
import { openNotificationItem } from "../../lib/notificationNavigation";
import { router, Href } from "expo-router";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PageTopBar } from "../../components/shared/PageTopBar";
import { NotificationsDropdown } from "../../components/notifications/NotificationsDropdown";
import { useNotifications } from "../../lib/hooks/useNotifications";
import { useActiveLives } from "../../lib/hooks/useActiveLives";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useFeatureFlag } from "../../lib/hooks/useFeatureFlags";
import { waLink } from "../../lib/whatsapp";
import { openExternalUrl } from "../../lib/linking";
import { promptGuestLogin } from "../../lib/guestGate";
import { useActiveAdBanners } from "../../lib/hooks/useAdBanners";
import { AdBannerCarousel } from "../../components/menu/AdBannerCarousel";
import { AD_SLOT_BESIDE_ACCOUNT, slot2Geometry } from "../../lib/adSlots";
import { startMargin } from "../../lib/rtl";
import { openSettingsDrawer } from "../../lib/settingsDrawer";
import { MenuCard } from "../../components/menu/MenuCard";
import { ServicesHeading, AddCompanyButton } from "../../components/menu/ServicesSection";
import { ServiceCard, serviceCardImageFor } from "../../components/menu/ServiceCard";
import { useServiceCategories } from "../../lib/hooks/useServiceCategories";
import { FeaturedAdsStrip } from "../../components/featured/FeaturedAdsStrip";
import { menuArtCardFor } from "../../lib/menuIconRegistry";
import { useActiveMenuItems, MenuItem } from "../../lib/hooks/useMenuItems";
import { buildRows, applyServiceCategories, addCompanyAnchorIndex, isServiceCardItem, isLegalOfficesCard, LEGAL_OFFICES_ROUTE, type Row } from "../../lib/menuRows";
import { useThemeColors } from "../../lib/hooks/useThemeColors";

// ↔ صفوف الصفحة (التصميم المرجعي). الترتيب بييجي من public.menu_items
// (sort_order) والشكل من size:
//   half + half + tall  -> stackTall : نصفين مكدّسين + كارت طويل على الجنب التاني
//   tall + half + half  -> tallPair  : كارت طويل + نصفين مكدّسين
//   half + round        -> wideRound : كارت عريض + دائرة صغيرة (إدارة الحساب)
//   round + half        -> roundPair : دائرة + كارت عريض (الترتيب القديم)
//   half + half         -> pair       |   full / أي حاجة تانية -> full
// الترتيب الحالى (من الأعلى): [انشر/اطلب/ابحث] ← [إدارة الحساب + الإعدادات (pair)] ← عنوان «الخدمات» ←
// بطاقات الأنشطة الخمس (Bento: طويلة + نصفين، ثم نصفين) ← زر «أضف شركتك (+)» ← [احمي استثمارك (full — آخر كارت فى قسم الخدمات)] ← «إعلانات مميزة».
// كلها صفوف menu_items يديرها الأدمن (الترتيب/الحجم/التفعيل).
// الصفوف كلها بتعتمد على flexDirection العادي فبتنعكس تلقائيًا مع RTL/LTR.
// ↔ أي عنصر قائمة بيوجّه لمسار /live/... (زي كارت "اطلع اللايف" —
// /live/broadcast) بيتخبّى لما الأدمن يعطّل خاصية "البث المباشر". الفلتر
// على مسار الوجهة نفسه مش على عنوان الكارت، فيشتغل حتى لو الأدمن غيّر
// اسم الكارت أو أضاف كارت جديد بنفس الوجهة.
function isLiveMenuItem(item: MenuItem): boolean {
  return item.actionType === "route" && /^\/live(\/|$|\?)/.test(item.actionValue.trim());
}

// ارتفاعات الكروت (dp) — مستخرجة من نسب التصميم المرجعي على عرض ~390.
const H = { stackTall: 208, tallPair: 224, wide: 98, pair: 150, serviceFull: 132, serviceHalf: 132, serviceStack: 96 };
// ↔ كارت «الإعدادات» أُلغى من القائمة (الإعدادات صارت زر ☰ فى الشريط العلوى بقائمة جانبية — lib/settingsDrawer.ts)، ومكانه «المساحة الإعلانية الثانية»
//   (menu_items.icon_key = ad_space_2): تمتد من حافة الصفحة حتى حافة دائرة «إدارة الحساب» (lib/adSlots.ts → slot2Geometry) وبارتفاع الدائرة،
//   بينما خانة «إدارة الحساب» ثابتة بعرضها وموضعها تمامًا.
const ROW_GAP = 12;
const SLOT2_GAP_TO_CIRCLE = 10;

export default function MenuScreen() {
  const { t } = useLanguage();
  const [notifMenuVisible, setNotifMenuVisible] = useState(false);
  const notifications = useNotifications();
  // ↔ أيقونة «العروض» جنب جرس الإشعارات + نقطتها الحمراء (منفصلة عن الجرس).
  const offersBar = useOffersTopBar();
  const { user } = useCurrentUser();
  const insets = useSafeAreaInsets();
  // ↔ عرض منطقة المحتوى الفعلى (مش عرض الشاشة — على الويب الصفحة ممكن تكون أضيق من النافذة):
  // بنقيسه بـ onLayout ونحسب منه عرض العمود الواحد فى الصفين (padding 14×2 + gap 12).
  const [scrollW, setScrollW] = useState(0);
  const colW = scrollW > 0 ? (scrollW - 28 - 12) / 2 : 0;
  // ↔ مقاسات خانة "round" المجاورة لكارت عريض:
  //   * الإعدادات (مربع مدوَّر بزوايا 22 مثل باقى الكروت): ضلعه = ارتفاع كارت «احمي استثمارك» المرئى بالضبط فيتحاذى معه من الأعلى
  //     والأسفل. الكارت العريض عرضه = عرض الصف − الضلع − الفجوة(12) − حشوة علامة «!»(INFO_BADGE_GUTTER) وارتفاعه = عرضه ÷ aspect،
  //     وبحل side = (W − 12 − gutter) / (aspect + 1) بدون أى قياس (يعطى نفس النتيجة على أندرويد/آيفون/ويب).
  //   * إدارة الحساب: دائرة بصورة البروفايل قطرها يناسب الخانة (راجع accountCircleSize).
  const rowW = scrollW > 0 ? scrollW - 28 : 0;
  function roundSideFor(wide: MenuItem): number | undefined {
    if (rowW <= 0) return undefined;
    const art = menuArtCardFor(wide);
    if (art?.aspect) {
      return Math.max(64, Math.round((rowW - 12) / (art.aspect + 1)));
    }
    return H.wide - 10;
  }
  function accountCircleSize(cellHeight: number | undefined): number {
    const byCell = (cellHeight ?? 140) - 20;
    const byCol = colW > 0 ? colW - 24 : 124;
    return Math.max(84, Math.min(124, byCell, byCol));
  }
  const liveFeatureEnabled = useFeatureFlag("live");
  // ↔ مفيش داعي نعمل polling على اللايفات النشطة والميزة مخفية.
  const { data: activeLivesData } = useActiveLives(liveFeatureEnabled);
  const activeLives = liveFeatureEnabled ? activeLivesData : undefined;
  const { data: adBanners } = useActiveAdBanners();
  const { data: adBanners2 } = useActiveAdBanners(AD_SLOT_BESIDE_ACCOUNT);
  // ↔ أى صف قديم لكارت «الإعدادات» يُتجاهل نهائيًا (حتى لو لم يُطبَّق الـ migration بعد).
  const { data: allMenuItems = [] } = useActiveMenuItems();
  const menuItems = allMenuItems.filter((i) => i.iconKey !== "settings");
  // ↔ تصنيفات الخدمات: لإخفاء بطاقة نشاط أخفاه الأدمن، ولصورة التصنيف المرفوعة، ولتوليد البطاقات الخمس احتياطيًا قبل تطبيق الـ migration.
  const { all: serviceCategories, isLoading: serviceCategoriesLoading } = useServiceCategories();
  const themeColors = useThemeColors();

  function runAction(item: MenuItem) {
    // ↔ انشر عقارك / اطلب عقارك للمسجَّلين فقط — الضيف يتحوّل لصفحة التسجيل
    // برسالة (lib/guestGate.ts). الحماية الأساسية كمان فى app/publish/_layout.tsx.
    if (item.actionType === "route" && /^\/publish(\/|$)/.test(item.actionValue) && user?.is_anonymous) {
      // ↔ نافذة «تسجيل الدخول / ليس الآن» — الضيف يفضل فى التصفّح ولا يتسجّل خروجه إلا بموافقته.
      //   عند موافقته تُحفظ وجهة العودة (انشر عقارك ← create-listing / اطلب عقارك ← create-request) فتُفتح تلقائيًا بعد نجاح الدخول.
      promptGuestLogin(item.actionValue.includes("create-request") ? "request" : item.actionValue.includes("create-listing") ? "listing" : "generic");
      return;
    }
    if (item.actionType === "route" && item.actionValue === "/live/broadcast" && user?.is_anonymous) {
      Alert.alert(t("يجب تسجيل الدخول بحساب Google لبدء بث مباشر"), t("المتابعة كضيف لا تتيح بدء بث مباشر."));
      return;
    }
    // ↔ كارت «احمي استثمارك»: يفتح دليل مكاتب الاستشارات القانونية العقارية المتخصصة (النشاط السادس) — لا واتساب (حتى لو الصف فى القاعدة لسه action=whatsapp قبل تطبيق الـ migration).
    if (isLegalOfficesCard(item)) {
      try { router.push(LEGAL_OFFICES_ROUTE as Href); } catch (err: unknown) {
        console.warn("Legal offices navigation failed:", err);
        Alert.alert(t("تعذر فتح هذا القسم"), t("حدث خطأ غير متوقع، برجاء المحاولة لاحقًا."));
      }
      return;
    }
    if (item.actionType === "route") {
      try {
        router.push(item.actionValue as Href);
      } catch (err: unknown) {
        console.warn("Menu item navigation failed:", item.actionValue, err);
        Alert.alert(t("تعذر فتح هذا القسم"), t("حدث خطأ غير متوقع، برجاء المحاولة لاحقًا."));
      }
    } else if (item.actionType === "whatsapp") {
      openExternalUrl(waLink(t(item.actionValue)));
    } else if (item.actionType === "url") {
      openExternalUrl(item.actionValue);
    }
  }

  // buildRows بتتعامل مع الحذف بأمان: الكارت اللي كان مقترن بالكارت
  // المخفي بيتحوّل لصف مستقل.
  // ↔ بطاقات الخدمات: تُربط بالتصنيفات أولًا (إخفاء تصنيف مخفى + توليد احتياطى لو لا بطاقات فى القاعدة بعد) ثم نُبقى الفعّال فقط.
  //   أثناء تحميل التصنيفات (أول فتح) لا نولّد احتياطيًا حتى لا تومض بطاقات ثم تتغير؛ المرجع الثابت (القائمة الاحتياطية) يغطى فشل الجلب.
  const withServices = serviceCategoriesLoading ? menuItems : applyServiceCategories(menuItems, serviceCategories);
  const visibleMenuItems = withServices
    .filter((i) => i.active)
    .filter((i) => liveFeatureEnabled || !isLiveMenuItem(i));
  const rows = buildRows(visibleMenuItems);
  const categoryByKey = new Map(serviceCategories.map((c) => [c.key, c]));

  // ↔ رسم كارت واحد: بطاقة نشاط الخدمات (ServiceCard) أو الكارت العادى (MenuCard). الخصائص الخاصة بالكروت العادية (iconBoxHeight/circleSize...)
  //   لا تهم بطاقة النشاط؛ ارتفاعها من serviceMinHeight (يختلف حسب موضعها فى الصف).
  function renderCard(
    item: MenuItem,
    opts: { flex?: boolean; minHeight?: number; iconBoxHeight?: number; circleSize?: number; serviceMinHeight?: number }
  ) {
    if (isServiceCardItem(item) && !isLegalOfficesCard(item)) {
      const key = item.actionValue.trim().replace(/^\/services\//, "").replace(/\/$/, "");
      return (
        <ServiceCard
          key={item.id}
          item={item}
          image={serviceCardImageFor(item, categoryByKey.get(key))}
          flex={opts.flex}
          minHeight={opts.serviceMinHeight}
          onPress={() => runAction(item)}
        />
      );
    }
    return (
      <MenuCard
        key={item.id}
        item={item}
        flex={opts.flex}
        minHeight={opts.minHeight}
        iconBoxHeight={opts.iconBoxHeight}
        circleSize={opts.circleSize}
        onPress={() => runAction(item)}
      />
    );
  }

  // ↔ رسم صف واحد من عناصر القائمة.
  function renderRow(row: Row) {
    if (row.type === "services") {
      // ↔ عنوان قسم «الخدمات» فقط (لا حاوية ولا شريط متحرك) — البطاقات الخمس صفوف مستقلة بعده.
      return <ServicesHeading key={row.item.id + "-services"} title={row.item.title} />;
    }
    if (row.type === "full") {
      if (isServiceCardItem(row.item) && !isLegalOfficesCard(row.item)) {
        return renderCard(row.item, { serviceMinHeight: row.item.size === "full" ? H.serviceFull : H.tallPair - 54 });
      }
      return (
        <MenuCard key={row.item.id} item={row.item} iconBoxHeight={row.item.ctaLabel ? 92 : 46} minHeight={row.item.size === "full" ? undefined : H.wide} onPress={() => runAction(row.item)} />
      );
    }
    if (row.type === "pair") {
      // ↔ صف نصفين متجاورين (إدارة الحساب + المساحة الإعلانية الثانية، أو بطاقتا نشاط): ارتفاع أدنى موحّد فيتساوى الكارتان.
      const circle = accountCircleSize(H.pair);
      const hasSlot2 = row.items.some((i) => i.iconKey === "ad_space_2");
      const geo = hasSlot2 && colW > 0 ? slot2Geometry({ rowWidth: rowW, cellWidth: colW, circle, rowGap: ROW_GAP, gapToCircle: SLOT2_GAP_TO_CIRCLE }) : null;
      return (
        <View key={row.items.map((r) => r.id).join("-")} style={styles.row}>
          {row.items.map((item) => {
            if (item.iconKey === "ad_space_2") {
              return (
                <View key={item.id} style={{ flex: 1, minWidth: 0, maxWidth: "100%", minHeight: H.pair, justifyContent: "center", ...startMargin(geo?.marginStart ?? 0) }}>
                  <View style={{ width: "100%", height: circle }}>
                    <AdBannerCarousel
                      slot={AD_SLOT_BESIDE_ACCOUNT}
                      banners={adBanners2 ?? []}
                      onPlaceholderPress={() => router.push("/ad-space?slot=menu_beside_account" as Href)}
                    />
                  </View>
                </View>
              );
            }
            const node = renderCard(item, {
              flex: true,
              minHeight: H.pair,
              iconBoxHeight: 70,
              circleSize: circle,
              serviceMinHeight: H.serviceHalf,
            });
            // خانة «إدارة الحساب» بعرضها الأصلى ثابتًا (نصف الصف) حتى لا تتحرك عندما تمتد المساحة الثانية نحوها.
            return geo ? <View key={item.id} style={{ width: colW, minHeight: H.pair }}>{node}</View> : node;
          })}
        </View>
      );
    }
    if (row.type === "stackTall") {
      // نصفين مكدّسين (أول عنصر فى JSX = بداية الصف: يمين فى RTL) + الطويل بعدهم.
      return (
        <View key={row.tall.id + "-stacktall"} style={styles.row}>
          <View style={styles.stackCol}>
            {row.stack.map((item) =>
              renderCard(item, { flex: true, iconBoxHeight: 70, circleSize: accountCircleSize((H.stackTall - 12) / 2), serviceMinHeight: H.serviceStack })
            )}
          </View>
          {renderCard(row.tall, { flex: true, minHeight: H.stackTall, iconBoxHeight: 90, serviceMinHeight: H.stackTall })}
        </View>
      );
    }
    if (row.type === "tallPair") {
      return (
        <View key={row.tall.id + "-tall"} style={styles.row}>
          {renderCard(row.tall, { flex: true, minHeight: H.tallPair, iconBoxHeight: 104, serviceMinHeight: H.tallPair })}
          <View style={styles.stackCol}>
            {row.stack.map((item) =>
              renderCard(item, { flex: true, iconBoxHeight: 54, circleSize: accountCircleSize((H.tallPair - 12) / 2), serviceMinHeight: H.serviceStack })
            )}
          </View>
        </View>
      );
    }
    if (row.type === "wideRound") {
      return (
        <View key={row.wide.id + "-wideround"} style={[styles.row, { alignItems: row.round.iconKey === "account_circle" ? "center" : "flex-end" }]}>
          <MenuCard item={row.wide} flex minHeight={H.wide} iconBoxHeight={72} onPress={() => runAction(row.wide)} />
          <MenuCard item={row.round} shape="circle" iconBoxHeight={26} roundSide={roundSideFor(row.wide)} onPress={() => runAction(row.round)} />
        </View>
      );
    }
    return (
      <View key={row.round.id + "-round"} style={[styles.row, { alignItems: row.round.iconKey === "account_circle" ? "center" : "flex-end" }]}>
        <MenuCard item={row.round} shape="circle" iconBoxHeight={26} roundSide={roundSideFor(row.wide)} onPress={() => runAction(row.round)} />
        <MenuCard item={row.wide} flex minHeight={H.wide} iconBoxHeight={72} onPress={() => runAction(row.wide)} />
      </View>
    );
  }

  // ↔ زر «أضف شركتك (+)» يلى آخر بطاقة نشاط ظاهرة مباشرة (أو يلى عنوان «الخدمات» لو كل البطاقات مخفية). لا قسم ظاهر = لا زر.
  const addCompanyAt = addCompanyAnchorIndex(rows);
  const renderedRows: ReactNode[] = [];
  rows.forEach((row, i) => {
    renderedRows.push(renderRow(row));
    if (i === addCompanyAt) renderedRows.push(<AddCompanyButton key="add-company" />);
  });

  const content = (
    <>
      <PageTopBar
        title={t("القائمة")}
        notifBadgeCount={notifications.totalUnread}
        onOpenNotifications={() => setNotifMenuVisible(true)}
        onOpenOffers={offersBar.onOpenOffers}
        offersBadge={offersBar.offersBadge}
        onOpenSettings={openSettingsDrawer}
      />

      {/* ↔ paddingBottom كبير عشان آخر كارت يقدر يتمرّر فوق شريط المهام العائم
          (ارتفاعه 52 + 14 هامش + حافة الأمان السفلية) بدل ما يتغطّى بيه. */}
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: 112 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
        onLayout={(e) => setScrollW(Math.round(e.nativeEvent.layout.width))}
      >
        {/* ↔ البانر الإعلاني: إعلانات الأدمن + صورة "ضع إعلانك هنا" الدائمة فى دورة واحدة
            (الأدمن يقدر يعطّل الصورة الدائمة من لوحة التحكم) — شوف AdBannerCarousel. */}
        <AdBannerCarousel
          banners={adBanners ?? []}
          // ↔ بدل التحويل لواتساب: صفحة حجز المساحة الإعلانية (صورة + مدة 7/14/30 يومًا + سداد). الحصرى بواتساب من داخل الصفحة.
          onPlaceholderPress={() => router.push("/ad-space" as Href)}
        />

        {/* عناصر القائمة الديناميكية (بما فيها صف «الخدمات») */}
        {renderedRows}

        {!!activeLives?.length && (
          <Pressable
            style={styles.liveNowBanner}
            onPress={() => router.push(`/live/${activeLives[0].roomName}` as Href)}
          >
            <View style={styles.liveNowDot} />
            <Text style={styles.liveNowText} numberOfLines={1}>
              {activeLives[0].hostName || t("أحد المعلنين")} {t("يبث مباشرة الآن")}
              {activeLives.length > 1 ? ` +${activeLives.length - 1}` : ""}
            </Text>
            <Text style={styles.liveNowJoin}>{t("مشاهدة")}</Text>
          </Pressable>
        )}

        {/* ↔ «إعلانات مميزة» فى نهاية صفحة القائمة. */}
        <FeaturedAdsStrip style={{ paddingHorizontal: 0 }} />
      </ScrollView>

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
    </>
  );

  // ↔ خلفية الصفحة (الوضع الفاتح): تدرّج بيج/كريمي زي المرجع. الوضع
  // الداكن بيفضل على لون الثيم العادي.
  if (themeColors.isDark) {
    return <View style={[styles.container, { backgroundColor: themeColors.background }]}>{content}</View>;
  }
  return (
    <LinearGradient colors={["#E8D2A6", "#F1DDB5", "#FAEFD4"]} style={styles.container}>
      {content}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 14, gap: 12 },
  row: { flexDirection: "row", gap: 12 },
  stackCol: { flex: 1, gap: 12 },
  liveNowBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: "#111827", borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 4,
  },
  liveNowDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#ef4444" },
  liveNowText: { flex: 1, color: "white", fontSize: 12, fontWeight: "800" },
  liveNowJoin: { color: "#22A652", fontSize: 12, fontWeight: "900" },
});