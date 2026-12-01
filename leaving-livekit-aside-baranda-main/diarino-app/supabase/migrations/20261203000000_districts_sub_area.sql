-- supabase/migrations/20261203000000_districts_sub_area.sql
-- ↔ تحديث نظام الموقع: المحافظة ← الحى (قائمة معتمدة) + «المنطقة» (نص حر اختيارى) + «الشارع» للشركات (قابل لإعادة التشغيل).
--   • جدول egypt_districts (المحافظة + الحى) من ملف «محافظات وأحياء جمهورية مصر العربية» المعتمد: 27 محافظة / 373 صفًّا. هو مرجع التحقق على الخادم.
--   • «الحى» هو الاسم الجديد لما كان يُسمّى «المنطقة»، ويُخزَّن فى نفس الأعمدة القديمة (properties.location / requests.location / companies.region) — لا تغيير
--     ولا ترحيل للبيانات السابقة (القيم الحرة القديمة تبقى كما هى وتُعرض وتُعدَّل بلا رفض ما دام الحى لم يتغيّر).
--   • أعمدة جديدة: properties.sub_area، requests.sub_area، companies.sub_area (المنطقة)، companies.street (الشارع) — كلها اختيارية.
--   • التحقق: triggers على properties/requests تقبل (المحافظة، الحى) الجديدين فقط من egypt_districts (عند الإدراج أو عند تغيير أحدهما)؛ save_my_company تفعل المثل
--     (bad_district). العمليات بلا مستخدم (service role/SQL editor) لا تُقيَّد. حد الـ10 إعلانات فى باقات الإعلانات يعتمد (المحافظة + الحى) هذين.
--   • الشركات: get_company/get_my_company/admin_list_companies/list_companies/save_my_company تحمل sub_area وstreet؛ وبحث الشركات النصى يشمل المنطقة والحى.
--   ⚠ يلزم نشر الإصدار الجديد من التطبيق: النسخ القديمة تنشر حيًّا حرًّا فيرفضه الخادم (bad_district).

-- ---------------------------------------------------------------------
-- ١) الدليل المعتمد
-- ---------------------------------------------------------------------
create table if not exists public.egypt_districts (
  province text not null,
  district text not null,
  primary key (province, district)
);
alter table public.egypt_districts enable row level security;
drop policy if exists "districts are readable" on public.egypt_districts;
create policy "districts are readable" on public.egypt_districts for select to anon, authenticated using (true);
drop policy if exists "super admin manages districts" on public.egypt_districts;
create policy "super admin manages districts" on public.egypt_districts for all to authenticated
  using (public.is_super_admin_user()) with check (public.is_super_admin_user());

insert into public.egypt_districts (province, district) values
  ('القاهرة', 'مدينة نصر'),
  ('القاهرة', 'مصر الجديدة'),
  ('القاهرة', 'التجمع الخامس'),
  ('القاهرة', 'التجمع الأول'),
  ('القاهرة', 'التجمع الثالث'),
  ('القاهرة', 'الرحاب'),
  ('القاهرة', 'مدينتي'),
  ('القاهرة', 'المستقبل سيتي'),
  ('القاهرة', 'الشروق'),
  ('القاهرة', 'بدر'),
  ('القاهرة', 'حدائق العاصمة'),
  ('القاهرة', 'العاصمة الإدارية الجديدة'),
  ('القاهرة', 'المعادي'),
  ('القاهرة', 'زهراء المعادي'),
  ('القاهرة', 'المقطم'),
  ('القاهرة', 'الهضبة الوسطى'),
  ('القاهرة', 'حلوان'),
  ('القاهرة', '15 مايو'),
  ('القاهرة', 'المعصرة'),
  ('القاهرة', 'طرة'),
  ('القاهرة', 'دار السلام'),
  ('القاهرة', 'البساتين'),
  ('القاهرة', 'السيدة زينب'),
  ('القاهرة', 'المنيل'),
  ('القاهرة', 'جاردن سيتي'),
  ('القاهرة', 'وسط البلد'),
  ('القاهرة', 'الزمالك'),
  ('القاهرة', 'عابدين'),
  ('القاهرة', 'باب الشعرية'),
  ('القاهرة', 'الموسكي'),
  ('القاهرة', 'الظاهر'),
  ('القاهرة', 'العباسية'),
  ('القاهرة', 'الوايلي'),
  ('القاهرة', 'حدائق القبة'),
  ('القاهرة', 'الزيتون'),
  ('القاهرة', 'الأميرية'),
  ('القاهرة', 'المطرية'),
  ('القاهرة', 'عين شمس'),
  ('القاهرة', 'عزبة النخل'),
  ('القاهرة', 'المرج'),
  ('القاهرة', 'السلام'),
  ('القاهرة', 'جسر السويس'),
  ('القاهرة', 'النزهة'),
  ('القاهرة', 'مساكن شيراتون'),
  ('القاهرة', 'منشية ناصر'),
  ('القاهرة', 'مصر القديمة'),
  ('القاهرة', 'الخليفة'),
  ('القاهرة', 'الأزبكية'),
  ('القاهرة', 'بولاق أبو العلا'),
  ('القاهرة', 'شبرا'),
  ('القاهرة', 'روض الفرج'),
  ('القاهرة', 'الساحل'),
  ('القاهرة', 'الشرابية'),
  ('القاهرة', 'الزاوية الحمراء'),
  ('القاهرة', 'القطامية'),
  ('الجيزة', 'الدقي'),
  ('الجيزة', 'المهندسين'),
  ('الجيزة', 'العجوزة'),
  ('الجيزة', 'إمبابة'),
  ('الجيزة', 'الوراق'),
  ('الجيزة', 'أوسيم'),
  ('الجيزة', 'كرداسة'),
  ('الجيزة', 'بولاق الدكرور'),
  ('الجيزة', 'أرض اللواء'),
  ('الجيزة', 'الهرم'),
  ('الجيزة', 'فيصل'),
  ('الجيزة', 'الطالبية'),
  ('الجيزة', 'العمرانية'),
  ('الجيزة', 'حدائق الأهرام'),
  ('الجيزة', 'المنيب'),
  ('الجيزة', 'الحوامدية'),
  ('الجيزة', 'البدرشين'),
  ('الجيزة', 'العياط'),
  ('الجيزة', 'الصف'),
  ('الجيزة', 'أطفيح'),
  ('الجيزة', 'الواحات البحرية'),
  ('الجيزة', '6 أكتوبر'),
  ('الجيزة', 'الشيخ زايد'),
  ('الجيزة', 'حدائق أكتوبر'),
  ('الجيزة', 'أكتوبر الجديدة'),
  ('الإسكندرية', 'سموحة'),
  ('الإسكندرية', 'سيدي جابر'),
  ('الإسكندرية', 'كفر عبده'),
  ('الإسكندرية', 'رشدي'),
  ('الإسكندرية', 'ستانلي'),
  ('الإسكندرية', 'سابا باشا'),
  ('الإسكندرية', 'جليم'),
  ('الإسكندرية', 'زيزينيا'),
  ('الإسكندرية', 'سان ستيفانو'),
  ('الإسكندرية', 'لوران'),
  ('الإسكندرية', 'فلمنج'),
  ('الإسكندرية', 'باكوس'),
  ('الإسكندرية', 'بولكلي'),
  ('الإسكندرية', 'مصطفى كامل'),
  ('الإسكندرية', 'الإبراهيمية'),
  ('الإسكندرية', 'سبورتنج'),
  ('الإسكندرية', 'كليوباترا'),
  ('الإسكندرية', 'كامب شيزار'),
  ('الإسكندرية', 'الشاطبي'),
  ('الإسكندرية', 'الأزاريطة'),
  ('الإسكندرية', 'محطة الرمل'),
  ('الإسكندرية', 'المنشية'),
  ('الإسكندرية', 'بحري'),
  ('الإسكندرية', 'الجمرك'),
  ('الإسكندرية', 'كرموز'),
  ('الإسكندرية', 'محرم بك'),
  ('الإسكندرية', 'اللبان'),
  ('الإسكندرية', 'مينا البصل'),
  ('الإسكندرية', 'الورديان'),
  ('الإسكندرية', 'القباري'),
  ('الإسكندرية', 'المكس'),
  ('الإسكندرية', 'الدخيلة'),
  ('الإسكندرية', 'العجمي'),
  ('الإسكندرية', 'الساحل الشمالي'),
  ('الإسكندرية', 'برج العرب'),
  ('الإسكندرية', 'برج العرب الجديدة'),
  ('الإسكندرية', 'العامرية'),
  ('الإسكندرية', 'كينج مريوط'),
  ('الإسكندرية', 'السيوف'),
  ('الإسكندرية', 'فيكتوريا'),
  ('الإسكندرية', 'العوايد'),
  ('الإسكندرية', 'سيدي بشر'),
  ('الإسكندرية', 'ميامي'),
  ('الإسكندرية', 'العصافرة'),
  ('الإسكندرية', 'المندرة'),
  ('الإسكندرية', 'المنتزه'),
  ('الإسكندرية', 'المعمورة'),
  ('الإسكندرية', 'أبو قير'),
  ('القليوبية', 'بنها'),
  ('القليوبية', 'شبرا الخيمة'),
  ('القليوبية', 'الخصوص'),
  ('القليوبية', 'الخانكة'),
  ('القليوبية', 'العبور'),
  ('القليوبية', 'العبور الجديدة'),
  ('القليوبية', 'قليوب'),
  ('القليوبية', 'القناطر الخيرية'),
  ('القليوبية', 'طوخ'),
  ('القليوبية', 'قها'),
  ('القليوبية', 'كفر شكر'),
  ('القليوبية', 'شبين القناطر'),
  ('الشرقية', 'الزقازيق'),
  ('الشرقية', 'العاشر من رمضان'),
  ('الشرقية', 'الصالحية الجديدة'),
  ('الشرقية', 'بلبيس'),
  ('الشرقية', 'منيا القمح'),
  ('الشرقية', 'فاقوس'),
  ('الشرقية', 'أبو حماد'),
  ('الشرقية', 'ههيا'),
  ('الشرقية', 'أبو كبير'),
  ('الشرقية', 'ديرب نجم'),
  ('الشرقية', 'الحسينية'),
  ('الشرقية', 'كفر صقر'),
  ('الشرقية', 'أولاد صقر'),
  ('الشرقية', 'الإبراهيمية'),
  ('الشرقية', 'مشتول السوق'),
  ('الشرقية', 'القرين'),
  ('الشرقية', 'القنايات'),
  ('الدقهلية', 'المنصورة'),
  ('الدقهلية', 'طلخا'),
  ('الدقهلية', 'المنصورة الجديدة'),
  ('الدقهلية', 'جمصة'),
  ('الدقهلية', 'ميت غمر'),
  ('الدقهلية', 'السنبلاوين'),
  ('الدقهلية', 'بلقاس'),
  ('الدقهلية', 'دكرنس'),
  ('الدقهلية', 'شربين'),
  ('الدقهلية', 'المنزلة'),
  ('الدقهلية', 'المطرية'),
  ('الدقهلية', 'أجا'),
  ('الدقهلية', 'منية النصر'),
  ('الدقهلية', 'بني عبيد'),
  ('الدقهلية', 'تمي الأمديد'),
  ('الدقهلية', 'ميت سلسيل'),
  ('الدقهلية', 'الكردي'),
  ('الدقهلية', 'نبروه'),
  ('الغربية', 'طنطا'),
  ('الغربية', 'المحلة الكبرى'),
  ('الغربية', 'سمنود'),
  ('الغربية', 'زفتى'),
  ('الغربية', 'كفر الزيات'),
  ('الغربية', 'بسيون'),
  ('الغربية', 'قطور'),
  ('الغربية', 'السنطة'),
  ('المنوفية', 'شبين الكوم'),
  ('المنوفية', 'مدينة السادات'),
  ('المنوفية', 'منوف'),
  ('المنوفية', 'سرس الليان'),
  ('المنوفية', 'أشمون'),
  ('المنوفية', 'الباجور'),
  ('المنوفية', 'قويسنا'),
  ('المنوفية', 'بركة السبع'),
  ('المنوفية', 'تلا'),
  ('المنوفية', 'الشهداء'),
  ('البحيرة', 'دمنهور'),
  ('البحيرة', 'كفر الدوار'),
  ('البحيرة', 'النوبارية الجديدة'),
  ('البحيرة', 'وادي النطرون'),
  ('البحيرة', 'إيتاي البارود'),
  ('البحيرة', 'كوم حمادة'),
  ('البحيرة', 'الدلنجات'),
  ('البحيرة', 'أبو حمص'),
  ('البحيرة', 'رشيد'),
  ('البحيرة', 'إدكو'),
  ('البحيرة', 'المحمودية'),
  ('البحيرة', 'الرحمانية'),
  ('البحيرة', 'شبراخيت'),
  ('البحيرة', 'حوش عيسى'),
  ('البحيرة', 'بدر'),
  ('كفر الشيخ', 'كفر الشيخ'),
  ('كفر الشيخ', 'دسوق'),
  ('كفر الشيخ', 'فوه'),
  ('كفر الشيخ', 'مطوبس'),
  ('كفر الشيخ', 'بلطيم'),
  ('كفر الشيخ', 'مصيف بلطيم'),
  ('كفر الشيخ', 'الحامول'),
  ('كفر الشيخ', 'بيلا'),
  ('كفر الشيخ', 'الرياض'),
  ('كفر الشيخ', 'سيدي سالم'),
  ('كفر الشيخ', 'قلين'),
  ('كفر الشيخ', 'البرلس'),
  ('دمياط', 'دمياط'),
  ('دمياط', 'دمياط الجديدة'),
  ('دمياط', 'رأس البر'),
  ('دمياط', 'فارسكور'),
  ('دمياط', 'الزرقا'),
  ('دمياط', 'كفر سعد'),
  ('دمياط', 'كفر البطيخ'),
  ('دمياط', 'عزبة البرج'),
  ('دمياط', 'السرو'),
  ('دمياط', 'ميت أبو غالب'),
  ('بورسعيد', 'حي الشرق'),
  ('بورسعيد', 'حي العرب'),
  ('بورسعيد', 'حي المناخ'),
  ('بورسعيد', 'حي الزهور'),
  ('بورسعيد', 'حي الضواحي'),
  ('بورسعيد', 'حي الجنوب'),
  ('بورسعيد', 'حي الغرب'),
  ('بورسعيد', 'بورفؤاد'),
  ('الإسماعيلية', 'الإسماعيلية'),
  ('الإسماعيلية', 'الإسماعيلية الجديدة'),
  ('الإسماعيلية', 'فايد'),
  ('الإسماعيلية', 'القنطرة شرق'),
  ('الإسماعيلية', 'القنطرة غرب'),
  ('الإسماعيلية', 'التل الكبير'),
  ('الإسماعيلية', 'أبو صوير'),
  ('الإسماعيلية', 'القصاصين'),
  ('السويس', 'حي السويس'),
  ('السويس', 'حي الأربعين'),
  ('السويس', 'حي عتاقة'),
  ('السويس', 'حي الجناين'),
  ('السويس', 'حي فيصل'),
  ('السويس', 'العين السخنة'),
  ('الفيوم', 'الفيوم'),
  ('الفيوم', 'الفيوم الجديدة'),
  ('الفيوم', 'سنورس'),
  ('الفيوم', 'إطسا'),
  ('الفيوم', 'طامية'),
  ('الفيوم', 'أبشواي'),
  ('الفيوم', 'يوسف الصديق'),
  ('بني سويف', 'بني سويف'),
  ('بني سويف', 'بني سويف الجديدة'),
  ('بني سويف', 'الواسطى'),
  ('بني سويف', 'ناصر'),
  ('بني سويف', 'إهناسيا'),
  ('بني سويف', 'ببا'),
  ('بني سويف', 'سمسطا'),
  ('بني سويف', 'الفشن'),
  ('المنيا', 'المنيا'),
  ('المنيا', 'المنيا الجديدة'),
  ('المنيا', 'ملوي'),
  ('المنيا', 'ملوي الجديدة'),
  ('المنيا', 'سمالوط'),
  ('المنيا', 'بني مزار'),
  ('المنيا', 'مغاغة'),
  ('المنيا', 'العدوة'),
  ('المنيا', 'مطاي'),
  ('المنيا', 'أبو قرقاص'),
  ('المنيا', 'دير مواس'),
  ('أسيوط', 'أسيوط'),
  ('أسيوط', 'أسيوط الجديدة'),
  ('أسيوط', 'ناصر الجديدة (الهضبة)'),
  ('أسيوط', 'ديروط'),
  ('أسيوط', 'القوصية'),
  ('أسيوط', 'منفلوط'),
  ('أسيوط', 'أبوتيج'),
  ('أسيوط', 'صدفا'),
  ('أسيوط', 'الغنايم'),
  ('أسيوط', 'البداري'),
  ('أسيوط', 'ساحل سليم'),
  ('أسيوط', 'أبنوب'),
  ('أسيوط', 'الفتح'),
  ('سوهاج', 'سوهاج'),
  ('سوهاج', 'سوهاج الجديدة'),
  ('سوهاج', 'أخميم'),
  ('سوهاج', 'أخميم الجديدة'),
  ('سوهاج', 'جرجا'),
  ('سوهاج', 'طهطا'),
  ('سوهاج', 'طما'),
  ('سوهاج', 'المراغة'),
  ('سوهاج', 'جهينة'),
  ('سوهاج', 'ساقلتة'),
  ('سوهاج', 'المنشاة'),
  ('سوهاج', 'البلينا'),
  ('سوهاج', 'دار السلام'),
  ('سوهاج', 'العسيرات'),
  ('قنا', 'قنا'),
  ('قنا', 'قنا الجديدة'),
  ('قنا', 'غرب قنا'),
  ('قنا', 'نجع حمادي'),
  ('قنا', 'دشنا'),
  ('قنا', 'أبو تشت'),
  ('قنا', 'فرشوط'),
  ('قنا', 'الوقف'),
  ('قنا', 'قفط'),
  ('قنا', 'قوص'),
  ('قنا', 'نقادة'),
  ('الأقصر', 'الأقصر'),
  ('الأقصر', 'البياضية'),
  ('الأقصر', 'الزينية'),
  ('الأقصر', 'القرنة'),
  ('الأقصر', 'طيبة الجديدة'),
  ('الأقصر', 'إسنا'),
  ('الأقصر', 'أرمنت'),
  ('الأقصر', 'الطود'),
  ('أسوان', 'أسوان'),
  ('أسوان', 'أسوان الجديدة'),
  ('أسوان', 'دراو'),
  ('أسوان', 'كوم أمبو'),
  ('أسوان', 'نصر النوبة'),
  ('أسوان', 'إدفو'),
  ('أسوان', 'أبو سمبل'),
  ('أسوان', 'توشكى الجديدة'),
  ('البحر الأحمر', 'الغردقة'),
  ('البحر الأحمر', 'الجونة'),
  ('البحر الأحمر', 'سهل حشيش'),
  ('البحر الأحمر', 'مكادي باي'),
  ('البحر الأحمر', 'سفاجا'),
  ('البحر الأحمر', 'القصير'),
  ('البحر الأحمر', 'مرسى علم'),
  ('البحر الأحمر', 'رأس غارب'),
  ('البحر الأحمر', 'الشلاتين'),
  ('البحر الأحمر', 'حلايب'),
  ('مطروح', 'مرسى مطروح'),
  ('مطروح', 'الحمام'),
  ('مطروح', 'العلمين'),
  ('مطروح', 'العلمين الجديدة'),
  ('مطروح', 'سيدي عبد الرحمن'),
  ('مطروح', 'الضبعة'),
  ('مطروح', 'رأس الحكمة'),
  ('مطروح', 'النجيلة'),
  ('مطروح', 'سيدي براني'),
  ('مطروح', 'السلوم'),
  ('مطروح', 'سيوة'),
  ('الوادي الجديد', 'الخارجة'),
  ('الوادي الجديد', 'الداخلة'),
  ('الوادي الجديد', 'الفرافرة'),
  ('الوادي الجديد', 'باريس'),
  ('الوادي الجديد', 'بلاط'),
  ('شمال سيناء', 'العريش'),
  ('شمال سيناء', 'بئر العبد'),
  ('شمال سيناء', 'الشيخ زويد'),
  ('شمال سيناء', 'رفح'),
  ('شمال سيناء', 'الحسنة'),
  ('شمال سيناء', 'نخل'),
  ('جنوب سيناء', 'شرم الشيخ'),
  ('جنوب سيناء', 'طور سيناء'),
  ('جنوب سيناء', 'دهب'),
  ('جنوب سيناء', 'نويبع'),
  ('جنوب سيناء', 'طابا'),
  ('جنوب سيناء', 'رأس سدر'),
  ('جنوب سيناء', 'أبو رديس'),
  ('جنوب سيناء', 'أبو زنيمة'),
  ('جنوب سيناء', 'سانت كاترين')
on conflict (province, district) do nothing;

-- ---------------------------------------------------------------------
-- ٢) الأعمدة الجديدة (اختيارية) + حدود الطول
-- ---------------------------------------------------------------------
alter table public.properties add column if not exists sub_area text;
alter table public.requests add column if not exists sub_area text;
alter table public.companies add column if not exists sub_area text;
alter table public.companies add column if not exists street text;

alter table public.properties drop constraint if exists properties_sub_area_len;
alter table public.properties add constraint properties_sub_area_len check (sub_area is null or char_length(sub_area) <= 80) not valid;
alter table public.requests drop constraint if exists requests_sub_area_len;
alter table public.requests add constraint requests_sub_area_len check (sub_area is null or char_length(sub_area) <= 80) not valid;
alter table public.companies drop constraint if exists companies_sub_area_len;
alter table public.companies add constraint companies_sub_area_len check (sub_area is null or char_length(sub_area) <= 80) not valid;
alter table public.companies drop constraint if exists companies_street_len;
alter table public.companies add constraint companies_street_len check (street is null or char_length(street) <= 120) not valid;

-- ---------------------------------------------------------------------
-- ٣) التحقق من (المحافظة، الحى) للإعلانات والطلبات
-- ---------------------------------------------------------------------
create or replace function public.enforce_known_district()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    return new; -- service role / SQL editor / استيراد: بلا قيد
  end if;
  if tg_op = 'UPDATE' and new.province is not distinct from old.province and new.location is not distinct from old.location then
    return new; -- لم يتغيّر العنوان: لا نرفض إعلانًا/طلبًا قديمًا بقيمة حرة قديمة
  end if;
  if not exists (
    select 1 from public.egypt_districts d where d.province = btrim(new.province) and d.district = btrim(new.location)
  ) then
    raise exception 'bad_district' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_known_district() from public, anon, authenticated;

drop trigger if exists properties_known_district on public.properties;
create trigger properties_known_district before insert or update of province, location on public.properties
  for each row execute function public.enforce_known_district();
drop trigger if exists requests_known_district on public.requests;
create trigger requests_known_district before insert or update of province, location on public.requests
  for each row execute function public.enforce_known_district();

-- ---------------------------------------------------------------------
-- ٤) الشركات: المنطقة والشارع (إعادة تعريف الدوال بالحقلين الجديدين)
-- ---------------------------------------------------------------------
drop function if exists public.list_companies(text, text, text, text, integer, integer);
create or replace function public.list_companies(
  p_category text default null,
  p_province text default null,
  p_region text default null,
  p_search text default null,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  id uuid, category text, name text, logo_url text, province text, region text, sub_area text, description text, created_at timestamptz
)
language plpgsql stable
security definer set search_path = public
as $$
declare
  v_cat text := nullif(btrim(coalesce(p_category, '')), '');
  v_prov text := nullif(btrim(coalesce(p_province, '')), '');
  v_reg text := nullif(btrim(coalesce(p_region, '')), '');
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if v_q is not null then
    v_q := '%' || replace(replace(replace(left(v_q, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  return query
    select x.id, x.category, x.name, x.logo_url, x.province, x.region, x.sub_area, x.description, x.created_at
      from (
        select c.id, c.category, c.name, c.logo_url, c.province, c.region, c.sub_area, left(c.description, 200) as description, c.created_at,
               public.company_active_tier(c.id) as tier
          from public.companies c
         where c.status = 'approved'
           and (v_cat is null or c.category = v_cat)
           and (v_prov is null or c.province = v_prov)
           and (v_reg is null or c.region = v_reg)
           and (v_q is null or c.name ilike v_q or c.sub_area ilike v_q or c.region ilike v_q)
      ) x
     -- إيليت: مقدمة الترتيب على مستوى كل المحافظات. سوبر: مقدمة الترتيب داخل محافظته (عند عرض محافظة بعينها). برو/بلا باقة: ترتيب عادى.
     order by case
                when x.tier = 'elite' then 0
                when x.tier = 'super' and v_prov is not null and x.province = v_prov then 1
                else 2
              end,
              x.created_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 200)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.list_companies(text, text, text, text, integer, integer) from public;
grant execute on function public.list_companies(text, text, text, text, integer, integer) to anon, authenticated;

create or replace function public.get_company(p_id uuid)
returns jsonb
language plpgsql stable
security definer set search_path = public
as $$
declare
  c public.companies%rowtype;
  v_uid uuid := auth.uid();
  v_admin boolean := public.admin_has_permission('deals');
  v_tier text;
  v_visible boolean;
  v_limit integer;
begin
  select * into c from public.companies where id = p_id;
  if not found then
    return null;
  end if;
  -- الشركة غير المعتمدة لا يراها إلا صاحبها أو الأدمن (معاينة).
  if c.status <> 'approved' and not v_admin and (v_uid is null or c.owner_id <> v_uid) then
    return null;
  end if;

  v_tier := public.company_active_tier(c.id);
  v_visible := v_tier is not null or v_admin;
  -- الأدمن يعاين كل الصور؛ الجمهور يرى فقط حتى حدّ باقة الشركة (الزائد يُخفى لحين الترقية/التجديد).
  v_limit := case when v_admin then 1000 else coalesce(public.company_max_photos(c.id), 0) end;

  return jsonb_build_object(
    'id', c.id,
    'category', c.category,
    'name', c.name,
    'description', c.description,
    'logo_url', c.logo_url,
    'province', c.province,
    'region', c.region, 'sub_area', c.sub_area, 'street', c.street,
    'building_no', c.building_no,
    'floor_no', c.floor_no,
    'unit_no', c.unit_no,
    'status', c.status,
    'phone_visible', v_visible,
    'photos_visible', v_visible and v_limit > 0,
    'phone', case when v_visible then c.phone else null end,
    'phone2', case when v_visible then c.phone2 else null end,
    'images', case when v_visible then coalesce((
        select jsonb_agg(jsonb_build_object('id', q.id, 'url', q.url) order by q.sort_order, q.created_at)
          from (
            select i.id, i.url, i.sort_order, i.created_at
              from public.company_images i where i.company_id = c.id
             order by i.sort_order, i.created_at
             limit v_limit
          ) q
      ), '[]'::jsonb) else '[]'::jsonb end,
    'created_at', c.created_at
  );
end;
$$;

revoke all on function public.get_company(uuid) from public;
grant execute on function public.get_company(uuid) to anon, authenticated;

create or replace function public.get_my_company()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  c public.companies%rowtype;
  s public.company_settings%rowtype;
  v_info jsonb;
begin
  if v_uid is null then
    return null;
  end if;
  perform public.company_emit_notices(v_uid);

  select * into c from public.companies where owner_id = v_uid;
  if not found then
    return null;
  end if;
  select * into s from public.company_settings where id = true;
  v_info := public.company_tier_info(c.id);

  return jsonb_build_object(
    'id', c.id,
    'category', c.category,
    'name', c.name,
    'description', c.description,
    'logo_url', c.logo_url,
    'province', c.province,
    'region', c.region, 'sub_area', c.sub_area, 'street', c.street,
    'manager_name', c.manager_name,
    'phone', c.phone,
    'phone2', c.phone2,
    'building_no', c.building_no,
    'floor_no', c.floor_no,
    'unit_no', c.unit_no,
    'tax_card_no', c.tax_card_no,
    'commercial_register_no', c.commercial_register_no,
    'status', c.status,
    'reject_reason', c.reject_reason,
    'approved_at', c.approved_at,
    'created_at', c.created_at,
    'images', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'url', i.url) order by i.sort_order, i.created_at)
          from public.company_images i where i.company_id = c.id
      ), '[]'::jsonb),
    'free_until', case when c.approved_at is null then null else c.approved_at + make_interval(days => s.free_days) end,
    'phone_until', public.company_feature_until(c.id, 'phone'),
    'photos_until', public.company_feature_until(c.id, 'photos'),
    'phone_active', (v_info ->> 'tier') is not null,
    'photos_active', (v_info ->> 'tier') is not null and public.company_max_photos(c.id) > 0,
    'tier', v_info -> 'tier',
    'tier_source', v_info -> 'source',
    'tier_until', v_info -> 'until',
    'max_photos', coalesce(public.company_max_photos(c.id), 0),
    'orders', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', o.id, 'plan', o.plan, 'price_egp', o.price_egp, 'status', o.status, 'period_days', o.period_days,
                 'starts_at', o.starts_at, 'ends_at', o.ends_at, 'payer_note', o.payer_note, 'created_at', o.created_at,
                 'payment_method', o.payment_method, 'payment_sender_name', o.payment_sender_name,
                 'payment_contact_phone', o.payment_contact_phone
               ) order by o.created_at desc)
          from (select * from public.company_plan_orders x where x.company_id = c.id order by x.created_at desc limit 12) o
      ), '[]'::jsonb),
    'settings', jsonb_build_object(
      'free_days', s.free_days, 'period_days', s.period_days, 'phone_price_egp', s.phone_price_egp,
      'photos_price_egp', s.photos_price_egp, 'both_price_egp', s.both_price_egp, 'max_photos', s.max_photos,
      'pro_price_egp', s.pro_price_egp, 'super_price_egp', s.super_price_egp, 'elite_price_egp', s.elite_price_egp,
      'pro_max_photos', s.pro_max_photos, 'super_max_photos', s.super_max_photos, 'elite_max_photos', s.elite_max_photos
    )
  );
end;
$$;

revoke all on function public.get_my_company() from public, anon;
grant execute on function public.get_my_company() to authenticated;

create or replace function public.save_my_company(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  s public.company_settings%rowtype;
  c public.companies%rowtype;
  v_new boolean;
  v_cat text := btrim(coalesce(p ->> 'category', ''));
  v_name text := regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g');
  v_desc text := btrim(coalesce(p ->> 'description', ''));
  v_logo text := btrim(coalesce(p ->> 'logo_url', ''));
  v_prov text := btrim(coalesce(p ->> 'province', ''));
  v_reg text := btrim(coalesce(p ->> 'region', ''));
  v_sub text := nullif(regexp_replace(btrim(coalesce(p ->> 'sub_area', '')), '\s+', ' ', 'g'), '');
  v_street text := nullif(regexp_replace(btrim(coalesce(p ->> 'street', '')), '\s+', ' ', 'g'), '');
  v_mgr text := regexp_replace(btrim(coalesce(p ->> 'manager_name', '')), '\s+', ' ', 'g');
  v_phone text := btrim(coalesce(p ->> 'phone', ''));
  v_phone2 text := nullif(btrim(coalesce(p ->> 'phone2', '')), '');
  v_bld text := nullif(btrim(coalesce(p ->> 'building_no', '')), '');
  v_flr text := nullif(btrim(coalesce(p ->> 'floor_no', '')), '');
  v_unit text := nullif(btrim(coalesce(p ->> 'unit_no', '')), '');
  v_tax text := nullif(btrim(coalesce(p ->> 'tax_card_no', '')), '');
  v_reg_no text := nullif(btrim(coalesce(p ->> 'commercial_register_no', '')), '');
  v_has_images boolean := jsonb_typeof(p -> 'images') = 'array';
  v_urls text[] := '{}';
  v_existing text[];
  v_max integer;
  i integer;
begin
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select * into s from public.company_settings where id = true;

  -- ↔ النشاط = تصنيف موجود فى service_categories وفعّال (أو هو تصنيف الشركة الحالى لو الأدمن أخفاه لاحقًا فلا يُرفض تعديل بياناتها).
  if not exists (
       select 1 from public.service_categories sc
        where sc.key = v_cat
          and (sc.active or exists (select 1 from public.companies cc where cc.owner_id = v_uid and cc.category = v_cat))
     ) then
    raise exception 'bad_category';
  end if;
  if char_length(v_name) not between 2 and 120 then raise exception 'bad_name'; end if;
  if char_length(v_desc) not between 10 and 2000 then raise exception 'bad_description'; end if;
  if v_logo !~ '^https://' or char_length(v_logo) > 1000 then raise exception 'bad_logo'; end if;
  if char_length(v_prov) not between 1 and 80 then raise exception 'bad_province'; end if;
  if char_length(v_reg) not between 1 and 120 then raise exception 'bad_region'; end if;
  if char_length(coalesce(v_sub, '')) > 80 or char_length(coalesce(v_street, '')) > 120 then raise exception 'bad_text'; end if;
  if char_length(v_mgr) not between 2 and 120 then raise exception 'bad_manager'; end if;
  if char_length(regexp_replace(v_phone, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone) > 30 then
    raise exception 'bad_phone';
  end if;
  if v_phone2 is not null and (char_length(regexp_replace(v_phone2, '\D', '', 'g')) not between 7 and 15 or char_length(v_phone2) > 30) then
    raise exception 'bad_phone2';
  end if;
  if char_length(coalesce(v_bld, '')) > 30 or char_length(coalesce(v_flr, '')) > 30 or char_length(coalesce(v_unit, '')) > 30
     or char_length(coalesce(v_tax, '')) > 60 or char_length(coalesce(v_reg_no, '')) > 60 then
    raise exception 'bad_text';
  end if;

  if v_has_images then
    select coalesce(array_agg(q.u order by q.ord), '{}') into v_urls
      from (
        select btrim(t.x) as u, min(t.ord) as ord
          from jsonb_array_elements_text(p -> 'images') with ordinality as t(x, ord)
         where btrim(t.x) ~ '^https://' and char_length(btrim(t.x)) <= 1000
         group by btrim(t.x)
      ) q;
  end if;

  select * into c from public.companies where owner_id = v_uid for update;
  v_new := not found;

  -- ↔ «الحى» (companies.region) يجب أن يكون من الدليل المعتمد egypt_districts لهذه المحافظة؛ استثناء: شركة قائمة لم تغيّر محافظتها وحيّها (قيمة حرة قديمة).
  if not exists (select 1 from public.egypt_districts d where d.province = v_prov and d.district = v_reg)
     and not (not v_new and c.province = v_prov and c.region = v_reg) then
    raise exception 'bad_district';
  end if;

  -- حدّ الصور حسب الباقة السارية (الشركة الجديدة/غير المعتمدة = حدّ برو). لا يمنع إعادة حفظ معرض أكبر من الحدّ بعد انتهاء الباقة
  -- طالما لا تُضاف صور (التقليص دائمًا مسموح).
  v_max := case when v_new then s.pro_max_photos else coalesce(public.company_max_photos(c.id), 0) end;
  if v_has_images and coalesce(array_length(v_urls, 1), 0) > v_max then
    if v_new or coalesce(array_length(v_urls, 1), 0) > (select count(*) from public.company_images where company_id = c.id) then
      raise exception 'too_many_images';
    end if;
  end if;

  if v_new then
    insert into public.companies (
      owner_id, category, name, description, logo_url, province, region, manager_name, phone, phone2,
      building_no, floor_no, unit_no, tax_card_no, commercial_register_no, sub_area, street
    ) values (
      v_uid, v_cat, v_name, v_desc, v_logo, v_prov, v_reg, v_mgr, v_phone, v_phone2,
      v_bld, v_flr, v_unit, v_tax, v_reg_no, v_sub, v_street
    ) returning * into c;
  else
    update public.companies
       set category = v_cat, name = v_name, description = v_desc, logo_url = v_logo, province = v_prov, region = v_reg,
           manager_name = v_mgr, phone = v_phone, phone2 = v_phone2, building_no = v_bld, floor_no = v_flr, unit_no = v_unit,
           tax_card_no = v_tax, commercial_register_no = v_reg_no, sub_area = v_sub, street = v_street,
           status = case when status = 'rejected' then 'pending' else status end,
           reject_reason = case when status = 'rejected' then null else reject_reason end,
           updated_at = now()
     where id = c.id
     returning * into c;
  end if;

  if v_has_images then
    select coalesce(array_agg(url), '{}') into v_existing from public.company_images where company_id = c.id;
    -- صور جديدة؟ تتطلب باقة سارية (أو شركة لم تُعتمد بعد: الفترة المجانية لم تبدأ).
    if exists (select 1 from unnest(v_urls) u where not (u = any (v_existing)))
       and c.approved_at is not null
       and not public.company_feature_active(c.id, 'photos') then
      raise exception 'photos_inactive';
    end if;

    delete from public.company_images where company_id = c.id and not (url = any (v_urls));
    for i in 1 .. coalesce(array_length(v_urls, 1), 0) loop
      update public.company_images set sort_order = i where company_id = c.id and url = v_urls[i];
      if not found then
        insert into public.company_images (company_id, owner_id, url, sort_order) values (c.id, v_uid, v_urls[i], i);
      end if;
    end loop;
  end if;

  return public.get_my_company();
end;
$$;

revoke all on function public.save_my_company(jsonb) from public, anon;
grant execute on function public.save_my_company(jsonb) to authenticated;

create or replace function public.admin_list_companies()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  s public.company_settings%rowtype;
begin
  if not public.admin_has_permission('deals') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into s from public.company_settings where id = true;
  perform public.company_emit_notices(null);
  return coalesce((
    select jsonb_agg(q.x order by q.created_at desc)
      from (
        select c.created_at,
               jsonb_build_object(
                 'id', c.id, 'owner_id', c.owner_id, 'category', c.category, 'name', c.name, 'description', c.description,
                 'logo_url', c.logo_url, 'province', c.province, 'region', c.region, 'sub_area', c.sub_area, 'street', c.street, 'manager_name', c.manager_name,
                 'phone', c.phone, 'phone2', c.phone2, 'building_no', c.building_no, 'floor_no', c.floor_no, 'unit_no', c.unit_no,
                 'tax_card_no', c.tax_card_no, 'commercial_register_no', c.commercial_register_no,
                 'status', c.status, 'reject_reason', c.reject_reason, 'admin_note', c.admin_note,
                 'approved_at', c.approved_at, 'created_at', c.created_at,
                 'owner_name', p.full_name, 'owner_phone', p.phone_e164, 'owner_email', u.email::text,
                 'free_until', case when c.approved_at is null then null else c.approved_at + make_interval(days => s.free_days) end,
                 'phone_until', public.company_feature_until(c.id, 'phone'),
                 'photos_until', public.company_feature_until(c.id, 'photos'),
                 'tier', public.company_tier_info(c.id) -> 'tier',
                 'tier_source', public.company_tier_info(c.id) -> 'source',
                 'images', coalesce((
                     select jsonb_agg(jsonb_build_object('id', i.id, 'url', i.url) order by i.sort_order, i.created_at)
                       from public.company_images i where i.company_id = c.id
                   ), '[]'::jsonb)
               ) as x
          from public.companies c
          left join public.profiles p on p.id = c.owner_id
          left join auth.users u on u.id = c.owner_id
      ) q
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_list_companies() from public, anon;
grant execute on function public.admin_list_companies() to authenticated;

notify pgrst, 'reload schema';
