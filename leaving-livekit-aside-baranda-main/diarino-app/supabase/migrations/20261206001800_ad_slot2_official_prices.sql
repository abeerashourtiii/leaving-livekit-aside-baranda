-- supabase/migrations/20261206001800_ad_slot2_official_prices.sql
-- ↔ الأسعار الرسمية لـ«المساحة الإعلانية الثانية» (menu_beside_account): 7 أيام = 1000 ج.م، 14 يومًا = 1800 ج.م، 30 يومًا = 3300 ج.م.
--   • يضبط القيم الافتراضية للأعمدة (الصفوف الجديدة).
--   • يحدّث صف الإعدادات الحالى فقط لو ما زال بالقيم الافتراضية السابقة (1500/2500/4000) — فلا يُكتب فوق سعر عدّله المشرف الرئيسى عمدًا.
--   • الفواتير تُحسب من هذه القيم وقت إنشاء الطلب (create_ad_space_order)، فلا تتأثر الطلبات القائمة بتغيير السعر لاحقًا؛ والتعديل المستقبلى من «الترويج» بلوحة الأدمن دون كود.
--   • المساحة العلوية (banner_price_*) لا تتغير. idempotent: قابل لإعادة التشغيل.
alter table public.promo_settings alter column banner2_price_7_egp set default 1000;
alter table public.promo_settings alter column banner2_price_14_egp set default 1800;
alter table public.promo_settings alter column banner2_price_30_egp set default 3300;

update public.promo_settings
   set banner2_price_7_egp = 1000, banner2_price_14_egp = 1800, banner2_price_30_egp = 3300
 where id = true
   and banner2_price_7_egp = 1500 and banner2_price_14_egp = 2500 and banner2_price_30_egp = 4000;

notify pgrst, 'reload schema';
