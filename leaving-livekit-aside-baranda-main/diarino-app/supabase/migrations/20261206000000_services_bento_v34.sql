-- «الخدمات» (تصميم v34 — ترتيب فقط، لا تغيير فى الوظائف): العمود المتكدّس بجانب «التطوير» يصير: التشطيبات أعلى ثم التسويق (كان العكس).
-- نبدّل ترتيب بطاقتى menu_items (/services/marketing و/services/finishing) فقط لو كانت التسويق قبل التشطيبات (أى لم يُعدَّل يدويًا من الأدمن بعد).
-- كارت «احمي استثمارك» يلى بطاقات الأنشطة مباشرة (كما هو) وزر «أضف شركتك» يُرسم بعده فى التطبيق (lib/menuRows.ts: addCompanyAnchorIndex). قابل لإعادة التشغيل.
do $$
declare
  m_id uuid; m_ord integer; f_id uuid; f_ord integer;
begin
  select id, sort_order into m_id, m_ord from public.menu_items where action_type = 'route' and btrim(action_value) = '/services/marketing' order by sort_order limit 1;
  select id, sort_order into f_id, f_ord from public.menu_items where action_type = 'route' and btrim(action_value) = '/services/finishing' order by sort_order limit 1;
  if m_id is not null and f_id is not null and m_ord < f_ord then
    update public.menu_items set sort_order = f_ord where id = m_id;
    update public.menu_items set sort_order = m_ord where id = f_id;
  end if;
end $$;
