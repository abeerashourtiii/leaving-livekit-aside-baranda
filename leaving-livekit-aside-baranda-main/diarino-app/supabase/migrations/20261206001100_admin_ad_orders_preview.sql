-- supabase/migrations/20261206001100_admin_ad_orders_preview.sql
-- ↔ «باقات الإعلانات» فى لوحة الأدمن: معاينة الإعلانات المختارة داخل كل طلب قبل القبول — صورة مصغّرة + السعر + رابط فيديو الريل.
--   admin_list_ad_package_orders (صلاحية deals) تضيف لكل عنصر: thumb (غلاف الإعلان أو أول صورة)، video_url (أول فيديو فى media)، price.
--   باقى الدالة كما هى حرفيًا من 20261202000000_ad_packages.sql. idempotent: create or replace. لا تغيير فى الجداول.
create or replace function public.admin_list_ad_package_orders()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.admin_has_permission('deals') then raise exception 'forbidden' using errcode = '42501'; end if;
  perform public.ad_package_process(true);
  return coalesce((
    select jsonb_agg(q.j order by q.created_at desc)
      from (
        select o.created_at,
               jsonb_build_object(
                 'id', o.id, 'user_id', o.user_id, 'tier', o.tier, 'qty', o.qty, 'days', o.days, 'price_egp', o.price_egp,
                 'status', o.status, 'payer_name', o.payer_name, 'payer_phone', o.payer_phone, 'payer_email', o.payer_email,
                 'payment_method', o.payment_method, 'payment_sender_name', o.payment_sender_name,
                 'payment_contact_phone', o.payment_contact_phone, 'payment_submitted_at', o.payment_submitted_at,
                 'payment_ref', o.payment_ref, 'admin_note', o.admin_note, 'created_at', o.created_at,
                 'approved_at', o.approved_at, 'expires_at', o.expires_at,
                 'items', coalesce((
                   select jsonb_agg(jsonb_build_object(
                            'id', i.id, 'property_id', i.property_id, 'title', coalesce(pr.title, ''), 'province', i.province,
                            'location', i.location, 'status', i.status, 'want_start', i.want_start,
                            'starts_at', i.starts_at, 'ends_at', i.ends_at,
                            'price', pr.price,
                            'thumb', coalesce(nullif(pr.cover_image, ''), (
                                       select m.e ->> 'url' from jsonb_array_elements(case when jsonb_typeof(pr.media) = 'array' then pr.media else '[]'::jsonb end) as m(e)
                                        where m.e ->> 'type' = 'image' limit 1)),
                            'video_url', (
                                       select m.e ->> 'url' from jsonb_array_elements(case when jsonb_typeof(pr.media) = 'array' then pr.media else '[]'::jsonb end) as m(e)
                                        where m.e ->> 'type' = 'video' limit 1)
                          ) order by i.created_at)
                     from public.ad_package_items i left join public.properties pr on pr.id = i.property_id
                    where i.order_id = o.id
                 ), '[]'::jsonb)
               ) as j
          from public.ad_package_orders o
         order by o.created_at desc limit 300
      ) q
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_list_ad_package_orders() from public, anon;
grant execute on function public.admin_list_ad_package_orders() to authenticated;

notify pgrst, 'reload schema';
