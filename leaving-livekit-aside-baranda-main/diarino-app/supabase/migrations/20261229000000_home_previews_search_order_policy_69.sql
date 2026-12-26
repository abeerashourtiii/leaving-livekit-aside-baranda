-- v77 (إصدار السياسات 69): معاينة ثانيتين لكارت واحد + ترتيب المميز أولًا عند البحث. نصوص سياسات فقط.
insert into public.policy_versions (version) values ('69') on conflict do nothing;

notify pgrst, 'reload schema';
