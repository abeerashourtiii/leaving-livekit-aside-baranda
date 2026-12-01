-- supabase/migrations/20261202000000_ad_packages.sql
-- ↔ المرحلة الثانية — «باقات الإعلانات» + حدود الأحياء + الجدولة المستقبلية + طلبات «الإعلان الافتتاحى» (قابل لإعادة التشغيل).
--   • ثلاث باقات: برو (إعلان مميز) / سوبر (مميز + مكرر) / إيليت (مميز + مكرر + ريلز ممول) — بسعر لكل (عدد 1 أو 3) × (مدة 7 أو 30 يومًا) فى ad_package_prices.
--   • أماكن الظهور: مميز ← قسم «إعلانات مميزة» (placement=pkg_featured)، مكرر ← صفحة البحث فقط مرة كل 15 كارت (pkg_repeated) ولا يدخل الريلز أبدًا،
--     ريلز ممول ← صفحة الريلز الرئيسية (pkg_reel). كلها صفوف sponsored_reels تُنشأ عند التفعيل وتُعطَّل عند الانتهاء (لا تأثير على الترويج القديم in_feed/intro).
--   • حد الحى: لكل (محافظة + حى/منطقة) حد أقصى district_cap (10) إعلانات نشطة لكل نوع (مميز/مكرر/ريلز) — يُفرض على الخادم (قفل advisory فلا تتجاوزه طلبات متزامنة).
--     اكتمال الحد ← يُمنع التفعيل الفورى ويُعرض أقرب موعد متاح (ad_package_availability)؛ ويمكن اختيار تاريخ مستقبلى فيُفعَّل الإعلان تلقائيًا
--     عند توفر مكان شاغر بعد هذا التاريخ (ad_package_process — الأقدم تاريخًا ثم الأقدم طلبًا).
--   • المدة لا تبدأ إلا بعد موافقة الأدمن على الطلب (admin_update_ad_package_order) وتبدأ لكل إعلان من لحظة تفعيله الفعلى؛ أرصدة الباقة غير المستخدمة
--     تبقى صالحة credit_valid_days (90 يومًا) من الموافقة.
--   • «الإعلان الافتتاحى»: نموذج تواصل (تفاصيل + هاتف) يصل لجدول opening_ad_requests ويراه الأدمن فى قسم مخصص ليتواصل مع العميل ويفعّله يدويًا.
--   ⚠ التفعيل التلقائى للإعلانات المجدولة يعتمد على استدعاء ad_package_process: التطبيق يستدعى ad_package_tick (محدود بمرة/دقيقة) عند جلب الإعلانات الممولة،
--     والأفضل جدولته أيضًا بـ pg_cron (مثال فى آخر الملف). ⚠ يلزم نشر الإصدار الجديد من التطبيق.

-- ---------------------------------------------------------------------
-- ١) الإعدادات والأسعار (يعدّلها المشرف الرئيسى)
-- ---------------------------------------------------------------------
create table if not exists public.ad_package_settings (
  id boolean primary key default true check (id),
  district_cap integer not null default 10 check (district_cap between 1 and 1000),
  credit_valid_days integer not null default 90 check (credit_valid_days between 1 and 365),
  last_processed_at timestamptz
);
insert into public.ad_package_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.ad_package_prices (
  tier text not null check (tier in ('pro', 'super', 'elite')),
  qty integer not null check (qty in (1, 3)),
  days integer not null check (days in (7, 30)),
  price_egp numeric(10,2) not null check (price_egp >= 0),
  primary key (tier, qty, days)
);
insert into public.ad_package_prices (tier, qty, days, price_egp) values
  ('pro', 1, 7, 100),    ('pro', 1, 30, 350),    ('pro', 3, 7, 250),    ('pro', 3, 30, 900),
  ('super', 1, 7, 200),  ('super', 1, 30, 700),  ('super', 3, 7, 500),  ('super', 3, 30, 1800),
  ('elite', 1, 7, 600),  ('elite', 1, 30, 2200), ('elite', 3, 7, 1500), ('elite', 3, 30, 4000)
on conflict (tier, qty, days) do nothing;

alter table public.ad_package_settings enable row level security;
alter table public.ad_package_prices enable row level security;
drop policy if exists "ad package settings are readable" on public.ad_package_settings;
create policy "ad package settings are readable" on public.ad_package_settings for select to anon, authenticated using (true);
drop policy if exists "super admin can update ad package settings" on public.ad_package_settings;
create policy "super admin can update ad package settings" on public.ad_package_settings for update to authenticated
  using (public.is_super_admin_user()) with check (public.is_super_admin_user());
drop policy if exists "ad package prices are readable" on public.ad_package_prices;
create policy "ad package prices are readable" on public.ad_package_prices for select to anon, authenticated using (true);
drop policy if exists "super admin can update ad package prices" on public.ad_package_prices;
create policy "super admin can update ad package prices" on public.ad_package_prices for update to authenticated
  using (public.is_super_admin_user()) with check (public.is_super_admin_user());

-- ---------------------------------------------------------------------
-- ٢) الطلبات والإعلانات المختارة + طلبات الإعلان الافتتاحى
-- ---------------------------------------------------------------------
create table if not exists public.ad_package_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  payer_name text,
  payer_phone text,
  payer_email text,
  tier text not null check (tier in ('pro', 'super', 'elite')),
  qty integer not null check (qty in (1, 3)),
  days integer not null check (days in (7, 30)),
  price_egp numeric(10,2) not null check (price_egp >= 0),
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'submitted', 'active', 'rejected', 'cancelled', 'expired')),
  payment_method text check (payment_method in ('vodafone_cash', 'etisalat_cash', 'instapay')),
  payment_sender_name text,
  payment_contact_phone text,
  payment_submitted_at timestamptz,
  payment_ref text,
  admin_note text,
  paid_at timestamptz,
  approved_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  handled_by uuid,
  handled_at timestamptz
);
create index if not exists ad_package_orders_user_idx on public.ad_package_orders (user_id, created_at desc);
create index if not exists ad_package_orders_status_idx on public.ad_package_orders (status);

create table if not exists public.ad_package_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.ad_package_orders(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  property_id uuid not null references public.properties(id) on delete cascade,
  province text not null default '',
  location text not null default '',
  want_start date,
  status text not null default 'pending' check (status in ('pending', 'scheduled', 'active', 'expired', 'cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  featured_reel_id uuid,
  repeated_reel_id uuid,
  reel_reel_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists ad_package_items_order_idx on public.ad_package_items (order_id);
create index if not exists ad_package_items_district_idx on public.ad_package_items (status, province, location);
-- إعلان واحد = ترقية مفتوحة واحدة فقط (بانتظار/مجدولة/نشطة).
create unique index if not exists ad_package_items_one_open_per_property
  on public.ad_package_items (property_id) where status in ('pending', 'scheduled', 'active');

create table if not exists public.opening_ad_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  name text,
  phone text not null,
  details text not null,
  status text not null default 'new' check (status in ('new', 'contacted', 'done', 'dismissed')),
  admin_note text,
  created_at timestamptz not null default now(),
  handled_by uuid,
  handled_at timestamptz
);
create index if not exists opening_ad_requests_status_idx on public.opening_ad_requests (status, created_at desc);

alter table public.ad_package_orders enable row level security;
alter table public.ad_package_items enable row level security;
alter table public.opening_ad_requests enable row level security;
drop policy if exists "owners read their ad package orders" on public.ad_package_orders;
create policy "owners read their ad package orders" on public.ad_package_orders for select to authenticated using (user_id = auth.uid());
drop policy if exists "owners read their ad package items" on public.ad_package_items;
create policy "owners read their ad package items" on public.ad_package_items for select to authenticated using (user_id = auth.uid());
-- لا سياسات كتابة: كل الكتابة عبر دوال security definer أدناه. opening_ad_requests: لا قراءة مباشرة (الأدمن عبر الدوال).

-- أنواع الريلز الممولة الجديدة (الترويج القديم in_feed/intro كما هو).
alter table public.sponsored_reels drop constraint if exists sponsored_reels_placement_check;
alter table public.sponsored_reels add constraint sponsored_reels_placement_check
  check (placement in ('intro', 'in_feed', 'pkg_featured', 'pkg_repeated', 'pkg_reel'));

-- ---------------------------------------------------------------------
-- ٣) دوال الباقات: الأنواع، عدّ الأحياء، أقرب موعد، التفعيل، المعالجة الدورية
-- ---------------------------------------------------------------------
create or replace function public.ad_package_kinds(p_tier text)
returns text[]
language sql immutable
as $$
  select case p_tier
           when 'pro' then array['featured']
           when 'super' then array['featured', 'repeated']
           when 'elite' then array['featured', 'repeated', 'reel']
           else array[]::text[]
         end;
$$;

create or replace function public.ad_package_cairo_today()
returns date
language sql stable
as $$ select (now() at time zone 'Africa/Cairo')::date; $$;

-- عدد الإعلانات النشطة من نوع معيّن فى الحى.
create or replace function public.ad_package_slot_count(p_kind text, p_province text, p_location text)
returns integer
language sql stable
security definer set search_path = public
as $$
  select count(*)::integer
    from public.ad_package_items i
    join public.ad_package_orders o on o.id = i.order_id
   where i.status = 'active' and i.ends_at > now()
     and i.province = coalesce(btrim(p_province), '') and i.location = coalesce(btrim(p_location), '')
     and p_kind = any (public.ad_package_kinds(o.tier));
$$;
revoke all on function public.ad_package_slot_count(text, text, text) from public, anon, authenticated;

-- null = يمكن التفعيل الآن لكل أنواع الباقة؛ وإلا أقرب وقت يتوفر فيه مكان لكل الأنواع (أبعد أقرب-موعد بين الأنواع المكتملة).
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
  select district_cap into v_cap from public.ad_package_settings where id = true;
  foreach v_kind in array public.ad_package_kinds(p_tier) loop
    v_count := public.ad_package_slot_count(v_kind, p_province, p_location);
    if v_count >= v_cap then
      -- الموضع الذى يخلو فيه مكان = انتهاء رقم (count - cap + 1) بترتيب الانتهاء.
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

create or replace function public.ad_package_notify(p_user uuid, p_property uuid, p_text text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_user is null then return; end if;
  insert into public.notifications (recipient_id, actor_id, category, text, property_id)
  values (p_user, null, 'approval', p_text, p_property);
exception when others then
  raise warning 'ad package notice failed: %', sqlerrm;
end;
$$;
revoke all on function public.ad_package_notify(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.ad_package_tier_label(p_tier text)
returns text
language sql immutable
as $$ select case p_tier when 'pro' then 'برو' when 'super' then 'سوبر' when 'elite' then 'إيليت' else p_tier end; $$;

-- تفعيل إعلان مجدول إن سمح الموعد والحى: ينشئ صفوف sponsored_reels (مميز/مكرر/ريلز) ويبدأ عدّ مدته من الآن.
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
  v_f uuid; v_r uuid; v_v uuid;
  v_kinds text[];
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

-- المعالجة الدورية: إنهاء المنتهى (وتعطيل صفوف الريلز) ثم تفعيل المجدول الذى جاء موعده وتوفر مكانه ثم إغلاق الطلبات المستنفدة.
-- p_force = false: لا تعمل أكثر من مرة كل 60 ثانية (التطبيق يستدعيها بكثرة).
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
    return; -- معالجة أخرى جارية
  end if;
  select last_processed_at into v_last from public.ad_package_settings where id = true;
  if not p_force and v_last is not null and v_last > now() - interval '60 seconds' then
    return;
  end if;

  -- (أ) انتهاء الإعلانات
  update public.sponsored_reels sr set active = false
   where sr.id in (
     select unnest(array[i.featured_reel_id, i.repeated_reel_id, i.reel_reel_id])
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

  -- (ج) إغلاق الطلبات المنتهية: لا إعلانات مفتوحة، وإما استُنفد الرصيد أو انتهت صلاحيته
  update public.ad_package_orders o set status = 'expired'
   where o.status = 'active'
     and not exists (select 1 from public.ad_package_items i where i.order_id = o.id and i.status in ('pending', 'scheduled', 'active'))
     and (o.expires_at < now()
          or (select count(*) from public.ad_package_items i where i.order_id = o.id and i.status <> 'cancelled') >= o.qty);

  update public.ad_package_settings set last_processed_at = now() where id = true;
end;
$$;
revoke all on function public.ad_package_process(boolean) from public, anon, authenticated;

-- نقطة استدعاء عامة خفيفة (بلا بيانات): التطبيق يستدعيها لتحديث الانتهاء/التفعيل التلقائى.
create or replace function public.ad_package_tick()
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.ad_package_process(false);
end;
$$;
revoke all on function public.ad_package_tick() from public;
grant execute on function public.ad_package_tick() to anon, authenticated;

-- ---------------------------------------------------------------------
-- ٤) المستخدم: التوفر حسب الحى، إنشاء الطلب، السداد، الإلغاء، إضافة إعلان للرصيد، «باقاتى»
-- ---------------------------------------------------------------------
create or replace function public.ad_package_availability(p_tier text, p_property_ids uuid[])
returns table (property_id uuid, province text, location text, is_full boolean, nearest timestamptz)
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_tier not in ('pro', 'super', 'elite') then raise exception 'bad_tier'; end if;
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

-- تحقق مشترك من إعلان يُضاف لباقة (ملكية/منشور/غير مشغول/حد الحى/التاريخ). يُرجع صف الإعلان.
create or replace function public.ad_package_check_property(p_tier text, p_property uuid, p_want date)
returns public.properties
language plpgsql
security definer set search_path = public
as $$
declare
  p public.properties%rowtype;
  v_today date := public.ad_package_cairo_today();
begin
  select * into p from public.properties where id = p_property;
  if not found or p.seller_id is distinct from auth.uid() then raise exception 'not_your_property'; end if;
  if p.closed_at is not null or p.is_active is not true or p.moderation_status is distinct from 'approved' then
    raise exception 'property_unavailable';
  end if;
  if exists (select 1 from public.ad_package_items i where i.property_id = p.id and i.status in ('pending', 'scheduled', 'active')) then
    raise exception 'property_busy';
  end if;
  if p_want is not null and (p_want < v_today or p_want > v_today + 120) then raise exception 'bad_date'; end if;
  -- الحى مكتمل: لا تفعيل فورى — لازم تاريخ مستقبلى (بعد اليوم).
  if public.ad_package_free_at(p_tier, p.province, p.location) is not null and (p_want is null or p_want <= v_today) then
    raise exception 'district_full';
  end if;
  return p;
end;
$$;
revoke all on function public.ad_package_check_property(text, uuid, date) from public, anon, authenticated;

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

  -- مسودات سابقة بانتظار السداد تُلغى (إعلاناتها تعود حرة).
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

create or replace function public.confirm_ad_package_payment(p_id uuid, p_method text, p_sender_name text, p_contact_phone text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.ad_package_orders%rowtype;
  v_name text := regexp_replace(btrim(coalesce(p_sender_name, '')), '\s+', ' ', 'g');
  v_phone text := btrim(coalesce(p_contact_phone, ''));
  v_row public.ad_package_orders%rowtype;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into v_order from public.ad_package_orders where id = p_id for update;
  if not found or v_order.user_id is distinct from v_uid then raise exception 'not_owner' using errcode = '42501'; end if;
  if v_order.status not in ('pending_payment', 'submitted', 'rejected') then raise exception 'order_closed'; end if;
  if p_method not in ('vodafone_cash', 'etisalat_cash', 'instapay') then raise exception 'bad_method'; end if;
  if char_length(v_name) > 120 or coalesce(array_length(regexp_split_to_array(v_name, ' '), 1), 0) < 3 then raise exception 'bad_sender_name'; end if;
  if char_length(regexp_replace(v_phone, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone) > 30 then raise exception 'bad_contact_phone'; end if;

  update public.ad_package_orders
     set status = 'submitted', payment_method = p_method, payment_sender_name = v_name,
         payment_contact_phone = v_phone, payment_submitted_at = now()
   where id = p_id returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'payment_method', v_row.payment_method,
                            'payment_sender_name', v_row.payment_sender_name, 'payment_contact_phone', v_row.payment_contact_phone,
                            'payment_submitted_at', v_row.payment_submitted_at);
end;
$$;
revoke all on function public.confirm_ad_package_payment(uuid, text, text, text) from public, anon;
grant execute on function public.confirm_ad_package_payment(uuid, text, text, text) to authenticated;

create or replace function public.cancel_ad_package_order(p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  update public.ad_package_orders set status = 'cancelled' where id = p_id and user_id = v_uid and status = 'pending_payment';
  if not found then raise exception 'cannot_cancel'; end if;
  update public.ad_package_items set status = 'cancelled' where order_id = p_id and status = 'pending';
end;
$$;
revoke all on function public.cancel_ad_package_order(uuid) from public, anon;
grant execute on function public.cancel_ad_package_order(uuid) to authenticated;

-- إضافة إعلان جديد لرصيد باقة مفعّلة (متبقٍ منها): يُفعَّل فورًا لو الحى متاح، أو يُجدول بتاريخ مستقبلى لو مكتمل.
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

-- «باقاتى»: الطلبات + أرصدتها + حالة كل إعلان.
create or replace function public.get_my_ad_packages()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  s public.ad_package_settings%rowtype;
begin
  if v_uid is null then return null; end if;
  perform public.ad_package_process(false);
  select * into s from public.ad_package_settings where id = true;
  return jsonb_build_object(
    'district_cap', s.district_cap,
    'credit_valid_days', s.credit_valid_days,
    'orders', coalesce((
      select jsonb_agg(q.j order by q.created_at desc)
        from (
          select o.created_at,
                 jsonb_build_object(
                   'id', o.id, 'tier', o.tier, 'qty', o.qty, 'days', o.days, 'price_egp', o.price_egp, 'status', o.status,
                   'created_at', o.created_at, 'approved_at', o.approved_at, 'expires_at', o.expires_at,
                   'payment_method', o.payment_method, 'payment_sender_name', o.payment_sender_name,
                   'payment_contact_phone', o.payment_contact_phone, 'admin_note', o.admin_note,
                   'used', (select count(*) from public.ad_package_items i where i.order_id = o.id and i.status <> 'cancelled'),
                   'items', coalesce((
                     select jsonb_agg(jsonb_build_object(
                              'id', i.id, 'property_id', i.property_id, 'title', coalesce(pr.title, ''), 'province', i.province,
                              'location', i.location, 'status', i.status, 'want_start', i.want_start,
                              'starts_at', i.starts_at, 'ends_at', i.ends_at) order by i.created_at)
                       from public.ad_package_items i left join public.properties pr on pr.id = i.property_id
                      where i.order_id = o.id and i.status <> 'cancelled'
                   ), '[]'::jsonb)
                 ) as j
            from public.ad_package_orders o
           where o.user_id = v_uid and o.status <> 'cancelled'
           order by o.created_at desc limit 20
        ) q
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_my_ad_packages() from public, anon;
grant execute on function public.get_my_ad_packages() to authenticated;

-- ---------------------------------------------------------------------
-- ٥) «الإعلان الافتتاحى»: طلب تواصل مع الإدارة
-- ---------------------------------------------------------------------
create or replace function public.submit_opening_ad_request(p_details text, p_phone text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_details text := btrim(coalesce(p_details, ''));
  v_phone text := btrim(coalesce(p_phone, ''));
  v_name text;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if char_length(v_details) not between 10 and 1500 then raise exception 'bad_details'; end if;
  if char_length(regexp_replace(v_phone, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone) > 30 then raise exception 'bad_phone'; end if;
  if (select count(*) from public.opening_ad_requests where user_id = v_uid and created_at > now() - interval '1 day') >= 3 then
    raise exception 'too_many';
  end if;
  select full_name into v_name from public.profiles where id = v_uid;
  insert into public.opening_ad_requests (user_id, name, phone, details) values (v_uid, v_name, v_phone, v_details);
end;
$$;
revoke all on function public.submit_opening_ad_request(text, text) from public, anon;
grant execute on function public.submit_opening_ad_request(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- ٦) الأدمن (صلاحية deals): الطلبات، التفعيل بعد المراجعة، طلبات الافتتاحى
-- ---------------------------------------------------------------------
create or replace function public.admin_list_ad_package_orders()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.ad_package_process(true);
  return coalesce((
    select jsonb_agg(q.j order by q.created_at desc)
      from (
        select o.created_at,
               jsonb_build_object(
                 'id', o.id, 'user_id', o.user_id, 'tier', o.tier, 'qty', o.qty, 'days', o.days, 'price_egp', o.price_egp,
                 'status', o.status, 'payer_name', o.payer_name, 'payer_phone', o.payer_phone, 'payer_email', o.payer_email,
                 'payment_method', o.payment_method, 'payment_sender_name', o.payment_sender_name,
                 'payment_contact_phone', o.payment_contact_phone, 'payment_submitted_at', o.payment_submitted_at,
                 'payment_ref', o.payment_ref, 'admin_note', o.admin_note, 'created_at', o.created_at,
                 'approved_at', o.approved_at, 'expires_at', o.expires_at,
                 'items', coalesce((
                   select jsonb_agg(jsonb_build_object(
                            'id', i.id, 'property_id', i.property_id, 'title', coalesce(pr.title, ''), 'province', i.province,
                            'location', i.location, 'status', i.status, 'want_start', i.want_start,
                            'starts_at', i.starts_at, 'ends_at', i.ends_at) order by i.created_at)
                     from public.ad_package_items i left join public.properties pr on pr.id = i.property_id
                    where i.order_id = o.id
                 ), '[]'::jsonb)
               ) as j
          from public.ad_package_orders o
         order by o.created_at desc limit 300
      ) q
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_ad_package_orders() from public, anon;
grant execute on function public.admin_list_ad_package_orders() to authenticated;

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
    -- المدة تبدأ من هنا (موافقة الأدمن): الرصيد يصلح credit_valid_days، وكل إعلان تبدأ مدته من لحظة تفعيله الفعلى.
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
    -- إعلانات بقيت مجدولة (حى مكتمل / تاريخ مستقبلى): إشعار بأنها فى الانتظار.
    for r in select i.user_id, i.property_id, coalesce(pr.title, '') as title from public.ad_package_items i
               left join public.properties pr on pr.id = i.property_id where i.order_id = p_id and i.status = 'scheduled' loop
      perform public.ad_package_notify(r.user_id, r.property_id,
        'تم اعتماد باقتك وجُدول إعلانك «' || r.title || '» ليُفعَّل تلقائيًا فور حلول موعده وتوفر مكان شاغر فى حيّه.');
    end loop;
  elsif p_status in ('rejected', 'cancelled') then
    update public.sponsored_reels set active = false
     where id in (select unnest(array[featured_reel_id, repeated_reel_id, reel_reel_id]) from public.ad_package_items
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

create or replace function public.admin_list_opening_requests()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', q.id, 'user_id', q.user_id, 'name', q.name, 'phone', q.phone, 'details', q.details, 'status', q.status,
             'admin_note', q.admin_note, 'created_at', q.created_at, 'handled_at', q.handled_at) order by q.created_at desc)
      from (select * from public.opening_ad_requests order by created_at desc limit 300) q
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_opening_requests() from public, anon;
grant execute on function public.admin_list_opening_requests() to authenticated;

create or replace function public.admin_update_opening_request(p_id uuid, p_status text, p_admin_note text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('new', 'contacted', 'done', 'dismissed') then raise exception 'bad_status'; end if;
  update public.opening_ad_requests
     set status = p_status, admin_note = coalesce(nullif(p_admin_note, ''), admin_note), handled_by = auth.uid(), handled_at = now()
   where id = p_id;
  if not found then raise exception 'request_not_found'; end if;
end;
$$;
revoke all on function public.admin_update_opening_request(uuid, text, text) from public, anon;
grant execute on function public.admin_update_opening_request(uuid, text, text) to authenticated;

-- عدّادات الأدمن: عمود جديد ad_packages_pending (طلبات باقات إعلانات بانتظار المراجعة + طلبات افتتاحى جديدة).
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
    select (
      (select count(*) from public.ad_package_orders where status = 'submitted')
      + (select count(*) from public.opening_ad_requests where status = 'new')
    )::integer into v_packages;
  end if;

  return query select v_reels, v_support, v_deals, v_companies, v_packages;
end;
$$;
revoke all on function public.admin_pending_counts() from public;
grant execute on function public.admin_pending_counts() to authenticated;

-- (اختيارى، موصى به) جدولة المعالجة كل 5 دقائق عبر pg_cron بعد تفعيل الإضافة من لوحة Supabase:
--   select cron.schedule('ad-package-process', '*/5 * * * *', $cron$ select public.ad_package_process(true) $cron$);

notify pgrst, 'reload schema';
