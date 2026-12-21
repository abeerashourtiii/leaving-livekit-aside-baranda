-- supabase/migrations/20261219000000_all_media_bunny_policy_57.sql
-- ↔ توحيد كل الرفوعات الجديدة (صور + فيديو) على Bunny: الصور على Bunny Storage (bunny-image-upload) والفيديو على Bunny Stream. Cloudinary للعرض القديم فقط.
--   (الملفات الصوتية «الموسيقى» ما زالت تُرفع على Cloudinary — خارج هذا القرار.) قابل لإعادة التشغيل.
--   ١) مُتحقّقات: is_bunny_image_url / is_bunny_video_url (نمط الرابط + ملف مسجَّل باسم المالك + نطاق CDN مسجَّل).
--   ٢) bunny_media_hosts: نطاق الـ Pull Zone تسجّله الدالة bunny-image-upload عند الرفع (يمنع روابط صور من نطاقات غريبة).
--   ٣) قبول روابط Bunny فى صور البروفايل وفى create_sponsored_ad (صورة/فيديو الإعلان الممول المخصص).
--   ٤) حماية الوسائط من التنظيف: bunny_video_in_use (+ الإعلان الممول) وbunny_image_in_use (كل الجداول).
--   ٥) تنظيف الصور عند حذف/تغيير السجل فى كل الجداول الحاملة لصور (يحل محل triggers خاصة بـ properties من migration 56).
--   ٦) إصدار السياسات 57 (موافقة ضمنية).

create table if not exists public.bunny_media_hosts (
  host text primary key check (host ~ '^[a-z0-9.-]{3,200}$'),
  kind text not null default 'image',
  created_at timestamptz not null default now()
);
alter table public.bunny_media_hosts enable row level security;
revoke all on public.bunny_media_hosts from anon, authenticated;
grant select, insert, update, delete on public.bunny_media_hosts to service_role;

-- رابط صورة Bunny سليم: https://<host مسجَّل>/ri/<uid>/<imageId>.<ext> + الملف فى السجل (وباسم p_owner لو مُمرَّر).
create or replace function public.is_bunny_image_url(p_url text, p_owner uuid default null)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  m text[];
begin
  if p_url is null or char_length(p_url) > 1000 then return false; end if;
  m := regexp_match(p_url, '^https://([a-z0-9.-]+)/(ri/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpg|png|webp))(\?[^#]*)?$');
  if m is null then return false; end if;
  if not exists (select 1 from public.bunny_media_hosts h where h.host = m[1]) then return false; end if;
  return exists (select 1 from public.bunny_images i
                  where i.image_id = m[4]::uuid and i.path = m[2]
                    and (p_owner is null or i.owner_id = p_owner));
end;
$$;

-- رابط فيديو Bunny Stream سليم: https://<host>/<videoId>/(play_720p.mp4|playlist.m3u8|thumbnail.jpg) والفيديو مسجَّل باسم p_owner.
create or replace function public.is_bunny_video_url(p_url text, p_owner uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_url is not null and char_length(p_url) <= 1000
     and p_url ~ '^https://[a-z0-9.-]+/[0-9a-fA-F-]{36}/(play_[0-9]+p\.mp4|playlist\.m3u8|thumbnail(_[0-9]+)?\.(jpg|webp))(\?[^#]*)?$'
     and exists (select 1 from public.bunny_videos v
                  where v.video_id = (regexp_match(p_url, '^https://[a-z0-9.-]+/([0-9a-fA-F-]{36})/'))[1]
                    and v.owner_id = p_owner);
$$;
revoke all on function public.is_bunny_image_url(text, uuid) from public, anon, authenticated;
revoke all on function public.is_bunny_video_url(text, uuid) from public, anon, authenticated;
grant execute on function public.is_bunny_image_url(text, uuid) to service_role;
grant execute on function public.is_bunny_video_url(text, uuid) to service_role;

-- ───────── صور البروفايل: نفس الدالة الأصلية + قبول روابط Bunny ─────────
create or replace function public.profiles_validate_write()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_priv boolean := auth.uid() is null or public.admin_has_permission('users');
begin
  new.full_name := left(new.full_name, 100);
  new.first_name := left(new.first_name, 60);
  new.last_name := left(new.last_name, 60);
  new.residence := left(new.residence, 100);

  if new.avatar_url is not null
     and (tg_op = 'INSERT' or new.avatar_url is distinct from old.avatar_url)
     and new.avatar_url !~ '^https://(lh[0-9]+\.googleusercontent\.com|res\.cloudinary\.com)/'
     and not public.is_bunny_image_url(new.avatar_url, new.id) then -- ↔ صور البروفايل الجديدة على Bunny بملف مسجَّل باسم صاحب الحساب
    new.avatar_url := case when tg_op = 'INSERT' then null else old.avatar_url end;
  end if;

  if new.birth_date is not null and (tg_op = 'INSERT' or new.birth_date is distinct from old.birth_date) then
    if new.birth_date > current_date or new.birth_date < date '1900-01-01' then
      raise exception 'invalid_birth_date' using errcode = '22023';
    end if;
    if age(current_date, new.birth_date) < interval '18 years' then
      raise exception 'under_18' using errcode = '22023';
    end if;
  end if;

  if new.policies_version is not null and (tg_op = 'INSERT' or new.policies_version is distinct from old.policies_version) then
    if not exists (select 1 from public.policy_versions where version = new.policies_version) then
      if tg_op = 'INSERT' then
        new.policies_version := null;
        new.policies_accepted_at := null;
      else
        raise exception 'unknown_policies_version' using errcode = '22023';
      end if;
    end if;
  end if;

  if not v_priv then
    if tg_op = 'INSERT' then
      new.verified := false;
      new.phone_verified := false;
      if new.policies_version is not null then new.policies_accepted_at := now(); else new.policies_accepted_at := null; end if;
    else
      new.verified := old.verified;
      if new.phone_e164 is distinct from old.phone_e164 then
        new.phone_verified := false;
      else
        new.phone_verified := old.phone_verified;
      end if;
      if new.policies_version is distinct from old.policies_version and new.policies_version is not null then
        new.policies_accepted_at := now();
      else
        new.policies_accepted_at := old.policies_accepted_at;
      end if;
    end if;
  end if;

  return new;
end;
$$;
-- ───────── الإعلان الممول: نفس الدالة الأصلية (migration 55) + صور/فيديو Bunny حصريًا للجديد ─────────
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

-- ───────── حماية الوسائط من التنظيف/اليتامى ─────────
create or replace function public.bunny_video_in_use(p_video_id text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(p_video_id, '') = ''
      or exists (select 1 from public.properties where bunny_video_id = p_video_id or strpos(coalesce(media::text, ''), p_video_id) > 0)
      or exists (select 1 from public.drafts where strpos(coalesce(data::text, ''), p_video_id) > 0)
      or exists (select 1 from public.sponsored_ads where status in ('pending_payment', 'submitted', 'active', 'rejected')
                  and (strpos(coalesce(media_url, ''), p_video_id) > 0 or strpos(coalesce(thumb_url, ''), p_video_id) > 0));
$$;

-- الصورة مستخدمة فى أى جدول؟ (مطابقة نصية على معرّفها؛ الخطأ فى اتجاه «مستخدمة» = لا تُحذف). الجداول غير الموجودة تُتجاهل.
create or replace function public.bunny_image_in_use(p_image_id uuid)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  needle text := p_image_id::text;
  spec record;
  found boolean;
begin
  if p_image_id is null then return true; end if;
  for spec in
    select * from (values
      ('properties',             $e$coalesce(media::text, '') || ' ' || coalesce(cover_image, '')$e$),
      ('drafts',                 $e$coalesce(data::text, '')$e$),
      ('profiles',               $e$coalesce(avatar_url, '')$e$),
      ('ad_banners',             $e$coalesce(image_url, '')$e$),
      ('ad_space_orders',        $e$coalesce(image_url, '')$e$),
      ('ad_space_edit_requests', $e$coalesce(image_url, '')$e$),
      ('sponsored_ads',          $e$coalesce(media_url, '') || ' ' || coalesce(thumb_url, '')$e$),
      ('menu_items',             $e$coalesce(image_url, '')$e$),
      ('service_categories',     $e$coalesce(image_url, '')$e$),
      ('lives',                  $e$coalesce(poster_url, '')$e$),
      ('chat_messages',          $e$coalesce(array_to_string(images, ' '), '')$e$),
      ('companies',              $e$coalesce(logo_url, '')$e$),
      ('company_images',         $e$coalesce(url, '')$e$)
    ) as t(tbl, expr)
  loop
    if to_regclass('public.' || spec.tbl) is null then continue; end if;
    execute format('select exists (select 1 from public.%I where strpos(%s, $1) > 0)', spec.tbl, spec.expr) into found using needle;
    if found then return true; end if;
  end loop;
  return false;
end;
$$;

-- ───────── تنظيف الصور عند حذف/تغيير أى سجل يحمل صورًا (المالك من سجل الملفات، لا من السجل المحذوف) ─────────
create or replace function public.trg_bunny_images_enqueue()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_old text := to_jsonb(OLD)::text;
  v_new text := case when TG_OP = 'DELETE' then '' else to_jsonb(NEW)::text end;
  r record;
begin
  begin
    for r in
      select i.image_id, i.owner_id
        from public.bunny_images i
       where strpos(v_old, i.image_id::text) > 0
         and strpos(v_new, i.image_id::text) = 0
    loop
      perform public.bunny_enqueue_video('img:' || r.image_id::text, r.owner_id, TG_TABLE_NAME, to_jsonb(OLD) ->> 'id',
                                         case when TG_OP = 'DELETE' then 'deleted' else 'replaced' end);
    end loop;
  exception when others then
    raise warning 'bunny image cleanup enqueue failed for %: %', TG_TABLE_NAME, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.trg_bunny_images_enqueue() from public, anon, authenticated;

do $$
declare
  spec record;
begin
  -- أعمدة الوسائط لكل جدول (UPDATE يُطلق الـ trigger فقط عند تغيّر هذه الأعمدة؛ والحذف دائمًا).
  for spec in
    select * from (values
      ('properties',             'media, cover_image',   'OLD.media IS DISTINCT FROM NEW.media OR OLD.cover_image IS DISTINCT FROM NEW.cover_image'),
      ('profiles',               'avatar_url',           'OLD.avatar_url IS DISTINCT FROM NEW.avatar_url'),
      ('ad_banners',             'image_url',            'OLD.image_url IS DISTINCT FROM NEW.image_url'),
      ('ad_space_orders',        'image_url',            'OLD.image_url IS DISTINCT FROM NEW.image_url'),
      ('ad_space_edit_requests', 'image_url',            'OLD.image_url IS DISTINCT FROM NEW.image_url'),
      ('sponsored_ads',          'media_url, thumb_url', 'OLD.media_url IS DISTINCT FROM NEW.media_url OR OLD.thumb_url IS DISTINCT FROM NEW.thumb_url'),
      ('menu_items',             'image_url',            'OLD.image_url IS DISTINCT FROM NEW.image_url'),
      ('service_categories',     'image_url',            'OLD.image_url IS DISTINCT FROM NEW.image_url'),
      ('lives',                  'poster_url',           'OLD.poster_url IS DISTINCT FROM NEW.poster_url'),
      ('chat_messages',          null,                   null),
      ('companies',              'logo_url',             'OLD.logo_url IS DISTINCT FROM NEW.logo_url'),
      ('company_images',         'url',                  'OLD.url IS DISTINCT FROM NEW.url')
    ) as t(tbl, cols, cond)
  loop
    if to_regclass('public.' || spec.tbl) is null then continue; end if;
    execute format('drop trigger if exists bunny_images_cleanup_on_delete on public.%I', spec.tbl);
    execute format('create trigger bunny_images_cleanup_on_delete after delete on public.%I for each row execute function public.trg_bunny_images_enqueue()', spec.tbl);
    execute format('drop trigger if exists bunny_images_cleanup_on_update on public.%I', spec.tbl);
    if spec.cols is not null then
      execute format('create trigger bunny_images_cleanup_on_update after update of %s on public.%I for each row when (%s) execute function public.trg_bunny_images_enqueue()',
                     spec.cols, spec.tbl, spec.cond);
    end if;
  end loop;
end $$;

insert into public.policy_versions (version) values ('57') on conflict do nothing;

notify pgrst, 'reload schema';
