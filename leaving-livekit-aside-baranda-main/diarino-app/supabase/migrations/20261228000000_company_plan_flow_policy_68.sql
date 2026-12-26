-- v76 (إصدار السياسات 68): توضيح مسار الاشتراك فى باقات الشركات. لا تغيير فى الجداول أو الأسعار أو الدوال
-- (create_company_plan_order يرفض أصلًا: no_company / company_not_approved).
insert into public.policy_versions (version) values ('68') on conflict do nothing;

notify pgrst, 'reload schema';
