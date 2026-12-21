-- supabase/migrations/20261208000100_optional_price_floor_policy_54.sql
--
-- 1) السعر اختيارى: properties.price كان NOT NULL (منذ 20260722000000). الآن يقبل NULL = «السعر عند التواصل».
--    (الطابق floor كان يقبل NULL أصلًا.) التأثير على بقية المنطق (مراجعة كل الاستخدامات):
--      • فلاتر السعر (p_price_min/p_price_max) فى دوال البحث: `p_price_min is null or p.price >= p_price_min` ← بدون فلتر يظهر الإعلان بلا سعر،
--        ومع فلتر سعر لا يظهر (قيمته غير معروفة) — لا يتأثر البحث العادى.
--      • تنبيهات البحث المحفوظة وانخفاض السعر (triggers): المقارنات مع NULL تعطى NULL (= لا تطابق/لا إشعار) فلا أخطاء.
--      • لا CHECK على price فى properties.
-- 2) إصدار السياسات 54: بند «الإقرار الشامل بالنشر» (الموافقة عند إنشاء الحساب/الدخول تغنى عن مربع إقرار منفصل عند كل نشر). الإصدارات 22–53 مقبولة ضمنيًا
--    (لا نافذة إيقاف إجبارية للمسجّلين). قابل لإعادة التشغيل. لا تغيير فى الأسعار.
alter table public.properties alter column price drop not null;
comment on column public.properties.price is 'سعر الإعلان (ج.م) — اختيارى: NULL = السعر عند التواصل.';
insert into public.policy_versions (version) values ('54') on conflict do nothing;
