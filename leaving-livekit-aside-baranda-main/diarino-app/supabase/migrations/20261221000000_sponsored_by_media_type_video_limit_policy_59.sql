-- supabase/migrations/20261221000000_sponsored_by_media_type_video_limit_policy_59.sql
-- ↔ ١) أسعار الإعلان الممول تُحدَّد بنوع المحتوى (فيديو ≤ 3 دقائق / بوست صورة) وليس بمكان الظهور؛ يظهر فى الرئيسية (البحث) فقط.
--   ٢) أزرار تحويل جديدة: اتصال هاتفى (phone) + نص «تثبيت» (install).
--   ٣) الحد الأقصى لأى فيديو/ريل = 3 دقائق (180ث): bunny_videos.duration_sec/verified_at/too_long + triggers ترفض ربطه بإعلان/إعلان ممول.
--   ٤) سياسات 59 (موافقة ضمنية). قابل لإعادة التشغيل. الإعلانات الممولة القديمة (placement search/both) تبقى تعمل وتُعرض فى الرئيسية.

-- ───────── ١) الأسعار حسب نوع المحتوى ─────────
create table if not exists public.sponsored_ad_media_prices (
  media_type text not null check (media_type in ('video', 'image')),
  days integer not null check (days in (1, 3, 7)),
  price_egp numeric(10,2) not null check (price_egp >= 0),
  primary key (media_type, days)
);
insert into public.sponsored_ad_media_prices (media_type, days, price_egp) values
  ('video', 1, 300), ('video', 3, 750), ('video', 7, 1400),
  ('image', 1, 200), ('image', 3, 500), ('image', 7, 1000)
on conflict (media_type, days) do nothing;
alter table public.sponsored_ad_media_prices enable row level security;
drop policy if exists "sponsored media prices are readable" on public.sponsored_ad_media_prices;
create policy "sponsored media prices are readable" on public.sponsored_ad_media_prices for select to anon, authenticated using (true);
drop policy if exists "super admin can update sponsored media prices" on public.sponsored_ad_media_prices;
create policy "super admin can update sponsored media prices" on public.sponsored_ad_media_prices for update to authenticated
  using (public.is_super_admin_user()) with check (public.is_super_admin_user());
grant select on public.sponsored_ad_media_prices to anon, authenticated;
grant update on public.sponsored_ad_media_prices to authenticated;

-- ───────── ٢) أزرار التحويل ─────────
alter table public.sponsored_ads drop constraint if exists sponsored_ads_cta_kind_check;
alter table public.sponsored_ads add constraint sponsored_ads_cta_kind_check check (cta_kind in ('whatsapp', 'url', 'phone', 'property'));
alter table public.sponsored_ads drop constraint if exists sponsored_ads_cta_label_check;
alter table public.sponsored_ads add constraint sponsored_ads_cta_label_check check (cta_label in ('contact', 'signup', 'install', 'visit', 'details'));
alter table public.sponsored_ads add column if not exists content_type text check (content_type in ('video', 'image'));

-- ───────── ٣) حد مدة الفيديو (3 دقائق) ─────────
alter table public.bunny_videos add column if not exists duration_sec integer;
alter table public.bunny_videos add column if not exists verified_at timestamptz;
alter table public.bunny_videos add column if not exists too_long boolean not null default false;

-- ربط فيديو Bunny تجاوز الحد بإعلان مرفوض (الفحص الفعلى للمدة تُجريه الدالة bunny-create-video mode "verify" بعد الرفع).
create or replace function public.properties_block_too_long_video()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.bunny_video_id is not null
     and exists (select 1 from public.bunny_videos v where v.video_id = new.bunny_video_id and v.too_long) then
    raise exception 'video_too_long' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists properties_block_too_long_video on public.properties;
create trigger properties_block_too_long_video before insert or update of bunny_video_id on public.properties
  for each row execute function public.properties_block_too_long_video();
revoke all on function public.properties_block_too_long_video() from public, anon, authenticated;

-- ───────── الإعلان الممول: التسعير بنوع المحتوى ─────────
create or replace function public.create_sponsored_ad(p_ad jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_placement text := 'search'; -- ↔ يظهر فى الرئيسية (البحث) فقط
  v_content text := p_ad ->> 'content_type';
  v_duration integer;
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
  if v_content is null or v_content not in ('video', 'image') then raise exception 'bad_package'; end if;
  select price_egp into v_price from public.sponsored_ad_media_prices where media_type = v_content and days = v_days;
  if not found then raise exception 'bad_package'; end if;

  if v_source = 'listing' then
    -- ↔ من إعلاناته المنشورة: فيديو فقط (بوست الصورة يُرفع مخصّصًا). الفيديو على Bunny بمدة موثّقة ≤ 180ث.
    if v_content <> 'video' then raise exception 'bad_package'; end if;
    if not exists (select 1 from public.properties where id = v_property and seller_id = v_uid
                    and closed_at is null and is_active is true and moderation_status = 'approved') then
      raise exception 'property_unavailable';
    end if;
    select v.duration_sec into v_duration
      from public.properties pr join public.bunny_videos v on v.video_id = pr.bunny_video_id
     where pr.id = v_property and v.owner_id = v_uid;
    if not found then raise exception 'video_required'; end if;
    if exists (select 1 from public.properties pr join public.bunny_videos v on v.video_id = pr.bunny_video_id where pr.id = v_property and v.too_long) then raise exception 'video_too_long'; end if;
    if v_duration is null then raise exception 'video_unverified'; end if;
    if v_duration > 180 then raise exception 'video_too_long'; end if;
    v_media := null; v_thumb := null; v_media_type := null;
  elsif v_source = 'custom' then
    v_property := null;
    v_media_type := p_ad ->> 'media_type';
    if v_media_type is null or v_media_type not in ('image', 'video') or v_media_type <> v_content then raise exception 'bad_media'; end if;
    -- ↔ الجديد حصريًا على Bunny: صورة = Bunny Storage (ri/<uid>/…) وفيديو = Bunny Stream (معرّف مسجَّل باسم المعلن). Cloudinary يُقبل للروابط القديمة فقط.
    if v_media is null or char_length(v_media) > 1000
       or not (case v_media_type
                 when 'image' then public.is_bunny_image_url(v_media, v_uid) or v_media ~ '^https://res\.cloudinary\.com/'
                 else public.is_bunny_video_url(v_media, v_uid) or v_media ~ '^https://res\.cloudinary\.com/' end) then
      raise exception 'bad_media';
    end if;
    if v_thumb is not null and (char_length(v_thumb) > 1000
       or not (public.is_bunny_image_url(v_thumb, v_uid) or public.is_bunny_video_url(v_thumb, v_uid) or v_thumb ~ '^https://res\.cloudinary\.com/')) then
      raise exception 'bad_media';
    end if;
    if v_caption = '' then raise exception 'bad_caption'; end if;
    if v_media_type = 'video' and exists (
         select 1 from public.bunny_videos v
          where v.too_long and v.owner_id = v_uid and v.video_id = (regexp_match(v_media, '/([0-9a-fA-F-]{36})/'))[1]) then
      raise exception 'video_too_long';
    end if;
  else
    raise exception 'bad_package';
  end if;
  if char_length(v_title) > 80 or char_length(v_caption) > 500 then raise exception 'bad_caption'; end if;

  if v_label not in ('contact', 'signup', 'install', 'visit', 'details') then raise exception 'bad_cta'; end if;
  if v_kind = 'whatsapp' then
    if v_phone is null or v_phone !~ '^[0-9]{8,15}$' then raise exception 'bad_whatsapp'; end if;
    v_url := null;
  elsif v_kind = 'phone' then
    if v_phone is null or v_phone !~ '^\+?[0-9]{8,15}$' then raise exception 'bad_phone'; end if;
    v_phone := regexp_replace(v_phone, '^\+', '');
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
                                    media_type, media_url, thumb_url, title, caption, cta_kind, cta_url, cta_phone, cta_label, content_type)
  values (v_uid, v_name, v_payer_phone, v_email, v_placement, v_days, v_price, v_source, v_property,
          v_media_type, v_media, v_thumb, v_title, v_caption, v_kind, v_url, v_phone, v_label, v_content)
  returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'price_egp', v_row.price_egp);
end;
$$;

revoke all on function public.create_sponsored_ad(jsonb) from public, anon;
grant execute on function public.create_sponsored_ad(jsonb) to authenticated;

-- ───────── ٤) السياسات ─────────
insert into public.policy_versions (version) values ('59') on conflict do nothing;

notify pgrst, 'reload schema';
