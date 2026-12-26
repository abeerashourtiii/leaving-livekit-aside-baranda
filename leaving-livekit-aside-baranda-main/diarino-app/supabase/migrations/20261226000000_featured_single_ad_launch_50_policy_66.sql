-- v74 (إصدار السياسات 66): «إعلان مميز» لإعلان واحد فقط (7/14/30 يومًا) + عرض الإطلاق launch_50 المتحكَّم فيه من الخادم. قابل لإعادة التشغيل.
-- الطلبات السابقة (ومنها باقات 3 إعلانات المدفوعة) لا تتغير: سعرها محفوظ فيها ويظل رصيدها صالحًا للإضافة.

-- ١) القيود: السماح بـ14 يومًا لـ pro (qty=3 يبقى مقبولًا فقط للصفوف القديمة؛ الطلبات الجديدة يمنعها الـ trigger أدناه).
alter table public.ad_package_prices drop constraint if exists ad_package_prices_combo_check;
alter table public.ad_package_prices add constraint ad_package_prices_combo_check check (
  (tier = 'opening' and qty = 1 and days in (1, 3, 7)) or (tier = 'pro' and days in (7, 14, 30)) or (tier in ('super', 'elite') and days in (7, 30)));
alter table public.ad_package_orders drop constraint if exists ad_package_orders_combo_check;
alter table public.ad_package_orders add constraint ad_package_orders_combo_check check (
  (tier = 'opening' and qty = 1 and days in (1, 3, 7)) or (tier = 'pro' and days in (7, 14, 30)) or (tier in ('super', 'elite') and days in (7, 30)));

-- ٢) الأسعار الأساسية (قبل الخصم) وحذف أسعار «3 إعلانات».
delete from public.ad_package_prices where tier = 'pro' and qty = 3;
insert into public.ad_package_prices (tier, qty, days, price_egp) values ('pro', 1, 7, 100), ('pro', 1, 14, 200), ('pro', 1, 30, 350)
on conflict (tier, qty, days) do update set price_egp = excluded.price_egp;

-- ٣) إعداد العرض الترويجى: يُوقَف أو يُعدَّل من لوحة الأدمن بلا إصدار جديد.
create table if not exists public.ad_promo_config (
  id boolean primary key default true check (id),
  code text not null default 'launch_50',
  enabled boolean not null default true,
  discount_percent integer not null default 50 check (discount_percent between 1 and 90),
  ends_at timestamptz
);
insert into public.ad_promo_config (id) values (true) on conflict (id) do nothing;
alter table public.ad_promo_config enable row level security;
drop policy if exists "ad promo is readable" on public.ad_promo_config;
create policy "ad promo is readable" on public.ad_promo_config for select to anon, authenticated using (true);
drop policy if exists "super admin can update ad promo" on public.ad_promo_config;
create policy "super admin can update ad promo" on public.ad_promo_config for update to authenticated
  using (public.is_super_admin_user()) with check (public.is_super_admin_user());

-- العرض السارى الآن (بتوقيت الخادم) أو null.
create or replace function public.ad_promo_current()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', code, 'discount_percent', discount_percent, 'ends_at', ends_at)
    from public.ad_promo_config where id and enabled and (ends_at is null or ends_at > now());
$$;
revoke all on function public.ad_promo_current() from public;
grant execute on function public.ad_promo_current() to anon, authenticated;

-- ٤) حقول السداد على الطلب.
alter table public.ad_package_orders
  add column if not exists package_id text,
  add column if not exists original_price_egp numeric(10,2),
  add column if not exists discounted_price_egp numeric(10,2),
  add column if not exists discount_percent integer not null default 0,
  add column if not exists promo_code text,
  add column if not exists listing_id uuid,
  add column if not exists duration_days integer generated always as (days) stored;

create or replace function public.ad_package_only_featured()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.tier <> 'pro' or new.qty <> 1 then raise exception 'bad_package'; end if;
  return new;
end;
$$;

-- ٥) إنشاء الطلب: إعلان واحد، والسعر والخصم يحسبهما الخادم.
create or replace function public.create_ad_package_order(p_tier text, p_qty integer, p_days integer, p_items jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_base numeric;
  v_price numeric;
  v_promo jsonb;
  v_percent integer := 0;
  v_name text; v_phone text; v_email text;
  v_row public.ad_package_orders%rowtype;
  v_pid uuid;
  v_want date;
  p public.properties%rowtype;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_tier is distinct from 'pro' or p_qty is distinct from 1 then raise exception 'bad_package'; end if;
  select price_egp into v_base from public.ad_package_prices where tier = p_tier and qty = 1 and days = p_days;
  if not found then raise exception 'bad_package'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) <> 1 then raise exception 'bad_items'; end if;
  begin
    v_pid := (p_items -> 0 ->> 'property_id')::uuid;
    v_want := nullif(p_items -> 0 ->> 'start_date', '')::date;
  exception when others then
    raise exception 'bad_items';
  end;

  v_promo := public.ad_promo_current();
  if v_promo is not null then v_percent := (v_promo ->> 'discount_percent')::integer; end if;
  v_price := round(v_base * (100 - v_percent) / 100.0);

  perform pg_advisory_xact_lock(hashtext('ad_pkg_slots'));
  perform public.ad_package_process(false);

  update public.ad_package_items set status = 'cancelled'
   where status = 'pending' and order_id in (select id from public.ad_package_orders where user_id = v_uid and status = 'pending_payment');
  update public.ad_package_orders set status = 'cancelled' where user_id = v_uid and status = 'pending_payment';

  select p2.full_name, p2.phone_e164, u.email::text into v_name, v_phone, v_email
    from public.profiles p2 left join auth.users u on u.id = p2.id where p2.id = v_uid;

  p := public.ad_package_check_property(p_tier, v_pid, v_want);

  insert into public.ad_package_orders (user_id, payer_name, payer_phone, payer_email, tier, qty, days, price_egp,
    package_id, original_price_egp, discounted_price_egp, discount_percent, promo_code, listing_id)
  values (v_uid, v_name, v_phone, v_email, p_tier, 1, p_days, v_price,
    p_tier || ':1:' || p_days, v_base, v_price, v_percent, v_promo ->> 'code', p.id)
  returning * into v_row;

  insert into public.ad_package_items (order_id, user_id, property_id, province, location, want_start)
  values (v_row.id, v_uid, p.id, coalesce(btrim(p.province), ''), coalesce(btrim(p.location), ''), v_want);

  return jsonb_build_object('id', v_row.id, 'tier', v_row.tier, 'qty', v_row.qty, 'days', v_row.days,
                            'price_egp', v_row.price_egp, 'status', v_row.status);
end;
$$;
revoke all on function public.create_ad_package_order(text, integer, integer, jsonb) from public, anon;
grant execute on function public.create_ad_package_order(text, integer, integer, jsonb) to authenticated;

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
                   'id', o.id, 'tier', o.tier, 'qty', o.qty, 'days', o.days, 'price_egp', o.price_egp, 'status', o.status, 'original_price_egp', o.original_price_egp, 'discount_percent', o.discount_percent, 'promo_code', o.promo_code,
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

insert into public.policy_versions (version) values ('66') on conflict do nothing;

notify pgrst, 'reload schema';
