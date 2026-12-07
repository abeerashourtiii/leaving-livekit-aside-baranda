-- supabase/migrations/20261206001600_opening_ad_package.sql
-- ↔ «باقة الإعلان الافتتاحى» = الباقة الرابعة فى «باقات الإعلانات» بعد إيليت (tier = opening)، بنفس تدفق الاختيار ← الفاتورة ← السداد ← مراجعة الأدمن ← التفعيل.
--   • الخيارات (إعلان واحد فقط): يوم 24 ساعة 250 ج، عطلة نهاية الأسبوع (3 أيام، تبدأ يوم خميس) 650 ج، أسبوع 1500 ج — فى ad_package_prices (يعدّلها المشرف الرئيسى).
--   • التفعيل = صف sponsored_reels بنوع intro (يظهر أول ريل فى صفحة الريلز الرئيسية). الحد الأقصى للافتتاحيات النشطة معًا = ad_package_settings.opening_cap (3).
--     اكتمال الحد ← لا تفعيل فورى: أقرب موعد متاح + اختيار تاريخ مستقبلى (يُفعَّل تلقائيًا عند خلو مكان — نفس نظام الجدولة). تُحتسب كل الافتتاحيات النشطة (بما فيها اليدوية من «الريلز المميزة»).
--   • التناوب العادل: intro_rotation_next() عدّاد عام يزيد مع كل فتحة/تحديث للريلز؛ التطبيق يُدوّر قائمة الافتتاحيات به (Round-Robin) فيتصدّر كل إعلان بالتساوى.
--   • إلغاء «طلب إعلان افتتاحى / تواصل» اليدوى: تُحذف submit_opening_ad_request، ولا تُحتسب opening_ad_requests القديمة فى عدّادات الأدمن (الجدول يبقى كأرشيف).
--   • idempotent: قابل لإعادة التشغيل. ⚠ يلزم نشر الإصدار الجديد من التطبيق (النسخ القديمة لا تعرض الباقة الرابعة ولا تستطيع طلب الافتتاحى بعد حذف نموذج التواصل).

-- ١) الإعدادات والقيود
alter table public.ad_package_settings add column if not exists opening_cap integer not null default 3 check (opening_cap between 1 and 20);

do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl
      from pg_constraint c
     where c.contype = 'c'
       and c.conrelid in ('public.ad_package_prices'::regclass, 'public.ad_package_orders'::regclass)
       and (pg_get_constraintdef(c.oid) ilike '%tier%' or pg_get_constraintdef(c.oid) ilike '%days%')
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;
alter table public.ad_package_prices add constraint ad_package_prices_tier_check check (tier in ('pro', 'super', 'elite', 'opening'));
alter table public.ad_package_prices add constraint ad_package_prices_combo_check
  check ((tier = 'opening' and qty = 1 and days in (1, 3, 7)) or (tier <> 'opening' and days in (7, 30)));
alter table public.ad_package_orders add constraint ad_package_orders_tier_check check (tier in ('pro', 'super', 'elite', 'opening'));
alter table public.ad_package_orders add constraint ad_package_orders_combo_check
  check ((tier = 'opening' and qty = 1 and days in (1, 3, 7)) or (tier <> 'opening' and days in (7, 30)));

insert into public.ad_package_prices (tier, qty, days, price_egp) values
  ('opening', 1, 1, 250), ('opening', 1, 3, 650), ('opening', 1, 7, 1500)
on conflict (tier, qty, days) do nothing;

alter table public.ad_package_items add column if not exists opening_reel_id uuid;

-- ٢) دوال الباقة
create or replace function public.ad_package_kinds(p_tier text)
returns text[]
language sql immutable
as $$
  select case p_tier
           when 'pro' then array['featured']
           when 'super' then array['featured', 'repeated']
           when 'elite' then array['featured', 'repeated', 'reel']
           when 'opening' then array['opening']
           else array[]::text[]
         end;
$$;

create or replace function public.ad_package_tier_label(p_tier text)
returns text
language sql immutable
as $$ select case p_tier when 'pro' then 'برو' when 'super' then 'سوبر' when 'elite' then 'إيليت' when 'opening' then 'الإعلان الافتتاحي' else p_tier end; $$;

-- null = يوجد مكان شاغر الآن للافتتاحى؛ وإلا أقرب وقت يخلو فيه مكان (انتهاء رقم count-cap+1 بترتيب الانتهاء).
create or replace function public.ad_opening_free_at()
returns timestamptz
language plpgsql stable
security definer set search_path = public
as $$
declare
  v_cap integer;
  v_count integer;
  v_at timestamptz;
begin
  select opening_cap into v_cap from public.ad_package_settings where id = true;
  select count(*)::integer into v_count
    from public.sponsored_reels sr
   where sr.placement = 'intro' and sr.active
     and (sr.start_date is null or sr.start_date <= greatest(current_date, public.ad_package_cairo_today()))
     and (sr.end_date is null or sr.end_date >= least(current_date, public.ad_package_cairo_today()));
  if v_count < coalesce(v_cap, 3) then return null; end if;
  select x.e into v_at
    from (
      select coalesce(i.ends_at, case when sr.end_date is null then null else ((sr.end_date + 1)::timestamp at time zone 'Africa/Cairo') end) as e
        from public.sponsored_reels sr
        left join public.ad_package_items i on i.opening_reel_id = sr.id
       where sr.placement = 'intro' and sr.active
         and (sr.start_date is null or sr.start_date <= greatest(current_date, public.ad_package_cairo_today()))
         and (sr.end_date is null or sr.end_date >= least(current_date, public.ad_package_cairo_today()))
       order by e nulls last
      offset (v_count - coalesce(v_cap, 3)) limit 1
    ) x;
  return coalesce(v_at, now() + interval '1 day');
end;
$$;
revoke all on function public.ad_opening_free_at() from public, anon, authenticated;

create or replace function public.ad_package_free_at(p_tier text, p_province text, p_location text)
returns timestamptz
language plpgsql stable
security definer set search_path = public
as $$
declare
  v_cap integer;
  v_kind text;
  v_count integer;
  v_at timestamptz;
  v_best timestamptz := null;
begin
  -- الافتتاحى: حد عام (لا علاقة له بالحى).
  if p_tier = 'opening' then
    return public.ad_opening_free_at();
  end if;
  select district_cap into v_cap from public.ad_package_settings where id = true;
  foreach v_kind in array public.ad_package_kinds(p_tier) loop
    v_count := public.ad_package_slot_count(v_kind, p_province, p_location);
    if v_count >= v_cap then
      select x.ends_at into v_at
        from (
          select i.ends_at
            from public.ad_package_items i
            join public.ad_package_orders o on o.id = i.order_id
           where i.status = 'active' and i.ends_at > now()
             and i.province = coalesce(btrim(p_province), '') and i.location = coalesce(btrim(p_location), '')
             and v_kind = any (public.ad_package_kinds(o.tier))
           order by i.ends_at
           offset (v_count - v_cap) limit 1
        ) x;
      v_at := coalesce(v_at, now() + interval '1 day');
      if v_best is null or v_at > v_best then v_best := v_at; end if;
    end if;
  end loop;
  return v_best;
end;
$$;
revoke all on function public.ad_package_free_at(text, text, text) from public, anon, authenticated;

create or replace function public.ad_package_activate_item(p_item uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  it public.ad_package_items%rowtype;
  o public.ad_package_orders%rowtype;
  p public.properties%rowtype;
  v_today date := current_date;
  v_end date;
  v_f uuid; v_r uuid; v_v uuid; v_o uuid;
  v_kinds text[];
  v_ends timestamptz;
begin
  select * into it from public.ad_package_items where id = p_item for update;
  if not found or it.status <> 'scheduled' then return false; end if;
  select * into o from public.ad_package_orders where id = it.order_id;
  if not found or o.status <> 'active' then return false; end if;
  if it.want_start is not null and it.want_start > public.ad_package_cairo_today() then return false; end if;

  select * into p from public.properties where id = it.property_id;
  if not found or p.closed_at is not null or p.is_active is not true or p.moderation_status is distinct from 'approved' then
    update public.ad_package_items set status = 'cancelled' where id = it.id;
    perform public.ad_package_notify(it.user_id, it.property_id,
      'تعذر تفعيل ترقية إعلانك «' || coalesce(p.title, '') || '» لأنه لم يعد منشورًا/نشطًا. تم إلغاء ترقية هذا الإعلان، ويمكنك اختيار إعلان آخر من رصيد باقتك.');
    return false;
  end if;

  if public.ad_package_free_at(o.tier, it.province, it.location) is not null then return false; end if;

  -- الإعلان الافتتاحى: صف intro فى sponsored_reels (يتصدّر الريلز) لمدة o.days × 24 ساعة من لحظة التفعيل.
  if o.tier = 'opening' then
    v_ends := now() + make_interval(days => o.days);
    v_today := least(current_date, public.ad_package_cairo_today());
    v_end := greatest(current_date, (v_ends at time zone 'Africa/Cairo')::date);
    insert into public.sponsored_reels (property_id, placement, gender_target, active, start_date, end_date, activated_at)
    values (it.property_id, 'intro', 'all', true, v_today, v_end, now()) returning id into v_o;
    update public.ad_package_items
       set status = 'active', starts_at = now(), ends_at = v_ends, opening_reel_id = v_o
     where id = it.id;
    perform public.ad_package_notify(it.user_id, it.property_id,
      'تم تفعيل الإعلان الافتتاحي على إعلانك «' || coalesce(p.title, '') || '» ليظهر في صدارة صفحة الريلز الرئيسية لمدة '
      || case o.days when 1 then '24 ساعة' else o.days || ' أيام' end
      || ' حتى ' || to_char(v_ends at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') || '.');
    return true;
  end if;

  v_kinds := public.ad_package_kinds(o.tier);
  v_end := v_today + (o.days - 1);
  if 'featured' = any (v_kinds) then
    insert into public.sponsored_reels (property_id, placement, gender_target, active, start_date, end_date, activated_at)
    values (it.property_id, 'pkg_featured', 'all', true, v_today, v_end, now()) returning id into v_f;
  end if;
  if 'repeated' = any (v_kinds) then
    insert into public.sponsored_reels (property_id, placement, gender_target, active, start_date, end_date, activated_at)
    values (it.property_id, 'pkg_repeated', 'all', true, v_today, v_end, now()) returning id into v_r;
  end if;
  if 'reel' = any (v_kinds) then
    insert into public.sponsored_reels (property_id, placement, gender_target, active, start_date, end_date, activated_at)
    values (it.property_id, 'pkg_reel', 'all', true, v_today, v_end, now()) returning id into v_v;
  end if;

  update public.ad_package_items
     set status = 'active', starts_at = now(), ends_at = now() + make_interval(days => o.days),
         featured_reel_id = v_f, repeated_reel_id = v_r, reel_reel_id = v_v
   where id = it.id;

  perform public.ad_package_notify(it.user_id, it.property_id,
    'تم تفعيل باقة ' || public.ad_package_tier_label(o.tier) || ' على إعلانك «' || coalesce(p.title, '') || '» لمدة ' || o.days || ' يومًا حتى '
    || to_char((now() + make_interval(days => o.days)) at time zone 'Africa/Cairo', 'YYYY-MM-DD') || '.');
  return true;
end;
$$;
revoke all on function public.ad_package_activate_item(uuid) from public, anon, authenticated;

create or replace function public.ad_package_process(p_force boolean default false)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_last timestamptz;
  r record;
begin
  if not pg_try_advisory_xact_lock(hashtext('ad_pkg_slots')) then
    return;
  end if;
  select last_processed_at into v_last from public.ad_package_settings where id = true;
  if not p_force and v_last is not null and v_last > now() - interval '60 seconds' then
    return;
  end if;

  -- (أ) انتهاء الإعلانات (بما فيها الافتتاحى)
  update public.sponsored_reels sr set active = false
   where sr.id in (
     select unnest(array[i.featured_reel_id, i.repeated_reel_id, i.reel_reel_id, i.opening_reel_id])
       from public.ad_package_items i where i.status = 'active' and i.ends_at <= now()
   );
  update public.ad_package_items set status = 'expired' where status = 'active' and ends_at <= now();

  -- (ب) تفعيل المجدول (الأقدم موعدًا ثم الأقدم طلبًا)
  for r in
    select i.id from public.ad_package_items i
     where i.status = 'scheduled'
     order by coalesce(i.want_start, date '1900-01-01'), i.created_at
  loop
    perform public.ad_package_activate_item(r.id);
  end loop;

  -- (ج) إغلاق الطلبات المنتهية
  update public.ad_package_orders o set status = 'expired'
   where o.status = 'active'
     and not exists (select 1 from public.ad_package_items i where i.order_id = o.id and i.status in ('pending', 'scheduled', 'active'))
     and (o.expires_at < now()
          or (select count(*) from public.ad_package_items i where i.order_id = o.id and i.status <> 'cancelled') >= o.qty);

  update public.ad_package_settings set last_processed_at = now() where id = true;
end;
$$;
revoke all on function public.ad_package_process(boolean) from public, anon, authenticated;

create or replace function public.ad_package_availability(p_tier text, p_property_ids uuid[])
returns table (property_id uuid, province text, location text, is_full boolean, nearest timestamptz)
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_tier not in ('pro', 'super', 'elite', 'opening') then raise exception 'bad_tier'; end if;
  perform public.ad_package_process(false);
  return query
    select p.id, p.province::text, p.location::text,
           f.free_at is not null, f.free_at
      from public.properties p
      cross join lateral (select public.ad_package_free_at(p_tier, p.province, p.location) as free_at) f
     where p.id = any (coalesce(p_property_ids, array[]::uuid[])) and p.seller_id = auth.uid();
end;
$$;
revoke all on function public.ad_package_availability(text, uuid[]) from public, anon;
grant execute on function public.ad_package_availability(text, uuid[]) to authenticated;

-- الافتتاحى عطلة نهاية الأسبوع (3 أيام): يبدأ يوم خميس فقط (بتوقيت القاهرة). لا تاريخ ← يُقبل فقط لو اليوم خميس.
create or replace function public.ad_opening_weekend_ok(p_days integer, p_want date)
returns boolean
language sql stable
as $$
  select p_days <> 3 or extract(dow from coalesce(p_want, public.ad_package_cairo_today())) = 4;
$$;

create or replace function public.create_ad_package_order(p_tier text, p_qty integer, p_days integer, p_items jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_price numeric;
  v_name text; v_phone text; v_email text;
  v_row public.ad_package_orders%rowtype;
  v_item jsonb;
  v_ids uuid[] := '{}';
  v_pid uuid;
  v_want date;
  p public.properties%rowtype;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select price_egp into v_price from public.ad_package_prices where tier = p_tier and qty = p_qty and days = p_days;
  if not found then raise exception 'bad_package'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and p_qty then raise exception 'bad_items'; end if;

  perform pg_advisory_xact_lock(hashtext('ad_pkg_slots'));
  perform public.ad_package_process(false);

  update public.ad_package_items set status = 'cancelled'
   where status = 'pending' and order_id in (select id from public.ad_package_orders where user_id = v_uid and status = 'pending_payment');
  update public.ad_package_orders set status = 'cancelled' where user_id = v_uid and status = 'pending_payment';

  select p2.full_name, p2.phone_e164, u.email::text into v_name, v_phone, v_email
    from public.profiles p2 left join auth.users u on u.id = p2.id where p2.id = v_uid;

  insert into public.ad_package_orders (user_id, payer_name, payer_phone, payer_email, tier, qty, days, price_egp)
  values (v_uid, v_name, v_phone, v_email, p_tier, p_qty, p_days, v_price)
  returning * into v_row;

  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_pid := (v_item ->> 'property_id')::uuid;
      v_want := nullif(v_item ->> 'start_date', '')::date;
    exception when others then
      raise exception 'bad_items';
    end;
    if v_pid = any (v_ids) then raise exception 'bad_items'; end if;
    v_ids := v_ids || v_pid;
    if p_tier = 'opening' and not public.ad_opening_weekend_ok(p_days, v_want) then raise exception 'bad_date'; end if;
    p := public.ad_package_check_property(p_tier, v_pid, v_want);
    insert into public.ad_package_items (order_id, user_id, property_id, province, location, want_start)
    values (v_row.id, v_uid, p.id, coalesce(btrim(p.province), ''), coalesce(btrim(p.location), ''), v_want);
  end loop;

  return jsonb_build_object('id', v_row.id, 'tier', v_row.tier, 'qty', v_row.qty, 'days', v_row.days,
                            'price_egp', v_row.price_egp, 'status', v_row.status);
end;
$$;
revoke all on function public.create_ad_package_order(text, integer, integer, jsonb) from public, anon;
grant execute on function public.create_ad_package_order(text, integer, integer, jsonb) to authenticated;

create or replace function public.admin_update_ad_package_order(
  p_id uuid, p_status text, p_payment_ref text default null, p_admin_note text default null
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  o public.ad_package_orders%rowtype;
  s public.ad_package_settings%rowtype;
  r record;
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('pending_payment', 'submitted', 'active', 'rejected', 'cancelled') then raise exception 'bad_status'; end if;
  perform pg_advisory_xact_lock(hashtext('ad_pkg_slots'));
  select * into o from public.ad_package_orders where id = p_id for update;
  if not found then raise exception 'order_not_found'; end if;
  select * into s from public.ad_package_settings where id = true;

  if p_status = 'active' then
    if o.status = 'active' then
      update public.ad_package_orders
         set payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref), admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
             handled_by = auth.uid(), handled_at = now()
       where id = p_id;
      return;
    end if;
    if o.status in ('cancelled', 'expired') then raise exception 'order_closed'; end if;
    update public.ad_package_orders
       set status = 'active', paid_at = coalesce(paid_at, now()), approved_at = now(),
           expires_at = now() + make_interval(days => s.credit_valid_days),
           payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref), admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
           handled_by = auth.uid(), handled_at = now()
     where id = p_id;
    update public.ad_package_items set status = 'scheduled' where order_id = p_id and status = 'pending';
    for r in select id from public.ad_package_items where order_id = p_id and status = 'scheduled' order by created_at loop
      perform public.ad_package_activate_item(r.id);
    end loop;
    for r in select i.user_id, i.property_id, coalesce(pr.title, '') as title from public.ad_package_items i
               left join public.properties pr on pr.id = i.property_id where i.order_id = p_id and i.status = 'scheduled' loop
      perform public.ad_package_notify(r.user_id, r.property_id,
        case when o.tier = 'opening'
             then 'تم اعتماد طلبك وجُدول إعلانك الافتتاحي «' || r.title || '» ليُفعَّل تلقائيًا فور حلول موعده وتوفر مكان شاغر (الحد الأقصى للإعلانات الافتتاحية النشطة معًا مكتمل أو لم يحن موعد البدء).'
             else 'تم اعتماد باقتك وجُدول إعلانك «' || r.title || '» ليُفعَّل تلقائيًا فور حلول موعده وتوفر مكان شاغر فى حيّه.' end);
    end loop;
  elsif p_status in ('rejected', 'cancelled') then
    update public.sponsored_reels set active = false
     where id in (select unnest(array[featured_reel_id, repeated_reel_id, reel_reel_id, opening_reel_id]) from public.ad_package_items
                   where order_id = p_id and status = 'active');
    update public.ad_package_items set status = 'cancelled' where order_id = p_id and status in ('pending', 'scheduled', 'active');
    update public.ad_package_orders
       set status = p_status, payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
           admin_note = coalesce(nullif(p_admin_note, ''), admin_note), handled_by = auth.uid(), handled_at = now()
     where id = p_id;
  else
    update public.ad_package_orders
       set status = p_status, payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
           admin_note = coalesce(nullif(p_admin_note, ''), admin_note), handled_by = auth.uid(), handled_at = now()
     where id = p_id;
  end if;
end;
$$;
revoke all on function public.admin_update_ad_package_order(uuid, text, text, text) from public, anon;
grant execute on function public.admin_update_ad_package_order(uuid, text, text, text) to authenticated;


-- إضافة إعلان لرصيد باقة مفعّلة (ملغى إعلانها السابق مثلًا): نفس الدالة الأصلية + شرط خميس عطلة نهاية الأسبوع للافتتاحى.
create or replace function public.add_ad_package_item(p_order_id uuid, p_property_id uuid, p_start_date date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  o public.ad_package_orders%rowtype;
  p public.properties%rowtype;
  v_item public.ad_package_items%rowtype;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ad_pkg_slots'));
  perform public.ad_package_process(false);
  select * into o from public.ad_package_orders where id = p_order_id for update;
  if not found or o.user_id is distinct from v_uid then raise exception 'not_owner' using errcode = '42501'; end if;
  if o.status <> 'active' or o.expires_at < now() then raise exception 'order_closed'; end if;
  if (select count(*) from public.ad_package_items i where i.order_id = o.id and i.status <> 'cancelled') >= o.qty then
    raise exception 'no_credit';
  end if;
  if o.tier = 'opening' and not public.ad_opening_weekend_ok(o.days, p_start_date) then raise exception 'bad_date'; end if;
  p := public.ad_package_check_property(o.tier, p_property_id, p_start_date);
  insert into public.ad_package_items (order_id, user_id, property_id, province, location, want_start, status)
  values (o.id, v_uid, p.id, coalesce(btrim(p.province), ''), coalesce(btrim(p.location), ''), p_start_date, 'scheduled')
  returning * into v_item;
  perform public.ad_package_activate_item(v_item.id);
  select * into v_item from public.ad_package_items where id = v_item.id;
  return jsonb_build_object('id', v_item.id, 'status', v_item.status, 'starts_at', v_item.starts_at, 'ends_at', v_item.ends_at);
end;
$$;
revoke all on function public.add_ad_package_item(uuid, uuid, date) from public, anon;
grant execute on function public.add_ad_package_item(uuid, uuid, date) to authenticated;

-- ٣) إلغاء نموذج التواصل اليدوى + عدّادات الأدمن (بلا طلبات التواصل القديمة)
drop function if exists public.submit_opening_ad_request(text, text);

drop function if exists public.admin_pending_counts();
create or replace function public.admin_pending_counts()
returns table (reels_pending integer, support_pending integer, deals_pending integer, companies_pending integer, ad_packages_pending integer)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_reels integer := 0;
  v_support integer := 0;
  v_deals integer := 0;
  v_companies integer := 0;
  v_packages integer := 0;
begin
  if auth.uid() is null then
    return query select 0, 0, 0, 0, 0;
    return;
  end if;

  if public.admin_has_permission('reels') then
    select count(*)::integer into v_reels from public.properties where moderation_status = 'pending';
  end if;

  if public.admin_has_permission('reports') then
    select (
      (select count(*) from (select distinct target_type, target_id from public.reports where replied_at is null and dismissed_at is null) x)
      + (select count(*) from public.suggestions where replied_at is null and dismissed_at is null)
      + (select count(*) from public.ad_contacts where dismissed_at is null)
      + (select count(*) from public.support_messages where dismissed_at is null)
    )::integer into v_support;
  end if;

  if public.admin_has_permission('deals') then
    select (
      (select count(*) from public.property_deals where status in ('submitted', 'disputed'))
      + (select count(*) from public.ad_promotions where status = 'submitted')
      + (select count(*) from public.ad_space_orders where status = 'submitted')
    )::integer into v_deals;
    select (
      (select count(*) from public.companies where status = 'pending')
      + (select count(*) from public.company_plan_orders where status = 'submitted')
    )::integer into v_companies;
    select (select count(*) from public.ad_package_orders where status = 'submitted')::integer into v_packages;
  end if;

  return query select v_reels, v_support, v_deals, v_companies, v_packages;
end;
$$;
revoke all on function public.admin_pending_counts() from public;
grant execute on function public.admin_pending_counts() to authenticated;

-- ٤) التناوب العادل: عدّاد عام يزيد مع كل فتحة/تحديث لصفحة الريلز (يُستعمل كإزاحة فى تدوير الافتتاحيات النشطة).
create table if not exists public.intro_rotation_state (
  id boolean primary key default true check (id),
  counter bigint not null default 0
);
insert into public.intro_rotation_state (id) values (true) on conflict (id) do nothing;
alter table public.intro_rotation_state enable row level security;

create or replace function public.intro_rotation_next()
returns bigint
language plpgsql
security definer set search_path = public
as $$
declare v bigint;
begin
  update public.intro_rotation_state set counter = counter + 1 where id = true returning counter - 1 into v;
  return coalesce(v, 0);
end;
$$;
revoke all on function public.intro_rotation_next() from public;
grant execute on function public.intro_rotation_next() to anon, authenticated;

notify pgrst, 'reload schema';
