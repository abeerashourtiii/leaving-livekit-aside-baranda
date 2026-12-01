-- supabase/migrations/20261130000200_menu_protect_in_services.sql
-- ↔ نقل كارت «احمي استثمارك» إلى نهاية قسم «الخدمات» + تحديث نصه الفرعى (idempotent: تشغيله أكثر من مرة آمن).
--   الترتيب النهائى من الأعلى (يُفرض هنا فى بيانات القاعدة كى لا يطغى أى ترتيب قديم مخزّن):
--     0 انشر عقارك · 1 اطلب عقارك · 2 ابحث عن عقار                      ← صف الأعلى (كما هو)
--     3 إدارة الحساب · 4 الإعدادات                                          ← صف متجاور
--     5 عنوان «الخدمات» ← 6..10 البطاقات الخمس (التطوير ← التسويق ← التشطيبات ← اللوازم ← الونش)
--     11 احمي استثمارك (عرض كامل — آخر كارت فى قسم الخدمات، يليه مباشرة «إعلانات مميزة» المرسومة فى التطبيق)
--     ثم أى كروت أخرى أضافها الأدمن، ثم كارت «اطلع اللايف» (يظل مخفيًا ما دامت ميزة البث معطّلة).
--   النص الفرعى الجديد للكارت: «مكاتب الاستشارات القانونية العقارية المتخصصة» (يُرسم داخل صورة الكارت assets/menu-icons/legal_card*.png؛
--   ونخزّنه أيضًا فى عمود subtitle للتوثيق وللأدمن). لا تغيير فى العنوان أو الشعار أو إجراء الواتساب.
--   ⚠ يلزم نشر الإصدار الجديد من التطبيق — النسخ القديمة تعرض الكارت بموضعه الجديد لكن بصورته القديمة (النص الفرعى القديم).

update public.menu_items
   set subtitle = 'مكاتب الاستشارات القانونية العقارية المتخصصة',
       size = 'full'
 where icon_key = 'scale'
    or regexp_replace(title, '[\u064B-\u065F\u0640]', '', 'g') in ('احمي استثمارك', 'احمى استثمارك', 'وكيلك القانوني', 'وكيلك القانونى');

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
                   when mi.action_type = 'route' and btrim(mi.action_value) = '/services' then 6
                   when mi.action_type = 'route' and btrim(mi.action_value) ~ '^/services/[a-z0-9_]+$' then
                     10 + coalesce((select sc.sort_order from public.service_categories sc
                                     where sc.key = substring(btrim(mi.action_value) from '^/services/([a-z0-9_]+)$')), 50)
                   -- «احمي استثمارك»: بعد كل بطاقات الأنشطة (حتى لو أضاف الأدمن أنشطة جديدة كثيرة) وقبل أى كروت أخرى.
                   when mi.icon_key = 'scale'
                     or regexp_replace(mi.title, '[\u064B-\u065F\u0640]', '', 'g') in ('احمي استثمارك', 'احمى استثمارك', 'وكيلك القانوني', 'وكيلك القانونى') then 900
                   when mi.action_type = 'route' and btrim(mi.action_value) ~ '^/live(/|$|\?)' then 100000
                   else 1000
                 end as rank
            from public.menu_items mi
        ) x
    ) o
   where m.id = o.id and m.sort_order is distinct from o.ord;
end $$;

notify pgrst, 'reload schema';
