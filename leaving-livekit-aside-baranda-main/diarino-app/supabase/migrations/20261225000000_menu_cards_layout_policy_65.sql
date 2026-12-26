-- v73 (إصدار السياسات 65): إصلاح تخطيط كروت صفحة «القائمة» وتحديث وصف قسم «الخدمات».
-- تغيير نصوص سياسات فقط — بلا أى تغيير فى الجداول أو الدوال أو الأسعار.
insert into public.policy_versions (version) values ('65') on conflict do nothing;

notify pgrst, 'reload schema';
