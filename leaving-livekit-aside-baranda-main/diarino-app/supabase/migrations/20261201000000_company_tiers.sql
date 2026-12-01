-- supabase/migrations/20261201000000_company_tiers.sql
-- ↔ المرحلة الأولى — «باقات الشركات» الجديدة (برو / سوبر / إيليت) تحل محل باقات الهاتف/الصور/الاثنين (قابل لإعادة التشغيل).
--   • برو 250 ج.م/شهر: الهاتف + معرض صور حتى 6.  • سوبر 500 ج.م/شهر (الأفضل): الهاتف + حتى 12 صورة + مقدمة ترتيب الشركات داخل محافظتها.
--   • إيليت 700 ج.م/شهر: الهاتف + حتى 18 صورة + مقدمة الترتيب داخل محافظتها وعلى مستوى كل المحافظات.
--   • المدة 30 يومًا (company_settings.period_days) **من تفعيل الأدمن** بعد مراجعة السداد (لا قبل) — فى admin_update_company_order.
--     التجديد لنفس الباقة يبدأ من نهاية الباقة السارية (لا يضيع وقت مدفوع)، والترقية لباقة أعلى تسرى من لحظة التفعيل.
--   • الفترة المجانية القائمة (company_settings.free_days = 60 يومًا من اعتماد الشركة) تبقى بمزايا برو (هاتف + 6 صور) — اضبط free_days = 0 من لوحة الأدمن لإلغائها.
--   • عند انتهاء المدة تسقط المزايا تلقائيًا (الدوال تعتمد الوقت الحالى): يُخفى الهاتف والصور وتعود الشركة للترتيب العادى — لا حاجة لمهمة مجدولة.
--   • الترتيب فى list_companies: إيليت أولًا (كل المحافظات)، ثم سوبر **داخل محافظتها** (عند اختيار المحافظة)، ثم الباقى بالأحدث.
--   • الاشتراكات القديمة السارية (phone/photos/both) تُحتسب بمزايا «برو» حتى نهاية مدتها؛ طلباتها غير المسدَّدة (pending_payment) تُلغى،
--     وما قُدّم عليه تأكيد سداد (submitted) يبقى للأدمن ليعتمده أو يرفضه كالمعتاد.
-- ⚠ يلزم نشر الإصدار الجديد من التطبيق؛ النسخ القديمة لا تعرف الباقات الجديدة.

-- ---------------------------------------------------------------------
-- ١) الإعدادات: أسعار وحدود صور الباقات الثلاث (يعدّلها المشرف الرئيسى)
-- ---------------------------------------------------------------------
alter table public.company_settings add column if not exists pro_price_egp numeric(10,2) not null default 250 check (pro_price_egp >= 0);
alter table public.company_settings add column if not exists super_price_egp numeric(10,2) not null default 500 check (super_price_egp >= 0);
alter table public.company_settings add column if not exists elite_price_egp numeric(10,2) not null default 700 check (elite_price_egp >= 0);
alter table public.company_settings add column if not exists pro_max_photos integer not null default 6 check (pro_max_photos between 0 and 50);
alter table public.company_settings add column if not exists super_max_photos integer not null default 12 check (super_max_photos between 0 and 50);
alter table public.company_settings add column if not exists elite_max_photos integer not null default 18 check (elite_max_photos between 0 and 50);

-- ---------------------------------------------------------------------
-- ٢) أنواع الطلبات: الباقات الجديدة + القديمة (للسجل). إلغاء الطلبات القديمة غير المسدَّدة.
-- ---------------------------------------------------------------------
alter table public.company_plan_orders drop constraint if exists company_plan_orders_plan_check;
alter table public.company_plan_orders add constraint company_plan_orders_plan_check
  check (plan in ('phone', 'photos', 'both', 'pro', 'super', 'elite'));

update public.company_plan_orders
   set status = 'cancelled'
 where plan in ('phone', 'photos', 'both') and status = 'pending_payment';

-- ---------------------------------------------------------------------
-- ٣) الباقة السارية للشركة ومزاياها
-- ---------------------------------------------------------------------
create or replace function public.company_tier_rank(p text)
returns integer
language sql immutable
as $$
  select case p when 'elite' then 3 when 'super' then 2 when 'pro' then 1 when 'both' then 1 when 'phone' then 1 when 'photos' then 1 else 0 end;
$$;

-- {tier: pro|super|elite|null, source: paid|free|null, until: timestamptz|null}
create or replace function public.company_tier_info(p_company uuid)
returns jsonb
language plpgsql stable
security definer set search_path = public
as $$
declare
  v_rank integer;
  v_until timestamptz;
  v_approved timestamptz;
  v_free_days integer;
begin
  select max(public.company_tier_rank(o.plan)) into v_rank
    from public.company_plan_orders o
   where o.company_id = p_company and o.status = 'active'
     and o.starts_at is not null and o.starts_at <= now() and o.ends_at > now();
  if v_rank is not null and v_rank > 0 then
    select max(o.ends_at) into v_until
      from public.company_plan_orders o
     where o.company_id = p_company and o.status = 'active' and o.ends_at > now()
       and public.company_tier_rank(o.plan) = v_rank;
    return jsonb_build_object('tier', case v_rank when 3 then 'elite' when 2 then 'super' else 'pro' end, 'source', 'paid', 'until', v_until);
  end if;

  select c.approved_at, s.free_days into v_approved, v_free_days
    from public.companies c cross join public.company_settings s
   where c.id = p_company and s.id = true;
  if v_approved is not null and now() < v_approved + make_interval(days => v_free_days) then
    return jsonb_build_object('tier', 'pro', 'source', 'free', 'until', v_approved + make_interval(days => v_free_days));
  end if;
  return jsonb_build_object('tier', null, 'source', null, 'until', null);
end;
$$;
revoke all on function public.company_tier_info(uuid) from public, anon, authenticated;

create or replace function public.company_active_tier(p_company uuid)
returns text
language sql stable
security definer set search_path = public
as $$ select public.company_tier_info(p_company) ->> 'tier'; $$;
revoke all on function public.company_active_tier(uuid) from public, anon, authenticated;

-- حدّ صور المعرض: الشركة غير المعتمدة = حدّ برو (تجهّز صورها قبل الاعتماد)؛ المعتمدة حسب باقتها السارية؛ بلا باقة = 0 (تُخفى الصور).
create or replace function public.company_max_photos(p_company uuid)
returns integer
language sql stable
security definer set search_path = public
as $$
  select case
           when c.approved_at is null then s.pro_max_photos
           else case public.company_active_tier(c.id)
                  when 'elite' then s.elite_max_photos when 'super' then s.super_max_photos when 'pro' then s.pro_max_photos else 0 end
         end
    from public.companies c cross join public.company_settings s
   where c.id = p_company and s.id = true;
$$;
revoke all on function public.company_max_photos(uuid) from public, anon, authenticated;

-- توافق مع الدوال القديمة: «الهاتف/الصور» صارتا ميزة واحدة تتبع الباقة السارية.
create or replace function public.company_feature_until(p_company uuid, p_feature text)
returns timestamptz
language sql stable
security definer set search_path = public
as $$
  select case
           when c.approved_at is null then null
           else greatest(
             c.approved_at + make_interval(days => s.free_days),
             coalesce((
               select max(o.ends_at) from public.company_plan_orders o
                where o.company_id = c.id and o.status = 'active' and o.starts_at is not null and o.starts_at <= now()
             ), 'epoch'::timestamptz)
           )
         end
    from public.companies c cross join public.company_settings s
   where c.id = p_company and s.id = true;
$$;
create or replace function public.company_feature_active(p_company uuid, p_feature text)
returns boolean
language sql stable
security definer set search_path = public
as $$ select public.company_active_tier(p_company) is not null; $$;
revoke all on function public.company_feature_until(uuid, text) from public, anon, authenticated;
revoke all on function public.company_feature_active(uuid, text) from public, anon, authenticated;

-- حدّ الإدراج على مستوى الجدول حسب الباقة.
create or replace function public.company_images_enforce_limit()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if (select count(*) from public.company_images where company_id = new.company_id) >= coalesce(public.company_max_photos(new.company_id), 0) then
    raise exception 'too_many_images' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.company_images_enforce_limit() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- ٤) الجمهور: الترتيب (إيليت ← سوبر داخل المحافظة ← الباقى) + الإخفاء حسب الباقة
-- ---------------------------------------------------------------------
create or replace function public.list_companies(
  p_category text default null,
  p_province text default null,
  p_region text default null,
  p_search text default null,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  id uuid, category text, name text, logo_url text, province text, region text, description text, created_at timestamptz
)
language plpgsql stable
security definer set search_path = public
as $$
declare
  v_cat text := nullif(btrim(coalesce(p_category, '')), '');
  v_prov text := nullif(btrim(coalesce(p_province, '')), '');
  v_reg text := nullif(btrim(coalesce(p_region, '')), '');
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if v_q is not null then
    v_q := '%' || replace(replace(replace(left(v_q, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return query
    select x.id, x.category, x.name, x.logo_url, x.province, x.region, x.description, x.created_at
      from (
        select c.id, c.category, c.name, c.logo_url, c.province, c.region, left(c.description, 200) as description, c.created_at,
               public.company_active_tier(c.id) as tier
          from public.companies c
         where c.status = 'approved'
           and (v_cat is null or c.category = v_cat)
           and (v_prov is null or c.province = v_prov)
           and (v_reg is null or c.region = v_reg)
           and (v_q is null or c.name ilike v_q)
      ) x
     -- إيليت: مقدمة الترتيب على مستوى كل المحافظات. سوبر: مقدمة الترتيب داخل محافظته (عند عرض محافظة بعينها). برو/بلا باقة: ترتيب عادى.
     order by case
                when x.tier = 'elite' then 0
                when x.tier = 'super' and v_prov is not null and x.province = v_prov then 1
                else 2
              end,
              x.created_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke all on function public.list_companies(text, text, text, text, integer, integer) from public;
grant execute on function public.list_companies(text, text, text, text, integer, integer) to anon, authenticated;

create or replace function public.get_company(p_id uuid)
returns jsonb
language plpgsql stable
security definer set search_path = public
as $$
declare
  c public.companies%rowtype;
  v_uid uuid := auth.uid();
  v_admin boolean := public.admin_has_permission('deals');
  v_tier text;
  v_visible boolean;
  v_limit integer;
begin
  select * into c from public.companies where id = p_id;
  if not found then
    return null;
  end if;
  -- الشركة غير المعتمدة لا يراها إلا صاحبها أو الأدمن (معاينة).
  if c.status <> 'approved' and not v_admin and (v_uid is null or c.owner_id <> v_uid) then
    return null;
  end if;

  v_tier := public.company_active_tier(c.id);
  v_visible := v_tier is not null or v_admin;
  -- الأدمن يعاين كل الصور؛ الجمهور يرى فقط حتى حدّ باقة الشركة (الزائد يُخفى لحين الترقية/التجديد).
  v_limit := case when v_admin then 1000 else coalesce(public.company_max_photos(c.id), 0) end;

  return jsonb_build_object(
    'id', c.id,
    'category', c.category,
    'name', c.name,
    'description', c.description,
    'logo_url', c.logo_url,
    'province', c.province,
    'region', c.region,
    'building_no', c.building_no,
    'floor_no', c.floor_no,
    'unit_no', c.unit_no,
    'status', c.status,
    'phone_visible', v_visible,
    'photos_visible', v_visible and v_limit > 0,
    'phone', case when v_visible then c.phone else null end,
    'phone2', case when v_visible then c.phone2 else null end,
    'images', case when v_visible then coalesce((
        select jsonb_agg(jsonb_build_object('id', q.id, 'url', q.url) order by q.sort_order, q.created_at)
          from (
            select i.id, i.url, i.sort_order, i.created_at
              from public.company_images i where i.company_id = c.id
             order by i.sort_order, i.created_at
             limit v_limit
          ) q
      ), '[]'::jsonb) else '[]'::jsonb end,
    'created_at', c.created_at
  );
end;
$$;
revoke all on function public.get_company(uuid) from public;
grant execute on function public.get_company(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- ٥) المالك: شركتى (مع الباقة السارية وحدّ الصور) + الحفظ
-- ---------------------------------------------------------------------
create or replace function public.get_my_company()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  c public.companies%rowtype;
  s public.company_settings%rowtype;
  v_info jsonb;
begin
  if v_uid is null then
    return null;
  end if;
  perform public.company_emit_notices(v_uid);

  select * into c from public.companies where owner_id = v_uid;
  if not found then
    return null;
  end if;
  select * into s from public.company_settings where id = true;
  v_info := public.company_tier_info(c.id);

  return jsonb_build_object(
    'id', c.id,
    'category', c.category,
    'name', c.name,
    'description', c.description,
    'logo_url', c.logo_url,
    'province', c.province,
    'region', c.region,
    'manager_name', c.manager_name,
    'phone', c.phone,
    'phone2', c.phone2,
    'building_no', c.building_no,
    'floor_no', c.floor_no,
    'unit_no', c.unit_no,
    'tax_card_no', c.tax_card_no,
    'commercial_register_no', c.commercial_register_no,
    'status', c.status,
    'reject_reason', c.reject_reason,
    'approved_at', c.approved_at,
    'created_at', c.created_at,
    'images', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'url', i.url) order by i.sort_order, i.created_at)
          from public.company_images i where i.company_id = c.id
      ), '[]'::jsonb),
    'free_until', case when c.approved_at is null then null else c.approved_at + make_interval(days => s.free_days) end,
    'phone_until', public.company_feature_until(c.id, 'phone'),
    'photos_until', public.company_feature_until(c.id, 'photos'),
    'phone_active', (v_info ->> 'tier') is not null,
    'photos_active', (v_info ->> 'tier') is not null and public.company_max_photos(c.id) > 0,
    'tier', v_info -> 'tier',
    'tier_source', v_info -> 'source',
    'tier_until', v_info -> 'until',
    'max_photos', coalesce(public.company_max_photos(c.id), 0),
    'orders', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', o.id, 'plan', o.plan, 'price_egp', o.price_egp, 'status', o.status, 'period_days', o.period_days,
                 'starts_at', o.starts_at, 'ends_at', o.ends_at, 'payer_note', o.payer_note, 'created_at', o.created_at,
                 'payment_method', o.payment_method, 'payment_sender_name', o.payment_sender_name,
                 'payment_contact_phone', o.payment_contact_phone
               ) order by o.created_at desc)
          from (select * from public.company_plan_orders x where x.company_id = c.id order by x.created_at desc limit 12) o
      ), '[]'::jsonb),
    'settings', jsonb_build_object(
      'free_days', s.free_days, 'period_days', s.period_days, 'phone_price_egp', s.phone_price_egp,
      'photos_price_egp', s.photos_price_egp, 'both_price_egp', s.both_price_egp, 'max_photos', s.max_photos,
      'pro_price_egp', s.pro_price_egp, 'super_price_egp', s.super_price_egp, 'elite_price_egp', s.elite_price_egp,
      'pro_max_photos', s.pro_max_photos, 'super_max_photos', s.super_max_photos, 'elite_max_photos', s.elite_max_photos
    )
  );
end;
$$;
revoke all on function public.get_my_company() from public, anon;
grant execute on function public.get_my_company() to authenticated;

create or replace function public.save_my_company(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  s public.company_settings%rowtype;
  c public.companies%rowtype;
  v_new boolean;
  v_cat text := btrim(coalesce(p ->> 'category', ''));
  v_name text := regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g');
  v_desc text := btrim(coalesce(p ->> 'description', ''));
  v_logo text := btrim(coalesce(p ->> 'logo_url', ''));
  v_prov text := btrim(coalesce(p ->> 'province', ''));
  v_reg text := btrim(coalesce(p ->> 'region', ''));
  v_mgr text := regexp_replace(btrim(coalesce(p ->> 'manager_name', '')), '\s+', ' ', 'g');
  v_phone text := btrim(coalesce(p ->> 'phone', ''));
  v_phone2 text := nullif(btrim(coalesce(p ->> 'phone2', '')), '');
  v_bld text := nullif(btrim(coalesce(p ->> 'building_no', '')), '');
  v_flr text := nullif(btrim(coalesce(p ->> 'floor_no', '')), '');
  v_unit text := nullif(btrim(coalesce(p ->> 'unit_no', '')), '');
  v_tax text := nullif(btrim(coalesce(p ->> 'tax_card_no', '')), '');
  v_reg_no text := nullif(btrim(coalesce(p ->> 'commercial_register_no', '')), '');
  v_has_images boolean := jsonb_typeof(p -> 'images') = 'array';
  v_urls text[] := '{}';
  v_existing text[];
  v_max integer;
  i integer;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into s from public.company_settings where id = true;

  -- ↔ النشاط = تصنيف موجود فى service_categories وفعّال (أو هو تصنيف الشركة الحالى لو الأدمن أخفاه لاحقًا فلا يُرفض تعديل بياناتها).
  if not exists (
       select 1 from public.service_categories sc
        where sc.key = v_cat
          and (sc.active or exists (select 1 from public.companies cc where cc.owner_id = v_uid and cc.category = v_cat))
     ) then
    raise exception 'bad_category';
  end if;
  if char_length(v_name) not between 2 and 120 then raise exception 'bad_name'; end if;
  if char_length(v_desc) not between 10 and 2000 then raise exception 'bad_description'; end if;
  if v_logo !~ '^https://' or char_length(v_logo) > 1000 then raise exception 'bad_logo'; end if;
  if char_length(v_prov) not between 1 and 80 then raise exception 'bad_province'; end if;
  if char_length(v_reg) not between 1 and 120 then raise exception 'bad_region'; end if;
  if char_length(v_mgr) not between 2 and 120 then raise exception 'bad_manager'; end if;
  if char_length(regexp_replace(v_phone, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone) > 30 then
    raise exception 'bad_phone';
  end if;
  if v_phone2 is not null and (char_length(regexp_replace(v_phone2, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone2) > 30) then
    raise exception 'bad_phone2';
  end if;
  if char_length(coalesce(v_bld, '')) > 30 or char_length(coalesce(v_flr, '')) > 30 or char_length(coalesce(v_unit, '')) > 30
     or char_length(coalesce(v_tax, '')) > 60 or char_length(coalesce(v_reg_no, '')) > 60 then
    raise exception 'bad_text';
  end if;

  if v_has_images then
    select coalesce(array_agg(q.u order by q.ord), '{}') into v_urls
      from (
        select btrim(t.x) as u, min(t.ord) as ord
          from jsonb_array_elements_text(p -> 'images') with ordinality as t(x, ord)
         where btrim(t.x) ~ '^https://' and char_length(btrim(t.x)) <= 1000
         group by btrim(t.x)
      ) q;
  end if;

  select * into c from public.companies where owner_id = v_uid for update;
  v_new := not found;

  -- حدّ الصور حسب الباقة السارية (الشركة الجديدة/غير المعتمدة = حدّ برو). لا يمنع إعادة حفظ معرض أكبر من الحدّ بعد انتهاء الباقة
  -- طالما لا تُضاف صور (التقليص دائمًا مسموح).
  v_max := case when v_new then s.pro_max_photos else coalesce(public.company_max_photos(c.id), 0) end;
  if v_has_images and coalesce(array_length(v_urls, 1), 0) > v_max then
    if v_new or coalesce(array_length(v_urls, 1), 0) > (select count(*) from public.company_images where company_id = c.id) then
      raise exception 'too_many_images';
    end if;
  end if;

  if v_new then
    insert into public.companies (
      owner_id, category, name, description, logo_url, province, region, manager_name, phone, phone2,
      building_no, floor_no, unit_no, tax_card_no, commercial_register_no
    ) values (
      v_uid, v_cat, v_name, v_desc, v_logo, v_prov, v_reg, v_mgr, v_phone, v_phone2,
      v_bld, v_flr, v_unit, v_tax, v_reg_no
    ) returning * into c;
  else
    update public.companies
       set category = v_cat, name = v_name, description = v_desc, logo_url = v_logo, province = v_prov, region = v_reg,
           manager_name = v_mgr, phone = v_phone, phone2 = v_phone2, building_no = v_bld, floor_no = v_flr, unit_no = v_unit,
           tax_card_no = v_tax, commercial_register_no = v_reg_no,
           status = case when status = 'rejected' then 'pending' else status end,
           reject_reason = case when status = 'rejected' then null else reject_reason end,
           updated_at = now()
     where id = c.id
     returning * into c;
  end if;

  if v_has_images then
    select coalesce(array_agg(url), '{}') into v_existing from public.company_images where company_id = c.id;
    -- صور جديدة؟ تتطلب باقة سارية (أو شركة لم تُعتمد بعد: الفترة المجانية لم تبدأ).
    if exists (select 1 from unnest(v_urls) u where not (u = any (v_existing)))
       and c.approved_at is not null
       and not public.company_feature_active(c.id, 'photos') then
      raise exception 'photos_inactive';
    end if;

    delete from public.company_images where company_id = c.id and not (url = any (v_urls));
    for i in 1 .. coalesce(array_length(v_urls, 1), 0) loop
      update public.company_images set sort_order = i where company_id = c.id and url = v_urls[i];
      if not found then
        insert into public.company_images (company_id, owner_id, url, sort_order) values (c.id, v_uid, v_urls[i], i);
      end if;
    end loop;
  end if;

  return public.get_my_company();
end;
$$;
revoke all on function public.save_my_company(jsonb) from public, anon;
grant execute on function public.save_my_company(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- ٦) الاشتراك: إنشاء طلب باقة (برو/سوبر/إيليت)
--    طلب مفتوح قائم: «تم إرسال تأكيد السداد» أو نفس الباقة ← يُعاد كما هو؛ باقة أخرى بانتظار السداد ← تُلغى ويُنشأ الطلب الجديد.
-- ---------------------------------------------------------------------
create or replace function public.create_company_plan_order(p_plan text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  s public.company_settings%rowtype;
  c public.companies%rowtype;
  v_price numeric;
  v_name text;
  v_phone text;
  v_email text;
  v_row public.company_plan_orders%rowtype;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_plan not in ('pro', 'super', 'elite') then
    raise exception 'bad_plan';
  end if;
  select * into c from public.companies where owner_id = v_uid;
  if not found then
    raise exception 'no_company';
  end if;
  if c.status <> 'approved' then
    raise exception 'company_not_approved';
  end if;

  select * into v_row from public.company_plan_orders
   where user_id = v_uid and status in ('pending_payment', 'submitted')
   order by created_at desc limit 1;
  if found then
    if v_row.status = 'submitted' or v_row.plan = p_plan then
      return jsonb_build_object('id', v_row.id, 'plan', v_row.plan, 'price_egp', v_row.price_egp,
                                'period_days', v_row.period_days, 'status', v_row.status, 'company_name', v_row.company_name);
    end if;
    update public.company_plan_orders set status = 'cancelled' where id = v_row.id and status = 'pending_payment';
  end if;

  select * into s from public.company_settings where id = true;
  v_price := case p_plan when 'pro' then s.pro_price_egp when 'super' then s.super_price_egp else s.elite_price_egp end;

  select p.full_name, p.phone_e164, u.email::text into v_name, v_phone, v_email
    from public.profiles p left join auth.users u on u.id = p.id where p.id = v_uid;

  insert into public.company_plan_orders (company_id, user_id, company_name, payer_name, payer_phone, payer_email, plan, price_egp, period_days)
  values (c.id, v_uid, c.name, v_name, v_phone, v_email, p_plan, v_price, s.period_days)
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'plan', v_row.plan, 'price_egp', v_row.price_egp,
                            'period_days', v_row.period_days, 'status', v_row.status, 'company_name', v_row.company_name);
end;
$$;
revoke all on function public.create_company_plan_order(text) from public, anon;
grant execute on function public.create_company_plan_order(text) to authenticated;

-- ---------------------------------------------------------------------
-- ٧) تفعيل الأدمن: المدة تبدأ **من لحظة التفعيل** (بعد مراجعة السداد) أو من نهاية باقة سارية من نفس النوع (تجديد)
-- ---------------------------------------------------------------------
create or replace function public.admin_update_company_order(
  p_id uuid, p_status text, p_payment_ref text default null, p_admin_note text default null
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_order public.company_plan_orders%rowtype;
  c public.companies%rowtype;
  v_prev_end timestamptz;
  v_start timestamptz;
begin
  if not public.admin_has_permission('deals') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_status not in ('pending_payment', 'submitted', 'active', 'rejected', 'cancelled') then
    raise exception 'bad_status';
  end if;
  select * into v_order from public.company_plan_orders where id = p_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;

  if p_status = 'active' then
    if v_order.status = 'active' then
      update public.company_plan_orders
         set payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
             admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
             handled_by = auth.uid(), handled_at = now()
       where id = p_id;
      return;
    end if;
    select * into c from public.companies where id = v_order.company_id;
    if not found then
      raise exception 'company_unavailable';
    end if;
    if c.approved_at is null then
      raise exception 'company_not_approved';
    end if;
    select max(x.ends_at) into v_prev_end from public.company_plan_orders x
     where x.company_id = c.id and x.plan = v_order.plan and x.status = 'active' and x.ends_at > now() and x.id <> p_id;
    v_start := greatest(now(), coalesce(v_prev_end, now()));
    update public.company_plan_orders
       set status = 'active', paid_at = coalesce(paid_at, now()),
           starts_at = v_start, ends_at = v_start + make_interval(days => v_order.period_days),
           payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
           admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
           handled_by = auth.uid(), handled_at = now()
     where id = p_id;
  else
    update public.company_plan_orders
       set status = p_status,
           payment_ref = coalesce(nullif(p_payment_ref, ''), payment_ref),
           admin_note = coalesce(nullif(p_admin_note, ''), admin_note),
           handled_by = auth.uid(), handled_at = now()
     where id = p_id;
  end if;
end;
$$;
revoke all on function public.admin_update_company_order(uuid, text, text, text) from public, anon;
grant execute on function public.admin_update_company_order(uuid, text, text, text) to authenticated;

create or replace function public.notify_company_plan_activation()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_what text;
begin
  if new.status is distinct from 'active' or new.user_id is null then return new; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from 'active' then return new; end if;
  v_what := case new.plan
    when 'pro' then 'باقة برو'
    when 'super' then 'باقة سوبر'
    when 'elite' then 'باقة إيليت'
    when 'phone' then 'إظهار رقم الهاتف'
    when 'photos' then 'معرض صور الأعمال'
    else 'إظهار الهاتف ومعرض الصور'
  end;
  insert into public.notifications (recipient_id, actor_id, category, text)
  values (new.user_id, null, 'approval',
          'تم تفعيل اشتراك ' || v_what || ' لشركتك «' || coalesce(new.company_name, '') || '» من '
          || to_char(new.starts_at at time zone 'Africa/Cairo', 'YYYY-MM-DD') || ' حتى '
          || to_char(new.ends_at at time zone 'Africa/Cairo', 'YYYY-MM-DD') || '.');
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.notify_company_plan_activation() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- ٨) إشعارات قرب الانتهاء/الانتهاء (باقة واحدة بدل ميزتين) + إنهاء الطلبات المنتهية
-- ---------------------------------------------------------------------
create or replace function public.company_emit_notices(p_uid uuid default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.companies%rowtype;
  s public.company_settings%rowtype;
  v_until timestamptz;
  v_free_end timestamptz;
  v_stage text;
  v_key text;
  v_end text;
  v_text text;
begin
  select * into s from public.company_settings where id = true;

  for c in
    select * from public.companies
     where status = 'approved' and approved_at is not null and (p_uid is null or owner_id = p_uid)
  loop
    v_free_end := c.approved_at + make_interval(days => s.free_days);
    v_until := public.company_feature_until(c.id, 'phone');
    continue when v_until is null;

    v_stage := case
      when now() >= v_until and now() < v_until + interval '30 days' then 'end'
      when now() < v_until and now() >= v_until - interval '3 days' then 'pre3'
      when now() < v_until and now() >= v_until - interval '7 days' then 'pre7'
      else null
    end;
    continue when v_stage is null;

    v_key := 'plan:' || to_char(v_until at time zone 'UTC', 'YYYYMMDD') || ':' || v_stage;
    insert into public.company_notices (company_id, milestone) values (c.id, v_key)
    on conflict (company_id, milestone) do nothing;
    continue when not found;

    v_end := to_char(v_until at time zone 'Africa/Cairo', 'YYYY-MM-DD');
    v_text := case
      when v_stage = 'end' and v_until <= v_free_end then
        'انتهت الفترة المجانية لشركتك «' || c.name || '». تم إخفاء رقم الهاتف والصور عن الزوار — اشترك في إحدى باقات الشركات من صفحة «إدارة الحساب» ليعودا للظهور.'
      when v_stage = 'end' then
        'انتهى اشتراك باقة شركتك «' || c.name || '». تم إخفاء رقم الهاتف والصور وعادت الشركة للترتيب العادي — جدّد الاشتراك من صفحة «إدارة الحساب».'
      when v_until <= v_free_end then
        'تنتهي الفترة المجانية لشركتك «' || c.name || '» بتاريخ ' || v_end || '. اشترك في إحدى باقات الشركات من صفحة «إدارة الحساب» لاستمرار الظهور.'
      else
        'ينتهي اشتراك باقة شركتك «' || c.name || '» بتاريخ ' || v_end || '. جدّد الاشتراك من صفحة «إدارة الحساب».'
    end;

    begin
      insert into public.notifications (recipient_id, actor_id, category, text)
      values (c.owner_id, null, 'approval', v_text);
    exception when others then
      raise warning 'company notice failed: %', sqlerrm;
    end;
  end loop;

  update public.company_plan_orders
     set status = 'expired'
   where status = 'active' and ends_at < now() and (p_uid is null or user_id = p_uid);
end;
$$;
revoke all on function public.company_emit_notices(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- ٩) الأدمن: قائمة الشركات مع الباقة السارية
-- ---------------------------------------------------------------------
create or replace function public.admin_list_companies()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  s public.company_settings%rowtype;
begin
  if not public.admin_has_permission('deals') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into s from public.company_settings where id = true;
  perform public.company_emit_notices(null);
  return coalesce((
    select jsonb_agg(q.x order by q.created_at desc)
      from (
        select c.created_at,
               jsonb_build_object(
                 'id', c.id, 'owner_id', c.owner_id, 'category', c.category, 'name', c.name, 'description', c.description,
                 'logo_url', c.logo_url, 'province', c.province, 'region', c.region, 'manager_name', c.manager_name,
                 'phone', c.phone, 'phone2', c.phone2, 'building_no', c.building_no, 'floor_no', c.floor_no, 'unit_no', c.unit_no,
                 'tax_card_no', c.tax_card_no, 'commercial_register_no', c.commercial_register_no,
                 'status', c.status, 'reject_reason', c.reject_reason, 'admin_note', c.admin_note,
                 'approved_at', c.approved_at, 'created_at', c.created_at,
                 'owner_name', p.full_name, 'owner_phone', p.phone_e164, 'owner_email', u.email::text,
                 'free_until', case when c.approved_at is null then null else c.approved_at + make_interval(days => s.free_days) end,
                 'phone_until', public.company_feature_until(c.id, 'phone'),
                 'photos_until', public.company_feature_until(c.id, 'photos'),
                 'tier', public.company_tier_info(c.id) -> 'tier',
                 'tier_source', public.company_tier_info(c.id) -> 'source',
                 'images', coalesce((
                     select jsonb_agg(jsonb_build_object('id', i.id, 'url', i.url) order by i.sort_order, i.created_at)
                       from public.company_images i where i.company_id = c.id
                   ), '[]'::jsonb)
               ) as x
          from public.companies c
          left join public.profiles p on p.id = c.owner_id
          left join auth.users u on u.id = c.owner_id
      ) q
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_companies() from public, anon;
grant execute on function public.admin_list_companies() to authenticated;

notify pgrst, 'reload schema';
