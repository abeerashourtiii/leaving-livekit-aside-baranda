-- supabase/migrations/20261207000000_bunny_stream.sql
--
-- Bunny Stream لفيديوهات الريلز الجديدة (Cloudinary يبقى للصور والفيديوهات القديمة بلا أى تغيير).
--
--  1) properties: أعمدة bunny_video_id / bunny_hls_url (بث HLS التكيفى للموبايل) / bunny_mp4_url (MP4 fallback للويب) / bunny_thumbnail_url.
--     الإعلانات القديمة (Cloudinary) تبقى بهذه الأعمدة null ويُعرض فيديوها من media[] كما كان.
--  2) bunny_videos: سجل ملكية الفيديوهات التى أنشأتها الدالة bunny-create-video (service_role فقط يكتب). يمنع ربط إعلان بفيديو مستخدم آخر،
--     ويحدّد أصحاب الفيديوهات لفحص اليتامى.
--  3) bunny_cleanup_queue + triggers: عند حذف إعلان/ريل (بأى طريقة: التطبيق، الأدمن، حذف الحساب cascade) أو استبدال فيديوه يُدخل الفيديو القديم الطابور
--     (مهلة ساعة)، وتحذفه الدالة bunny-cleanup نهائيًا من Bunny بعد التأكد أنه لم يعد مستخدمًا فى أى إعلان/مسودة. فشل Bunny لا يفشل الحذف أبدًا.
-- الأمان: الجداول والدوال مقصورة على service_role؛ الـ triggers SECURITY DEFINER.

alter table public.properties add column if not exists bunny_video_id text;
alter table public.properties add column if not exists bunny_hls_url text;
alter table public.properties add column if not exists bunny_mp4_url text;
alter table public.properties add column if not exists bunny_thumbnail_url text;
create index if not exists properties_bunny_video_idx on public.properties (bunny_video_id) where bunny_video_id is not null;

-- ───────── سجل ملكية فيديوهات Bunny ─────────
create table if not exists public.bunny_videos (
  video_id text primary key check (char_length(video_id) between 8 and 64),
  library_id text not null,
  owner_id uuid not null, -- بلا FK عمدًا: يبقى السجل بعد حذف الحساب حتى يُحذف الفيديو من Bunny
  title text,
  created_at timestamptz not null default now()
);
create index if not exists bunny_videos_owner_idx on public.bunny_videos (owner_id, created_at desc);
alter table public.bunny_videos enable row level security;
revoke all on public.bunny_videos from anon, authenticated;
grant select, insert, update, delete on public.bunny_videos to service_role;

-- ───────── طابور الحذف ─────────
create table if not exists public.bunny_cleanup_queue (
  id bigserial primary key,
  video_id text not null check (char_length(video_id) between 8 and 64),
  owner_id uuid,
  source_table text,
  source_id text,
  reason text not null default 'deleted' check (reason in ('deleted', 'replaced', 'orphan_scan')),
  created_at timestamptz not null default now(),
  due_at timestamptz not null default (now() + interval '1 hour'),
  next_attempt_at timestamptz not null default now(),
  attempts integer not null default 0,
  last_error text,
  done_at timestamptz,
  result text -- deleted | not_found | in_use_skipped
);
create unique index if not exists bunny_cleanup_queue_pending_uidx on public.bunny_cleanup_queue (video_id) where done_at is null;
create index if not exists bunny_cleanup_queue_due_idx on public.bunny_cleanup_queue (due_at) where done_at is null;
alter table public.bunny_cleanup_queue enable row level security;
revoke all on public.bunny_cleanup_queue from anon, authenticated;
revoke all on sequence public.bunny_cleanup_queue_id_seq from anon, authenticated;
grant select, insert, update, delete on public.bunny_cleanup_queue to service_role;
grant usage, select on sequence public.bunny_cleanup_queue_id_seq to service_role;

-- ───────── هل الفيديو ما زال مستخدمًا؟ (إعلان أو مسودة) — مطابقة نصية آمنة (الخطأ فى اتجاه «مستخدم» = لا يُحذف) ─────────
create or replace function public.bunny_video_in_use(p_video_id text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(p_video_id, '') = ''
      or exists (select 1 from public.properties where bunny_video_id = p_video_id or strpos(coalesce(media::text, ''), p_video_id) > 0)
      or exists (select 1 from public.drafts where strpos(coalesce(data::text, ''), p_video_id) > 0);
$$;

-- ───────── إدخال فيديو إلى الطابور ─────────
create or replace function public.bunny_enqueue_video(p_video_id text, p_owner uuid, p_table text, p_source text, p_reason text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(p_video_id, '') = '' then return; end if;
  insert into public.bunny_cleanup_queue (video_id, owner_id, source_table, source_id, reason)
  values (p_video_id, p_owner, p_table, p_source, p_reason)
  on conflict (video_id) where done_at is null do nothing;
end;
$$;

-- ───────── trigger: حذف إعلان / استبدال فيديو ─────────
create or replace function public.trg_bunny_enqueue()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  begin
    if TG_OP = 'DELETE' then
      perform public.bunny_enqueue_video(OLD.bunny_video_id, OLD.seller_id, TG_TABLE_NAME, OLD.id::text, 'deleted');
    elsif OLD.bunny_video_id is not null and OLD.bunny_video_id is distinct from NEW.bunny_video_id then
      perform public.bunny_enqueue_video(OLD.bunny_video_id, OLD.seller_id, TG_TABLE_NAME, OLD.id::text, 'replaced');
    end if;
  exception when others then
    -- حذف/تعديل الإعلان لا يفشل أبدًا بسبب الطابور (فحص اليتامى يلتقط ما فات).
    raise warning 'bunny cleanup enqueue failed for %: %', TG_TABLE_NAME, sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists bunny_cleanup_on_delete on public.properties;
create trigger bunny_cleanup_on_delete after delete on public.properties
  for each row execute function public.trg_bunny_enqueue();
drop trigger if exists bunny_cleanup_on_update on public.properties;
create trigger bunny_cleanup_on_update after update of bunny_video_id on public.properties
  for each row when (OLD.bunny_video_id is not null and OLD.bunny_video_id is distinct from NEW.bunny_video_id)
  execute function public.trg_bunny_enqueue();

-- ───────── trigger: لا يُربط إعلان إلا بفيديو أنشأه صاحبه (bunny-create-video) ─────────
create or replace function public.trg_bunny_validate_owner()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if NEW.bunny_video_id is null then
    return NEW;
  end if;
  if TG_OP = 'UPDATE' and NEW.bunny_video_id is not distinct from OLD.bunny_video_id then
    return NEW;
  end if;
  if not exists (select 1 from public.bunny_videos v where v.video_id = NEW.bunny_video_id and v.owner_id = NEW.seller_id) then
    raise exception 'invalid bunny_video_id' using errcode = '42501';
  end if;
  return NEW;
end;
$$;

drop trigger if exists bunny_validate_owner on public.properties;
create trigger bunny_validate_owner before insert or update of bunny_video_id on public.properties
  for each row execute function public.trg_bunny_validate_owner();

-- ───────── حجز دفعة من الطابور (lease) ─────────
create or replace function public.claim_bunny_cleanup(p_limit integer default 25)
returns setof public.bunny_cleanup_queue
language plpgsql security definer set search_path = public
as $$
begin
  return query
  with c as (
    select id from public.bunny_cleanup_queue
     where done_at is null and due_at <= now() and next_attempt_at <= now() and attempts < 8
     order by due_at
     limit greatest(1, least(coalesce(p_limit, 25), 100))
     for update skip locked
  )
  update public.bunny_cleanup_queue q
     set attempts = q.attempts + 1, next_attempt_at = now() + interval '10 minutes'
    from c where q.id = c.id
  returning q.*;
end;
$$;

-- لصاحب الإعلان بعد حذفه إعلانه مباشرة: صفوفه فقط (بدون انتظار مهلة الساعة).
create or replace function public.claim_bunny_cleanup_for(p_owner uuid, p_limit integer default 10)
returns setof public.bunny_cleanup_queue
language plpgsql security definer set search_path = public
as $$
begin
  return query
  with c as (
    select id from public.bunny_cleanup_queue
     where done_at is null and owner_id = p_owner and next_attempt_at <= now() and attempts < 8
     order by created_at
     limit greatest(1, least(coalesce(p_limit, 10), 50))
     for update skip locked
  )
  update public.bunny_cleanup_queue q
     set attempts = q.attempts + 1, next_attempt_at = now() + interval '10 minutes'
    from c where q.id = c.id
  returning q.*;
end;
$$;

-- ───────── فيديوهات يتيمة: أنشأها المستخدم ولم تُربط بإعلان/مسودة بعد مهلة (≥ 48 ساعة) ─────────
create or replace function public.bunny_orphan_candidates(p_older_than interval default interval '48 hours', p_limit integer default 200)
returns table (video_id text, owner_id uuid, title text, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select v.video_id, v.owner_id, v.title, v.created_at
    from public.bunny_videos v
   where v.created_at < now() - greatest(p_older_than, interval '48 hours')
     and not public.bunny_video_in_use(v.video_id)
     and not exists (select 1 from public.bunny_cleanup_queue q where q.video_id = v.video_id and q.done_at is null)
   order by v.created_at
   limit greatest(1, least(coalesce(p_limit, 200), 1000));
$$;

revoke all on function public.bunny_video_in_use(text) from public, anon, authenticated;
revoke all on function public.bunny_enqueue_video(text, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.trg_bunny_enqueue() from public, anon, authenticated;
revoke all on function public.trg_bunny_validate_owner() from public, anon, authenticated;
revoke all on function public.claim_bunny_cleanup(integer) from public, anon, authenticated;
revoke all on function public.claim_bunny_cleanup_for(uuid, integer) from public, anon, authenticated;
revoke all on function public.bunny_orphan_candidates(interval, integer) from public, anon, authenticated;
grant execute on function public.bunny_video_in_use(text) to service_role;
grant execute on function public.bunny_enqueue_video(text, uuid, text, text, text) to service_role;
grant execute on function public.claim_bunny_cleanup(integer) to service_role;
grant execute on function public.claim_bunny_cleanup_for(uuid, integer) to service_role;
grant execute on function public.bunny_orphan_candidates(interval, integer) to service_role;
