-- supabase/migrations/20261222010000_ad_space_phone_call.sql
-- ↔ v63: «اتصال هاتفى» كوجهة تحويل ثالثة للمساحة الإعلانية (بجانب واتساب والرابط الخارجى) — قابل لإعادة التشغيل.
--   • الرقم يُخزَّن فى نفس العمود whatsapp_phone (أرقام دولية 8–15 رقمًا)، وعمود جديد contact_kind ('whatsapp' | 'call') يحدّد ماذا يحدث عند الضغط:
--     whatsapp ← محادثة واتساب (السلوك القائم)، call ← فتح تطبيق الاتصال (tel:). الافتراضى 'whatsapp' فلا يتأثر أى طلب/بانر قائم.
--   • دوال جديدة تلفّ القائمة (create_ad_space_order_v3 / request_ad_space_edit_v3) بنفس نمط v2؛ ولا تعديل على أى دالة أو سعر أو سياسة قائمة.
--   • مزامنة: الطلب ← البانر (trigger)، وموافقة طلب التعديل ← الطلب (trigger).
--   • إصدار السياسات 61 (موافقة ضمنية): تحديث نصوص وجهة التحويل لتشمل الاتصال الهاتفى.

alter table public.ad_space_orders add column if not exists contact_kind text not null default 'whatsapp';
alter table public.ad_space_orders drop constraint if exists ad_space_orders_contact_kind_check;
alter table public.ad_space_orders add constraint ad_space_orders_contact_kind_check check (contact_kind in ('whatsapp', 'call'));

alter table public.ad_banners add column if not exists contact_kind text not null default 'whatsapp';
alter table public.ad_banners drop constraint if exists ad_banners_contact_kind_check;
alter table public.ad_banners add constraint ad_banners_contact_kind_check check (contact_kind in ('whatsapp', 'call'));

alter table public.ad_space_edit_requests add column if not exists contact_kind text;   -- null = بلا تغيير
alter table public.ad_space_edit_requests drop constraint if exists ad_space_edit_requests_contact_kind_check;
alter table public.ad_space_edit_requests add constraint ad_space_edit_requests_contact_kind_check check (contact_kind is null or contact_kind in ('whatsapp', 'call'));

grant select (contact_kind) on public.ad_space_orders to authenticated;
grant select (contact_kind) on public.ad_space_edit_requests to authenticated;

-- الطلب ← البانر
create or replace function public.ad_space_sync_contact_kind()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.banner_id is not null then
    update public.ad_banners set contact_kind = new.contact_kind where id = new.banner_id and contact_kind is distinct from new.contact_kind;
  end if;
  return null;
end;
$$;
drop trigger if exists ad_space_orders_sync_contact_kind on public.ad_space_orders;
create trigger ad_space_orders_sync_contact_kind after insert or update of contact_kind, banner_id, status on public.ad_space_orders
  for each row execute function public.ad_space_sync_contact_kind();

-- موافقة طلب التعديل ← الطلب (ومنه إلى البانر عبر الـ trigger أعلاه)
create or replace function public.ad_space_apply_edit_contact_kind()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and new.contact_kind is not null then
    update public.ad_space_orders set contact_kind = new.contact_kind where id = new.order_id;
  end if;
  return null;
end;
$$;
drop trigger if exists ad_space_edits_apply_contact_kind on public.ad_space_edit_requests;
create trigger ad_space_edits_apply_contact_kind after update of status on public.ad_space_edit_requests
  for each row execute function public.ad_space_apply_edit_contact_kind();

-- الإنشاء: الدالة v2 كما هى ثم يُضاف نوع الاتصال داخل نفس المعاملة.
create or replace function public.create_ad_space_order_v3(
  p_image_url text, p_duration_days integer, p_title text default null, p_slot text default 'menu_top',
  p_start_date date default null, p_whatsapp text default null, p_link_url text default null, p_cta text default null,
  p_contact_kind text default null
)
returns public.ad_space_orders
language plpgsql security definer set search_path = public
as $$
declare
  v_row public.ad_space_orders%rowtype;
begin
  if p_contact_kind is not null and p_contact_kind not in ('whatsapp', 'call') then raise exception 'bad_contact_kind'; end if;
  if p_contact_kind = 'call' and coalesce(btrim(p_whatsapp), '') = '' then raise exception 'bad_whatsapp'; end if;
  v_row := public.create_ad_space_order_v2(p_image_url, p_duration_days, p_title, p_slot, p_start_date, p_whatsapp, p_link_url, p_cta);
  if p_contact_kind is not null then
    update public.ad_space_orders set contact_kind = p_contact_kind where id = v_row.id returning * into v_row;
  end if;
  return v_row;
end;
$$;
revoke all on function public.create_ad_space_order_v3(text, integer, text, text, date, text, text, text, text) from public, anon;
grant execute on function public.create_ad_space_order_v3(text, integer, text, text, date, text, text, text, text) to authenticated;

-- التعديل: نفس قواعد v2 (غير المفعّل مباشرة، والمفعّل/المجدول طلب مراجعة).
create or replace function public.request_ad_space_edit_v3(
  p_order_id uuid, p_image_url text default null, p_title text default null, p_link_url text default null,
  p_whatsapp text default null, p_cta text default null, p_contact_kind text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  o public.ad_space_orders%rowtype;
  v_res jsonb;
  v_wa text := p_whatsapp;
begin
  if p_contact_kind is not null and p_contact_kind not in ('whatsapp', 'call') then raise exception 'bad_contact_kind'; end if;
  select * into o from public.ad_space_orders where id = p_order_id for update;
  if not found or o.payer_id is distinct from auth.uid() then raise exception 'not_owner' using errcode = '42501'; end if;
  if p_contact_kind = 'call' and coalesce(btrim(case when p_whatsapp is null then o.whatsapp_phone else p_whatsapp end), '') = '' then
    raise exception 'bad_whatsapp';
  end if;
  -- تغيير نوع الاتصال وحده: نمرّر الرقم الحالى حتى لا تُرفض العملية كأنها بلا تغيير.
  if p_contact_kind is not null and p_image_url is null and p_title is null and p_link_url is null and p_whatsapp is null and p_cta is null then
    v_wa := coalesce(o.whatsapp_phone, '');
  end if;
  v_res := public.request_ad_space_edit_v2(p_order_id, p_image_url, p_title, p_link_url, v_wa, p_cta);
  if p_contact_kind is not null then
    if (v_res ->> 'pending')::boolean then
      update public.ad_space_edit_requests set contact_kind = p_contact_kind where order_id = p_order_id and status = 'pending';
    else
      update public.ad_space_orders set contact_kind = p_contact_kind where id = p_order_id;
    end if;
  end if;
  return v_res;
end;
$$;
revoke all on function public.request_ad_space_edit_v3(uuid, text, text, text, text, text, text) from public, anon;
grant execute on function public.request_ad_space_edit_v3(uuid, text, text, text, text, text, text) to authenticated;

-- الأدمن: نفس الدالة + نوع الاتصال لكل طلب/طلب تعديل (مفاتيح جديدة order_kinds / edit_kinds؛ المفاتيح القديمة كما هى).
create or replace function public.admin_list_ad_space_ctas()
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_object_agg(id, cta_label) from public.ad_space_orders where cta_label is not null), '{}'::jsonb),
    'edits', coalesce((select jsonb_object_agg(id, cta_label) from public.ad_space_edit_requests where cta_label is not null), '{}'::jsonb),
    'order_kinds', coalesce((select jsonb_object_agg(id, contact_kind) from public.ad_space_orders where contact_kind = 'call'), '{}'::jsonb),
    'edit_kinds', coalesce((select jsonb_object_agg(id, contact_kind) from public.ad_space_edit_requests where contact_kind is not null), '{}'::jsonb));
end;
$$;
revoke all on function public.admin_list_ad_space_ctas() from public, anon;
grant execute on function public.admin_list_ad_space_ctas() to authenticated;

insert into public.policy_versions (version) values ('61') on conflict do nothing;

notify pgrst, 'reload schema';
