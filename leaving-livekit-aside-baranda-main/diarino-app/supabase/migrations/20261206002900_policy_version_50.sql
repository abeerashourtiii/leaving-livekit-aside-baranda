-- إصدار السياسات 50 (خرائط EN من CARTO بجانب OpenStreetMap، وتوضيح استخدام Nominatim على الموبايل عند تعذّر ترميز النظام).
-- يجب تطبيقه قبل نشر أى بناء يرسل POLICIES_VERSION = '50'. الإصدارات 22–49 تبقى مقبولة (موافقة ضمنية). لا تغيير فى الأسعار. قابل لإعادة التشغيل.
insert into public.policy_versions (version) values ('50') on conflict do nothing;
