-- v64 (إصدار السياسات 62): صفحة «باقات الشركات» متاحة للاطلاع لجميع المستخدمين + إعادة تصميمها.
-- تغيير نصوص سياسات فقط — بلا أى تغيير فى الجداول أو الدوال أو الأسعار؛ الاشتراك يبقى لصاحب شركة معتمدة.
insert into public.policy_versions (version) values ('62') on conflict do nothing;

notify pgrst, 'reload schema';
