-- supabase/migrations/20261206001400_ad_slot_menu_beside_account.sql
-- ↔ «المساحة الإعلانية الثانية» (Slot 2 = menu_beside_account) بجانب بطاقة «إدارة الحساب» فى صفحة القائمة — مستقلة تمامًا عن العلوية (Slot 1 = menu_top).
--   • ad_banners.slot / ad_space_orders.slot: menu_top (الافتراضى = كل الموجود حاليًا) أو menu_beside_account. بانرات المساحة الثانية لا تظهر فى البحث ولا فى المساحة العلوية.
--   • promo_settings.banner2_price_7/14/30_egp: أسعار المساحة الثانية مستقلة (يعدّلها المشرف الرئيسى من «الترويج»)؛ الافتراضى الرسمى 1000 / 1800 / 3300 ج.م.
--   • ad_carousel_settings.show_placeholder_2: إظهار «ضع إعلانك هنا» ضمن دورة المساحة الثانية (مستقل عن العلوية).
--   • create_ad_space_order(+p_slot) تسعّر حسب الخانة؛ admin_update_ad_space_order يُنشئ البانر فى خانة الطلب؛ admin_list_ad_space_orders(+slot).
--   • كارت «الإعدادات» فى menu_items يتحوّل إلى كارت «المساحة الإعلانية الثانية» (icon_key = ad_space_2) فيبقى خاضعًا للإظهار/الإخفاء والترتيب من «أيقونات القائمة»؛
--     والإعدادات صارت زر ☰ فى الشريط العلوى لصفحة القائمة (قائمة جانبية) — التطبيق نفسه لا يعتمد على هذا الصف للإعدادات.
--   • idempotent: قابل لإعادة التشغيل. ⚠ النسخ القديمة من التطبيق: بانرات المساحة الثانية قد تظهر لها ضمن البانر العلوى (لا تعرف عمود slot) حتى تُحدَّث.

-- ١) الأعمدة
alter table public.ad_banners add column if not exists slot text not null default 'menu_top';
alter table public.ad_banners drop constraint if exists ad_banners_slot_check;
alter table public.ad_banners add constraint ad_banners_slot_check check (slot in ('menu_top', 'menu_beside_account'));
create index if not exists ad_banners_slot_idx on public.ad_banners (slot, active, start_date, end_date);

alter table public.ad_space_orders add column if not exists slot text not null default 'menu_top';
alter table public.ad_space_orders drop constraint if exists ad_space_orders_slot_check;
alter table public.ad_space_orders add constraint ad_space_orders_slot_check check (slot in ('menu_top', 'menu_beside_account'));
-- المعلن يقرأ أعمدة محددة فقط من طلباته (20261116100001): نضيف slot لقائمة المسموح.
grant select (slot) on public.ad_space_orders to authenticated;

alter table public.promo_settings
  add column if not exists banner2_price_7_egp numeric(10,2) not null default 1000 check (banner2_price_7_egp >= 0),
  add column if not exists banner2_price_14_egp numeric(10,2) not null default 1800 check (banner2_price_14_egp >= 0),
  add column if not exists banner2_price_30_egp numeric(10,2) not null default 3300 check (banner2_price_30_egp >= 0);

alter table public.ad_carousel_settings add column if not exists show_placeholder_2 boolean not null default true;

-- ٢) إنشاء طلب حجز (مع الخانة). نحذف التوقيع القديم لتفادى الالتباس بين نسختين.
drop function if exists public.create_ad_space_order(text, integer, text);
create or replace function public.create_ad_space_order(
  p_image_url text,
  p_duration_days integer,
  p_title text default null,
  p_slot text default 'menu_top'
)
returns public.ad_space_orders
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_set public.promo_settings%rowtype;
  v_price numeric;
  v_slot text := coalesce(nullif(btrim(p_slot), ''), 'menu_top');
  v_url text := btrim(coalesce(p_image_url, ''));
  v_name text;
  v_phone text;
  v_email text;
  v_row public.ad_space_orders%rowtype;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if v_slot not in ('menu_top', 'menu_beside_account') then
    raise exception 'bad_slot';
  end if;
  if v_url !~ '^https://' or char_length(v_url) > 1000 then
    raise exception 'bad_image';
  end if;

  select * into v_set from public.promo_settings where id = true;
  if v_slot = 'menu_top' then
    if p_duration_days = 7 then v_price := v_set.banner_price_7_egp;
    elsif p_duration_days = 14 then v_price := v_set.banner_price_14_egp;
    elsif p_duration_days = 30 then v_price := v_set.banner_price_30_egp;
    else raise exception 'bad_duration';
    end if;
  else
    if p_duration_days = 7 then v_price := v_set.banner2_price_7_egp;
    elsif p_duration_days = 14 then v_price := v_set.banner2_price_14_egp;
    elsif p_duration_days = 30 then v_price := v_set.banner2_price_30_egp;
    else raise exception 'bad_duration';
    end if;
  end if;

  -- حد أقصى 5 طلبات مفتوحة غير مسدّدة لكل مستخدم (منع الإغراق).
  if (select count(*) from public.ad_space_orders where payer_id = v_uid and status = 'pending_payment') >= 5 then
    raise exception 'too_many_open_orders';
  end if;

  select p.full_name, p.phone_e164, u.email::text
    into v_name, v_phone, v_email
    from public.profiles p
    left join auth.users u on u.id = p.id
   where p.id = v_uid;

  insert into public.ad_space_orders (payer_id, payer_name, payer_phone, payer_email, title, image_url, duration_days, price_egp, slot)
  values (v_uid, v_name, v_phone, v_email, left(coalesce(nullif(btrim(p_title), ''), 'إعلان ' || coalesce(v_name, '')), 120), v_url, p_duration_days, v_price, v_slot)
  returning * into v_row;
  return v_row;
end;
$$;
revoke all on function public.create_ad_space_order(text, integer, text, text) from public;
grant execute on function public.create_ad_space_order(text, integer, text, text) to authenticated;

-- ٣) قائمة الأدمن (+slot) — باقى الأعمدة كما فى 20261027000000_fix_admin_finance_lists.sql.
drop function if exists public.admin_list_ad_space_orders();
create function public.admin_list_ad_space_orders()
returns table (
  id uuid, title text, image_url text, duration_days integer, price_egp numeric, status text,
  payment_method text, payment_sender_name text, payment_contact_phone text, payment_submitted_at timestamptz,
  payment_ref text, admin_note text, paid_at timestamptz, starts_at timestamptz, ends_at timestamptz, created_at timestamptz,
  payer_id uuid, payer_name text, payer_phone text, payer_email text, slot text
)
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform public.expire_ad_space_orders();
  return query
    select o.id, o.title::text, o.image_url::text, o.duration_days::integer, o.price_egp::numeric, o.status::text,
           o.payment_method::text, o.payment_sender_name::text, o.payment_contact_phone::text, o.payment_submitted_at,
           o.payment_ref::text, o.admin_note::text, o.paid_at, o.starts_at, o.ends_at, o.created_at,
           o.payer_id,
           coalesce(p.full_name::text, o.payer_name::text),
           coalesce(p.phone_e164::text, o.payer_phone::text),
           coalesce(u.email::text, o.payer_email::text),
           o.slot::text
      from public.ad_space_orders o
      left join public.profiles p on p.id = o.payer_id
      left join auth.users u on u.id = o.payer_id
     order by o.created_at desc;
end;
$$;
revoke all on function public.admin_list_ad_space_orders() from public;
grant execute on function public.admin_list_ad_space_orders() to authenticated;

-- ٤) تفعيل/إيقاف الطلب: البانر يُنشأ فى خانة الطلب (باقى المنطق كما فى 20261024000000_ad_space_orders.sql).
create or replace function public.admin_update_ad_space_order(
  p_id uuid,
  p_status text,
  p_payment_ref text default null,
  p_admin_note text default null
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_order public.ad_space_orders%rowtype;
  v_banner uuid;
  v_start date := current_date;
  v_end date;
begin
  if not public.admin_has_permission('deals') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status not in ('pending_payment', 'submitted', 'active', 'rejected', 'cancelled') then
    raise exception 'bad_status';
  end if;
  select * into v_order from public.ad_space_orders where id = p_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;

  if p_status = 'active' then
    if v_order.status = 'active' then
      update public.ad_space_orders
         set payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
             admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
             handled_by = auth.uid(), handled_at = now()
       where id = p_id;
      return;
    end if;
    v_end := v_start + (v_order.duration_days - 1);
    v_banner := v_order.banner_id;
    if v_banner is not null and exists (select 1 from public.ad_banners where id = v_banner) then
      update public.ad_banners set active = true, start_date = v_start, end_date = v_end, image_url = v_order.image_url, slot = v_order.slot
       where id = v_banner;
    else
      insert into public.ad_banners (title, image_url, start_date, end_date, active, sort_order, slot)
      values (v_order.title, v_order.image_url, v_start, v_end, true, 0, v_order.slot)
      returning id into v_banner;
    end if;
    update public.ad_space_orders
       set status = 'active', paid_at = coalesce(paid_at, now()),
           starts_at = now(), ends_at = now() + make_interval(days => v_order.duration_days),
           banner_id = v_banner,
           payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
           admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
           handled_by = auth.uid(), handled_at = now()
     where id = p_id;
  else
    if v_order.banner_id is not null then
      update public.ad_banners set active = false where id = v_order.banner_id;
    end if;
    update public.ad_space_orders
       set status = p_status,
           payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
           admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
           handled_by = auth.uid(), handled_at = now()
     where id = p_id;
  end if;
end;
$$;
revoke all on function public.admin_update_ad_space_order(uuid, text, text, text) from public;
grant execute on function public.admin_update_ad_space_order(uuid, text, text, text) to authenticated;

-- ٥) كارت «الإعدادات» ← «المساحة الإعلانية الثانية» (فى الصف الثنائى بجانب إدارة الحساب). يُحدَّد بأيقونة الإعدادات أو مسارها.
update public.menu_items
   set title = 'المساحة الإعلانية الثانية',
       subtitle = null,
       icon_key = 'ad_space_2',
       action_type = 'route',
       action_value = '/ad-space?slot=menu_beside_account'
 where icon_key = 'settings' or (action_type = 'route' and btrim(action_value) = '/settings');

notify pgrst, 'reload schema';
