-- v65 (إصدار السياسات 63): توضيح أن تجهيز (ترميز) الفيديو الجديد قد يستغرق بضع دقائق وتنبيه «جاري التجهيز».
-- تغيير نصوص سياسات فقط — بلا أى تغيير فى الجداول أو الدوال أو الأسعار.
insert into public.policy_versions (version) values ('63') on conflict do nothing;

notify pgrst, 'reload schema';
