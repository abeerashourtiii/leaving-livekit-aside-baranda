-- supabase/migrations/20261130000000_menu_bento_services.sql
-- ↔ إعادة تصميم صفحة «القائمة» (Bento Grid) — الترتيب المخزّن فى menu_items + service_categories (idempotent: تشغيله أكثر من مرة آمن).
--   الترتيب النهائى من الأعلى (يُفرض هنا فى بيانات القاعدة كى لا يطغى أى ترتيب قديم مخزّن):
--     0 انشر عقارك (half) · 1 اطلب عقارك (half) · 2 ابحث عن عقار (tall)            ← صف الأعلى كما هو (بدون تغيير)
--     3 إدارة الحساب (half) · 4 الإعدادات (half)                                      ← صف واحد متجاور
--     5 احمي استثمارك (full)                                                          ← صف مستقل بعرض كامل
--     6 «الخدمات» (عنوان القسم فقط — لم يعد حاوية/شريطًا متحركًا)
--     7..11 بطاقات الأنشطة الخمس: التطوير العقارى (tall) · التسويق العقارى (half) · التشطيبات والديكور (half) · لوازم الكهرباء والسباكة والدهانات (half) ·
--           الونش ونقل الأثاث (half)  ← كارت طويل بجانبه كارتان، ثم كارتان متجاوران (Bento غير متماثل)
--     ثم أى كروت أخرى أضافها الأدمن، ثم كارت «اطلع اللايف» (يظل مخفيًا ما دامت ميزة البث معطّلة).
--   ١) حذف نهائى لبطاقات Repoo و«ونش ونقل أثاث» و«لوازم السباكة والكهرباء» من menu_items (تختفى من الصفحة ومن لوحة الأدمن).
--   ٢) أحجام إدارة الحساب/الإعدادات (half) واحمي استثمارك (full)؛ وصف «الخدمات» = العنوان فقط.
--   ٣) بطاقة لكل تصنيف فى menu_items (action_value = /services/<key>) — الحجم والترتيب والتفعيل والعنوان والصورة تُدار من «أيقونات صفحة القائمة»،
--      والضغط يفتح دليل الشركات المسجّلة تحت النشاط (/services/<key>) بنفس الوظيفة السابقة.
--   ٤) ترتيب التصنيفات: التطوير ← التسويق ← التشطيبات ← اللوازم ← الونش (قائمة «نشاط الشركة» تتبع نفس الترتيب).
--   ٥) triggers على service_categories: تصنيف جديد = بطاقة جديدة تلقائيًا بعد آخر بطاقة؛ تعديل اسم التصنيف يحدّث عنوان بطاقته إن لم يغيّره الأدمن؛
--      حذف التصنيف يحذف بطاقته.
--   ⚠ يلزم نشر الإصدار الجديد من التطبيق (ويب/APK/آيفون) — النسخ القديمة تعرض الصف الجديد كبطاقات عادية بلا تصميم Bento.

-- ---------------------------------------------------------------------
-- ١) حذف البطاقات الثلاث نهائيًا
-- ---------------------------------------------------------------------
delete from public.menu_items
 where regexp_replace(lower(title), '[\u064B-\u065F\u0640]', '', 'g') in ('repoo', 'ونش ونقل أثاث', 'ونش ونقل اثاث', 'لوازم السباكة والكهرباء')
    or icon_key in ('crane_truck', 'plumbing_electric')
    or (icon_key = 'building' and (lower(title) like '%repoo%' or lower(action_value) like '%repoo%'));

-- ---------------------------------------------------------------------
-- ٢) الأحجام: صف الأعلى + إدارة الحساب/الإعدادات + احمي استثمارك
-- ---------------------------------------------------------------------
update public.menu_items set size = 'half' where action_type = 'route' and btrim(action_value) in ('/publish/create-listing', '/publish/create-request') and size <> 'half';
update public.menu_items set size = 'tall' where action_type = 'route' and btrim(action_value) = '/(tabs)/search' and size <> 'tall';
-- إدارة الحساب كانت «دائرية» بجانب احمي استثمارك؛ صارت نصفًا بجانب الإعدادات (يعرض التطبيق صورة المستخدم داخل الخانة كما كان).
update public.menu_items set size = 'half' where (icon_key = 'account_circle' or (action_type = 'route' and btrim(action_value) = '/(tabs)/account')) and size <> 'half';
update public.menu_items set size = 'half' where action_type = 'route' and btrim(action_value) = '/settings' and size <> 'half';
update public.menu_items set size = 'full'
 where (icon_key = 'scale' or regexp_replace(title, '[\u064B-\u065F\u0640]', '', 'g') in ('احمي استثمارك', 'احمى استثمارك', 'وكيلك القانوني', 'وكيلك القانونى'))
   and size <> 'full';

-- ---------------------------------------------------------------------
-- ٣) عنوان «الخدمات»: صف واحد (action_value = /services)، عرض كامل. يُعاد إنشاؤه لو حُذف، ويُحذف أى تكرار.
-- ---------------------------------------------------------------------
do $$
declare v_svc uuid;
begin
  select id into v_svc from public.menu_items
   where action_type = 'route' and btrim(action_value) = '/services'
   order by sort_order, id limit 1;
  if v_svc is not null then
    delete from public.menu_items where action_type = 'route' and btrim(action_value) = '/services' and id <> v_svc;
    update public.menu_items set action_type = 'route', action_value = '/services', size = 'full' where id = v_svc;
  else
    insert into public.menu_items (title, subtitle, color, icon_key, size, action_type, action_value, sort_order)
    values ('الخدمات', null, '#1E5AA8', 'star', 'full', 'route', '/services', 6);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- ٤) ترتيب التصنيفات (قائمة نشاط الشركة + الاحتياطى): التطوير ← التسويق ← التشطيبات ← اللوازم ← الونش، وأى تصنيف آخر بعدها.
-- ---------------------------------------------------------------------
update public.service_categories set sort_order = case key
    when 'development' then 0 when 'marketing' then 1 when 'finishing' then 2 when 'supplies' then 3 when 'moving' then 4
    else greatest(sort_order, 5) end
 where key in ('development', 'marketing', 'finishing', 'supplies', 'moving') or sort_order < 5;

-- ---------------------------------------------------------------------
-- ٥) بطاقة لكل تصنيف (لو لا توجد). الصورة: null = صورة التصنيف (الأدمن) ثم الصورة المضمّنة فى التطبيق بنفس المفتاح.
-- ---------------------------------------------------------------------
insert into public.menu_items (
  title, subtitle, color, icon_key, size, action_type, action_value, sort_order,
  image_size, image_fit, text_layout, text_valign, text_halign, font_bold, active
)
select c.label, null, '#1E5AA8',
       case c.key when 'development' then 'home' when 'marketing' then 'megaphone' when 'finishing' then 'briefcase'
                  when 'supplies' then 'tag' when 'moving' then 'map_pin' else 'briefcase' end,
       case when c.key = 'development' then 'tall' else 'half' end,
       'route', '/services/' || c.key, 1000 + c.sort_order,
       'full', 'cover', 'overlay', 'bottom', 'center', true, true
  from public.service_categories c
 where not exists (
   select 1 from public.menu_items m where m.action_type = 'route' and btrim(m.action_value) = '/services/' || c.key
 );

-- ---------------------------------------------------------------------
-- ٦) إعادة ترقيم كل الصفوف بالترتيب النهائى (التعيين بالـ rank ثم الترتيب القديم ثم id).
-- ---------------------------------------------------------------------
do $$
begin
  perform pg_advisory_xact_lock(hashtext('menu_items_order'));
  update public.menu_items m
     set sort_order = o.ord
    from (
      select x.id,
             (row_number() over (order by x.rank, x.sort_order, x.id) - 1)::integer as ord
        from (
          select mi.id, mi.sort_order,
                 case
                   when mi.action_type = 'route' and btrim(mi.action_value) = '/publish/create-listing' then 0
                   when mi.action_type = 'route' and btrim(mi.action_value) = '/publish/create-request' then 1
                   when mi.action_type = 'route' and btrim(mi.action_value) = '/(tabs)/search' then 2
                   when mi.icon_key = 'account_circle' or (mi.action_type = 'route' and btrim(mi.action_value) = '/(tabs)/account') then 3
                   when mi.action_type = 'route' and btrim(mi.action_value) = '/settings' then 4
                   when mi.icon_key = 'scale'
                     or regexp_replace(mi.title, '[\u064B-\u065F\u0640]', '', 'g') in ('احمي استثمارك', 'احمى استثمارك', 'وكيلك القانوني', 'وكيلك القانونى') then 5
                   when mi.action_type = 'route' and btrim(mi.action_value) = '/services' then 6
                   when mi.action_type = 'route' and btrim(mi.action_value) ~ '^/services/[a-z0-9_]+$' then
                     10 + coalesce((select sc.sort_order from public.service_categories sc
                                     where sc.key = substring(btrim(mi.action_value) from '^/services/([a-z0-9_]+)$')), 50)
                   when mi.action_type = 'route' and btrim(mi.action_value) ~ '^/live(/|$|\?)' then 100000
                   else 1000
                 end as rank
            from public.menu_items mi
        ) x
    ) o
   where m.id = o.id and m.sort_order is distinct from o.ord;
end $$;

-- ---------------------------------------------------------------------
-- ٧) triggers: ربط التصنيفات ببطاقاتها
-- ---------------------------------------------------------------------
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

drop trigger if exists service_categories_menu_card_ins on public.service_categories;
create trigger service_categories_menu_card_ins after insert on public.service_categories
  for each row execute function public.service_category_menu_card_sync();
drop trigger if exists service_categories_menu_card_upd on public.service_categories;
create trigger service_categories_menu_card_upd after update of label on public.service_categories
  for each row execute function public.service_category_menu_card_sync();
drop trigger if exists service_categories_menu_card_del on public.service_categories;
create trigger service_categories_menu_card_del after delete on public.service_categories
  for each row execute function public.service_category_menu_card_sync();

notify pgrst, 'reload schema';
