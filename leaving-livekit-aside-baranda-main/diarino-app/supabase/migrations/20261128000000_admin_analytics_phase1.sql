-- supabase/migrations/20261128000000_admin_analytics_phase1.sql
-- ↔ لوحة القيادة (التحليلات والإحصائيات) — المرحلة الأولى: دوال تجميع سريعة (RPC) تعتمد فقط على الجداول الموجودة، لا تغيّر أى بيانات.
--   * كل الحسابات بتوقيت القاهرة (Africa/Cairo)، والفترات: today | 7d | 30d | all؛ وكل فترة (عدا all) تُقارَن بالفترة السابقة لها بنفس الطول.
--     (سجلات المشاهدة/الواتساب تخزّن اليوم بتوقيت UTC فى عمود day؛ تُحسب كما هى — فرق ساعتين/ثلاث على حدود اليوم.)
--   * الصلاحيات: كل الدوال للأدمن (is_admin) ما عدا الإيرادات فتتطلب صلاحية deals. لا وصول للزوار/المستخدمين (revoke من public/anon).
--   * كل دالة تعيد jsonb واحدًا ويستدعيها التطبيق قسمًا قسمًا (components/admin/AdminAnalytics.tsx) فلا تتأخر اللوحة بقسم ثقيل.
--   * الفهارس بـ if not exists (آمنة لإعادة التشغيل). الملف idempotent.
-- المرحلة الثانية (20261129000000_*) تضيف جداول تتبّع جديدة (نشاط يومى، مدة المشاهدة، نقرات التواصل، بحث...) وتعدّل _an_acts وبعض الدوال.

-- ---------------------------------------------------------------------
-- ١) فهارس الفترات الزمنية
-- ---------------------------------------------------------------------
create index if not exists an_idx_property_view_log_day on public.property_view_log (day);
create index if not exists an_idx_wa_click_log_day on public.wa_click_log (day);
create index if not exists an_idx_likes_created on public.likes (created_at);
create index if not exists an_idx_favorites_created on public.favorites (created_at);
create index if not exists an_idx_reel_comments_created on public.reel_comments (created_at);
create index if not exists an_idx_chats_created on public.chats (created_at);
create index if not exists an_idx_chat_messages_created on public.chat_messages (created_at);
create index if not exists an_idx_property_offers_created on public.property_offers (created_at);
create index if not exists an_idx_requests_created on public.requests (created_at);
create index if not exists an_idx_province_search_created on public.province_search_attempts (created_at);
create index if not exists an_idx_reports_created on public.reports (created_at);
create index if not exists an_idx_properties_created on public.properties (created_at);
create index if not exists an_idx_properties_province on public.properties (province);
create index if not exists an_idx_ad_promotions_paid on public.ad_promotions (paid_at);
create index if not exists an_idx_reel_plan_orders_paid on public.reel_plan_orders (paid_at);
create index if not exists an_idx_company_plan_orders_paid on public.company_plan_orders (paid_at);
create index if not exists an_idx_ad_space_orders_paid on public.ad_space_orders (paid_at);
create index if not exists an_idx_property_deals_paid on public.property_deals (paid_at);
create index if not exists an_idx_property_deals_reported on public.property_deals (reported_at);
create index if not exists an_idx_media_created on public.media (created_at);
create index if not exists an_idx_companies_created on public.companies (created_at);

-- ---------------------------------------------------------------------
-- ٢) دوال مساعدة داخلية (لا تُمنح للمستخدمين؛ تُستدعى من الدوال أدناه فقط)
-- ---------------------------------------------------------------------
-- حدود الفترة بتوقيت القاهرة: أيام (d_*) وطوابع زمنية (t_*). الفترة السابقة p_* لنفس الطول (بلا سابقة لـ all).
create or replace function public._an_bounds(p_range text)
returns table (d_from date, d_to date, p_from date, p_to date, has_prev boolean,
               t_from timestamptz, t_to timestamptz, t_pfrom timestamptz, t_pto timestamptz)
language plpgsql
stable
set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_first date;
begin
  if p_range = 'today' then
    d_from := v_today; p_from := v_today - 1; p_to := v_today - 1; has_prev := true;
  elsif p_range = '7d' then
    d_from := v_today - 6; p_from := v_today - 13; p_to := v_today - 7; has_prev := true;
  elsif p_range = '30d' then
    d_from := v_today - 29; p_from := v_today - 59; p_to := v_today - 30; has_prev := true;
  else
    select min((created_at at time zone 'Africa/Cairo')::date) into v_first from public.profiles;
    d_from := coalesce(v_first, v_today); p_from := null; p_to := null; has_prev := false;
  end if;
  d_to := v_today;
  t_from := d_from::timestamp at time zone 'Africa/Cairo';
  t_to := (d_to + 1)::timestamp at time zone 'Africa/Cairo';
  if has_prev then
    t_pfrom := p_from::timestamp at time zone 'Africa/Cairo';
    t_pto := (p_to + 1)::timestamp at time zone 'Africa/Cairo';
  end if;
  return next;
end;
$$;

-- «المستخدمون النشطون»: كل (مستخدم، يوم) قام فيه بفعل مسجَّل (مشاهدة ريل، إعجاب، تعليق، حفظ، رسالة، عرض سعر، طلب، نقرة واتساب، بحث).
-- distinct بالـ union. المرحلة الثانية تضيف جدول النشاط اليومى (فتح التطبيق) هنا بدقة أعلى.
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
    select viewer_id as user_id, v.day from public.property_view_log v where v.day between p_from and p_to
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

-- مدفوعات الفترة من كل المصادر: (المصدر، المبلغ، الدافع، وقت الدفع). الطلب المدفوع = paid_at غير فارغ وليس مرفوضًا/ملغيًا؛ الصفقات status='paid' (fee_egp).
create or replace function public._an_payments(p_from timestamptz, p_to timestamptz)
returns table (src text, amt numeric, uid uuid, paid_at timestamptz)
language sql
stable
set search_path = public
as $$
  select 'promotions'::text, a.price_egp::numeric, a.payer_id, a.paid_at from public.ad_promotions a
   where a.paid_at >= p_from and a.paid_at < p_to and a.status not in ('rejected', 'cancelled')
  union all select 'reels', b.price_egp::numeric, b.user_id, b.paid_at from public.reel_plan_orders b
   where b.paid_at >= p_from and b.paid_at < p_to and b.status not in ('rejected', 'cancelled')
  union all select 'companies', c.price_egp::numeric, c.user_id, c.paid_at from public.company_plan_orders c
   where c.paid_at >= p_from and c.paid_at < p_to and c.status not in ('rejected', 'cancelled')
  union all select 'spaces', d.price_egp::numeric, d.payer_id, d.paid_at from public.ad_space_orders d
   where d.paid_at >= p_from and d.paid_at < p_to and d.status not in ('rejected', 'cancelled')
  union all select 'deals', e.fee_egp::numeric, e.payer_id, e.paid_at from public.property_deals e
   where e.paid_at >= p_from and e.paid_at < p_to and e.status = 'paid';
$$;

revoke all on function public._an_bounds(text) from public, anon, authenticated;
revoke all on function public._an_payments(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._an_acts(date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- ٣) نمو وتفاعل المستخدمين
-- ---------------------------------------------------------------------
create or replace function public.admin_analytics_growth(p_range text default '7d')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  r record;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  a_from date;
  v_days integer;
  v_dau numeric := 0; v_dau_prev numeric := null; v_dau_today integer := 0;
  v_mau integer := 0; v_mau_prev integer := 0;
  v_guest_active integer := 0; v_reg_active integer := 0;
  v_signups integer := 0; v_signups_prev integer := null;
  v_new_guests integer := 0; v_new_guests_prev integer := null;
  v_new_google integer := 0; v_new_email integer := 0; v_new_other integer := 0;
  v_tot_guests integer := 0; v_tot_reg integer := 0; v_tot_google integer := 0; v_tot_email integer := 0;
  v_types jsonb;
  v_series jsonb;
  s_from date;
  s_days integer;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public._an_bounds(p_range);

  -- نافذة الأنشطة محدودة بسنة كاملة فى «الكل» حتى تبقى الاستعلامات خفيفة.
  a_from := greatest(r.d_from, v_today - 364);
  v_days := greatest(r.d_to - a_from + 1, 1);
  select coalesce(count(*)::numeric / v_days, 0) into v_dau from public._an_acts(a_from, r.d_to);
  if r.has_prev then
    select coalesce(count(*)::numeric / greatest(r.p_to - r.p_from + 1, 1), 0) into v_dau_prev from public._an_acts(r.p_from, r.p_to);
  end if;
  select count(distinct a.user_id) into v_dau_today from public._an_acts(v_today, v_today) a;
  select count(distinct a.user_id) into v_mau from public._an_acts(r.d_to - 29, r.d_to) a;
  select count(distinct a.user_id) into v_mau_prev from public._an_acts(r.d_to - 59, r.d_to - 30) a;

  select count(*) filter (where coalesce(u.is_anonymous, false)),
         count(*) filter (where not coalesce(u.is_anonymous, false))
    into v_guest_active, v_reg_active
    from (select distinct a.user_id from public._an_acts(r.d_to - 29, r.d_to) a) x
    left join auth.users u on u.id = x.user_id;

  -- التسجيلات الجديدة (حسابات مسجلة = غير مجهولة) والزوار الجدد (حسابات مجهولة) فى الفترة.
  select count(*) filter (where not coalesce(u.is_anonymous, false)),
         count(*) filter (where coalesce(u.is_anonymous, false)),
         count(*) filter (where not coalesce(u.is_anonymous, false) and u.raw_app_meta_data ->> 'provider' = 'google'),
         count(*) filter (where not coalesce(u.is_anonymous, false) and u.raw_app_meta_data ->> 'provider' = 'email')
    into v_signups, v_new_guests, v_new_google, v_new_email
    from auth.users u
   where u.created_at >= r.t_from and u.created_at < r.t_to;
  v_new_other := greatest(v_signups - v_new_google - v_new_email, 0);
  if r.has_prev then
    select count(*) filter (where not coalesce(u.is_anonymous, false)),
           count(*) filter (where coalesce(u.is_anonymous, false))
      into v_signups_prev, v_new_guests_prev
      from auth.users u
     where u.created_at >= r.t_pfrom and u.created_at < r.t_pto;
  end if;

  select count(*) filter (where coalesce(u.is_anonymous, false)),
         count(*) filter (where not coalesce(u.is_anonymous, false)),
         count(*) filter (where not coalesce(u.is_anonymous, false) and u.raw_app_meta_data ->> 'provider' = 'google'),
         count(*) filter (where not coalesce(u.is_anonymous, false) and u.raw_app_meta_data ->> 'provider' = 'email')
    into v_tot_guests, v_tot_reg, v_tot_google, v_tot_email
    from auth.users u;

  -- توزيع المسجّلين حسب نوع الحساب: فرد / مطوّر / بروكر / لم يحدَّد بعد + عدد أصحاب الشركات فى دليل الخدمات.
  select jsonb_build_object(
           'unset', count(*) filter (where p.account_type is null),
           'individual', count(*) filter (where p.account_type = 'individual'),
           'developer', count(*) filter (where p.account_type = 'developer'),
           'broker', count(*) filter (where p.account_type = 'broker'),
           'company_owners', (select count(distinct c.owner_id) from public.companies c))
    into v_types
    from public.profiles p
    join auth.users u on u.id = p.id
   where not coalesce(u.is_anonymous, false);

  -- السلسلة الزمنية: أيام (7/30 يومًا؛ آخر 7 أيام لفترة «اليوم») أو شهور (آخر 12 شهرًا لـ «الكل»).
  if p_range = 'all' then
    select coalesce(jsonb_agg(jsonb_build_object('label', k, 'active', coalesce(ac.c, 0), 'signups', coalesce(sg.c, 0)) order by k), '[]'::jsonb)
      into v_series
      from (select to_char((date_trunc('month', v_today::timestamp) - make_interval(months => g))::date, 'YYYY-MM') as k
              from generate_series(0, 11) g) m
      left join (select to_char(a.day, 'YYYY-MM') k, count(distinct a.user_id) c
                   from public._an_acts((date_trunc('month', v_today::timestamp) - interval '11 months')::date, v_today) a group by 1) ac using (k)
      left join (select to_char(u.created_at at time zone 'Africa/Cairo', 'YYYY-MM') k, count(*) c
                   from auth.users u
                  where not coalesce(u.is_anonymous, false)
                    and u.created_at >= ((date_trunc('month', v_today::timestamp) - interval '11 months') at time zone 'Africa/Cairo')
                  group by 1) sg using (k);
  else
    s_from := case p_range when 'today' then v_today - 6 else r.d_from end;
    s_days := v_today - s_from + 1;
    select coalesce(jsonb_agg(jsonb_build_object('label', to_char(d, 'YYYY-MM-DD'), 'active', coalesce(ac.c, 0), 'signups', coalesce(sg.c, 0)) order by d), '[]'::jsonb)
      into v_series
      from (select s_from + g as d from generate_series(0, s_days - 1) g) days
      left join (select a.day, count(distinct a.user_id) c from public._an_acts(s_from, v_today) a group by 1) ac on ac.day = days.d
      left join (select (u.created_at at time zone 'Africa/Cairo')::date as day, count(*) c
                   from auth.users u
                  where not coalesce(u.is_anonymous, false)
                    and u.created_at >= (s_from::timestamp at time zone 'Africa/Cairo')
                  group by 1) sg on sg.day = days.d;
  end if;

  return jsonb_build_object(
    'range', p_range, 'has_prev', r.has_prev,
    'dau_avg', round(v_dau, 1), 'dau_prev', case when v_dau_prev is null then null else round(v_dau_prev, 1) end, 'dau_today', v_dau_today,
    'mau', v_mau, 'mau_prev', v_mau_prev,
    'mau_registered', v_reg_active, 'mau_guests', v_guest_active,
    'signups', v_signups, 'signups_prev', v_signups_prev,
    'new_guests', v_new_guests, 'new_guests_prev', v_new_guests_prev,
    'conversion_pct', case when v_signups + v_new_guests > 0 then round(100.0 * v_signups / (v_signups + v_new_guests), 1) else null end,
    'new_google', v_new_google, 'new_email', v_new_email, 'new_other', v_new_other,
    'total_guests', v_tot_guests, 'total_registered', v_tot_reg, 'total_google', v_tot_google, 'total_email', v_tot_email,
    'account_types', v_types,
    'series', v_series
  );
end;
$$;

-- ---------------------------------------------------------------------
-- ٤) التفاعل داخل الريلز
-- ---------------------------------------------------------------------
create or replace function public.admin_analytics_engagement(p_range text default '7d')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  r record;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_views bigint; v_views_prev bigint := null; v_viewers bigint;
  v_likes bigint; v_likes_prev bigint := null;
  v_comments bigint; v_comments_prev bigint := null;
  v_saves bigint; v_saves_prev bigint := null;
  v_top_score jsonb; v_top_views jsonb; v_series jsonb;
  s_from date; s_days integer;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public._an_bounds(p_range);

  select count(*), count(distinct viewer_id) into v_views, v_viewers from public.property_view_log where day between r.d_from and r.d_to;
  select count(*) into v_likes from public.likes where created_at >= r.t_from and created_at < r.t_to;
  select count(*) into v_comments from public.reel_comments where created_at >= r.t_from and created_at < r.t_to;
  select count(*) into v_saves from public.favorites where property_id is not null and created_at >= r.t_from and created_at < r.t_to;
  if r.has_prev then
    select count(*) into v_views_prev from public.property_view_log where day between r.p_from and r.p_to;
    select count(*) into v_likes_prev from public.likes where created_at >= r.t_pfrom and created_at < r.t_pto;
    select count(*) into v_comments_prev from public.reel_comments where created_at >= r.t_pfrom and created_at < r.t_pto;
    select count(*) into v_saves_prev from public.favorites where property_id is not null and created_at >= r.t_pfrom and created_at < r.t_pto;
  end if;

  with v as (select property_id, count(*) c from public.property_view_log where day between r.d_from and r.d_to group by 1),
       l as (select property_id, count(*) c from public.likes where created_at >= r.t_from and created_at < r.t_to group by 1),
       c as (select property_id, count(*) c from public.reel_comments where created_at >= r.t_from and created_at < r.t_to group by 1),
       f as (select property_id, count(*) c from public.favorites where property_id is not null and created_at >= r.t_from and created_at < r.t_to group by 1),
       t as (
         select p.id, coalesce(nullif(p.short_title, ''), p.title) as title, p.province,
                coalesce(v.c, 0) as views, coalesce(l.c, 0) as likes, coalesce(c.c, 0) as comments, coalesce(f.c, 0) as saves,
                coalesce(v.c, 0) + 3 * coalesce(l.c, 0) + 4 * coalesce(c.c, 0) + 3 * coalesce(f.c, 0) as score
           from public.properties p
           left join v on v.property_id = p.id
           left join l on l.property_id = p.id
           left join c on c.property_id = p.id
           left join f on f.property_id = p.id
          where coalesce(v.c, 0) + coalesce(l.c, 0) + coalesce(c.c, 0) + coalesce(f.c, 0) > 0
       )
  select (select coalesce(jsonb_agg(to_jsonb(x) order by x.score desc), '[]'::jsonb) from (select * from t order by score desc limit 5) x),
         (select coalesce(jsonb_agg(to_jsonb(x) order by x.views desc), '[]'::jsonb) from (select * from t order by views desc limit 5) x)
    into v_top_score, v_top_views;

  if p_range = 'all' then
    select coalesce(jsonb_agg(jsonb_build_object('label', k, 'views', coalesce(vw.c, 0), 'likes', coalesce(lk.c, 0)) order by k), '[]'::jsonb)
      into v_series
      from (select to_char((date_trunc('month', v_today::timestamp) - make_interval(months => g))::date, 'YYYY-MM') as k from generate_series(0, 11) g) m
      left join (select to_char(day, 'YYYY-MM') k, count(*) c from public.property_view_log
                  where day >= (date_trunc('month', v_today::timestamp) - interval '11 months')::date group by 1) vw using (k)
      left join (select to_char(created_at at time zone 'Africa/Cairo', 'YYYY-MM') k, count(*) c from public.likes
                  where created_at >= ((date_trunc('month', v_today::timestamp) - interval '11 months') at time zone 'Africa/Cairo') group by 1) lk using (k);
  else
    s_from := case p_range when 'today' then v_today - 6 else r.d_from end;
    s_days := v_today - s_from + 1;
    select coalesce(jsonb_agg(jsonb_build_object('label', to_char(d, 'YYYY-MM-DD'), 'views', coalesce(vw.c, 0), 'likes', coalesce(lk.c, 0)) order by d), '[]'::jsonb)
      into v_series
      from (select s_from + g as d from generate_series(0, s_days - 1) g) days
      left join (select day, count(*) c from public.property_view_log where day >= s_from group by 1) vw on vw.day = days.d
      left join (select (created_at at time zone 'Africa/Cairo')::date as day, count(*) c from public.likes
                  where created_at >= (s_from::timestamp at time zone 'Africa/Cairo') group by 1) lk on lk.day = days.d;
  end if;

  return jsonb_build_object(
    'range', p_range, 'has_prev', r.has_prev,
    'views', v_views, 'views_prev', v_views_prev, 'unique_viewers', v_viewers,
    'likes', v_likes, 'likes_prev', v_likes_prev,
    'comments', v_comments, 'comments_prev', v_comments_prev,
    'saves', v_saves, 'saves_prev', v_saves_prev,
    'shares', null, 'avg_watch_seconds', null,
    'top_by_score', v_top_score, 'top_by_views', v_top_views,
    'series', v_series
  );
end;
$$;

-- ---------------------------------------------------------------------
-- ٥) العرض والطلب العقارى
-- ---------------------------------------------------------------------
create or replace function public.admin_analytics_market(p_range text default '7d')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  r record;
  v_prov jsonb; v_regions jsonb; v_missing jsonb; v_prices jsonb; v_bands jsonb; v_stale jsonb; v_stale_n integer;
  v_status jsonb; v_close jsonb; v_approval numeric;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public._an_bounds(p_range);

  -- الطلب (طلبات العقارات + تنبيهات البحث الجديدة) مقابل العرض الفعلى (إعلانات معتمدة ومفتوحة) لكل محافظة. gap = الطلب ÷ العرض.
  with live as (
         select province from public.properties
          where province is not null and coalesce(is_active, true) and moderation_status = 'approved' and closed_at is null
       ),
       sup as (select province, count(*) c from live group by 1),
       rq as (select province, count(*) c from public.requests
               where province is not null and created_at >= r.t_from and created_at < r.t_to group by 1),
       al as (select province, count(*) c from public.saved_search_alerts
               where province is not null and created_at >= r.t_from and created_at < r.t_to group by 1),
       provs as (select province from rq union select province from al union select province from sup),
       x as (
         select pr.province,
                coalesce(rq.c, 0) as requests, coalesce(al.c, 0) as alerts,
                coalesce(rq.c, 0) + coalesce(al.c, 0) as demand,
                coalesce(sup.c, 0) as supply,
                round((coalesce(rq.c, 0) + coalesce(al.c, 0))::numeric / greatest(coalesce(sup.c, 0), 1), 2) as gap
           from provs pr
           left join rq on rq.province = pr.province
           left join al on al.province = pr.province
           left join sup on sup.province = pr.province
       )
  select coalesce(jsonb_agg(to_jsonb(y) order by y.demand desc, y.supply desc), '[]'::jsonb)
    into v_prov
    from (select * from x where demand > 0 or supply > 0 order by demand desc, supply desc limit 12) y;

  -- أكثر المناطق (location) طلبًا فى الفترة مع العرض بنفس الاسم (تطابق نصى تقريبى).
  select coalesce(jsonb_agg(to_jsonb(y) order by y.demand desc), '[]'::jsonb)
    into v_regions
    from (
      select q.province, q.location, count(*) as demand,
             (select count(*) from public.properties p
               where p.province = q.province and lower(btrim(p.location)) = lower(btrim(q.location))
                 and coalesce(p.is_active, true) and p.moderation_status = 'approved' and p.closed_at is null) as supply
        from public.requests q
       where q.location is not null and btrim(q.location) <> '' and q.created_at >= r.t_from and q.created_at < r.t_to
       group by q.province, q.location
       order by count(*) desc
       limit 10
    ) y;

  -- مناطق بحث عنها المستخدمون ولم تُوجد فى قائمة المناطق المعروفة (province_search_attempts).
  select coalesce(jsonb_agg(to_jsonb(y) order by y.searches desc), '[]'::jsonb)
    into v_missing
    from (
      select max(name) as name, count(*) as searches, count(distinct user_id) as users
        from public.province_search_attempts
       where created_at >= r.t_from and created_at < r.t_to
       group by name_norm
       order by count(*) desc
       limit 10
    ) y;

  -- متوسط الأسعار والمساحات لكل غرض ونوع (الإعلانات المعتمدة المفتوحة حاليًا).
  select coalesce(jsonb_agg(to_jsonb(y) order by y.purpose, y.listings desc), '[]'::jsonb)
    into v_prices
    from (
      select purpose, type, count(*) as listings,
             round(avg(price)) as avg_price,
             round(avg(area)::numeric, 1) as avg_area,
             round(avg(price::numeric / nullif(area::numeric, 0))) as avg_price_per_m2
        from public.properties
       where price is not null and coalesce(is_active, true) and moderation_status = 'approved' and closed_at is null
       group by purpose, type
    ) y;

  -- الفئات السعرية الأكثر تفاعلًا (مشاهدات الفترة) لكل غرض.
  with pv as (select property_id, count(*) c from public.property_view_log where day between r.d_from and r.d_to group by 1),
       b as (
         select p.id, p.purpose,
                case when p.purpose = 'rent' then
                       case when p.price < 3000 then 1 when p.price < 6000 then 2 when p.price < 12000 then 3 else 4 end
                     else
                       case when p.price < 500000 then 1 when p.price < 1000000 then 2 when p.price < 2000000 then 3 when p.price < 5000000 then 4 else 5 end
                end as band
           from public.properties p
          where p.price is not null and coalesce(p.is_active, true) and p.moderation_status = 'approved'
       )
  select coalesce(jsonb_agg(to_jsonb(y) order by y.purpose, y.band), '[]'::jsonb)
    into v_bands
    from (
      select b.purpose, b.band, count(*) as listings, coalesce(sum(pv.c), 0) as views
        from b left join pv on pv.property_id = b.id
       group by b.purpose, b.band
    ) y;

  -- إعلانات راكدة (حالة لحظية): معتمدة ومفتوحة ومضى عليها 7 أيام وبلا أى مشاهدة خلال آخر 14 يومًا.
  with st as (
    select p.id, coalesce(nullif(p.short_title, ''), p.title) as title, p.province,
           floor(extract(epoch from (now() - p.created_at)) / 86400)::int as days_old
      from public.properties p
     where coalesce(p.is_active, true) and p.moderation_status = 'approved' and p.closed_at is null
       and p.created_at < now() - interval '7 days'
       and not exists (select 1 from public.property_view_log v where v.property_id = p.id and v.day >= (now() at time zone 'Africa/Cairo')::date - 14)
  )
  select (select count(*) from st),
         (select coalesce(jsonb_agg(to_jsonb(x) order by x.days_old desc), '[]'::jsonb) from (select * from st order by days_old desc limit 10) x)
    into v_stale_n, v_stale;

  -- دورة حياة الإعلانات: حالات الاعتماد الحالية، متوسط زمن الاعتماد، متوسط أيام الإغلاق حسب النوع.
  select coalesce(jsonb_object_agg(ms, c), '{}'::jsonb) into v_status
    from (select coalesce(moderation_status, 'unknown') ms, count(*) c from public.properties group by 1) s;
  select avg(extract(epoch from (published_at - created_at)) / 3600) into v_approval
    from public.properties where published_at >= r.t_from and published_at < r.t_to and published_at >= created_at;
  select coalesce(jsonb_agg(to_jsonb(y) order by y.closed desc), '[]'::jsonb)
    into v_close
    from (
      select type, closed_type, count(*) as closed,
             round(avg(extract(epoch from (closed_at - created_at)) / 86400)::numeric, 1) as avg_days
        from public.properties
       where closed_at >= r.t_from and closed_at < r.t_to
       group by type, closed_type
    ) y;

  return jsonb_build_object(
    'range', p_range,
    'provinces', v_prov, 'regions', v_regions, 'missing_regions', v_missing,
    'prices', v_prices, 'price_bands', v_bands,
    'stale_count', v_stale_n, 'stale', v_stale,
    'moderation_status', v_status,
    'avg_approval_hours', case when v_approval is null then null else round(v_approval::numeric, 1) end,
    'closed', v_close
  );
end;
$$;

-- ---------------------------------------------------------------------
-- ٦) كفاءة التحويل (النقرات والمحادثات والعروض والصفقات)
-- ---------------------------------------------------------------------
create or replace function public.admin_analytics_conversion(p_range text default '7d')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  r record;
  v_wa bigint; v_wa_prev bigint := null;
  v_chats bigint; v_chats_prev bigint := null;
  v_offers bigint; v_offers_prev bigint := null;
  v_accepted bigint; v_declined bigint; v_resp numeric;
  v_deals bigint; v_deals_paid bigint; v_deals_prev bigint := null;
  v_viewers bigint; v_engaged bigint; v_contacted bigint;
  v_top jsonb; v_by_kind jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public._an_bounds(p_range);

  select count(*) into v_wa from public.wa_click_log where day between r.d_from and r.d_to;
  select count(*) into v_chats from public.chats where property_id is not null and created_at >= r.t_from and created_at < r.t_to;
  select count(*) into v_offers from public.property_offers where created_at >= r.t_from and created_at < r.t_to;
  select count(*) filter (where status = 'accepted'), count(*) filter (where status = 'declined'),
         avg(extract(epoch from (responded_at - created_at)) / 3600) filter (where responded_at is not null)
    into v_accepted, v_declined, v_resp
    from public.property_offers where created_at >= r.t_from and created_at < r.t_to;
  select count(*), count(*) filter (where status = 'paid') into v_deals, v_deals_paid
    from public.property_deals where reported_at >= r.t_from and reported_at < r.t_to;
  if r.has_prev then
    select count(*) into v_wa_prev from public.wa_click_log where day between r.p_from and r.p_to;
    select count(*) into v_chats_prev from public.chats where property_id is not null and created_at >= r.t_pfrom and created_at < r.t_pto;
    select count(*) into v_offers_prev from public.property_offers where created_at >= r.t_pfrom and created_at < r.t_pto;
    select count(*) into v_deals_prev from public.property_deals where reported_at >= r.t_pfrom and reported_at < r.t_pto;
  end if;

  -- المسار: مشاهدون ← متفاعلون (إعجاب/حفظ/تعليق) ← متواصلون (واتساب/محادثة/عرض) ← صفقات مُبلَّغ عنها.
  select count(distinct viewer_id) into v_viewers from public.property_view_log where day between r.d_from and r.d_to;
  select count(distinct u) into v_engaged from (
    select user_id u from public.likes where created_at >= r.t_from and created_at < r.t_to
    union select user_id from public.favorites where property_id is not null and created_at >= r.t_from and created_at < r.t_to
    union select user_id from public.reel_comments where created_at >= r.t_from and created_at < r.t_to) e;
  select count(distinct u) into v_contacted from (
    select user_id u from public.wa_click_log where day between r.d_from and r.d_to
    union select initiator_id from public.chats where property_id is not null and created_at >= r.t_from and created_at < r.t_to
    union select offerer_id from public.property_offers where created_at >= r.t_from and created_at < r.t_to) c;

  -- أعلى الإعلانات تحقيقًا للتواصل، وتوزيع التواصل حسب الغرض والنوع.
  with w as (select property_id, count(*) c from public.wa_click_log where day between r.d_from and r.d_to group by 1),
       ch as (select property_id, count(*) c from public.chats where property_id is not null and created_at >= r.t_from and created_at < r.t_to group by 1),
       o as (select property_id, count(*) c from public.property_offers where created_at >= r.t_from and created_at < r.t_to group by 1),
       t as (
         select p.id, coalesce(nullif(p.short_title, ''), p.title) as title, p.province, p.purpose, p.type,
                coalesce(w.c, 0) as whatsapp, coalesce(ch.c, 0) as chats, coalesce(o.c, 0) as offers,
                coalesce(w.c, 0) + coalesce(ch.c, 0) + coalesce(o.c, 0) as total
           from public.properties p
           left join w on w.property_id = p.id
           left join ch on ch.property_id = p.id
           left join o on o.property_id = p.id
          where coalesce(w.c, 0) + coalesce(ch.c, 0) + coalesce(o.c, 0) > 0
       )
  select (select coalesce(jsonb_agg(to_jsonb(x) order by x.total desc), '[]'::jsonb) from (select * from t order by total desc limit 10) x),
         (select coalesce(jsonb_agg(to_jsonb(k) order by k.total desc), '[]'::jsonb)
            from (select purpose, type, sum(whatsapp) as whatsapp, sum(chats) as chats, sum(offers) as offers, sum(total) as total
                    from t group by purpose, type) k)
    into v_top, v_by_kind;

  return jsonb_build_object(
    'range', p_range, 'has_prev', r.has_prev,
    'whatsapp', v_wa, 'whatsapp_prev', v_wa_prev,
    'chats', v_chats, 'chats_prev', v_chats_prev,
    'offers', v_offers, 'offers_prev', v_offers_prev,
    'offers_accepted', v_accepted, 'offers_declined', v_declined,
    'offer_acceptance_pct', case when v_accepted + v_declined > 0 then round(100.0 * v_accepted / (v_accepted + v_declined), 1) else null end,
    'offer_avg_response_hours', case when v_resp is null then null else round(v_resp::numeric, 1) end,
    'deals', v_deals, 'deals_paid', v_deals_paid, 'deals_prev', v_deals_prev,
    'calls', null,
    'funnel', jsonb_build_object('viewers', v_viewers, 'engaged', v_engaged, 'contacted', v_contacted, 'deals', v_deals),
    'top_listings', v_top, 'by_kind', v_by_kind
  );
end;
$$;

-- ---------------------------------------------------------------------
-- ٧) الإيرادات والباقات (تتطلب صلاحية deals)
--    الإيراد المحقق = الطلب الذى له paid_at داخل الفترة (غير مرفوض/ملغى) + رسوم الصفقات status='paid' (fee_egp عند paid_at).
-- ---------------------------------------------------------------------
create or replace function public.admin_analytics_revenue(p_range text default '30d')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  r record;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_src jsonb; v_src_prev jsonb := null;
  v_total numeric := 0; v_total_prev numeric := null; v_payers integer := 0;
  v_series jsonb; v_prom_kind jsonb; v_reel_plan jsonb; v_comp_plan jsonb;
  v_prom_state jsonb; v_reel_state jsonb; v_comp_state jsonb;
  v_renew jsonb; v_renew_rate numeric; v_renew_rate_all numeric;
  v_exp_value numeric; v_exp_count integer;
  s_from date; s_days integer;
  v_pay_from timestamptz;
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public._an_bounds(p_range);

  v_pay_from := least(r.t_from, coalesce(r.t_pfrom, r.t_from));

  select coalesce(jsonb_object_agg(src, jsonb_build_object('amount', amt, 'count', n)), '{}'::jsonb), coalesce(sum(amt), 0)
    into v_src, v_total
    from (select src, sum(amt) amt, count(*) n from public._an_payments(v_pay_from, r.t_to) where paid_at >= r.t_from and paid_at < r.t_to group by src) s;
  select count(distinct uid) into v_payers from public._an_payments(v_pay_from, r.t_to) where paid_at >= r.t_from and paid_at < r.t_to;
  if r.has_prev then
    select coalesce(jsonb_object_agg(src, jsonb_build_object('amount', amt, 'count', n)), '{}'::jsonb), coalesce(sum(amt), 0)
      into v_src_prev, v_total_prev
      from (select src, sum(amt) amt, count(*) n from public._an_payments(v_pay_from, r.t_to) where paid_at >= r.t_pfrom and paid_at < r.t_pto group by src) s;
  end if;

  -- السلسلة الزمنية للإيراد حسب المصدر (أيام؛ آخر 30 يومًا لفترتى «اليوم» و«7 أيام»... أو شهور لـ «الكل»).
  if p_range = 'all' then
    select coalesce(jsonb_agg(jsonb_build_object('label', k, 'promotions', coalesce(a.promotions, 0), 'reels', coalesce(a.reels, 0),
             'companies', coalesce(a.companies, 0), 'spaces', coalesce(a.spaces, 0), 'deals', coalesce(a.deals, 0)) order by k), '[]'::jsonb)
      into v_series
      from (select to_char((date_trunc('month', v_today::timestamp) - make_interval(months => g))::date, 'YYYY-MM') as k from generate_series(0, 11) g) m
      left join (
        select to_char(p.paid_at at time zone 'Africa/Cairo', 'YYYY-MM') k,
               sum(amt) filter (where src = 'promotions') promotions, sum(amt) filter (where src = 'reels') reels,
               sum(amt) filter (where src = 'companies') companies, sum(amt) filter (where src = 'spaces') spaces,
               sum(amt) filter (where src = 'deals') deals
          from public._an_payments(((date_trunc('month', v_today::timestamp) - interval '11 months') at time zone 'Africa/Cairo'), r.t_to) p group by 1) a using (k);
  else
    s_from := case p_range when 'today' then v_today - 6 else r.d_from end;
    s_days := v_today - s_from + 1;
    select coalesce(jsonb_agg(jsonb_build_object('label', to_char(d, 'YYYY-MM-DD'), 'promotions', coalesce(a.promotions, 0), 'reels', coalesce(a.reels, 0),
             'companies', coalesce(a.companies, 0), 'spaces', coalesce(a.spaces, 0), 'deals', coalesce(a.deals, 0)) order by d), '[]'::jsonb)
      into v_series
      from (select s_from + g as d from generate_series(0, s_days - 1) g) days
      left join (
        select (paid_at at time zone 'Africa/Cairo')::date as day,
               sum(amt) filter (where src = 'promotions') promotions, sum(amt) filter (where src = 'reels') reels,
               sum(amt) filter (where src = 'companies') companies, sum(amt) filter (where src = 'spaces') spaces,
               sum(amt) filter (where src = 'deals') deals
          from public._an_payments((s_from::timestamp at time zone 'Africa/Cairo'), r.t_to) group by 1) a on a.day = days.d;
  end if;

  -- تفصيل: التمييز حسب النوع، باقات الريلز، باقات الشركات (إيراد وعدد فى الفترة).
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'amount', amt, 'count', n)), '[]'::jsonb) into v_prom_kind
    from (select kind, sum(price_egp) amt, count(*) n from public.ad_promotions
           where paid_at >= r.t_from and paid_at < r.t_to and status not in ('rejected', 'cancelled') group by kind) x;
  select coalesce(jsonb_agg(jsonb_build_object('plan', plan, 'amount', amt, 'count', n)), '[]'::jsonb) into v_reel_plan
    from (select plan, sum(price_egp) amt, count(*) n from public.reel_plan_orders
           where paid_at >= r.t_from and paid_at < r.t_to and status not in ('rejected', 'cancelled') group by plan) x;
  select coalesce(jsonb_agg(jsonb_build_object('plan', plan, 'amount', amt, 'count', n)), '[]'::jsonb) into v_comp_plan
    from (select plan, sum(price_egp) amt, count(*) n from public.company_plan_orders
           where paid_at >= r.t_from and paid_at < r.t_to and status not in ('rejected', 'cancelled') group by plan) x;

  -- الحالة اللحظية: التمييز (نشط/منتهٍ حسب النوع)، اشتراكات الريلز (نشط/فترة سماح/منتهٍ)، اشتراكات الشركات النشطة حسب الباقة.
  select jsonb_build_object(
           'active', count(*) filter (where status = 'active' and ends_at > now()),
           'expired', count(*) filter (where status = 'expired' or (status = 'active' and ends_at <= now())),
           'by_kind', coalesce((select jsonb_object_agg(kind, jsonb_build_object(
                         'active', a, 'expired', e)) from (
                         select kind, count(*) filter (where status = 'active' and ends_at > now()) a,
                                count(*) filter (where status = 'expired' or (status = 'active' and ends_at <= now())) e
                           from public.ad_promotions where paid_at is not null group by kind) k), '{}'::jsonb))
    into v_prom_state
    from public.ad_promotions where paid_at is not null and status not in ('rejected', 'cancelled');
  select jsonb_build_object(
           'active', count(distinct user_id) filter (where starts_at <= now() and ends_at > now()),
           'grace', count(distinct user_id) filter (where ends_at <= now() and grace_ends_at > now()),
           'expired', count(distinct user_id) filter (where coalesce(grace_ends_at, ends_at) <= now()))
    into v_reel_state
    from public.reel_plan_orders where paid_at is not null and status not in ('rejected', 'cancelled');
  select coalesce(jsonb_object_agg(plan, c), '{}'::jsonb) into v_comp_state
    from (select plan, count(distinct company_id) c from public.company_plan_orders
           where paid_at is not null and status not in ('rejected', 'cancelled') and starts_at <= now() and ends_at > now() group by plan) x;

  -- معدل التجديد (خلال 14 يومًا): من انتهت باقتهم (ends_at؛ وللريلز نهاية فترة السماح) داخل الفترة وأعادوا الشراء بعد/قبل الانتهاء بحد أقصى 14 يومًا.
  with pay_all as (
         select 'promotions'::text prod, id, payer_id uid, paid_at, ends_at endt, price_egp from public.ad_promotions where paid_at is not null and status not in ('rejected', 'cancelled')
         union all select 'reels', id, user_id, paid_at, coalesce(grace_ends_at, ends_at), price_egp from public.reel_plan_orders where paid_at is not null and status not in ('rejected', 'cancelled')
         union all select 'companies', id, user_id, paid_at, ends_at, price_egp from public.company_plan_orders where paid_at is not null and status not in ('rejected', 'cancelled')
         union all select 'spaces', id, payer_id, paid_at, ends_at, price_egp from public.ad_space_orders where paid_at is not null and status not in ('rejected', 'cancelled')
       ),
       ended as (
         select * from pay_all where endt is not null and endt >= r.t_from and endt < least(r.t_to, now())
       ),
       ended_all as (
         select * from pay_all where endt is not null and endt < now()
       ),
       res as (
         select e.prod, count(*) n,
                count(*) filter (where exists (select 1 from pay_all o where o.prod = e.prod and o.uid = e.uid and o.id <> e.id
                                                and o.paid_at > e.paid_at and o.paid_at <= e.endt + interval '14 days')) renewed
           from ended e group by e.prod
       ),
       res_all as (
         select count(*) n,
                count(*) filter (where exists (select 1 from pay_all o where o.prod = e.prod and o.uid = e.uid and o.id <> e.id
                                                and o.paid_at > e.paid_at and o.paid_at <= e.endt + interval '14 days')) renewed
           from ended_all e
       )
  select coalesce((select jsonb_object_agg(prod, jsonb_build_object('ended', n, 'renewed', renewed)) from res), '{}'::jsonb),
         (select case when sum(n) > 0 then round(100.0 * sum(renewed) / sum(n), 1) end from res),
         (select case when n > 0 then renewed::numeric / n end from res_all),
         coalesce((select sum(price_egp) from pay_all where endt >= now() and endt < now() + interval '7 days'), 0),
         (select count(*) from pay_all where endt >= now() and endt < now() + interval '7 days')
    into v_renew, v_renew_rate, v_renew_rate_all, v_exp_value, v_exp_count;

  return jsonb_build_object(
    'range', p_range, 'has_prev', r.has_prev,
    'total', v_total, 'total_prev', v_total_prev, 'payers', v_payers,
    'arppu', case when v_payers > 0 then round(v_total / v_payers, 1) end,
    'sources', v_src, 'sources_prev', v_src_prev,
    'series', v_series,
    'promotions_by_kind', v_prom_kind, 'reel_plans', v_reel_plan, 'company_plans', v_comp_plan,
    'promotions_state', v_prom_state, 'reel_state', v_reel_state, 'company_subscribers', v_comp_state,
    'renewal', v_renew, 'renewal_rate_pct', v_renew_rate,
    'expiring_7d_value', v_exp_value, 'expiring_7d_count', v_exp_count,
    'expected_renewal_value', case when v_renew_rate_all is null then null else round(v_exp_value * v_renew_rate_all, 0) end
  );
end;
$$;

-- ---------------------------------------------------------------------
-- ٨) دليل الشركات والخدمات
-- ---------------------------------------------------------------------
create or replace function public.admin_analytics_companies(p_range text default '30d')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  r record;
  v_free integer := 60;
  v_cats jsonb; v_status jsonb; v_new bigint; v_new_prev bigint := null;
  v_soon_n integer; v_soon jsonb; v_ended_n integer; v_ended jsonb; v_trial_active integer; v_subs jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public._an_bounds(p_range);
  select coalesce(max(free_days), 60) into v_free from public.company_settings;

  begin
    select coalesce(jsonb_agg(jsonb_build_object('key', sc.key, 'label', sc.label, 'active', sc.active,
             'approved', coalesce(x.approved, 0), 'pending', coalesce(x.pending, 0), 'total', coalesce(x.total, 0),
             'visits', null, 'phone_clicks', null) order by sc.sort_order), '[]'::jsonb)
      into v_cats
      from public.service_categories sc
      left join (select category, count(*) total, count(*) filter (where status = 'approved') approved, count(*) filter (where status = 'pending') pending
                   from public.companies group by category) x on x.category = sc.key;
  exception when undefined_table then
    -- قبل تطبيق 20261125000000_services_admin.sql: نعرض المفاتيح الموجودة فى الشركات كما هى.
    select coalesce(jsonb_agg(jsonb_build_object('key', category, 'label', category, 'active', true,
             'approved', approved, 'pending', pending, 'total', total, 'visits', null, 'phone_clicks', null) order by total desc), '[]'::jsonb)
      into v_cats
      from (select category, count(*) total, count(*) filter (where status = 'approved') approved, count(*) filter (where status = 'pending') pending
              from public.companies group by category) y;
  end;

  select coalesce(jsonb_object_agg(status, c), '{}'::jsonb) into v_status from (select status, count(*) c from public.companies group by 1) s;
  select count(*) into v_new from public.companies where created_at >= r.t_from and created_at < r.t_to;
  if r.has_prev then select count(*) into v_new_prev from public.companies where created_at >= r.t_pfrom and created_at < r.t_pto; end if;

  -- الفترة المجانية = approved_at + free_days. «اشتراك نشط» = طلب باقة مدفوع ساريًا الآن.
  with c as (
    select co.id, co.name, co.category, co.approved_at + make_interval(days => v_free) as trial_end,
           exists (select 1 from public.company_plan_orders o
                    where o.company_id = co.id and o.paid_at is not null and o.status not in ('rejected', 'cancelled')
                      and o.starts_at <= now() and o.ends_at > now()) as subscribed
      from public.companies co
     where co.status = 'approved' and co.approved_at is not null
  ),
  soon as (select * from c where not subscribed and trial_end > now() and trial_end <= now() + interval '7 days'),
  ended as (select * from c where not subscribed and trial_end <= now()),
  trial as (select * from c where not subscribed and trial_end > now())
  select (select count(*) from soon),
         (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'category', category,
                   'days_left', ceil(extract(epoch from (trial_end - now())) / 86400)::int) order by trial_end), '[]'::jsonb)
            from (select * from soon order by trial_end limit 10) s),
         (select count(*) from ended),
         (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'category', category,
                   'days_since', floor(extract(epoch from (now() - trial_end)) / 86400)::int) order by trial_end desc), '[]'::jsonb)
            from (select * from ended order by trial_end desc limit 10) e),
         (select count(*) from trial)
    into v_soon_n, v_soon, v_ended_n, v_ended, v_trial_active;

  select coalesce(jsonb_object_agg(plan, c), '{}'::jsonb) into v_subs
    from (select plan, count(distinct company_id) c from public.company_plan_orders
           where paid_at is not null and status not in ('rejected', 'cancelled') and starts_at <= now() and ends_at > now() group by plan) x;

  return jsonb_build_object(
    'range', p_range, 'has_prev', r.has_prev, 'free_days', v_free,
    'categories', v_cats, 'status', v_status, 'new', v_new, 'new_prev', v_new_prev,
    'trial_active', v_trial_active,
    'trial_ending_count', v_soon_n, 'trial_ending', v_soon,
    'trial_ended_unsubscribed_count', v_ended_n, 'trial_ended_unsubscribed', v_ended,
    'subscribers_by_plan', v_subs
  );
end;
$$;

-- ---------------------------------------------------------------------
-- ٩) الجودة والرقابة وصحة الوسائط
-- ---------------------------------------------------------------------
create or replace function public.admin_analytics_moderation(p_range text default '30d')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  r record;
  v_rep_total bigint; v_rep_open bigint; v_rep_closed bigint; v_open_now bigint; v_resp numeric;
  v_reasons jsonb; v_targets jsonb;
  v_support bigint; v_support_prev bigint := null; v_adc bigint;
  v_pending_props bigint;
  v_media_n bigint; v_media_bytes numeric; v_media_by jsonb; v_media_all_n bigint; v_media_all_bytes numeric;
  v_q_pending bigint; v_q_failing bigint; v_q_done bigint; v_q_oldest numeric;
  v_push jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into r from public._an_bounds(p_range);

  select count(*), count(*) filter (where replied_at is null and dismissed_at is null),
         count(*) filter (where replied_at is not null or dismissed_at is not null),
         avg(extract(epoch from (replied_at - created_at)) / 3600) filter (where replied_at is not null)
    into v_rep_total, v_rep_open, v_rep_closed, v_resp
    from public.reports where created_at >= r.t_from and created_at < r.t_to;
  select count(*) into v_open_now from public.reports where replied_at is null and dismissed_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'count', c) order by c desc), '[]'::jsonb) into v_reasons
    from (select coalesce(nullif(btrim(reason), ''), '—') reason, count(*) c from public.reports
           where created_at >= r.t_from and created_at < r.t_to group by 1 order by 2 desc limit 6) x;
  select coalesce(jsonb_object_agg(target_type, c), '{}'::jsonb) into v_targets
    from (select target_type, count(*) c from public.reports where created_at >= r.t_from and created_at < r.t_to group by 1) x;

  select count(*) into v_support from public.support_messages where created_at >= r.t_from and created_at < r.t_to;
  if r.has_prev then select count(*) into v_support_prev from public.support_messages where created_at >= r.t_pfrom and created_at < r.t_pto; end if;
  select count(*) into v_adc from public.ad_contacts where created_at >= r.t_from and created_at < r.t_to;

  select count(*) into v_pending_props from public.properties where moderation_status = 'pending';

  select count(*), coalesce(sum(bytes), 0) into v_media_n, v_media_bytes from public.media where created_at >= r.t_from and created_at < r.t_to;
  select coalesce(jsonb_object_agg(type, jsonb_build_object('count', c, 'bytes', b)), '{}'::jsonb) into v_media_by
    from (select type, count(*) c, coalesce(sum(bytes), 0) b from public.media where created_at >= r.t_from and created_at < r.t_to group by type) x;
  select count(*), coalesce(sum(bytes), 0) into v_media_all_n, v_media_all_bytes from public.media;

  select count(*) filter (where done_at is null),
         count(*) filter (where done_at is null and last_error is not null),
         count(*) filter (where done_at >= r.t_from and done_at < r.t_to),
         max(extract(epoch from (now() - created_at)) / 3600) filter (where done_at is null)
    into v_q_pending, v_q_failing, v_q_done, v_q_oldest
    from public.cloudinary_cleanup_queue;

  select coalesce(jsonb_object_agg(coalesce(device_type, 'unknown'), c), '{}'::jsonb) into v_push
    from (select device_type, count(*) c from public.push_tokens group by 1) x;

  return jsonb_build_object(
    'range', p_range, 'has_prev', r.has_prev,
    'reports', jsonb_build_object('total', v_rep_total, 'open', v_rep_open, 'closed', v_rep_closed, 'open_now', v_open_now,
                                  'avg_response_hours', case when v_resp is null then null else round(v_resp::numeric, 1) end,
                                  'top_reasons', v_reasons, 'by_target', v_targets),
    'support_contacts', v_support, 'support_contacts_prev', v_support_prev, 'ad_contacts', v_adc,
    'pending_listings', v_pending_props,
    'media', jsonb_build_object('uploaded', v_media_n, 'bytes', v_media_bytes, 'by_type', v_media_by,
                                'total_files', v_media_all_n, 'total_bytes', v_media_all_bytes),
    'cleanup_queue', jsonb_build_object('pending', v_q_pending, 'failing', v_q_failing, 'done', v_q_done,
                                        'oldest_pending_hours', case when v_q_oldest is null then null else round(v_q_oldest::numeric, 1) end),
    'push_tokens', v_push
  );
end;
$$;

-- ---------------------------------------------------------------------
-- ١٠) الصلاحيات: للمستخدمين المسجّلين فقط (الدوال نفسها ترفض غير الأدمن/غير deals)
-- ---------------------------------------------------------------------
revoke all on function public.admin_analytics_growth(text) from public, anon;
revoke all on function public.admin_analytics_engagement(text) from public, anon;
revoke all on function public.admin_analytics_market(text) from public, anon;
revoke all on function public.admin_analytics_conversion(text) from public, anon;
revoke all on function public.admin_analytics_revenue(text) from public, anon;
revoke all on function public.admin_analytics_companies(text) from public, anon;
revoke all on function public.admin_analytics_moderation(text) from public, anon;
grant execute on function public.admin_analytics_growth(text) to authenticated;
grant execute on function public.admin_analytics_engagement(text) to authenticated;
grant execute on function public.admin_analytics_market(text) to authenticated;
grant execute on function public.admin_analytics_conversion(text) to authenticated;
grant execute on function public.admin_analytics_revenue(text) to authenticated;
grant execute on function public.admin_analytics_companies(text) to authenticated;
grant execute on function public.admin_analytics_moderation(text) to authenticated;

notify pgrst, 'reload schema';
