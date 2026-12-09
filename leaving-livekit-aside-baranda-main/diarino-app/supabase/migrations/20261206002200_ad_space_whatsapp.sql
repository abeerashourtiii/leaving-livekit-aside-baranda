-- supabase/migrations/20261206002200_ad_space_whatsapp.sql
-- ↔ «رقم واتساب المعلن» (اختيارى) فى المساحتين الإعلانيتين (العلوية menu_top والثانية menu_beside_account):
--   • ad_space_orders / ad_banners / ad_space_edit_requests.whatsapp_phone: أرقام دولية فقط (8–15 رقمًا، بلا + أو مسافات) — التطبيق ينظّف الرقم
--     ويضيف كود مصر (+20) للأرقام المحلية ثم يولّد رابط wa.me تلقائيًا. null/فارغ = لا تحويل عند الضغط على صورة الإعلان.
--   • create_ad_space_order(+p_whatsapp)، request_ad_space_edit(+p_whatsapp: null = بلا تغيير، '' = إزالة الرقم)،
--     admin_list_ad_space_orders / admin_list_ad_space_edits (+ الرقم)، admin_review_ad_space_edit وadmin_update_ad_space_order (يطبّقان الرقم على البانر)،
--     و admin_set_ad_space_whatsapp (تعديل الأدمن للرقم على الطلب والبانر معًا).
--   • الرقم يظهر لمن يضغط على الإعلان (بيانات تواصل يقدّمها المعلن بنفسه لهذا الغرض — راجع سياسة الخصوصية إصدار 47).
--   idempotent: قابل لإعادة التشغيل. التطبيق الجديد يعمل مع القاعدة القديمة (الاستعلامات تتدرّج؛ والرقم لا يُرسَل إلا لو أُدخل).

-- ١) الأعمدة والقيود والصلاحيات
alter table public.ad_space_orders add column if not exists whatsapp_phone text;
alter table public.ad_space_orders drop constraint if exists ad_space_orders_whatsapp_phone_check;
alter table public.ad_space_orders add constraint ad_space_orders_whatsapp_phone_check
  check (whatsapp_phone is null or whatsapp_phone ~ '^[0-9]{8,15}$');
grant select (whatsapp_phone) on public.ad_space_orders to authenticated;

alter table public.ad_banners add column if not exists whatsapp_phone text;
alter table public.ad_banners drop constraint if exists ad_banners_whatsapp_phone_check;
alter table public.ad_banners add constraint ad_banners_whatsapp_phone_check
  check (whatsapp_phone is null or whatsapp_phone ~ '^[0-9]{8,15}$');

alter table public.ad_space_edit_requests add column if not exists whatsapp_phone text;   -- null = بلا تغيير، '' = إزالة الرقم
alter table public.ad_space_edit_requests drop constraint if exists ad_space_edit_requests_whatsapp_check;
alter table public.ad_space_edit_requests add constraint ad_space_edit_requests_whatsapp_check
  check (whatsapp_phone is null or whatsapp_phone = '' or whatsapp_phone ~ '^[0-9]{8,15}$');

-- ٢) تعديل الإعلان (+ رقم الواتساب)
drop function if exists public.request_ad_space_edit(uuid, text, text, text);
create or replace function public.request_ad_space_edit(
  p_order_id uuid, p_image_url text default null, p_title text default null, p_link_url text default null, p_whatsapp text default null
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  o public.ad_space_orders%rowtype;
  v_img text := nullif(btrim(coalesce(p_image_url, '')), '');
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_link text;
  v_wa text;
  v_req uuid;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into o from public.ad_space_orders where id = p_order_id for update;
  if not found or o.payer_id is distinct from v_uid then raise exception 'not_owner' using errcode = '42501'; end if;
  if o.status not in ('pending_payment', 'submitted', 'active') then raise exception 'order_closed'; end if;
  if o.status = 'active' and o.ends_at is not null and o.ends_at <= now() then raise exception 'order_closed'; end if;

  if v_img is not null and (v_img !~* '^https://' or char_length(v_img) > 1000) then raise exception 'bad_image'; end if;
  if v_title is not null and char_length(v_title) > 120 then raise exception 'bad_title'; end if;
  if p_link_url is null then
    v_link := null;
  else
    v_link := btrim(p_link_url);
    if v_link <> '' and (v_link !~* '^https://' or char_length(v_link) > 1000) then raise exception 'bad_link'; end if;
  end if;
  if p_whatsapp is null then
    v_wa := null;
  else
    v_wa := btrim(p_whatsapp);
    if v_wa <> '' and v_wa !~ '^[0-9]{8,15}$' then raise exception 'bad_whatsapp'; end if;
  end if;
  if v_img is null and v_title is null and v_link is null and v_wa is null then raise exception 'no_change'; end if;

  -- لم تُفعَّل بعد: تعديل مباشر (لا تأثير على جمهور).
  if o.status in ('pending_payment', 'submitted') then
    update public.ad_space_orders
       set image_url = coalesce(v_img, image_url),
           title = coalesce(left(v_title, 120), title),
           link_url = case when v_link is null then link_url when v_link = '' then null else v_link end,
           whatsapp_phone = case when v_wa is null then whatsapp_phone when v_wa = '' then null else v_wa end
     where id = o.id;
    return jsonb_build_object('applied', true, 'pending', false);
  end if;

  -- مفعّل/مجدول: طلب تعديل للمراجعة (والبانر الحالى يبقى كما هو إلى أن يوافق الأدمن).
  select id into v_req from public.ad_space_edit_requests where order_id = o.id and status = 'pending' limit 1;
  if v_req is not null then
    update public.ad_space_edit_requests
       set image_url = v_img, title = left(v_title, 120), link_url = v_link, whatsapp_phone = v_wa, created_at = now()
     where id = v_req;
  else
    insert into public.ad_space_edit_requests (order_id, requester_id, image_url, title, link_url, whatsapp_phone)
    values (o.id, v_uid, v_img, left(v_title, 120), v_link, v_wa) returning id into v_req;
  end if;
  return jsonb_build_object('applied', false, 'pending', true, 'id', v_req);
end;
$$;
revoke all on function public.request_ad_space_edit(uuid, text, text, text, text) from public, anon;
grant execute on function public.request_ad_space_edit(uuid, text, text, text, text) to authenticated;

create or replace function public.admin_list_ad_space_edits()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', e.id, 'order_id', e.order_id, 'status', e.status, 'created_at', e.created_at, 'admin_note', e.admin_note,
             'new_title', e.title, 'new_image_url', e.image_url, 'new_link_url', e.link_url, 'new_whatsapp', e.whatsapp_phone,
             'slot', o.slot, 'order_status', o.status, 'starts_at', o.starts_at, 'ends_at', o.ends_at,
             'cur_title', o.title, 'cur_image_url', o.image_url, 'cur_link_url', o.link_url, 'cur_whatsapp', o.whatsapp_phone,
             'payer_name', coalesce(p.full_name, o.payer_name), 'payer_phone', coalesce(p.phone_e164, o.payer_phone)
           ) order by (e.status = 'pending') desc, e.created_at desc)
      from public.ad_space_edit_requests e
      join public.ad_space_orders o on o.id = e.order_id
      left join public.profiles p on p.id = o.payer_id
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_ad_space_edits() from public, anon;
grant execute on function public.admin_list_ad_space_edits() to authenticated;

create or replace function public.admin_review_ad_space_edit(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  e public.ad_space_edit_requests%rowtype;
  o public.ad_space_orders%rowtype;
  v_link text;
  v_wa text;
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into e from public.ad_space_edit_requests where id = p_id for update;
  if not found then raise exception 'edit_not_found'; end if;
  if e.status <> 'pending' then raise exception 'edit_closed'; end if;
  select * into o from public.ad_space_orders where id = e.order_id for update;

  if p_approve then
    v_link := case when e.link_url is null then o.link_url when e.link_url = '' then null else e.link_url end;
    v_wa := case when e.whatsapp_phone is null then o.whatsapp_phone when e.whatsapp_phone = '' then null else e.whatsapp_phone end;
    update public.ad_space_orders
       set image_url = coalesce(e.image_url, image_url), title = coalesce(e.title, title), link_url = v_link, whatsapp_phone = v_wa
     where id = o.id;
    if o.banner_id is not null then
      update public.ad_banners
         set image_url = coalesce(e.image_url, image_url), title = coalesce(e.title, title), link_url = v_link, whatsapp_phone = v_wa
       where id = o.banner_id;
    end if;
    update public.ad_space_edit_requests set status = 'approved', admin_note = nullif(btrim(coalesce(p_note, '')), ''), handled_by = auth.uid(), handled_at = now() where id = e.id;
  else
    update public.ad_space_edit_requests set status = 'rejected', admin_note = nullif(btrim(coalesce(p_note, '')), ''), handled_by = auth.uid(), handled_at = now() where id = e.id;
  end if;
end;
$$;
revoke all on function public.admin_review_ad_space_edit(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_ad_space_edit(uuid, boolean, text) to authenticated;

-- ٣) إنشاء الطلب (+ رقم الواتساب). نحذف التوقيع السابق (5 معاملات).
drop function if exists public.create_ad_space_order(text, integer, text, text, date);
create or replace function public.create_ad_space_order(
  p_image_url text,
  p_duration_days integer,
  p_title text default null,
  p_slot text default 'menu_top',
  p_start_date date default null,
  p_whatsapp text default null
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
  v_wa text := nullif(btrim(coalesce(p_whatsapp, '')), '');
  v_today date := public.ad_package_cairo_today();
  v_name text;
  v_phone text;
  v_email text;
  v_row public.ad_space_orders%rowtype;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if v_slot not in ('menu_top', 'menu_beside_account') then raise exception 'bad_slot'; end if;
  if v_url !~ '^https://' or char_length(v_url) > 1000 then raise exception 'bad_image'; end if;
  if v_wa is not null and v_wa !~ '^[0-9]{8,15}$' then raise exception 'bad_whatsapp'; end if;
  if p_start_date is not null and (p_start_date < v_today or p_start_date > v_today + 120) then raise exception 'bad_date'; end if;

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

  if (select count(*) from public.ad_space_orders where payer_id = v_uid and status = 'pending_payment') >= 5 then
    raise exception 'too_many_open_orders';
  end if;

  select p.full_name, p.phone_e164, u.email::text into v_name, v_phone, v_email
    from public.profiles p left join auth.users u on u.id = p.id where p.id = v_uid;

  insert into public.ad_space_orders (payer_id, payer_name, payer_phone, payer_email, title, image_url, duration_days, price_egp, slot, want_start, whatsapp_phone)
  values (v_uid, v_name, v_phone, v_email, left(coalesce(nullif(btrim(p_title), ''), 'إعلان ' || coalesce(v_name, '')), 120), v_url, p_duration_days, v_price, v_slot, p_start_date, v_wa)
  returning * into v_row;
  return v_row;
end;
$$;
revoke all on function public.create_ad_space_order(text, integer, text, text, date, text) from public;
grant execute on function public.create_ad_space_order(text, integer, text, text, date, text) to authenticated;

-- ٤) قائمة الأدمن (+whatsapp_phone)
drop function if exists public.admin_list_ad_space_orders();
create function public.admin_list_ad_space_orders()
returns table (
  id uuid, title text, image_url text, duration_days integer, price_egp numeric, status text,
  payment_method text, payment_sender_name text, payment_contact_phone text, payment_submitted_at timestamptz,
  payment_ref text, admin_note text, paid_at timestamptz, starts_at timestamptz, ends_at timestamptz, created_at timestamptz,
  payer_id uuid, payer_name text, payer_phone text, payer_email text, slot text, want_start date, link_url text, whatsapp_phone text
)
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.expire_ad_space_orders();
  return query
    select o.id, o.title::text, o.image_url::text, o.duration_days::integer, o.price_egp::numeric, o.status::text,
           o.payment_method::text, o.payment_sender_name::text, o.payment_contact_phone::text, o.payment_submitted_at,
           o.payment_ref::text, o.admin_note::text, o.paid_at, o.starts_at, o.ends_at, o.created_at,
           o.payer_id, coalesce(p.full_name::text, o.payer_name::text), coalesce(p.phone_e164::text, o.payer_phone::text),
           coalesce(u.email::text, o.payer_email::text), o.slot::text, o.want_start, o.link_url::text, o.whatsapp_phone::text
      from public.ad_space_orders o
      left join public.profiles p on p.id = o.payer_id
      left join auth.users u on u.id = o.payer_id
     order by o.created_at desc;
end;
$$;
revoke all on function public.admin_list_ad_space_orders() from public;
grant execute on function public.admin_list_ad_space_orders() to authenticated;

-- ٥) التفعيل (البانر يحمل رقم الواتساب) — باقى المنطق كما فى 20261206002000.
create or replace function public.admin_update_ad_space_order(
  p_id uuid, p_status text, p_payment_ref text default null, p_admin_note text default null
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_order public.ad_space_orders%rowtype;
  v_banner uuid;
  v_today date := public.ad_package_cairo_today();
  v_start date;
  v_end date;
  v_starts_at timestamptz;
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('pending_payment', 'submitted', 'active', 'rejected', 'cancelled') then raise exception 'bad_status'; end if;
  select * into v_order from public.ad_space_orders where id = p_id for update;
  if not found then raise exception 'order_not_found'; end if;

  if p_status = 'active' then
    if v_order.status = 'active' then
      update public.ad_space_orders
         set payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref), admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
             handled_by = auth.uid(), handled_at = now()
       where id = p_id;
      return;
    end if;
    v_start := greatest(v_today, coalesce(v_order.want_start, v_today));
    v_end := v_start + (v_order.duration_days - 1);
    v_starts_at := case when v_start > v_today then (v_start::timestamp at time zone 'Africa/Cairo') else now() end;
    v_banner := v_order.banner_id;
    if v_banner is not null and exists (select 1 from public.ad_banners where id = v_banner) then
      update public.ad_banners
         set active = true, start_date = v_start, end_date = v_end, image_url = v_order.image_url, title = v_order.title,
             link_url = v_order.link_url, slot = v_order.slot, whatsapp_phone = v_order.whatsapp_phone
       where id = v_banner;
    else
      insert into public.ad_banners (title, image_url, link_url, start_date, end_date, active, sort_order, slot, whatsapp_phone)
      values (v_order.title, v_order.image_url, v_order.link_url, v_start, v_end, true, 0, v_order.slot, v_order.whatsapp_phone)
      returning id into v_banner;
    end if;
    update public.ad_space_orders
       set status = 'active', paid_at = coalesce(paid_at, now()),
           starts_at = v_starts_at, ends_at = v_starts_at + make_interval(days => v_order.duration_days),
           banner_id = v_banner,
           payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref), admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
           handled_by = auth.uid(), handled_at = now()
     where id = p_id;
  else
    if v_order.banner_id is not null then
      update public.ad_banners set active = false where id = v_order.banner_id;
    end if;
    update public.ad_space_orders
       set status = p_status, payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
           admin_note = coalesce(nullif(p_admin_note, ''), admin_note), handled_by = auth.uid(), handled_at = now()
     where id = p_id;
  end if;
end;
$$;
revoke all on function public.admin_update_ad_space_order(uuid, text, text, text) from public;
grant execute on function public.admin_update_ad_space_order(uuid, text, text, text) to authenticated;

-- ٦) الأدمن يعدّل رقم واتساب الإعلان (على الطلب والبانر معًا). p_phone = '' لإزالة الرقم.
create or replace function public.admin_set_ad_space_whatsapp(p_id uuid, p_phone text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_order public.ad_space_orders%rowtype;
  v_wa text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  if v_wa is not null and v_wa !~ '^[0-9]{8,15}$' then raise exception 'bad_whatsapp'; end if;
  select * into v_order from public.ad_space_orders where id = p_id for update;
  if not found then raise exception 'order_not_found'; end if;
  update public.ad_space_orders set whatsapp_phone = v_wa where id = p_id;
  if v_order.banner_id is not null then
    update public.ad_banners set whatsapp_phone = v_wa where id = v_order.banner_id;
  end if;
end;
$$;
revoke all on function public.admin_set_ad_space_whatsapp(uuid, text) from public, anon;
grant execute on function public.admin_set_ad_space_whatsapp(uuid, text) to authenticated;

notify pgrst, 'reload schema';
