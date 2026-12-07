-- supabase/migrations/20261206000900_admin_company_tools.sql
-- ↔ لوحة الأدمن — قسم «باقات الشركات» (الشركات والمكاتب): أدوات مراجعة المحتوى + بيانات أوضح لطلبات الاشتراك.
--   • admin_update_company_content: تعديل الأدمن/المشرف (صلاحية «deals») لاسم الشركة/المكتب والوصف والعنوان التفصيلى (شارع/مبنى/دور/وحدة) والهاتفين،
--     بنفس قواعد التحقق فى save_my_company. لا يغيّر الحالة/الاعتماد/الباقة/المحافظة/الحى/النشاط ولا صاحب الحساب.
--   • admin_delete_company_image: حذف صورة مخالفة من معرض الأعمال (تُحذف من Cloudinary تلقائيًا عبر الـ trigger الموجود على company_images).
--   • admin_list_company_orders: يضيف نشاط الشركة ومحافظتها (company_category / company_province) لعرضهما فى بطاقة الطلب.
--   • كل عملية تعديل/حذف صورة تُسجَّل فى admin_audit_log (company_content_update / company_image_delete).
--   • المزايا التلقائية عند «قبول وتفعيل الباقة» موجودة أصلًا فى admin_update_company_order (20261201000000): الباقة السارية تُشتقّ من الطلب النشط فيُظهر الهاتف
--     وحدّ الصور (6/12/18 من company_settings) والترتيب (سوبر: مقدّمة المحافظة، إيليت: مقدّمة كل المحافظات) فورًا، ولمدة period_days (30) تبدأ من التفعيل.
--   • idempotent: create or replace. لا تغيير فى الجداول.

create or replace function public.admin_update_company_content(p_id uuid, p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.companies%rowtype;
  v_name text := regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g');
  v_desc text := btrim(coalesce(p ->> 'description', ''));
  v_street text := nullif(regexp_replace(btrim(coalesce(p ->> 'street', '')), '\s+', ' ', 'g'), '');
  v_phone text := btrim(coalesce(p ->> 'phone', ''));
  v_phone2 text := nullif(btrim(coalesce(p ->> 'phone2', '')), '');
  v_bld text := nullif(btrim(coalesce(p ->> 'building_no', '')), '');
  v_flr text := nullif(btrim(coalesce(p ->> 'floor_no', '')), '');
  v_unit text := nullif(btrim(coalesce(p ->> 'unit_no', '')), '');
  v_actor text;
  v_before jsonb;
begin
  if not public.admin_has_permission('deals') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if char_length(v_name) not between 2 and 120 then raise exception 'bad_name'; end if;
  if char_length(v_desc) not between 10 and 2000 then raise exception 'bad_description'; end if;
  if char_length(coalesce(v_street, '')) > 120 then raise exception 'bad_text'; end if;
  if char_length(regexp_replace(v_phone, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone) > 30 then
    raise exception 'bad_phone';
  end if;
  if v_phone2 is not null and (char_length(regexp_replace(v_phone2, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone2) > 30) then
    raise exception 'bad_phone2';
  end if;
  if char_length(coalesce(v_bld, '')) > 30 or char_length(coalesce(v_flr, '')) > 30 or char_length(coalesce(v_unit, '')) > 30 then
    raise exception 'bad_text';
  end if;

  select * into c from public.companies where id = p_id for update;
  if not found then
    raise exception 'company_not_found';
  end if;
  v_before := jsonb_build_object(
    'name', c.name, 'description', c.description, 'street', c.street, 'building_no', c.building_no, 'floor_no', c.floor_no,
    'unit_no', c.unit_no, 'phone', c.phone, 'phone2', c.phone2
  );

  update public.companies
     set name = v_name, description = v_desc, street = v_street, building_no = v_bld, floor_no = v_flr, unit_no = v_unit,
         phone = v_phone, phone2 = v_phone2, handled_by = auth.uid(), handled_at = now(), updated_at = now()
   where id = p_id;

  select full_name into v_actor from public.profiles where id = auth.uid();
  insert into public.admin_audit_log (actor_id, actor_name, action, target_table, target_id, before, after)
  values (auth.uid(), v_actor, 'company_content_update', 'companies', p_id, v_before,
          jsonb_build_object('name', v_name, 'description', v_desc, 'street', v_street, 'building_no', v_bld, 'floor_no', v_flr,
                             'unit_no', v_unit, 'phone', v_phone, 'phone2', v_phone2));
end;
$$;
revoke all on function public.admin_update_company_content(uuid, jsonb) from public, anon;
grant execute on function public.admin_update_company_content(uuid, jsonb) to authenticated;

create or replace function public.admin_delete_company_image(p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  img public.company_images%rowtype;
  v_actor text;
begin
  if not public.admin_has_permission('deals') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.company_images where id = p_id returning * into img;
  if not found then
    raise exception 'image_not_found';
  end if;
  select full_name into v_actor from public.profiles where id = auth.uid();
  insert into public.admin_audit_log (actor_id, actor_name, action, target_table, target_id, before, after)
  values (auth.uid(), v_actor, 'company_image_delete', 'company_images', p_id, to_jsonb(img), null);
end;
$$;
revoke all on function public.admin_delete_company_image(uuid) from public, anon;
grant execute on function public.admin_delete_company_image(uuid) to authenticated;

-- طلبات الاشتراك: + نشاط الشركة ومحافظتها (باقى الدالة كما هى حرفيًا من 20261123000000_companies_directory.sql).
create or replace function public.admin_list_company_orders()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform public.company_emit_notices(null);
  return coalesce((
    select jsonb_agg(q.x order by q.created_at desc)
      from (
        select o.created_at,
               jsonb_build_object(
                 'id', o.id, 'company_id', o.company_id, 'company_name', coalesce(c.name, o.company_name),
                 'company_category', c.category, 'company_province', c.province,
                 'plan', o.plan, 'price_egp', o.price_egp, 'period_days', o.period_days, 'status', o.status,
                 'payment_method', o.payment_method, 'payment_sender_name', o.payment_sender_name,
                 'payment_contact_phone', o.payment_contact_phone, 'payment_submitted_at', o.payment_submitted_at,
                 'payment_ref', o.payment_ref, 'admin_note', o.admin_note, 'paid_at', o.paid_at,
                 'starts_at', o.starts_at, 'ends_at', o.ends_at, 'created_at', o.created_at,
                 'payer_name', coalesce(p.full_name, o.payer_name), 'payer_phone', coalesce(p.phone_e164, o.payer_phone),
                 'payer_email', coalesce(u.email::text, o.payer_email)
               ) as x
          from public.company_plan_orders o
          left join public.companies c on c.id = o.company_id
          left join public.profiles p on p.id = o.user_id
          left join auth.users u on u.id = o.user_id
      ) q
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_company_orders() from public, anon;
grant execute on function public.admin_list_company_orders() to authenticated;

notify pgrst, 'reload schema';
