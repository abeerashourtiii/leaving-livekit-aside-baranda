-- supabase/migrations/20261129000000_admin_analytics_phase2.sql
-- ↔ لوحة القيادة — المرحلة الثانية: تتبّع خفيف جديد (يتطلب تطبيق 20261128000000_admin_analytics_phase1.sql أولًا).
--   كل جدول مفتاحه الأساسى يمنع التكرار (صف واحد لكل مستخدم/هدف/يوم) فيبقى الحجم صغيرًا، ومفعَّل عليه RLS بلا أى سياسة: لا قراءة ولا كتابة
--   مباشرة من التطبيق إطلاقًا؛ الكتابة فقط عبر دوال log_* أدناه (security definer، للمستخدم المسجَّل/الزائر الحالى فقط، ولا تسجّل لصاحب
--   الإعلان/الشركة على نفسه)، والقراءة فقط للأدمن عبر admin_analytics_tracking. الجداول تُحذف تلقائيًا مع حذف حساب المستخدم أو الإعلان/الشركة (cascade).
--   لا نصوص حرة: البحث يسجّل المرشحات المختارة فقط (المحافظة/المنطقة/النوع/الغرض)، لا نص كتبه المستخدم ولا هويته للأدمن.
--   اليوم بتوقيت القاهرة. الملف idempotent.

-- ---------------------------------------------------------------------
-- ١) الجداول
-- ---------------------------------------------------------------------
create table if not exists public.daily_active_users (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  platform text not null default '',
  primary key (user_id, day)
);
create index if not exists an_idx_dau_day on public.daily_active_users (day);

create table if not exists public.reel_watch_stats (
  property_id uuid not null references public.properties (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  watch_seconds integer not null default 0 check (watch_seconds between 0 and 7200),
  duration_seconds integer not null default 0 check (duration_seconds between 0 and 7200),
  completed boolean not null default false,
  primary key (property_id, viewer_id, day)
);
create index if not exists an_idx_reel_watch_day on public.reel_watch_stats (day);

create table if not exists public.contact_click_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  target_type text not null check (target_type in ('property', 'company')),
  target_id uuid not null,
  action text not null check (action in ('call', 'whatsapp')),
  day date not null,
  primary key (user_id, target_type, target_id, action, day)
);
create index if not exists an_idx_contact_click_day on public.contact_click_log (day);

create table if not exists public.company_view_log (
  company_id uuid not null references public.companies (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  primary key (company_id, viewer_id, day)
);
create index if not exists an_idx_company_view_day on public.company_view_log (day);

create table if not exists public.share_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  property_id uuid not null references public.properties (id) on delete cascade,
  platform text not null default 'other' check (char_length(platform) <= 20),
  day date not null,
  primary key (user_id, property_id, platform, day)
);
create index if not exists an_idx_share_log_day on public.share_log (day);

create table if not exists public.search_event_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  province text not null default '' check (char_length(province) <= 60),
  region text not null default '' check (char_length(region) <= 60),
  type text not null default '' check (char_length(type) <= 60),
  purpose text not null default '' check (purpose in ('', 'sale', 'rent')),
  primary key (user_id, day, province, region, type, purpose)
);
create index if not exists an_idx_search_event_day on public.search_event_log (day);

alter table public.daily_active_users enable row level security;
alter table public.reel_watch_stats enable row level security;
alter table public.contact_click_log enable row level security;
alter table public.company_view_log enable row level security;
alter table public.share_log enable row level security;
alter table public.search_event_log enable row level security;

-- ---------------------------------------------------------------------
-- ٢) دوال التسجيل (من التطبيق): صامتة وآمنة؛ أى خطأ لا يعيق المستخدم
-- ---------------------------------------------------------------------
create or replace function public.touch_daily_active(p_platform text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return; end if;
  insert into public.daily_active_users (user_id, day, platform)
  values (v_uid, (now() at time zone 'Africa/Cairo')::date, left(lower(coalesce(btrim(p_platform), '')), 12))
  on conflict do nothing;
end;
$$;

create or replace function public.log_reel_watch(p_property_id uuid, p_seconds integer, p_duration integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sec integer := least(greatest(coalesce(p_seconds, 0), 0), 7200);
  v_dur integer := least(greatest(coalesce(p_duration, 0), 0), 7200);
begin
  if v_uid is null or p_property_id is null or v_sec < 1 then return; end if;
  if exists (select 1 from public.properties where id = p_property_id and seller_id = v_uid) then return; end if;
  insert into public.reel_watch_stats (property_id, viewer_id, day, watch_seconds, duration_seconds, completed)
  values (p_property_id, v_uid, (now() at time zone 'Africa/Cairo')::date, v_sec, v_dur, v_dur > 0 and v_sec >= v_dur * 0.9)
  on conflict (property_id, viewer_id, day) do update
    set watch_seconds = greatest(public.reel_watch_stats.watch_seconds, excluded.watch_seconds),
        duration_seconds = greatest(public.reel_watch_stats.duration_seconds, excluded.duration_seconds),
        completed = public.reel_watch_stats.completed or excluded.completed;
exception when foreign_key_violation then
  return;
end;
$$;

create or replace function public.log_contact_click(p_target_type text, p_target_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or p_target_id is null then return; end if;
  if p_target_type not in ('property', 'company') or p_action not in ('call', 'whatsapp') then return; end if;
  if p_target_type = 'property' and exists (select 1 from public.properties where id = p_target_id and seller_id = v_uid) then return; end if;
  if p_target_type = 'company' and exists (select 1 from public.companies where id = p_target_id and owner_id = v_uid) then return; end if;
  insert into public.contact_click_log (user_id, target_type, target_id, action, day)
  values (v_uid, p_target_type, p_target_id, p_action, (now() at time zone 'Africa/Cairo')::date)
  on conflict do nothing;
end;
$$;

create or replace function public.log_company_view(p_company_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or p_company_id is null then return; end if;
  if exists (select 1 from public.companies where id = p_company_id and owner_id = v_uid) then return; end if;
  insert into public.company_view_log (company_id, viewer_id, day)
  values (p_company_id, v_uid, (now() at time zone 'Africa/Cairo')::date)
  on conflict do nothing;
exception when foreign_key_violation then
  return;
end;
$$;

create or replace function public.log_share(p_property_id uuid, p_platform text default 'native')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_platform text := lower(coalesce(btrim(p_platform), 'native'));
begin
  if v_uid is null or p_property_id is null then return; end if;
  if v_platform not in ('native', 'whatsapp', 'facebook', 'instagram', 'telegram', 'copy', 'other') then v_platform := 'other'; end if;
  insert into public.share_log (user_id, property_id, platform, day)
  values (v_uid, p_property_id, v_platform, (now() at time zone 'Africa/Cairo')::date)
  on conflict do nothing;
exception when foreign_key_violation then
  return;
end;
$$;

create or replace function public.log_search_event(p_province text, p_region text, p_type text, p_purpose text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'Africa/Cairo')::date;
  v_province text := left(btrim(coalesce(p_province, '')), 60);
  v_region text := left(btrim(coalesce(p_region, '')), 60);
  v_type text := left(btrim(coalesce(p_type, '')), 60);
  v_purpose text := case when p_purpose in ('sale', 'rent') then p_purpose else '' end;
begin
  if v_uid is null then return; end if;
  if v_province = '' and v_region = '' then return; end if; -- نسجّل فقط البحث المحدَّد بمكان
  if (select count(*) from public.search_event_log where user_id = v_uid and day = v_day) >= 200 then return; end if;
  insert into public.search_event_log (user_id, day, province, region, type, purpose)
  values (v_uid, v_day, v_province, v_region, case when v_type = 'all' then '' else v_type end, v_purpose)
  on conflict do nothing;
end;
$$;

revoke all on function public.touch_daily_active(text) from public, anon;
revoke all on function public.log_reel_watch(uuid, integer, integer) from public, anon;
revoke all on function public.log_contact_click(text, uuid, text) from public, anon;
revoke all on function public.log_company_view(uuid) from public, anon;
revoke all on function public.log_share(uuid, text) from public, anon;
revoke all on function public.log_search_event(text, text, text, text) from public, anon;
grant execute on function public.touch_daily_active(text) to authenticated;
grant execute on function public.log_reel_watch(uuid, integer, integer) to authenticated;
grant execute on function public.log_contact_click(text, uuid, text) to authenticated;
grant execute on function public.log_company_view(uuid) to authenticated;
grant execute on function public.log_share(uuid, text) to authenticated;
grant execute on function public.log_search_event(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- ٣) المستخدمون النشطون: إضافة «فتح التطبيق» (daily_active_users) إلى الأفعال المسجَّلة — فيصير DAU/MAU أدق تلقائيًا.
-- ---------------------------------------------------------------------
create or replace function public._an_acts(p_from date, p_to date)
returns table (user_id uuid, day date)
language plpgsql
stable
set search_path = public
as $$
declare
  t_a timestamptz := p_from::timestamp at time zone 'Africa/Cairo';
  t_b timestamptz := (p_to + 1)::timestamp at time zone 'Africa/Cairo';
begin
  return query
    select z.user_id, z.day from (
    select d.user_id as user_id, d.day from public.daily_active_users d where d.day between p_from and p_to
    union select viewer_id, v.day from public.property_view_log v where v.day between p_from and p_to
    union select w.user_id, w.day from public.wa_click_log w where w.day between p_from and p_to
    union select l.user_id, (l.created_at at time zone 'Africa/Cairo')::date from public.likes l where l.created_at >= t_a and l.created_at < t_b
    union select f.user_id, (f.created_at at time zone 'Africa/Cairo')::date from public.favorites f where f.created_at >= t_a and f.created_at < t_b
    union select c.user_id, (c.created_at at time zone 'Africa/Cairo')::date from public.reel_comments c where c.created_at >= t_a and c.created_at < t_b
    union select m.sender_id, (m.created_at at time zone 'Africa/Cairo')::date from public.chat_messages m where m.created_at >= t_a and m.created_at < t_b
    union select o.offerer_id, (o.created_at at time zone 'Africa/Cairo')::date from public.property_offers o where o.created_at >= t_a and o.created_at < t_b
    union select q.requester_id, (q.created_at at time zone 'Africa/Cairo')::date from public.requests q where q.created_at >= t_a and q.created_at < t_b
    union select s.user_id, (s.created_at at time zone 'Africa/Cairo')::date from public.province_search_attempts s where s.created_at >= t_a and s.created_at < t_b
    ) z where z.user_id is not null;
end;
$$;
revoke all on function public._an_acts(date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- ٤) admin_analytics_tracking: مؤشرات التتبع الجديد (مدة المشاهدة، المشاركات، الاتصال، زيارات/نقرات الشركات، البحث، الاحتفاظ)
-- ---------------------------------------------------------------------
create or replace function public.admin_analytics_tracking(p_range text default '7d')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  r record;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_dau_since date; v_watch_since date; v_share_since date; v_click_since date; v_cview_since date; v_search_since date;
  v_watch jsonb; v_watch_prev numeric := null; v_top_watch jsonb;
  v_share_total bigint; v_share_prev bigint := null; v_share_platform jsonb; v_share_top jsonb;
  v_calls bigint; v_calls_prev bigint := null; v_calls_top jsonb;
  v_comp jsonb;
  v_sp jsonb; v_sr jsonb; v_st jsonb; v_spur jsonb;
  v_ret jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public._an_bounds(p_range);

  select min(day) into v_dau_since from public.daily_active_users;
  select min(day) into v_watch_since from public.reel_watch_stats;
  select min(day) into v_share_since from public.share_log;
  select min(day) into v_click_since from public.contact_click_log;
  select min(day) into v_cview_since from public.company_view_log;
  select min(day) into v_search_since from public.search_event_log;

  -- مدة المشاهدة: متوسط الثوانى لكل (مشاهد، ريل، يوم) ونسبة الإكمال (≥ 90% من المدة) + أعلى 5 ريلز بمتوسط مشاهدة (3 مشاهدين فأكثر).
  select jsonb_build_object('avg_seconds', round(avg(watch_seconds)::numeric, 1), 'sessions', count(*),
                            'completion_pct', round(100.0 * count(*) filter (where completed) / nullif(count(*), 0), 1))
    into v_watch from public.reel_watch_stats where day between r.d_from and r.d_to;
  if r.has_prev then
    select round(avg(watch_seconds)::numeric, 1) into v_watch_prev from public.reel_watch_stats where day between r.p_from and r.p_to;
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.avg_seconds desc), '[]'::jsonb) into v_top_watch
    from (
      select p.id, coalesce(nullif(p.short_title, ''), p.title) as title, p.province,
             round(avg(w.watch_seconds)::numeric, 1) as avg_seconds, count(*) as sessions,
             round(100.0 * count(*) filter (where w.completed) / count(*), 1) as completion_pct
        from public.reel_watch_stats w join public.properties p on p.id = w.property_id
       where w.day between r.d_from and r.d_to
       group by p.id, p.short_title, p.title, p.province
      having count(*) >= 3
       order by avg(w.watch_seconds) desc
       limit 5
    ) x;

  -- المشاركات.
  select count(*) into v_share_total from public.share_log where day between r.d_from and r.d_to;
  if r.has_prev then select count(*) into v_share_prev from public.share_log where day between r.p_from and r.p_to; end if;
  select coalesce(jsonb_object_agg(platform, c), '{}'::jsonb) into v_share_platform
    from (select platform, count(*) c from public.share_log where day between r.d_from and r.d_to group by 1) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.shares desc), '[]'::jsonb) into v_share_top
    from (
      select p.id, coalesce(nullif(p.short_title, ''), p.title) as title, p.province, count(*) as shares
        from public.share_log s join public.properties p on p.id = s.property_id
       where s.day between r.d_from and r.d_to
       group by p.id, p.short_title, p.title, p.province
       order by count(*) desc limit 5
    ) x;

  -- الاتصال المباشر بإعلانات العقارات.
  select count(*) into v_calls from public.contact_click_log where target_type = 'property' and action = 'call' and day between r.d_from and r.d_to;
  if r.has_prev then
    select count(*) into v_calls_prev from public.contact_click_log where target_type = 'property' and action = 'call' and day between r.p_from and r.p_to;
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.calls desc), '[]'::jsonb) into v_calls_top
    from (
      select p.id, coalesce(nullif(p.short_title, ''), p.title) as title, p.province, count(*) as calls
        from public.contact_click_log c join public.properties p on p.id = c.target_id
       where c.target_type = 'property' and c.action = 'call' and c.day between r.d_from and r.d_to
       group by p.id, p.short_title, p.title, p.province
       order by count(*) desc limit 5
    ) x;

  -- زيارات الشركات ونقرات هواتفها (اتصال + واتساب) لكل نشاط.
  select coalesce(jsonb_object_agg(category, jsonb_build_object('visits', visits, 'phone_clicks', clicks, 'calls', calls, 'whatsapp', wa)), '{}'::jsonb)
    into v_comp
    from (
      select co.category,
             (select count(*) from public.company_view_log v join public.companies c1 on c1.id = v.company_id
               where c1.category = co.category and v.day between r.d_from and r.d_to) as visits,
             (select count(*) from public.contact_click_log k join public.companies c2 on c2.id = k.target_id
               where k.target_type = 'company' and c2.category = co.category and k.day between r.d_from and r.d_to) as clicks,
             (select count(*) from public.contact_click_log k join public.companies c3 on c3.id = k.target_id
               where k.target_type = 'company' and k.action = 'call' and c3.category = co.category and k.day between r.d_from and r.d_to) as calls,
             (select count(*) from public.contact_click_log k join public.companies c4 on c4.id = k.target_id
               where k.target_type = 'company' and k.action = 'whatsapp' and c4.category = co.category and k.day between r.d_from and r.d_to) as wa
        from (select distinct category from public.companies) co
    ) y;

  -- البحث المحدَّد بمكان: أكثر المحافظات/المناطق/الأنواع/الأغراض بحثًا مع العرض الفعلى.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.searches desc), '[]'::jsonb) into v_sp
    from (
      select s.province, count(*) as searches, count(distinct s.user_id) as users,
             (select count(*) from public.properties p where p.province = s.province and coalesce(p.is_active, true)
                 and p.moderation_status = 'approved' and p.closed_at is null) as supply
        from public.search_event_log s
       where s.province <> '' and s.day between r.d_from and r.d_to
       group by s.province order by count(*) desc limit 10
    ) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.searches desc), '[]'::jsonb) into v_sr
    from (
      select s.province, s.region, count(*) as searches, count(distinct s.user_id) as users,
             (select count(*) from public.properties p where lower(btrim(p.location)) = lower(btrim(s.region))
                 and (s.province = '' or p.province = s.province) and coalesce(p.is_active, true)
                 and p.moderation_status = 'approved' and p.closed_at is null) as supply
        from public.search_event_log s
       where s.region <> '' and s.day between r.d_from and r.d_to
       group by s.province, s.region order by count(*) desc limit 10
    ) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.searches desc), '[]'::jsonb) into v_st
    from (select type, count(*) as searches from public.search_event_log where type <> '' and day between r.d_from and r.d_to group by type order by count(*) desc limit 8) x;
  select coalesce(jsonb_object_agg(purpose, c), '{}'::jsonb) into v_spur
    from (select purpose, count(*) c from public.search_event_log where purpose <> '' and day between r.d_from and r.d_to group by purpose) x;

  -- الاحتفاظ (Retention): مستخدمون مسجَّلون جدد فى الفترة (بعد بدء التتبع)؛ نشطون فى اليوم التالى / خلال 7 أيام / خلال 30 يومًا من التسجيل.
  with cohort as (
         select u.id, (u.created_at at time zone 'Africa/Cairo')::date as cd
           from auth.users u
          where not coalesce(u.is_anonymous, false)
            and u.created_at >= r.t_from and u.created_at < r.t_to
            and v_dau_since is not null and (u.created_at at time zone 'Africa/Cairo')::date >= v_dau_since
       ),
       f as (
         select c.id, c.cd,
                exists (select 1 from public.daily_active_users d where d.user_id = c.id and d.day = c.cd + 1) as d1,
                exists (select 1 from public.daily_active_users d where d.user_id = c.id and d.day between c.cd + 1 and c.cd + 7) as d7,
                exists (select 1 from public.daily_active_users d where d.user_id = c.id and d.day between c.cd + 1 and c.cd + 30) as d30
           from cohort c
       )
  select jsonb_build_object(
           'cohort', (select count(*) from f),
           'd1_pct', (select round(100.0 * count(*) filter (where d1) / nullif(count(*) filter (where cd + 1 <= v_today), 0), 1) from f),
           'd7_pct', (select round(100.0 * count(*) filter (where d7) / nullif(count(*) filter (where cd + 7 <= v_today), 0), 1) from f),
           'd30_pct', (select round(100.0 * count(*) filter (where d30) / nullif(count(*) filter (where cd + 30 <= v_today), 0), 1) from f))
    into v_ret;

  return jsonb_build_object(
    'range', p_range, 'has_prev', r.has_prev,
    'since', jsonb_build_object('dau', v_dau_since, 'watch', v_watch_since, 'shares', v_share_since, 'clicks', v_click_since, 'company_views', v_cview_since, 'search', v_search_since),
    'watch', v_watch, 'watch_avg_prev', v_watch_prev, 'top_watch', v_top_watch,
    'shares', jsonb_build_object('total', v_share_total, 'prev', v_share_prev, 'by_platform', v_share_platform, 'top', v_share_top),
    'calls', jsonb_build_object('total', v_calls, 'prev', v_calls_prev, 'top', v_calls_top),
    'companies', v_comp,
    'searches', jsonb_build_object('provinces', v_sp, 'regions', v_sr, 'types', v_st, 'purposes', v_spur),
    'retention', v_ret
  );
end;
$$;

revoke all on function public.admin_analytics_tracking(text) from public, anon;
grant execute on function public.admin_analytics_tracking(text) to authenticated;

notify pgrst, 'reload schema';
