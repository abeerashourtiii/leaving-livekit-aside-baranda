-- supabase/migrations/20261206002600_remove_duplicate_legal_card.sql
-- ↔ حذف كارت «مكاتب الاستشارات القانونية العقارية المتخصصة» الأزرق المكرر (رسمة الميزان) من صفحة القائمة، مع إبقاء كارت «احمي استثمارك» كما هو.
--   السبب: migration 20261206000600 أضافت التصنيف legal إلى service_categories *قبل* أن تحوّل كارت «احمي استثمارك» إلى /services/legal، فأنشأ trigger
--   service_category_menu_card_sync (20261130000000) بطاقة نشاط عامة تلقائيًا لنفس المسار فصار الكارت مكررًا.
--   ١) نحذف أى صف menu_items بمسار /services/legal لا يكون كارت «احمي استثمارك» (يُحدَّد بالأيقونة scale أو العنوان — نفس معيار migration 20261130000200).
--   ٢) نمنع الـ trigger من إنشاء بطاقة عامة للتصنيف legal مستقبلًا (كارت «احمي استثمارك» هو بوابته الوحيدة).
--   ٣) التصنيف legal نفسه فى service_categories يبقى سليمًا (قائمة الأنشطة عند إضافة/إدارة المكاتب، باقات الشركات، فلاتر الدليل)؛ ولا تغيير فى السياسات أو الأسعار.
--   idempotent: قابل لإعادة التشغيل.

-- ١) حذف الكارت المكرر (وليس كارت «احمي استثمارك»).
delete from public.menu_items
 where action_type = 'route'
   and btrim(action_value) = '/services/legal'
   and not (
     icon_key = 'scale'
     or regexp_replace(title, '[\u064B-\u065F\u0640]', '', 'g') in ('احمي استثمارك', 'احمى استثمارك', 'وكيلك القانوني', 'وكيلك القانونى')
   );

-- لو كان كارت «احمي استثمارك» ما زال غير موجّه للدليل لأى سبب، نوجّهه (كما فى 20261206000600).
update public.menu_items
   set action_type = 'route', action_value = '/services/legal'
 where (icon_key = 'scale'
        or regexp_replace(title, '[\u064B-\u065F\u0640]', '', 'g') in ('احمي استثمارك', 'احمى استثمارك', 'وكيلك القانوني', 'وكيلك القانونى'))
   and (action_type <> 'route' or btrim(action_value) <> '/services/legal');

-- ٢) الـ trigger لا يُنشئ بطاقة عامة للتصنيف legal (باقى سلوكه كما هو).
create or replace function public.service_category_menu_card_sync()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_route text;
  v_pos integer;
begin
  perform pg_advisory_xact_lock(hashtext('menu_items_order'));
  if tg_op = 'INSERT' then
    -- النشاط legal بوابته كارت «احمي استثمارك» الموجود: لا نُنشئ له بطاقة نشاط عامة مكررة.
    if new.key = 'legal' then
      return new;
    end if;
    v_route := '/services/' || new.key;
    if not exists (select 1 from public.menu_items m where m.action_type = 'route' and btrim(m.action_value) = v_route) then
      -- بعد آخر بطاقة نشاط، وإلا بعد عنوان «الخدمات»، وإلا قبل كارت البث/فى النهاية.
      select max(sort_order) + 1 into v_pos from public.menu_items
       where action_type = 'route' and btrim(action_value) ~ '^/services/[a-z0-9_]+$';
      if v_pos is null then
        select min(sort_order) + 1 into v_pos from public.menu_items where action_type = 'route' and btrim(action_value) = '/services';
      end if;
      if v_pos is null then
        select coalesce(min(sort_order), (select coalesce(max(sort_order), -1) + 1 from public.menu_items)) into v_pos
          from public.menu_items where action_type = 'route' and btrim(action_value) ~ '^/live(/|$|\?)';
      end if;
      update public.menu_items set sort_order = sort_order + 1 where sort_order >= v_pos;
      insert into public.menu_items (
        title, subtitle, color, icon_key, size, action_type, action_value, sort_order,
        image_size, image_fit, text_layout, text_valign, text_halign, font_bold, active
      ) values (
        new.label, null, '#1E5AA8', 'briefcase', 'half', 'route', v_route, v_pos,
        'full', 'cover', 'overlay', 'bottom', 'center', true, true
      );
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if new.label is distinct from old.label then
      -- لا نكتب فوق عنوان عدّله الأدمن يدويًا (نغيّر فقط ما كان مطابقًا للاسم القديم).
      update public.menu_items set title = new.label
       where action_type = 'route' and btrim(action_value) = '/services/' || new.key and title = old.label;
    end if;
    return new;
  else
    delete from public.menu_items where action_type = 'route' and btrim(action_value) = '/services/' || old.key;
    return old;
  end if;
end;
$$;
revoke all on function public.service_category_menu_card_sync() from public, anon, authenticated;

notify pgrst, 'reload schema';
