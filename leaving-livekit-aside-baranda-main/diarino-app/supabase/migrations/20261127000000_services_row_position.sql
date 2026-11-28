-- supabase/migrations/20261127000000_services_row_position.sql
-- ↔ ضمان موضع قسم «الخدمات» فى بيانات الترتيب المخزّنة (menu_items.sort_order) كى لا يطغى ترتيب قديم على التعديل:
--   الترتيب النهائى من الأعلى: (انشر عقارك / اطلب عقارك / ابحث عن عقار) ← قسم «الخدمات» بالكامل ← (احمي استثمارك / الإعدادات) ← باقى الكروت.
--   * لو صف «الخدمات» غير موجود (مثلًا حُذف من لوحة الأدمن) يُعاد إنشاؤه فى هذا الموضع.
--   * لو موجود فى موضع آخر (أسفل «احمي استثمارك» أو غيره) يُنقل ليصبح قبله مباشرة (تُزاح الصفوف من «احمي استثمارك» فما بعده خطوة).
--   * لو تكرر الصف يبقى واحد فقط.
--   صف «الخدمات» = حاوية القسم (شريط كروت الشركات + «أضف شركتك») وليس كارتًا — يعرضه التطبيق الجديد كحاوية فى موضعه. ⚠ التطبيق/الويب القديم
--   (قبل هذا الإصدار) لا يعرف العلامة (action_type=route + action_value=/services) فيعرض بطاقة زرقاء بنجمة ويُبقى الحاوية القديمة فى أسفل الصفحة،
--   فيلزم نشر الإصدار الجديد (npm run build:web ثم رفع dist على Cloudflare Pages، وللأندرويد/آيفون بناء جديد أو eas update).
-- الملف idempotent: تشغيله أكثر من مرة آمن، وادارة الأدمن لموضع الصف (↑/↓) تظل كما هى بعده.
do $$
declare
  v_protect integer;
  v_svc uuid;
begin
  -- أول صف خدمات (بحسب الترتيب)، وحذف أى تكرار.
  select id into v_svc
    from public.menu_items
   where action_type = 'route' and btrim(action_value) = '/services'
   order by sort_order, id
   limit 1;

  if v_svc is not null then
    delete from public.menu_items
     where action_type = 'route' and btrim(action_value) = '/services' and id <> v_svc;
  end if;

  -- مرجع الموضع: كارت «احمي استثمارك» (بغض النظر عن التشكيل).
  select m.sort_order into v_protect
    from public.menu_items m
   where regexp_replace(m.title, '[\u064B-\u065F\u0640]', '', 'g') in ('احمي استثمارك', 'احمى استثمارك', 'وكيلك القانوني')
   order by m.sort_order
   limit 1;

  if v_protect is null then
    -- لا مرجع: لو الصف غير موجود نضعه بعد أول ثلاثة عناصر (انشر/اطلب/ابحث)، وإلا نتركه كما هو.
    if v_svc is null then
      v_protect := 3;
    else
      return;
    end if;
  end if;

  -- نزيح «احمي استثمارك» وما بعده خطوة (دون الصف نفسه) ثم نضع الخدمات فى مكانه الأصلى = قبله مباشرة.
  update public.menu_items
     set sort_order = sort_order + 1
   where sort_order >= v_protect
     and (v_svc is null or id <> v_svc);

  if v_svc is null then
    insert into public.menu_items (title, subtitle, color, icon_key, size, action_type, action_value, sort_order)
    values ('الخدمات', null, '#1E5AA8', 'star', 'full', 'route', '/services', v_protect);
  else
    update public.menu_items
       set sort_order = v_protect, size = 'full', action_type = 'route', action_value = '/services'
     where id = v_svc;
  end if;
end $$;

notify pgrst, 'reload schema';
