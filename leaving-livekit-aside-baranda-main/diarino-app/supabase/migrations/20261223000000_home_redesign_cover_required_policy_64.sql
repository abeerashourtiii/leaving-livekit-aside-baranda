-- v69 (إصدار السياسات 64): صورة الغلاف إجبارية لإعلان الفيديو + معاينة الفيديو الصامتة داخل كروت الصفحة الرئيسية.
-- تغيير نصوص سياسات فقط — بلا أى تغيير فى الجداول أو الدوال أو الأسعار.
insert into public.policy_versions (version) values ('64') on conflict do nothing;

notify pgrst, 'reload schema';
