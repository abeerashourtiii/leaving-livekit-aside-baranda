-- v75 (إصدار السياسات 67): تعليق «الإعلان الممول» بمفتاح من لوحة الأدمن (sponsored_ads_enabled، افتراضيًا false). قابل لإعادة التشغيل.
-- لا تُحذف أى بيانات: الإعلانات المفعّلة تستمر حتى نهاية مدتها، وطلبات المستخدمين السابقة تبقى متاحة لهم.
insert into public.feature_flags (key, name, description, enabled) values
  ('sponsored_ads_enabled', 'الإعلان الممول', 'إظهار «إعلان ممول» وقبول طلبات جديدة', false)
on conflict (key) do nothing;

-- الزائر بلا جلسة يقرأ هذا المفتاح وحده (ليظهر الكارت له عند إعادة التفعيل).
drop policy if exists "anon can read sponsored ads flag" on public.feature_flags;
create policy "anon can read sponsored ads flag" on public.feature_flags for select to anon using (key = 'sponsored_ads_enabled');

-- المنع على الخادم: لا طلب جديد والمفتاح متوقف (يشمل النسخ القديمة من التطبيق).
create or replace function public.sponsored_ads_require_enabled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.feature_flags where key = 'sponsored_ads_enabled' and enabled) then
    raise exception 'sponsored_disabled';
  end if;
  return new;
end;
$$;
revoke all on function public.sponsored_ads_require_enabled() from public, anon, authenticated;
drop trigger if exists sponsored_ads_require_enabled on public.sponsored_ads;
create trigger sponsored_ads_require_enabled before insert on public.sponsored_ads
  for each row execute function public.sponsored_ads_require_enabled();

insert into public.policy_versions (version) values ('67') on conflict do nothing;

notify pgrst, 'reload schema';
