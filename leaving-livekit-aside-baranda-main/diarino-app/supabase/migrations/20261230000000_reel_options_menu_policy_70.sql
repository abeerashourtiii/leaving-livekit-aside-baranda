-- v78 (إصدار السياسات 70): قائمة خيارات الريل (•••). نصوص سياسات فقط.
insert into public.policy_versions (version) values ('70') on conflict do nothing;

notify pgrst, 'reload schema';
