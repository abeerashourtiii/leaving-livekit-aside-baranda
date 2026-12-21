-- supabase/migrations/20261218000000_bunny_images_policy_56.sql
-- ↔ صور «ريلز الصور» (إعلانات بلا فيديو) تُرفع وتُعرض عبر Bunny (Edge Storage + CDN) بدل Cloudinary — قابل لإعادة التشغيل.
--   ⚠ Bunny Stream مكتبة فيديو ولا تستضيف صورًا؛ الاستضافة الفعلية للصور على Bunny = Edge Storage Zone + Pull Zone (docs/bunny-images.md).
--   ١) bunny_images: سجل ملكية الصور التى رفعتها الدالة bunny-image-upload (service_role فقط).
--   ٢) الحذف: نفس طابور Bunny (bunny_cleanup_queue) بمفتاح 'img:<uuid>' — triggers على properties تُدخل الصور التى تُزال من media/cover_image أو
--      بحذف الإعلان (يشمل حذف الحساب cascade)، والدالة bunny-cleanup تحذفها من Storage بعد التأكد أنها لم تعد مستخدمة فى أى إعلان/مسودة.
--   ٣) يتامى: صور رُفعت ولم تُربط بإعلان/مسودة ≥ 48 ساعة (bunny_image_orphan_candidates).
--   ٤) إصدار السياسات 56 (موافقة ضمنية).

create table if not exists public.bunny_images (
  image_id uuid primary key,
  owner_id uuid not null, -- بلا FK عمدًا: يبقى السجل بعد حذف الحساب حتى يُحذف الملف من Bunny
  path text not null check (char_length(path) between 8 and 200),
  bytes integer,
  created_at timestamptz not null default now()
);
create index if not exists bunny_images_owner_idx on public.bunny_images (owner_id, created_at desc);
alter table public.bunny_images enable row level security;
revoke all on public.bunny_images from anon, authenticated;
grant select, insert, update, delete on public.bunny_images to service_role;

-- هل الصورة ما زالت مستخدمة؟ (إعلان: media أو cover_image، أو مسودة) — مطابقة نصية (الخطأ فى اتجاه «مستخدمة» = لا تُحذف).
create or replace function public.bunny_image_in_use(p_image_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select p_image_id is null
      or exists (select 1 from public.properties
                  where strpos(coalesce(media::text, ''), p_image_id::text) > 0 or strpos(coalesce(cover_image, ''), p_image_id::text) > 0)
      or exists (select 1 from public.drafts where strpos(coalesce(data::text, ''), p_image_id::text) > 0);
$$;

-- trigger: حذف إعلان / إزالة صور من media أو cover_image ← الصور (المملوكة لصاحب الإعلان فقط) تدخل الطابور بمهلة ساعة.
create or replace function public.trg_bunny_images_enqueue()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  v_old text := coalesce(OLD.media::text, '') || ' ' || coalesce(OLD.cover_image, '');
  v_new text := case when TG_OP = 'DELETE' then '' else coalesce(NEW.media::text, '') || ' ' || coalesce(NEW.cover_image, '') end;
begin
  begin
    for r in
      select i.image_id from public.bunny_images i
       where i.owner_id = OLD.seller_id
         and strpos(v_old, i.image_id::text) > 0
         and strpos(v_new, i.image_id::text) = 0
    loop
      perform public.bunny_enqueue_video('img:' || r.image_id::text, OLD.seller_id, TG_TABLE_NAME, OLD.id::text,
                                         case when TG_OP = 'DELETE' then 'deleted' else 'replaced' end);
    end loop;
  exception when others then
    -- حذف/تعديل الإعلان لا يفشل أبدًا بسبب الطابور (فحص اليتامى يلتقط ما فات).
    raise warning 'bunny image cleanup enqueue failed: %', sqlerrm;
  end;
  return null;
end;
$$;

drop trigger if exists bunny_images_cleanup_on_delete on public.properties;
create trigger bunny_images_cleanup_on_delete after delete on public.properties
  for each row execute function public.trg_bunny_images_enqueue();
drop trigger if exists bunny_images_cleanup_on_update on public.properties;
create trigger bunny_images_cleanup_on_update after update of media, cover_image on public.properties
  for each row when (OLD.media is distinct from NEW.media or OLD.cover_image is distinct from NEW.cover_image)
  execute function public.trg_bunny_images_enqueue();

-- صور يتيمة: رُفعت ولم تُربط بإعلان/مسودة بعد مهلة (≥ 48 ساعة).
create or replace function public.bunny_image_orphan_candidates(p_older_than interval default interval '48 hours', p_limit integer default 200)
returns table (image_id uuid, owner_id uuid, path text, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select i.image_id, i.owner_id, i.path, i.created_at
    from public.bunny_images i
   where i.created_at < now() - greatest(p_older_than, interval '48 hours')
     and not public.bunny_image_in_use(i.image_id)
     and not exists (select 1 from public.bunny_cleanup_queue q where q.video_id = 'img:' || i.image_id::text and q.done_at is null)
   order by i.created_at
   limit greatest(1, least(coalesce(p_limit, 200), 1000));
$$;

revoke all on function public.bunny_image_in_use(uuid) from public, anon, authenticated;
revoke all on function public.trg_bunny_images_enqueue() from public, anon, authenticated;
revoke all on function public.bunny_image_orphan_candidates(interval, integer) from public, anon, authenticated;
grant execute on function public.bunny_image_in_use(uuid) to service_role;
grant execute on function public.bunny_image_orphan_candidates(interval, integer) to service_role;

-- إصدار السياسات 56 (موافقة ضمنية دون إيقاف المستخدمين).
insert into public.policy_versions (version) values ('56') on conflict do nothing;

notify pgrst, 'reload schema';
