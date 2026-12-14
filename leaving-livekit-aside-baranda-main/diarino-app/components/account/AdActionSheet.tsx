import { useState } from "react";
import { router, type Href } from "expo-router";
import { Path } from "react-native-svg";
import { ActionSheet, ActionSheetItem } from "../shared/ActionSheet";
import { ConfirmModal } from "../shared/ConfirmModal";
import { showToast } from "../shared/Toast";
import { Property } from "../../lib/types";
import { MAX_PINNED_PROPERTIES, useDeleteProperty, useSetPropertyActive, useTogglePinProperty } from "../../lib/hooks/useProperties";
import { useLanguage } from "../../lib/hooks/useLanguage";
import { useCurrentUser } from "../../lib/hooks/useCurrentUser";
import { useMyDeals, DEAL_STATUS_LABELS } from "../../lib/hooks/useDeals";
import { DealReportModal } from "./DealReportModal";
import { adWindow, formatRemaining } from "../../lib/adWindow";
import { useMyAdPackages } from "../../lib/hooks/useAdPackages";
import { useActiveSponsoredReels } from "../../lib/hooks/useSponsoredReels";
import { SponsoredAdInfo, sponsoredAdInfo } from "../../lib/adPackages";
import { SponsoredAdDetailsModal } from "./SponsoredAdDetailsModal";

// ActionSheet بيقفل نفسه (onClose) قبل ما يشغّل إجراء الصف. على آيفون فتح Modal
// تانى فى نفس اللحظة اللى الأول بيتقفل فيها بيتتجاهل، فالإجراءات اللى بتفتح
// شاشة/نافذة بتتأخر شوية بعد القفل.
const AFTER_SHEET_CLOSE_MS = 350;

// ↔ خيارات الإعلان هنا للإدارة الأساسية فقط: التعديل / التثبيت / تغيير الحالة (تم البيع/الإيجار، نشط/غير نشط) / الحذف.
//   خيارات الترقية (مميز / افتتاحي) أُزيلت من هنا ومن كارت الإعلان نهائيًا — تنتقل كلها إلى قسم «باقات الإعلانات» (المرحلة الثانية).
type Props = { visible: boolean; ad: Property | null; pinnedCount: number; onClose: () => void };

export function AdActionSheet({ visible, ad, pinnedCount, onClose }: Props) {
  const { t, language } = useLanguage();
  const { user } = useCurrentUser();
  const { data: myDeals } = useMyDeals(user?.id);
  // ↔ «تم البيع / تم الإيجار»: الإعلان المطلوب تسجيل صفقته محفوظ هنا ومستقل عن `ad` (نفس سبب pendingDelete تحت).
  const [pendingDeal, setPendingDeal] = useState<Property | null>(null);
  // ↔ إصلاح: «حذف الإعلان» ماكانش بيعمل حاجة — ConfirmModal كان بيتعرض جوه نفس
  // المكوّن اللى بيرجّع null أول ما `ad` يبقى null (الـ sheet بيقفل نفسه قبل
  // الإجراء وأمّ الشاشة بتصفّر ad)، فنافذة التأكيد ما كانتش بتظهر أبدًا.
  // دلوقتى الإعلان المطلوب حذفه محفوظ هنا ومستقل عن `ad`.
  const [pendingDelete, setPendingDelete] = useState<Property | null>(null);
  // ↔ «عرض تفاصيل الإعلان الممول»: لقطة (الإعلان + بيانات ترويجه) وقت الضغط، مستقلة عن `ad` لنفس سبب pendingDelete (الـ sheet بيقفل وأمّ الشاشة بتصفّر ad).
  const [pendingSponsored, setPendingSponsored] = useState<{ ad: Property; info: SponsoredAdInfo } | null>(null);
  const { data: myAdOrders } = useMyAdPackages(user && !user.is_anonymous ? user.id : undefined);
  const { data: activeSponsored } = useActiveSponsoredReels();
  const deleteProperty = useDeleteProperty();
  const togglePin = useTogglePinProperty();
  const setActive = useSetPropertyActive();

  const maxPinnedMsg = t("الحد الأقصى ٣ إعلانات مثبتة — ألغِ تثبيت إعلان آخر أولًا");

  function handlePin(target: Property) {
    // Alert.alert مبيظهرش على الويب، فكل الرسائل هنا Toast (شغال على الكل).
    if (!target.pinned && pinnedCount >= MAX_PINNED_PROPERTIES) {
      showToast(maxPinnedMsg);
      return;
    }
    togglePin.mutate(
      { id: target.id, pinned: !target.pinned },
      {
        onSuccess: () => showToast(target.pinned ? t("تم إلغاء التثبيت") : t("تم تثبيت الإعلان في صفحة المعلن")),
        onError: (err) => showToast(err instanceof Error && err.message === "max_pinned" ? maxPinnedMsg : t("تعذر تحديث التثبيت، حاول مرة أخرى")),
      }
    );
  }

  // ↔ «غير نشط» / «تنشيط الإعلان»: يوقف ظهور الإعلان فى البحث وصفحة المعلن والريلز (يبقى فى إعلاناتي)، أو يعيده. العين المشطوبة = سيُصبح غير مرئى بالضغط،
  //   والعين العادية = سيعود النشر بالضغط. متاح فى أى وقت (لا يرتبط بنافذة الـ 24 ساعة) ويبقى محسوبًا فى حد الريلز.
  function handleToggleActive(target: Property) {
    const nextActive = target.isActive === false; // كان غير نشط ← نُنشّطه
    setActive.mutate(
      { id: target.id, active: nextActive },
      {
        onSuccess: () => showToast(nextActive ? t("تم تنشيط الإعلان وعاد ظهوره في البحث وصفحة المعلن") : t("تم إيقاف نشر الإعلان — لن يراه أحد غيرك حتى تنشّطه")),
        onError: () => showToast(t("تعذر تحديث حالة الإعلان، حاول مرة أخرى")),
      }
    );
  }
  const activeItem = (target: Property): ActionSheetItem => {
    const inactive = target.isActive === false;
    return {
      key: "active",
      label: inactive ? t("تنشيط الإعلان") : t("غير نشط"),
      icon: (p) => (
        <Path
          {...p}
          d={inactive
            ? "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 9a3 3 0 100 6 3 3 0 000-6z"
            : "M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22"}
        />
      ),
      onPress: () => handleToggleActive(target),
    };
  };

  const deleteItem = (target: Property): ActionSheetItem => ({
    key: "delete",
    label: t("حذف الإعلان"),
    danger: true,
    icon: (p) => <Path {...p} d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />,
    onPress: () => setTimeout(() => setPendingDelete(target), AFTER_SHEET_CLOSE_MS),
  });

  // ↔ الحذف متاح للمعلن فى أى وقت (لم يعد مرتبطًا بنافذة الـ 24 ساعة)؛ هذا العنصر احتياطى فقط ولا يظهر عمليًا.
  const lockedItem = (): ActionSheetItem => ({
    key: "locked",
    label: t("انتهت مدة التعديل (24 ساعة من النشر)."),
    disabled: true,
    icon: (p) => <Path {...p} d="M5 11h14v10H5zM8 11V7a4 4 0 018 0v4" />,
  });

  const closedItems = (target: Property): ActionSheetItem[] => {
    const deal = myDeals?.get(target.id);
    const closedWin = adWindow(target);
    const closedLabel = target.closedType === "rented" ? t("تم الإيجار") : t("تم البيع");
    // ↔ الفاتورة وتأكيد السداد (رسوم الخدمة عبر إنستاباي) — تظهر طالما الصفقة غير مسدَّدة.
    const invoiceItem: ActionSheetItem[] =
      deal && deal.status !== "paid"
        ? [{
            key: "invoice",
            label: deal.status === "submitted" ? t("الفاتورة — بانتظار مراجعة السداد") : t("الفاتورة وتأكيد السداد"),
            icon: (p) => <Path {...p} d="M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h6" />,
            onPress: () => setTimeout(() => router.push({ pathname: "/invoice", params: { propertyId: target.id } } as Href), AFTER_SHEET_CLOSE_MS),
          }]
        : [];
    return [
      {
        key: "closed",
        label: deal ? `${closedLabel} — ${t(DEAL_STATUS_LABELS[deal.status])}` : closedLabel,
        disabled: true,
        icon: (p) => <Path {...p} d="M20 6L9 17l-5-5" />,
      },
      ...invoiceItem,
      closedWin.deletable ? deleteItem(target) : lockedItem(),
    ];
  };

  // ↔ يظهر الخيار أعلى القائمة للإعلان الممول فقط (نشط/مجدول/قيد المراجعة/منتهٍ ضمن باقة، أو ترويج قديم نشط) — وليس للإعلانات المجانية.
  const sponsoredInfo = ad ? sponsoredAdInfo(ad.id, myAdOrders, (activeSponsored ?? []).map((r) => ({ propertyId: r.propertyId, placement: r.placement, startDate: r.startDate, endDate: r.endDate, active: r.active })), Date.now()) : null;
  const sponsoredItem = (target: Property, info: SponsoredAdInfo): ActionSheetItem => ({
    key: "sponsored",
    label: t("عرض تفاصيل الإعلان الممول"),
    icon: (p) => <Path {...p} d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />,
    onPress: () => setTimeout(() => setPendingSponsored({ ad: target, info }), AFTER_SHEET_CLOSE_MS),
  });
  // التجديد: بعد انتهاء الترويج الحالى فقط، وللإعلان المنشور النشط غير المغلق (الخادم يمنع ترقية إعلان عليه ترقية سارية/قيد المراجعة).
  const sp = pendingSponsored;
  const canRenew = !!sp && sp.info.phase === "expired" && sp.info.source === "package" && sp.ad.moderationStatus !== "pending" && sp.ad.moderationStatus !== "rejected" && sp.ad.isActive !== false && !sp.ad.closedType;
  function handleRenew() {
    if (!sp) return;
    if (!canRenew || !sp.info.tier) {
      showToast(t("التجديد متاح بعد انتهاء الترويج الحالي (للإعلان المنشور النشط)."));
      return;
    }
    const { ad: target, info } = sp;
    setPendingSponsored(null);
    setTimeout(() => router.push({ pathname: "/ad-packages", params: { renewTier: info.tier!, renewQty: String(info.qty), renewDays: String(info.days), renewProperty: target.id } } as Href), AFTER_SHEET_CLOSE_MS);
  }
  function handleChangePackage() {
    setPendingSponsored(null);
    setTimeout(() => router.push("/ad-packages" as Href), AFTER_SHEET_CLOSE_MS);
  }

  const win = ad ? adWindow(ad) : null;
  const editable = !!win && win.editable;
  const baseItems: ActionSheetItem[] = !ad ? [] : ad.closedType ? closedItems(ad) : [
    {
      key: "edit",
      // ↔ الإعلان المرفوض يقبل التعديل دائمًا (حتى بعد انتهاء مدة التعديل) عشان المعلن يصلّحه ويعيد إرساله للمراجعة.
      // التعديل متاح 24 ساعة من النشر (مع عدّاد الوقت المتبقى). الإعلان قيد المراجعة/المرفوض بلا مدة.
      label: editable
        ? win?.published && win.remainingMs != null
          ? `${t("تعديل الإعلان")} (${t("متبقي")} ${formatRemaining(win.remainingMs, language)})`
          : t("تعديل الإعلان")
        : t("تعديل غير متاح (انتهت مدة الـ 24 ساعة)"),
      disabled: !editable,
      icon: (p) => <Path {...p} d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4z" />,
      onPress: () => {
        if (!editable) return;
        setTimeout(() => router.push({ pathname: "/publish/create-listing", params: { editId: ad.id } }), AFTER_SHEET_CLOSE_MS);
      },
    },
    {
      key: "pin",
      label: ad.pinned ? t("إلغاء التثبيت") : t("تثبيت في أعلى صفحة المعلن"),
      icon: (p) => <Path {...p} d="M12 17v5M9 10.76V6a2 2 0 012-2h2a2 2 0 012 2v4.76a2 2 0 00.4 1.2L18 15H6l2.6-3.04a2 2 0 00.4-1.2z" />,
      onPress: () => handlePin(ad),
    },
    {
      key: "deal",
      // ↔ «تم البيع» للإعلان البيع و«تم الإيجار» للإعلان الإيجار (حسب غرض الإعلان).
      label: ad.purpose === "rent" ? t("تم الإيجار — تسجيل الصفقة") : t("تم البيع — تسجيل الصفقة"),
      icon: (p) => <Path {...p} d="M20 6L9 17l-5-5" />,
      onPress: () => setTimeout(() => setPendingDeal(ad), AFTER_SHEET_CLOSE_MS),
    },
    activeItem(ad),
    win?.deletable ? deleteItem(ad) : lockedItem(),
  ];
  const items: ActionSheetItem[] = ad && sponsoredInfo ? [sponsoredItem(ad, sponsoredInfo), ...baseItems] : baseItems;

  return (
    <>
      {ad && <ActionSheet visible={visible} title={t(ad.shortTitle || ad.title)} items={items} onClose={onClose} />}
      <SponsoredAdDetailsModal
        visible={!!pendingSponsored}
        ad={pendingSponsored?.ad ?? null}
        info={pendingSponsored?.info ?? null}
        canRenew={canRenew}
        onClose={() => setPendingSponsored(null)}
        onRenew={handleRenew}
        onChangePackage={handleChangePackage}
      />
      <DealReportModal visible={!!pendingDeal} ad={pendingDeal} onClose={() => setPendingDeal(null)} />
      <ConfirmModal
        visible={!!pendingDelete}
        title={t("حذف الإعلان")}
        text={pendingDelete ? `${t("هل أنت متأكد من حذف")} "${t(pendingDelete.shortTitle || pendingDelete.title)}"؟ ${t("يُحذف الإعلان نهائيًا من التطبيق مع صوره وفيديوهاته، ويُتاح مكانه لإعلان جديد. لا يمكن التراجع عن هذا الإجراء.")}` : ""}
        confirmLabel={t("حذف")}
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (!target) return;
          deleteProperty.mutate(target.id, {
            onSuccess: () => showToast(t("تم حذف الإعلان")),
            onError: () => showToast(t("تعذر حذف الإعلان، حاول مرة أخرى")),
          });
        }}
      />
    </>
  );
}
