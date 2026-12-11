-- إصدار السياسات 49 (تحويل العنوان المكتوب إلى إحداثيات عبر OpenStreetMap Nominatim عند تعذّر ترميز النظام لظهور الإعلان فى «البحث بالموقع»).
-- يجب تطبيقه قبل نشر أى بناء يرسل POLICIES_VERSION = '49'. الإصدارات 22–48 تبقى مقبولة (موافقة ضمنية). لا تغيير فى الأسعار. قابل لإعادة التشغيل.
insert into public.policy_versions (version) values ('49') on conflict do nothing;
