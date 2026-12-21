-- supabase/migrations/20261220000000_menu_v58_retire_ad_space_2_policy_58.sql
-- ↔ تصميم v58 لصفحة القائمة + إلغاء «المساحة الإعلانية الثانية» نهائيًا + سياسات 58 (موافقة ضمنية). قابل لإعادة التشغيل.
--   ١) menu_items: تعطيل كارتى «إدارة الحساب» (account_circle) و«المساحة الإعلانية الثانية» (ad_space_2)، وتحديث النص الفرعى لـ«انشر عقارك» (بالفيديو والصورة).
--   ٢) المساحة الثانية: لا حجوزات ولا تعديلات جديدة (trigger)، وإلغاء الطلبات غير المسددة فقط؛ السجلات المسدَّدة/المفعّلة/القديمة تبقى كما هى (للاطلاع/الأرشفة)
--      بلا عرض فى التطبيق (لا مكان لعرضها بعد حذف الصف) — راجع الاستعلام فى docs/menu-v58.md لمعالجتها يدويًا (تمديد/نقل للأولى/استرداد).
--   ٣) إصدار السياسات 58.

-- ١) القائمة
update public.menu_items set active = false where icon_key in ('account_circle', 'ad_space_2') and active is distinct from false;
update public.menu_items set subtitle = 'بالفيديو والصورة'
 where action_value ~ '^/publish/create-listing' and subtitle is distinct from 'بالفيديو والصورة';

-- ٢) المساحة الإعلانية الثانية (slot = 'menu_beside_account')
create or replace function public.ad_space_block_retired_slot()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if new.slot = 'menu_beside_account' then
    raise exception 'slot_retired' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists ad_space_orders_block_retired_slot on public.ad_space_orders;
create trigger ad_space_orders_block_retired_slot before insert on public.ad_space_orders
  for each row execute function public.ad_space_block_retired_slot();

-- لا طلبات تعديل لطلبات المساحة الثانية (تُرفض عند الإنشاء)
create or replace function public.ad_space_block_retired_slot_edit()
returns trigger
language plpgsql set search_path = public
as $$
begin
  if exists (select 1 from public.ad_space_orders o where o.id = new.order_id and o.slot = 'menu_beside_account') then
    raise exception 'slot_retired' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists ad_space_edits_block_retired_slot on public.ad_space_edit_requests;
create trigger ad_space_edits_block_retired_slot before insert on public.ad_space_edit_requests
  for each row execute function public.ad_space_block_retired_slot_edit();

-- الطلبات غير المسدَّدة للمساحة الثانية تُلغى (لم يُدفع شىء). المسدَّد/المفعّل يبقى بلا لمس.
update public.ad_space_orders set status = 'cancelled'
 where slot = 'menu_beside_account' and status = 'pending_payment';

-- ٣) السياسات
insert into public.policy_versions (version) values ('58') on conflict do nothing;

notify pgrst, 'reload schema';
