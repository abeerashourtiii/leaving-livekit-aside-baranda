import { isServicesMenuItem, isServiceCardItem } from "../menuRows";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../supabase";
import { useCurrentUser } from "./useCurrentUser";
import type { Json } from "../../src/types/supabase";

// ↔ imageSize/imageFit/textLayout only take effect when imageUrl is set
// (a custom uploaded photo) or icon_key happens to map to one of the
// bundled illustrations in lib/menuIconRegistry.tsx — a plain vector
// icon (no image at all) always renders the same small way regardless
// of these fields. See 20260908000000_menu_item_custom_images.sql for
// the full explanation of each value.
export type MenuImageSize = "small" | "medium" | "large" | "full";
export type MenuImageFit = "contain" | "cover";
export type MenuTextLayout = "below" | "above" | "overlay" | "hidden" | "beside";
export type MenuImageSide = "left" | "right";
export type MenuTextVAlign = "top" | "middle" | "bottom";
export type MenuTextHAlign = "right" | "center" | "left";
export type MenuFontStyle = "normal" | "italic";

export type MenuItem = {
  id: string;
  title: string;
  subtitle: string | null;
  color: string;
  iconKey: string;
  // 'tall' pairs with the next two 'half' items (search-style hero card);
  // 'round' pairs with the following 'half' item as a small square button.
  size: "full" | "half" | "tall" | "round";
  actionType: "whatsapp" | "route" | "url";
  actionValue: string;
  sortOrder: number;
  active: boolean;
  ctaLabel: string | null;
  imageUrl: string | null;
  imageSize: MenuImageSize;
  imageFit: MenuImageFit;
  textLayout: MenuTextLayout;
  imageSide: MenuImageSide;
  fontSize: number | null;
  fontBold: boolean;
  fontColor: string | null;
  textVAlign: MenuTextVAlign;
  textHAlign: MenuTextHAlign;
  // ↔ الفراغ بين حواف الصورة المرفقة وحواف الكارت، بالبكسل — null يعني
  // "القيمة التلقائية القديمة حسب imageSize" (شوف MEDIA_PAD فى menu.tsx)
  imagePadH: number | null;
  imagePadV: number | null;
  fontStyle: MenuFontStyle;
  // ↔ اختياريين (optional) عشان أي كود قديم بيبني MenuItem يدويًا يفضل
  // شغّال. colorEnd = نهاية تدرّج لون الكارت (null = لون ثابت). badgeLabel =
  // شارة/سطر إضافي (شوف 20260929010000_menu_reference_layout.sql).
  colorEnd?: string | null;
  badgeLabel?: string | null;
};

type Row = {
  id: string;
  title: string;
  subtitle: string | null;
  color: string;
  icon_key: string;
  size: "full" | "half" | "tall" | "round";
  action_type: "whatsapp" | "route" | "url";
  action_value: string;
  sort_order: number;
  active: boolean;
  cta_label: string | null;
  image_url: string | null;
  image_size: MenuImageSize;
  image_fit: MenuImageFit;
  text_layout: MenuTextLayout;
  image_side: MenuImageSide;
  font_size: number | null;
  font_bold: boolean;
  font_color: string | null;
  text_valign: MenuTextVAlign;
  text_halign: MenuTextHAlign;
  image_pad_h: number | null;
  image_pad_v: number | null;
  font_style: MenuFontStyle;
  color_end: string | null;
  badge_label: string | null;
};

type MenuItemInsert = {
  title: string;
  subtitle: string | null;
  color: string;
  icon_key: string;
  size: "full" | "half" | "tall" | "round";
  action_type: "whatsapp" | "route" | "url";
  action_value: string;
  sort_order: number;
  cta_label: string | null;
  image_url: string | null;
  image_size: MenuImageSize;
  image_fit: MenuImageFit;
  text_layout: MenuTextLayout;
  image_side: MenuImageSide;
  font_size: number | null;
  font_bold: boolean;
  font_color: string | null;
  text_valign: MenuTextVAlign;
  text_halign: MenuTextHAlign;
  image_pad_h: number | null;
  image_pad_v: number | null;
  font_style: MenuFontStyle;
  color_end?: string | null;
  badge_label?: string | null;
};

type MenuItemUpdate = Partial<MenuItemInsert> & {
  active?: boolean;
};

function rowToItem(r: Row): MenuItem {
  return {
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    color: r.color,
    iconKey: r.icon_key,
    size: r.size,
    actionType: r.action_type,
    actionValue: r.action_value,
    sortOrder: r.sort_order,
    active: r.active,
    ctaLabel: r.cta_label ?? null,
    imageUrl: r.image_url ?? null,
    imageSize: r.image_size ?? "medium",
    imageFit: r.image_fit ?? "contain",
    textLayout: r.text_layout ?? "below",
    imageSide: r.image_side ?? "right",
    fontSize: r.font_size ?? null,
    fontBold: r.font_bold ?? true,
    fontColor: r.font_color ?? null,
    textVAlign: r.text_valign ?? "middle",
    textHAlign: r.text_halign ?? "center",
    imagePadH: r.image_pad_h ?? null,
    imagePadV: r.image_pad_v ?? null,
    fontStyle: r.font_style ?? "normal",
    colorEnd: r.color_end ?? null,
    badgeLabel: r.badge_label ?? null,
  };
}


const MENU_COLUMNS_BASE = "id, title, subtitle, color, icon_key, size, action_type, action_value, sort_order, active, cta_label, image_url, image_size, image_fit, text_layout, image_side, font_size, font_bold, font_color, text_valign, text_halign, image_pad_h, image_pad_v, font_style, created_at";
const MENU_COLUMNS_FULL = "id, title, subtitle, color, icon_key, size, action_type, action_value, sort_order, active, cta_label, image_url, image_size, image_fit, text_layout, image_side, font_size, font_bold, font_color, text_valign, text_halign, image_pad_h, image_pad_v, font_style, color_end, badge_label, created_at";

// ↔ بيجرّب الأعمدة الجديدة (color_end / badge_label — migration
// 20260929010000) الأول، ولو الـ migration لسه ما اتطبّقتش على قاعدة
// البيانات (Postgres بيرجّع خطأ عمود غير موجود) بيرجع تلقائيًا للأعمدة
// القديمة بدل ما صفحة القائمة كلها تفضل فاضية.
export async function fetchMenuRows(activeOnly: boolean): Promise<MenuItem[]> {
  async function run(columns: string) {
    let q = supabase.from("menu_items").select(columns);
    if (activeOnly) q = q.eq("active", true);
    return q.order("sort_order", { ascending: true });
  }
  let res = await run(MENU_COLUMNS_FULL);
  if (res.error) res = await run(MENU_COLUMNS_BASE);
  if (res.error) throw res.error;
  return ((res.data ?? []) as unknown as Row[]).map(rowToItem);
}

// ↔ صف «الخدمات» فى menu_items (migration 20261125000000_services_admin.sql): هو **عنوان** قسم «الخدمات» (بعد إعادة التصميم Bento) وليس كارتًا
//   عاديًا — العنوان والترتيب والتفعيل منه، ووجهته الثابتة /services علامة فقط (لا تُفتح كصفحة). menu.tsx يرسمه كـ ServicesHeading.
//   وبطاقات الأنشطة الخمس صفوف عادية وجهتها /services/<التصنيف> (isServiceCardItem) — migration 20261130000000_menu_bento_services.sql.
export { isServicesMenuItem, isServiceCardItem };

// ↔ the menu page's card list — was hardcoded JSX before, now driven
// entirely by public.menu_items. يعيد الكروت الفعّالة + صف «الخدمات» حتى لو معطّل (active=false) ليعرف menu.tsx أن الأدمن أخفاه عمدًا
// فلا يولّد بطاقات الخدمات احتياطيًا. وكذلك بطاقات الأنشطة المعطّلة تُعاد (ويُخفيها menu.tsx) كى لا يظنّها الاحتياطى «غير موجودة» فيعيد توليدها.
export function useActiveMenuItems() {
  const { user, loading } = useCurrentUser();

  return useQuery({
    queryKey: ["menuItems", "active", user?.id ?? "anonymous"],
    queryFn: async (): Promise<MenuItem[]> => {
      const rows = await fetchMenuRows(false);
      return rows.filter((r) => r.active || isServicesMenuItem(r) || isServiceCardItem(r));
    },
    enabled: !loading && !!user,
    staleTime: 30_000,
  });
}

// ↔ the admin "أيقونات القائمة" tab — every item, active or not.
export function useAllMenuItems() {
  return useQuery({
    queryKey: ["menuItems", "all"],
    queryFn: async (): Promise<MenuItem[]> => {
      return fetchMenuRows(false);
    },
    staleTime: 10_000,
  });
}

// ↔ تحويل مدخل الواجهة لصف menu_items (مشترك بين create وcreateAt).
function toInsertPayload(input: Omit<MenuItem, "id" | "active"> & { sortOrder?: number }): MenuItemInsert {
  return {
    title: input.title,
    subtitle: input.subtitle,
    color: input.color,
    icon_key: input.iconKey,
    size: input.size,
    action_type: input.actionType,
    action_value: input.actionValue,
    sort_order: input.sortOrder ?? 0,
    cta_label: input.ctaLabel ?? null,
    image_url: input.imageUrl ?? null,
    image_size: input.imageSize ?? "medium",
    image_fit: input.imageFit ?? "contain",
    text_layout: input.textLayout ?? "below",
    image_side: input.imageSide ?? "right",
    font_size: input.fontSize ?? null,
    font_bold: input.fontBold ?? false,
    font_color: input.fontColor ?? null,
    text_valign: input.textVAlign ?? "middle",
    text_halign: input.textHAlign ?? "center",
    image_pad_h: input.imagePadH ?? null,
    image_pad_v: input.imagePadV ?? null,
    font_style: input.fontStyle ?? "normal",
    color_end: input.colorEnd ?? null,
    badge_label: input.badgeLabel ?? null,
  };
}

export function useMenuItemMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["menuItems"] });

  const create = useMutation({
    mutationFn: async (input: Omit<MenuItem, "id" | "active"> & { sortOrder?: number }): Promise<string> => {
      const payload = toInsertPayload(input);

      const { data, error } = await supabase.from("menu_items").insert(payload).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: invalidate,
  });

  // ↔ L8: إنشاء العنصر فى موضعه فى معاملة واحدة (RPC admin_create_menu_item_at). قبل تطبيق الـ migration نرجع للإدراج ثم إعادة الترتيب.
  const createAt = useMutation({
    mutationFn: async ({ input, position }: { input: Omit<MenuItem, "id" | "active">; position: number | null }): Promise<string> => {
      const payload = toInsertPayload(input);
      const { data, error } = await supabase.rpc("admin_create_menu_item_at", { p_row: payload as unknown as Json, p_position: position });
      if (!error && typeof data === "string") return data;
      const missing = !!error && (error.code === "PGRST202" || error.code === "42883" || /could not find the function/i.test(error.message ?? ""));
      if (error && !missing) throw error;

      const ins = await supabase.from("menu_items").insert(payload).select("id").single();
      if (ins.error) throw ins.error;
      const newId = ins.data.id as string;
      if (position && position > 0) {
        const { data: rows, error: listErr } = await supabase.from("menu_items").select("id").order("sort_order", { ascending: true });
        if (listErr) throw listErr;
        const ids = ((rows ?? []) as { id: string }[]).map((r) => r.id).filter((id) => id !== newId);
        ids.splice(Math.max(0, Math.min(ids.length, position - 1)), 0, newId);
        const { error: reErr } = await supabase.rpc("admin_reorder_menu_items", { p_ids: ids });
        if (reErr) throw reErr;
      }
      return newId;
    },
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Omit<MenuItem, "id">> }) => {
      const row: MenuItemUpdate = {};
      if (patch.title !== undefined) row.title = patch.title;
      if (patch.subtitle !== undefined) row.subtitle = patch.subtitle;
      if (patch.color !== undefined) row.color = patch.color;
      if (patch.iconKey !== undefined) row.icon_key = patch.iconKey;
      if (patch.size !== undefined) row.size = patch.size;
      if (patch.actionType !== undefined) row.action_type = patch.actionType;
      if (patch.actionValue !== undefined) row.action_value = patch.actionValue;
      if (patch.sortOrder !== undefined) row.sort_order = patch.sortOrder;
      if (patch.active !== undefined) row.active = patch.active;
      if (patch.ctaLabel !== undefined) row.cta_label = patch.ctaLabel;
      // imageUrl can be explicitly set to null (admin removed the custom
      // image to fall back to icon_key again), so this checks
      // "key present in patch" rather than "value is truthy".
      if ("imageUrl" in patch) row.image_url = patch.imageUrl ?? null;
      if (patch.imageSize !== undefined) row.image_size = patch.imageSize;
      if (patch.imageFit !== undefined) row.image_fit = patch.imageFit;
      if (patch.textLayout !== undefined) row.text_layout = patch.textLayout;
      if (patch.imageSide !== undefined) row.image_side = patch.imageSide;
      // fontSize/fontColor can be explicitly reset to null (admin chose
      // "استخدم الافتراضي" again), so — same as imageUrl above — this
      // checks "key present in patch" rather than "value is truthy".
      if ("fontSize" in patch) row.font_size = patch.fontSize ?? null;
      if (patch.fontBold !== undefined) row.font_bold = patch.fontBold;
      if ("fontColor" in patch) row.font_color = patch.fontColor ?? null;
      if (patch.textVAlign !== undefined) row.text_valign = patch.textVAlign;
      if (patch.textHAlign !== undefined) row.text_halign = patch.textHAlign;
      // imagePadH/imagePadV can be explicitly reset to null ("تلقائي" مرة
      // تانية)، فبنتأكد إن المفتاح موجود فى الـ patch مش إن قيمته truthy.
      if ("imagePadH" in patch) row.image_pad_h = patch.imagePadH ?? null;
      if ("imagePadV" in patch) row.image_pad_v = patch.imagePadV ?? null;
      if (patch.fontStyle !== undefined) row.font_style = patch.fontStyle;
      if ("colorEnd" in patch) row.color_end = patch.colorEnd ?? null;
      if ("badgeLabel" in patch) row.badge_label = patch.badgeLabel ?? null;

      const { error } = await supabase.from("menu_items").update(row).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("menu_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  // ↔ "إعادة ترتيب الأيقونات" — swaps two items' sort_order.
  const reorder = useMutation({
    mutationFn: async ({ a, b }: { a: { id: string; sortOrder: number }; b: { id: string; sortOrder: number } }) => {
      // ↔ G9: تبديل ذرّى فى معاملة واحدة (RPC admin_swap_menu_items) بدل تحديثين متتاليين قد يفشل ثانيهما فيتكرر الترتيب.
      const { error } = await supabase.rpc("admin_swap_menu_items", { p_a: a.id, p_b: b.id });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  // ↔ طلب "تحديد مكان الأيقونة (الجديدة أو الموجودة) بدل بس تحريكها
  // خطوة واحدة لفوق/تحت فى كل مرة" — بياخد قايمة العناصر بترتيبها
  // الحالي، يشيل العنصر المطلوب من مكانه، يحطه فى الموضع الجديد
  // (1-indexed زي ما ظاهر للأدمن)، وبعدين يعيد ترقيم sort_order لكل
  // العناصر بالتتابع (0,1,2...) فى استعلامات تحديث منفصلة. عدد عناصر
  // القائمة محدود جدًا (لوحة أدمن، مش قايمة ضخمة)، فتحديث كل الصفوف فى
  // كل نقلة تكلفته مهملة، وده أبسط وأضمن بكتير من محاولة حساب فجوات فى
  // sort_order يدويًا.
  const moveToPosition = useMutation({
    mutationFn: async ({ id, items, position }: { id: string; items: MenuItem[]; position: number }) => {
      const ordered = [...items].sort((a, b) => a.sortOrder - b.sortOrder);
      const currentIndex = ordered.findIndex((i) => i.id === id);
      if (currentIndex === -1) return;
      const [moved] = ordered.splice(currentIndex, 1);
      const targetIndex = Math.max(0, Math.min(ordered.length, position - 1));
      ordered.splice(targetIndex, 0, moved);

      // ↔ G9: إعادة الترقيم كاملةً فى معاملة واحدة (RPC admin_reorder_menu_items) بدل تحديث كل عنصر بطلب منفصل (فشل المنتصف = ترتيب متضارب).
      const { error } = await supabase.rpc("admin_reorder_menu_items", { p_ids: ordered.map((i) => i.id) });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  return { create, createAt, update, remove, reorder, moveToPosition };
}