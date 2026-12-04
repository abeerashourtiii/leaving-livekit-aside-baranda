-- supabase/migrations/20261206000600_service_category_legal.sql
-- ↔ النشاط السادس فى دليل الشركات والخدمات: «مكاتب الاستشارات القانونية العقارية المتخصصة» (key = legal) + تحويل كارت «احمي استثمارك» من واتساب إلى بوابة هذا النشاط.
--   • الجدول public.service_categories هو مصدر قائمة «نشاط الشركة» فى «أضف شركتك / إدارة شركتي» ولوحة الأدمن (اعتماد/مراجعة الشركات) وفلاتر الدليل،
--     وcompanies.category مرتبط به بمفتاح أجنبى، وsave_my_company يتحقق منه — فتصير المكاتب شركات عادية (جدول companies) بنفس الحقول والباقات (برو/سوبر/إيليت)
--     والترتيب (سوبر: مقدّمة المحافظة، إيليت: مقدّمة كل المحافظات) بلا أى تعديل آخر فى الدوال.
--   • كارت «احمي استثمارك» (menu_items: icon_key = scale أو العنوان المعروف): action يصير route /services/legal بدل whatsapp؛ تصميمه وموضعه كما هما.
--     وبذلك يختفى الكارت تلقائيًا لو أخفى الأدمن هذا النشاط من «إدارة قسم الخدمات» (نفس منطق باقى البطاقات).
--   • الصورة: image_url = null (التطبيق يستعمل الصورة المضمّنة بنفس المفتاح، ويمكن للأدمن رفع صورة بدلها).
--   • idempotent: تشغيله أكثر من مرة آمن. ⚠ يلزم نشر الإصدار الجديد من التطبيق لتظهر المكاتب بصورتها الكاملة؛ النسخ القديمة تفتح الكارت كما اعتادت (واتساب) أو تعرض النشاط كاسم فقط.

-- ١) النشاط السادس (يُرتَّب بعد الخمسة الأصلية؛ الأدمن يعيد ترتيبه من «إدارة قسم الخدمات»).
insert into public.service_categories (key, label, sort_order, uses_property_photos)
select 'legal', 'مكاتب الاستشارات القانونية العقارية المتخصصة', greatest(5, coalesce(max(sort_order) + 1, 5)), false
  from public.service_categories
 where not exists (select 1 from public.service_categories where key = 'legal');

-- ٢) كارت «احمي استثمارك»: من واتساب إلى دليل النشاط (يُحدَّد بالأيقونة أو العنوان — نفس معيار migration 20261130000200).
update public.menu_items
   set action_type = 'route',
       action_value = '/services/legal'
 where (icon_key = 'scale'
        or regexp_replace(title, '[\u064B-\u065F\u0640]', '', 'g') in ('احمي استثمارك', 'احمى استثمارك', 'وكيلك القانوني', 'وكيلك القانونى'))
   and (action_type <> 'route' or btrim(action_value) <> '/services/legal');

notify pgrst, 'reload schema';
