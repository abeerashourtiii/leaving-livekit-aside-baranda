-- إصدار السياسات 52: إضافة Bunny.net (Bunny Stream) كمزوّد استضافة وبثّ لفيديوهات الريلز الجديدة بجانب Cloudinary، وتوضيح حذف الفيديو من Bunny عند حذف/استبدال الإعلان.
-- يجب تطبيقه قبل نشر أى بناء يرسل POLICIES_VERSION = '52'. الإصدارات 22–51 تبقى مقبولة (موافقة ضمنية). لا تغيير فى الأسعار. قابل لإعادة التشغيل.
insert into public.policy_versions (version) values ('52') on conflict do nothing;
