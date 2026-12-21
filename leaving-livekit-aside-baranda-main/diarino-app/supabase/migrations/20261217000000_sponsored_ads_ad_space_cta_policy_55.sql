-- supabase/migrations/20261217000000_sponsored_ads_ad_space_cta_policy_55.sql
-- ↔ إعادة هيكلة «باقات الإعلانات» (قابل لإعادة التشغيل):
--   ١) «إعلان مميز» = باقة pro القديمة بنفس أسعارها. لا طلبات جديدة لـ super/elite/opening (الطلبات القائمة تستمر حتى نهاية مدتها).
--   ٢) «إعلان ممول»: جدول مستقل sponsored_ads — من إعلان منشور أو محتوى مخصص، صفحة البحث فقط أو البحث + الريلز، 1/3/7 أيام،
--      يظهر لكل المستخدمين بلا فلترة جغرافية، وتبدأ مدته من لحظة موافقة الأدمن.
--   ٣) المساحتان الإعلانيتان: رابط خارجى أو واتساب + نص زر الإجراء (cta_label).
--   ٤) إصدار السياسات 55 (موافقة ضمنية).

-- ---------------------------------------------------------------------
-- ١) الأسعار
-- ---------------------------------------------------------------------
create table if not exists public.sponsored_ad_prices (
  placement text not null check (placement in ('search', 'both')),
  days integer not null check (days in (1, 3, 7)),
  price_egp numeric(10,2) not null check (price_egp >= 0),
  primary key (placement, days)
);
insert into public.sponsored_ad_prices (placement, days, price_egp) values
  ('search', 1, 200), ('search', 3, 550), ('search', 7, 1300),
  ('both', 1, 300),   ('both', 3, 750),   ('both', 7, 1500)
on conflict (placement, days) do nothing;
alter table public.sponsored_ad_prices enable row level security;
drop policy if exists "sponsored ad prices are readable" on public.sponsored_ad_prices;
create policy "sponsored ad prices are readable" on public.sponsored_ad_prices for select to anon, authenticated using (true);
drop policy if exists "super admin can update sponsored ad prices" on public.sponsored_ad_prices;
create policy "super admin can update sponsored ad prices" on public.sponsored_ad_prices for update to authenticated
  using (public.is_super_admin_user()) with check (public.is_super_admin_user());
grant select on public.sponsored_ad_prices to anon, authenticated;
grant update on public.sponsored_ad_prices to authenticated;

-- ---------------------------------------------------------------------
-- ٢) الإعلانات الممولة (لا وصول مباشر — كل شىء عبر دوال security definer)
-- ---------------------------------------------------------------------
create table if not exists public.sponsored_ads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  payer_name text,
  payer_phone text,
  payer_email text,
  placement text not null check (placement in ('search', 'both')),
  days integer not null check (days in (1, 3, 7)),
  price_egp numeric(10,2) not null check (price_egp >= 0),
  source text not null check (source in ('listing', 'custom')),
  property_id uuid references public.properties(id) on delete set null,
  media_type text check (media_type in ('image', 'video')),
  media_url text,
  thumb_url text,
  title text not null default '',
  caption text not null default '',
  cta_kind text not null check (cta_kind in ('whatsapp', 'url', 'property')),
  cta_url text,
  cta_phone text,
  cta_label text not null default 'contact' check (cta_label in ('contact', 'signup', 'visit', 'details')),
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'submitted', 'active', 'rejected', 'cancelled', 'expired')),
  payment_method text check (payment_method in ('vodafone_cash', 'etisalat_cash', 'instapay')),
  payment_sender_name text,
  payment_contact_phone text,
  payment_submitted_at timestamptz,
  payment_ref text,
  admin_note text,
  impressions integer not null default 0,
  clicks integer not null default 0,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  handled_by uuid,
  handled_at timestamptz
);
create index if not exists sponsored_ads_user_idx on public.sponsored_ads (user_id, created_at desc);
create index if not exists sponsored_ads_status_idx on public.sponsored_ads (status, ends_at);
alter table public.sponsored_ads enable row level security;
revoke all on public.sponsored_ads from anon, authenticated;

create table if not exists public.sponsored_ad_events (
  ad_id uuid not null references public.sponsored_ads(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('view', 'click')),
  day date not null default ((now() at time zone 'Africa/Cairo')::date),
  primary key (ad_id, user_id, kind, day)
);
alter table public.sponsored_ad_events enable row level security;
revoke all on public.sponsored_ad_events from anon, authenticated;

-- تمثيل JSON واحد للإعلان: محتوى «إعلان منشور» يُقرأ حيًّا من العقار.
create or replace function public.sponsored_ad_json(a public.sponsored_ads)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', a.id, 'placement', a.placement, 'days', a.days, 'source', a.source, 'property_id', a.property_id,
    'title', coalesce(nullif(a.title, ''), pr.title, ''),
    'caption', a.caption,
    'media_type', coalesce(a.media_type, case when v.url is not null then 'video' else 'image' end),
    'media_url', coalesce(a.media_url, v.url, nullif(pr.cover_image, ''), i.url),
    'thumb_url', coalesce(a.thumb_url, nullif(pr.cover_image, ''), i.url),
    'cta_kind', a.cta_kind, 'cta_url', a.cta_url, 'cta_phone', a.cta_phone, 'cta_label', a.cta_label,
    'advertiser_name', coalesce(p.full_name, ''), 'advertiser_avatar', p.avatar_url
  )
  from (select 1) one
  left join public.profiles p on p.id = a.user_id
  left join public.properties pr on a.source = 'listing' and pr.id = a.property_id
  left join lateral (
    select m.e ->> 'url' as url from jsonb_array_elements(case when jsonb_typeof(pr.media) = 'array' then pr.media else '[]'::jsonb end) as m(e)
     where m.e ->> 'type' = 'video' limit 1
  ) v on true
  left join lateral (
    select m.e ->> 'url' as url from jsonb_array_elements(case when jsonb_typeof(pr.media) = 'array' then pr.media else '[]'::jsonb end) as m(e)
     where m.e ->> 'type' = 'image' limit 1
  ) i on true;
$$;
revoke all on function public.sponsored_ad_json(public.sponsored_ads) from public, anon, authenticated;

-- الإعلانات النشطة الآن (للجميع، بلا أى فلترة جغرافية). لا تحمل أى بيانات سداد.
create or replace function public.get_active_sponsored_ads()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(public.sponsored_ad_json(a) order by a.starts_at, a.id), '[]'::jsonb)
    from public.sponsored_ads a
   where a.status = 'active' and a.starts_at <= now() and a.ends_at > now() and a.user_id is not null
     and (a.source = 'custom' or exists (
       select 1 from public.properties pr
        where pr.id = a.property_id and pr.closed_at is null and pr.is_active is true and pr.moderation_status = 'approved'));
$$;
revoke all on function public.get_active_sponsored_ads() from public;
grant execute on function public.get_active_sponsored_ads() to anon, authenticated;

create or replace function public.create_sponsored_ad(p_ad jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_placement text := p_ad ->> 'placement';
  v_days integer;
  v_source text := p_ad ->> 'source';
  v_property uuid;
  v_media_type text;
  v_media text := nullif(btrim(coalesce(p_ad ->> 'media_url', '')), '');
  v_thumb text := nullif(btrim(coalesce(p_ad ->> 'thumb_url', '')), '');
  v_title text := btrim(coalesce(p_ad ->> 'title', ''));
  v_caption text := btrim(coalesce(p_ad ->> 'caption', ''));
  v_kind text := p_ad ->> 'cta_kind';
  v_url text := nullif(btrim(coalesce(p_ad ->> 'cta_url', '')), '');
  v_phone text := nullif(btrim(coalesce(p_ad ->> 'cta_phone', '')), '');
  v_label text := coalesce(nullif(p_ad ->> 'cta_label', ''), 'contact');
  v_price numeric;
  v_name text; v_payer_phone text; v_email text;
  v_row public.sponsored_ads%rowtype;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  begin
    v_days := (p_ad ->> 'days')::integer;
    v_property := nullif(p_ad ->> 'property_id', '')::uuid;
  exception when others then
    raise exception 'bad_package';
  end;
  select price_egp into v_price from public.sponsored_ad_prices where placement = v_placement and days = v_days;
  if not found then raise exception 'bad_package'; end if;

  if v_source = 'listing' then
    if not exists (select 1 from public.properties where id = v_property and seller_id = v_uid
                    and closed_at is null and is_active is true and moderation_status = 'approved') then
      raise exception 'property_unavailable';
    end if;
    v_media := null; v_thumb := null; v_media_type := null;
  elsif v_source = 'custom' then
    v_property := null;
    v_media_type := p_ad ->> 'media_type';
    if v_media_type is null or v_media_type not in ('image', 'video') then raise exception 'bad_media'; end if;
    if v_media is null or v_media !~ '^https://res\.cloudinary\.com/' or char_length(v_media) > 1000 then raise exception 'bad_media'; end if;
    if v_thumb is not null and (v_thumb !~ '^https://res\.cloudinary\.com/' or char_length(v_thumb) > 1000) then raise exception 'bad_media'; end if;
    if v_caption = '' then raise exception 'bad_caption'; end if;
  else
    raise exception 'bad_package';
  end if;
  if char_length(v_title) > 80 or char_length(v_caption) > 500 then raise exception 'bad_caption'; end if;

  if v_label not in ('contact', 'signup', 'visit', 'details') then raise exception 'bad_cta'; end if;
  if v_kind = 'whatsapp' then
    if v_phone is null or v_phone !~ '^[0-9]{8,15}$' then raise exception 'bad_whatsapp'; end if;
    v_url := null;
  elsif v_kind = 'url' then
    if v_url is null or v_url !~* '^https://[^ ]+\.[^ ]+' or char_length(v_url) > 1000 then raise exception 'bad_link'; end if;
    v_phone := null;
  elsif v_kind = 'property' and v_source = 'listing' then
    v_url := null; v_phone := null;
  else
    raise exception 'bad_cta';
  end if;

  if (select count(*) from public.sponsored_ads where user_id = v_uid and status = 'pending_payment') >= 5 then
    raise exception 'too_many_open_orders';
  end if;
  select p.full_name, p.phone_e164, u.email::text into v_name, v_payer_phone, v_email
    from public.profiles p left join auth.users u on u.id = p.id where p.id = v_uid;

  insert into public.sponsored_ads (user_id, payer_name, payer_phone, payer_email, placement, days, price_egp, source, property_id,
                                    media_type, media_url, thumb_url, title, caption, cta_kind, cta_url, cta_phone, cta_label)
  values (v_uid, v_name, v_payer_phone, v_email, v_placement, v_days, v_price, v_source, v_property,
          v_media_type, v_media, v_thumb, v_title, v_caption, v_kind, v_url, v_phone, v_label)
  returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'price_egp', v_row.price_egp);
end;
$$;
revoke all on function public.create_sponsored_ad(jsonb) from public, anon;
grant execute on function public.create_sponsored_ad(jsonb) to authenticated;

create or replace function public.confirm_sponsored_ad_payment(p_id uuid, p_method text, p_sender_name text, p_contact_phone text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  o public.sponsored_ads%rowtype;
  v_name text := regexp_replace(btrim(coalesce(p_sender_name, '')), '\s+', ' ', 'g');
  v_phone text := btrim(coalesce(p_contact_phone, ''));
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  select * into o from public.sponsored_ads where id = p_id for update;
  if not found or o.user_id is distinct from auth.uid() then raise exception 'not_owner' using errcode = '42501'; end if;
  if o.status not in ('pending_payment', 'submitted', 'rejected') then raise exception 'order_closed'; end if;
  if p_method not in ('vodafone_cash', 'etisalat_cash', 'instapay') then raise exception 'bad_method'; end if;
  if char_length(v_name) > 120 or coalesce(array_length(regexp_split_to_array(v_name, ' '), 1), 0) < 3 then raise exception 'bad_sender_name'; end if;
  if char_length(regexp_replace(v_phone, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone) > 30 then raise exception 'bad_contact_phone'; end if;
  update public.sponsored_ads
     set status = 'submitted', payment_method = p_method, payment_sender_name = v_name,
         payment_contact_phone = v_phone, payment_submitted_at = now()
   where id = p_id;
end;
$$;
revoke all on function public.confirm_sponsored_ad_payment(uuid, text, text, text) from public, anon;
grant execute on function public.confirm_sponsored_ad_payment(uuid, text, text, text) to authenticated;

create or replace function public.cancel_sponsored_ad(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update public.sponsored_ads set status = 'cancelled' where id = p_id and user_id = auth.uid() and status = 'pending_payment';
  if not found then raise exception 'cannot_cancel'; end if;
end;
$$;
revoke all on function public.cancel_sponsored_ad(uuid) from public, anon;
grant execute on function public.cancel_sponsored_ad(uuid) to authenticated;

-- صف كامل لصاحب الإعلان وللأدمن (الحالة «المنتهية» تُحسب من ends_at).
create or replace function public.sponsored_ad_order_json(a public.sponsored_ads)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select public.sponsored_ad_json(a) || jsonb_build_object(
    'status', case when a.status = 'active' and a.ends_at <= now() then 'expired' else a.status end,
    'price_egp', a.price_egp, 'payment_method', a.payment_method, 'payment_sender_name', a.payment_sender_name,
    'payment_contact_phone', a.payment_contact_phone, 'admin_note', a.admin_note, 'created_at', a.created_at,
    'starts_at', a.starts_at, 'ends_at', a.ends_at, 'impressions', a.impressions, 'clicks', a.clicks);
$$;
revoke all on function public.sponsored_ad_order_json(public.sponsored_ads) from public, anon, authenticated;

create or replace function public.get_my_sponsored_ads()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(public.sponsored_ad_order_json(q) order by q.created_at desc), '[]'::jsonb)
    from public.sponsored_ads q
   where q.id in (select s.id from public.sponsored_ads s where s.user_id = auth.uid() and s.status <> 'cancelled' order by s.created_at desc limit 30);
$$;
revoke all on function public.get_my_sponsored_ads() from public, anon;
grant execute on function public.get_my_sponsored_ads() to authenticated;

create or replace function public.admin_list_sponsored_ads()
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(public.sponsored_ad_order_json(q) || jsonb_build_object(
             'payer_name', q.payer_name, 'payer_phone', q.payer_phone, 'payer_email', q.payer_email, 'payment_ref', q.payment_ref)
           order by (q.status = 'submitted') desc, q.created_at desc)
      from public.sponsored_ads q
     where q.id in (select s.id from public.sponsored_ads s order by (s.status = 'submitted') desc, s.created_at desc limit 300)
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_sponsored_ads() from public, anon;
grant execute on function public.admin_list_sponsored_ads() to authenticated;

create or replace function public.admin_update_sponsored_ad(p_id uuid, p_status text, p_payment_ref text default null, p_admin_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  o public.sponsored_ads%rowtype;
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('active', 'rejected', 'cancelled') then raise exception 'bad_status'; end if;
  select * into o from public.sponsored_ads where id = p_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status in ('cancelled', 'expired') then raise exception 'order_closed'; end if;
  if p_status = 'active' then
    if o.status = 'active' then return; end if;
    if o.source = 'listing' and not exists (select 1 from public.properties where id = o.property_id
         and closed_at is null and is_active is true and moderation_status = 'approved') then
      raise exception 'property_unavailable';
    end if;
  end if;
  update public.sponsored_ads
     set status = p_status,
         approved_at = case when p_status = 'active' then now() else approved_at end,
         starts_at = case when p_status = 'active' then now() else starts_at end,
         ends_at = case when p_status = 'active' then now() + make_interval(days => days) else ends_at end,
         payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
         admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
         handled_by = auth.uid(), handled_at = now()
   where id = p_id;
  perform public.ad_package_notify(o.user_id, o.property_id,
    case p_status
      when 'active' then 'تم قبول وتفعيل إعلانك الممول لمدة ' || case o.days when 1 then '24 ساعة' else o.days || ' أيام' end || '.'
      when 'rejected' then 'تعذر قبول إعلانك الممول' || coalesce(': ' || nullif(p_admin_note, ''), '.')
      else 'تم إيقاف إعلانك الممول' || coalesce(': ' || nullif(p_admin_note, ''), '.') end);
end;
$$;
revoke all on function public.admin_update_sponsored_ad(uuid, text, text, text) from public, anon;
grant execute on function public.admin_update_sponsored_ad(uuid, text, text, text) to authenticated;

-- مشاهدة/نقرة: مرة واحدة يوميًا لكل مستخدم.
create or replace function public.track_sponsored_ad(p_id uuid, p_kind text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_kind not in ('view', 'click') then return; end if;
  if not exists (select 1 from public.sponsored_ads where id = p_id and status = 'active' and ends_at > now()) then return; end if;
  insert into public.sponsored_ad_events (ad_id, user_id, kind) values (p_id, auth.uid(), p_kind) on conflict do nothing;
  if found then
    update public.sponsored_ads
       set impressions = impressions + (p_kind = 'view')::integer, clicks = clicks + (p_kind = 'click')::integer
     where id = p_id;
  end if;
end;
$$;
revoke all on function public.track_sponsored_ad(uuid, text) from public;
grant execute on function public.track_sponsored_ad(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- ٣) لا طلبات جديدة للباقات الملغاة (الطلبات القائمة لا تتأثر)
-- ---------------------------------------------------------------------
create or replace function public.ad_package_only_featured()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.tier <> 'pro' then raise exception 'bad_package'; end if;
  return new;
end;
$$;
drop trigger if exists ad_package_orders_only_featured on public.ad_package_orders;
create trigger ad_package_orders_only_featured before insert on public.ad_package_orders
  for each row execute function public.ad_package_only_featured();

create or replace function public.ad_package_tier_label(p_tier text)
returns text
language sql immutable
as $$ select case p_tier when 'pro' then 'الإعلان المميز' when 'super' then 'سوبر' when 'elite' then 'إيليت' when 'opening' then 'الإعلان الافتتاحي' else p_tier end; $$;

-- ---------------------------------------------------------------------
-- ٤) حماية وسائط الإعلان الممول من تنظيف Cloudinary
-- ---------------------------------------------------------------------
create or replace function public.cloudinary_asset_in_use(p_public_id text)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  needle text := '/' || p_public_id || '.';
begin
  if p_public_id is null or p_public_id = '' then return true; end if;
  return
    exists (select 1 from public.properties where strpos(coalesce(media::text, ''), needle) > 0 or strpos(coalesce(cover_image, ''), needle) > 0)
    or exists (select 1 from public.profiles where strpos(coalesce(avatar_url, ''), needle) > 0)
    or exists (select 1 from public.music_tracks where public_id = p_public_id or strpos(coalesce(url, ''), needle) > 0)
    or exists (select 1 from public.ad_banners where strpos(coalesce(image_url, ''), needle) > 0)
    or exists (select 1 from public.ad_space_orders where strpos(coalesce(image_url, ''), needle) > 0)
    or exists (select 1 from public.sponsored_ads where status in ('pending_payment', 'submitted', 'active', 'rejected')
                and (strpos(coalesce(media_url, ''), needle) > 0 or strpos(coalesce(thumb_url, ''), needle) > 0))
    or exists (select 1 from public.menu_items where strpos(coalesce(image_url, ''), needle) > 0)
    or exists (select 1 from public.lives where strpos(coalesce(poster_url, ''), needle) > 0)
    or exists (select 1 from public.chat_messages where strpos(array_to_string(images, ' '), needle) > 0)
    or exists (select 1 from public.companies where strpos(coalesce(logo_url, ''), needle) > 0)
    or exists (select 1 from public.company_images where strpos(coalesce(url, ''), needle) > 0);
end;
$$;
revoke all on function public.cloudinary_asset_in_use(text) from public, anon, authenticated;
grant execute on function public.cloudinary_asset_in_use(text) to service_role;

do $$
begin
  if to_regprocedure('public.trg_cloudinary_enqueue()') is not null then
    drop trigger if exists cloudinary_cleanup_on_delete on public.sponsored_ads;
    create trigger cloudinary_cleanup_on_delete after delete on public.sponsored_ads
      for each row execute function public.trg_cloudinary_enqueue();
  end if;
end $$;

-- ---------------------------------------------------------------------
-- ٥) المساحتان الإعلانيتان: رابط أو واتساب + نص زر الإجراء
-- ---------------------------------------------------------------------
alter table public.ad_space_orders add column if not exists cta_label text check (cta_label in ('contact', 'signup'));
alter table public.ad_banners add column if not exists cta_label text check (cta_label in ('contact', 'signup'));
alter table public.ad_space_edit_requests add column if not exists cta_label text check (cta_label in ('contact', 'signup'));
grant select (cta_label, link_url) on public.ad_space_orders to authenticated;
grant select (cta_label) on public.ad_space_edit_requests to authenticated;

create or replace function public.ad_space_sync_cta()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.banner_id is not null then
    update public.ad_banners set cta_label = new.cta_label where id = new.banner_id;
  end if;
  return null;
end;
$$;
drop trigger if exists ad_space_orders_sync_cta on public.ad_space_orders;
create trigger ad_space_orders_sync_cta after insert or update of cta_label, banner_id, status on public.ad_space_orders
  for each row execute function public.ad_space_sync_cta();

create or replace function public.ad_space_apply_edit_cta()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and new.cta_label is not null then
    update public.ad_space_orders set cta_label = new.cta_label where id = new.order_id;
  end if;
  return null;
end;
$$;
drop trigger if exists ad_space_edits_apply_cta on public.ad_space_edit_requests;
create trigger ad_space_edits_apply_cta after update of status on public.ad_space_edit_requests
  for each row execute function public.ad_space_apply_edit_cta();

-- الإنشاء: الدالة الأصلية تُستدعى كما هى ثم تُضاف الوجهة داخل نفس المعاملة.
create or replace function public.create_ad_space_order_v2(
  p_image_url text, p_duration_days integer, p_title text default null, p_slot text default 'menu_top',
  p_start_date date default null, p_whatsapp text default null, p_link_url text default null, p_cta text default null
)
returns public.ad_space_orders
language plpgsql security definer set search_path = public
as $$
declare
  v_row public.ad_space_orders%rowtype;
  v_link text := nullif(btrim(coalesce(p_link_url, '')), '');
begin
  if v_link is not null and (v_link !~* '^https://' or char_length(v_link) > 1000) then raise exception 'bad_link'; end if;
  if p_cta is not null and p_cta not in ('contact', 'signup') then raise exception 'bad_cta'; end if;
  v_row := public.create_ad_space_order(p_image_url, p_duration_days, p_title, p_slot, p_start_date, p_whatsapp);
  update public.ad_space_orders set link_url = v_link, cta_label = p_cta where id = v_row.id returning * into v_row;
  return v_row;
end;
$$;
revoke all on function public.create_ad_space_order_v2(text, integer, text, text, date, text, text, text) from public, anon;
grant execute on function public.create_ad_space_order_v2(text, integer, text, text, date, text, text, text) to authenticated;

-- التعديل: المفعّل يذهب لطلب مراجعة، وغير المفعّل يُطبَّق مباشرة (نفس قواعد request_ad_space_edit).
create or replace function public.request_ad_space_edit_v2(
  p_order_id uuid, p_image_url text default null, p_title text default null, p_link_url text default null,
  p_whatsapp text default null, p_cta text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  o public.ad_space_orders%rowtype;
  v_res jsonb;
begin
  if p_cta is not null and p_cta not in ('contact', 'signup') then raise exception 'bad_cta'; end if;
  select * into o from public.ad_space_orders where id = p_order_id for update;
  if not found or o.payer_id is distinct from auth.uid() then raise exception 'not_owner' using errcode = '42501'; end if;
  -- تغيير نص الزر وحده: نمرّر الرقم الحالى حتى لا تُرفض العملية كأنها بلا تغيير.
  v_res := public.request_ad_space_edit(
    p_order_id, p_image_url, p_title, p_link_url,
    case when p_cta is not null and p_image_url is null and p_title is null and p_link_url is null and p_whatsapp is null
         then coalesce(o.whatsapp_phone, '') else p_whatsapp end);
  if p_cta is not null then
    if (v_res ->> 'pending')::boolean then
      update public.ad_space_edit_requests set cta_label = p_cta where order_id = p_order_id and status = 'pending';
    else
      update public.ad_space_orders set cta_label = p_cta where id = p_order_id;
    end if;
  end if;
  return v_res;
end;
$$;
revoke all on function public.request_ad_space_edit_v2(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.request_ad_space_edit_v2(uuid, text, text, text, text, text) to authenticated;

create or replace function public.admin_list_ad_space_ctas()
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_object_agg(id, cta_label) from public.ad_space_orders where cta_label is not null), '{}'::jsonb),
    'edits', coalesce((select jsonb_object_agg(id, cta_label) from public.ad_space_edit_requests where cta_label is not null), '{}'::jsonb));
end;
$$;
revoke all on function public.admin_list_ad_space_ctas() from public, anon;
grant execute on function public.admin_list_ad_space_ctas() to authenticated;

-- ---------------------------------------------------------------------
-- ٦) عدّادات الأدمن (+ الإعلانات الممولة بانتظار المراجعة) — الباقى كما فى 20261206002000.
-- ---------------------------------------------------------------------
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
      + (select count(*) from public.ad_space_edit_requests where status = 'pending')
    )::integer into v_deals;
    select (
      (select count(*) from public.companies where status = 'pending')
      + (select count(*) from public.company_plan_orders where status = 'submitted')
    )::integer into v_companies;
    select (
      (select count(*) from public.ad_package_orders where status = 'submitted')
      + (select count(*) from public.sponsored_ads where status = 'submitted')
    )::integer into v_packages;
  end if;

  return query select v_reels, v_support, v_deals, v_companies, v_packages;
end;
$$;
revoke all on function public.admin_pending_counts() from public;
grant execute on function public.admin_pending_counts() to authenticated;

insert into public.policy_versions (version) values ('55') on conflict do nothing;

notify pgrst, 'reload schema';
