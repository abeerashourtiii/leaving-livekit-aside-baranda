-- supabase/migrations/20261206002400_custom_property_type.sql
-- ↔ خيار «أخرى» فى نوع العقار (اطلب عقارك / انشر عقارك): النوع المخصص يُخزَّن نصًّا حرًّا فى نفس عمود type (لا عمود جديد) فيظهر كما كتبه المستخدم
--   فى الكروت والريلز والبحث ولا يتأثر أى فلتر (الفلاتر تطابق النص نفسه). هنا فقط حدّ طول/عدم فراغ على الكتابات الجديدة (NOT VALID: لا يفشل بسبب صفوف قديمة).
--   idempotent: قابل لإعادة التشغيل.
alter table public.properties drop constraint if exists properties_type_len_check;
alter table public.properties add constraint properties_type_len_check
  check (char_length(btrim(type)) between 1 and 60) not valid;

alter table public.requests drop constraint if exists requests_type_len_check;
alter table public.requests add constraint requests_type_len_check
  check (char_length(btrim(type)) between 1 and 60) not valid;

notify pgrst, 'reload schema';
