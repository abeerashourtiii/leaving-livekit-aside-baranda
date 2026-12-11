-- supabase/migrations/20261206002700_geo_search_area_fallback.sql
-- ↔ «البحث بالموقع» كان يستبعد كل إعلان بلا إحداثيات (lat/lng فارغة) — وكثير من الإعلانات (خصوصًا القديمة، أو ما نُشر بلا إذن موقع على الموبايل) محفوظة بالمحافظة
--   والمنطقة فقط — فتظهر «لا توجد نتائج» رغم وجود شقق فى نفس الحى (مثل «الجيزة - حدائق الأهرام»).
--   الحل: (١) جدول area_centroids بمراكز تقريبية للمناطق المعروفة + دالة norm_ar لتطبيع الإملاء العربى (أ/إ/آ←ا، ى←ي، ة←ه، بلا تشكيل أو مسافات)
--   فيُطابَق «حدائق الاهرام» مع «حدائق الأهرام»؛ (٢) properties_in_radius تُدرج أيضًا الإعلانات *بلا إحداثيات* التى تقع منطقتها (محافظة + منطقة/حى)
--   ضمن (نصف القطر + نصف قطر المنطقة) من النقطة المحددة؛ الإعلانات ذات الإحداثيات تُفلتر بالمسافة الدقيقة كما كانت تمامًا.
--   ملاحظة: المراكز تقريبية (احتياطى فقط)، ويُنصح لاحقًا بتحديث إحداثيات الإعلانات القديمة (التعديل يعيد الترميز تلقائيًا بالتطبيق الجديد).
--   idempotent: قابل لإعادة التشغيل. نفس توقيع الدالة وحقولها وفلاترها (بما فيها closed_at وescape_like).

create or replace function public.norm_ar(t text)
returns text
language sql
immutable
as $$
  select lower(regexp_replace(translate(coalesce(t, ''), 'أإآٱىةؤئ', 'اااايهوي'), '[\u064B-\u065F\u0640\s]+', '', 'g'))
$$;
grant execute on function public.norm_ar(text) to anon, authenticated;

create table if not exists public.area_centroids (
  province text not null,
  name text not null,
  norm_name text generated always as (public.norm_ar(name)) stored,
  lat double precision not null,
  lng double precision not null,
  radius_km double precision not null default 3,
  primary key (province, name)
);
alter table public.area_centroids enable row level security;
drop policy if exists area_centroids_read on public.area_centroids;
create policy area_centroids_read on public.area_centroids for select using (true);
grant select on public.area_centroids to anon, authenticated;

insert into public.area_centroids (province, name, lat, lng, radius_km) values
  ('الجيزة', 'حدائق الأهرام', 29.98, 31.095, 3.5),
  ('الجيزة', 'الهرم', 29.987, 31.155, 3.5),
  ('الجيزة', 'فيصل', 29.998, 31.17, 3.5),
  ('الجيزة', 'العمرانية', 29.985, 31.185, 2.5),
  ('الجيزة', 'الطالبية', 29.99, 31.165, 2.5),
  ('الجيزة', 'الدقي', 30.038, 31.212, 2.5),
  ('الجيزة', 'العجوزة', 30.058, 31.206, 2.5),
  ('الجيزة', 'إمبابة', 30.075, 31.208, 3),
  ('الجيزة', 'بولاق الدكرور', 30.03, 31.17, 3),
  ('الجيزة', 'الشيخ زايد', 30.02, 30.97, 8),
  ('الجيزة', '6 أكتوبر', 29.94, 30.91, 12),
  ('الجيزة', 'حدائق أكتوبر', 29.93, 30.93, 5),
  ('الجيزة', 'الحوامدية', 29.905, 31.25, 5),
  ('الجيزة', 'البدرشين', 29.85, 31.28, 6),
  ('الجيزة', 'الوراق', 30.1, 31.24, 4),
  ('الجيزة', 'أوسيم', 30.125, 31.15, 5),
  ('الجيزة', 'كرداسة', 30.02, 31.045, 5),
  ('الجيزة', 'المنيب', 29.98, 31.21, 3),
  ('الجيزة', 'أرض اللواء', 30.06, 31.18, 2.5),
  ('الجيزة', 'الجيزة', 30.013, 31.209, 4),
  ('القاهرة', 'التجمع الأول', 30.007, 31.43, 5),
  ('القاهرة', 'التجمع الثالث', 30.03, 31.48, 5),
  ('القاهرة', 'التجمع الخامس', 30.005, 31.465, 6),
  ('القاهرة', 'المقطم', 30.02, 31.3, 4),
  ('القاهرة', 'مدينة نصر', 30.056, 31.34, 5),
  ('القاهرة', 'مصر الجديدة', 30.09, 31.33, 4),
  ('القاهرة', 'المعادي', 29.96, 31.26, 5),
  ('القاهرة', 'حلوان', 29.85, 31.33, 6),
  ('القاهرة', '15 مايو', 29.865, 31.36, 4),
  ('القاهرة', 'شبرا', 30.1, 31.245, 3),
  ('القاهرة', 'عين شمس', 30.13, 31.32, 4),
  ('القاهرة', 'المطرية', 30.12, 31.31, 3),
  ('القاهرة', 'النزهة', 30.11, 31.35, 3),
  ('القاهرة', 'وسط البلد', 30.045, 31.235, 2),
  ('القاهرة', 'الشروق', 30.12, 31.61, 7),
  ('القاهرة', 'بدر', 30.13, 31.7, 7),
  ('القاهرة', 'العاصمة الإدارية الجديدة', 30.02, 31.76, 10),
  ('القاهرة', 'المرج', 30.15, 31.34, 4),
  ('القاهرة', 'السيدة زينب', 30.03, 31.235, 2.5),
  ('القاهرة', 'الزيتون', 30.11, 31.31, 3),
  ('القاهرة', 'العباسية', 30.07, 31.28, 2.5),
  ('الإسكندرية', 'سموحة', 31.215, 29.94, 3),
  ('الإسكندرية', 'سيدي جابر', 31.22, 29.945, 2.5),
  ('الإسكندرية', 'ميامي', 31.265, 30.005, 3),
  ('الإسكندرية', 'المنتزه', 31.285, 30.015, 4),
  ('الإسكندرية', 'برج العرب', 30.85, 29.58, 10),
  ('الإسكندرية', 'العجمي', 31.1, 29.77, 5),
  ('القليوبية', 'شبرا الخيمة', 30.125, 31.24, 4),
  ('القليوبية', 'بنها', 30.466, 31.185, 5),
  ('القليوبية', 'قليوب', 30.18, 31.205, 4),
  ('الشرقية', 'الزقازيق', 30.588, 31.502, 5),
  ('الشرقية', 'العاشر من رمضان', 30.29, 31.74, 8),
  ('الدقهلية', 'المنصورة', 31.036, 31.381, 5),
  ('الغربية', 'طنطا', 30.787, 31.001, 5),
  ('المنوفية', 'شبين الكوم', 30.559, 31.01, 5)
on conflict (province, name) do update set lat = excluded.lat, lng = excluded.lng, radius_km = excluded.radius_km;

-- هل منطقة الإعلان (محافظة + منطقة/حى) تقع ضمن نصف القطر من النقطة؟ (للإعلانات بلا إحداثيات)
create or replace function public.property_area_within(
  p_province text, p_location text, p_sub_area text,
  center_lat double precision, center_lng double precision, radius_km double precision
)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
      from public.area_centroids c
     where public.norm_ar(c.province) = public.norm_ar(p_province)
       and (
         public.norm_ar(p_location) = c.norm_name
         or public.norm_ar(p_sub_area) = c.norm_name
         or (length(c.norm_name) >= 4 and public.norm_ar(p_location) like '%' || c.norm_name || '%')
       )
       and earth_distance(ll_to_earth(center_lat, center_lng), ll_to_earth(c.lat, c.lng)) <= (radius_km + c.radius_km) * 1000
  )
$$;
grant execute on function public.property_area_within(text, text, text, double precision, double precision, double precision) to authenticated;

create or replace function public.properties_in_radius(
  center_lat double precision,
  center_lng double precision,
  radius_km double precision,
  p_purpose text default null,
  p_type text default null,
  p_provinces text[] default null,
  p_regions text[] default null,
  p_price_min numeric default null,
  p_price_max numeric default null,
  p_area_min numeric default null,
  p_area_max numeric default null,
  p_min_rooms numeric default null,
  p_query text default null,
  p_limit int default 20,
  p_offset int default 0
)
returns table(id uuid)
language sql stable
as $$
  select p.id
  from public.properties p
  where p.closed_at is null
    and (
      -- ١) إعلان بإحداثيات: المسافة الدقيقة (كما كان).
      (
        p.lat is not null and p.lng is not null
        and earth_box(ll_to_earth(center_lat, center_lng), radius_km * 1000) @> ll_to_earth(p.lat, p.lng)
        and earth_distance(ll_to_earth(center_lat, center_lng), ll_to_earth(p.lat, p.lng)) <= radius_km * 1000
      )
      -- ٢) إعلان بلا إحداثيات: مطابقة المنطقة/الحى المحفوظة مع النطاق الجغرافى (احتياطى).
      or (
        (p.lat is null or p.lng is null)
        and public.property_area_within(p.province, p.location, p.sub_area, center_lat, center_lng, radius_km)
      )
    )
    and (p_purpose is null or p_purpose = 'all' or p.purpose = p_purpose)
    and (p_type is null or p_type = 'all' or p.type = p_type)
    and (p_provinces is null or p.province = any(p_provinces))
    and (p_regions is null or p.location = any(p_regions))
    and (p_price_min is null or p.price >= p_price_min)
    and (p_price_max is null or p.price <= p_price_max)
    and (p_area_min is null or p.area >= p_area_min)
    and (p_area_max is null or p.area <= p_area_max)
    and (p_min_rooms is null or p.rooms >= p_min_rooms)
    and (
      p_query is null or p_query = '' or
      p.title ilike '%' || public.escape_like(left(p_query, 100)) || '%' or
      p.location ilike '%' || public.escape_like(left(p_query, 100)) || '%' or
      p.type ilike '%' || public.escape_like(left(p_query, 100)) || '%' or
      p.description ilike '%' || public.escape_like(left(p_query, 100)) || '%' or
      p.province ilike '%' || public.escape_like(left(p_query, 100)) || '%'
    )
  order by p.created_at desc, p.id desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

grant execute on function public.properties_in_radius(
  double precision, double precision, double precision, text, text, text[], text[],
  numeric, numeric, numeric, numeric, numeric, text, int, int
) to authenticated;

notify pgrst, 'reload schema';
