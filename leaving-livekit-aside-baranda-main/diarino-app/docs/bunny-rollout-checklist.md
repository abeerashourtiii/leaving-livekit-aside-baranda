# قائمة التحقق أثناء فترة الانتقال (Bunny + رجوع احتياطي مؤقت)

## ضبط الرجوع الاحتياطى المؤقت
- **الموبايل (EAS)**: أضف `EXPO_PUBLIC_CLOUDINARY_FALLBACK=1` فى متغيرات بيئة الـ profile المستخدم (preview/production) ثم ابنِ APK/iOS.
- **الويب (shahir.site)**: المتغير `EXPO_PUBLIC_*` يُدمَج وقت **البناء** (`build:web`) — اضبطه فى بيئة البناء (مثل Cloudflare Pages ← Variables) ثم أعد النشر.
- ⚠ المتغير يُثبَّت داخل النسخة: **إيقافه لاحقًا = حذف المتغير + بناء/نشر جديد** (لا يمكن إيقافه عن بُعد لنسخ مثبّتة).
- الرجوع يعمل فقط عند «تعذّر Bunny» (غير مهيّأ 501/404، انقطاع، صورة >8MB، HEIC/نوع غير مدعوم، فشل إنشاء فيديو Bunny). لا يعمل مع: تجاوز الحد اليومى، فشل نقل الفيديو نفسه (TUS)، `EXPO_PUBLIC_BUNNY_STREAM_STRICT=1`.
- الموسيقى (الأدمن) على Cloudinary بقرار معتمد — لا علاقة لها بهذا المتغير.

## الاختبار (على Android APK وiOS وWeb، العربية والإنجليزية)
| الشاشة | ما تفعله | المتوقع |
|---|---|---|
| نشر إعلان صور (≥2) / تعديله | أضف صورًا | ملفات تحت `ri/<userId>/` فى Storage، وروابط `…/ri/…` فى `properties.media` |
| نشر إعلان فيديو + غلاف مخصص | فيديو + غلاف | الفيديو على Bunny Stream، والغلاف `ri/…` |
| الإعلان الممول | صورة ثم فيديو ≤60ث | صورة `ri/…`، فيديو Bunny (يظهر الغلاف بعد انتهاء الترميز) |
| بانر (الأدمن) + مساحة إعلانية (قص: ملء واحتواء) | ارفع وقصّ | يظهر المقصوص صحيحًا فى الكاروسيل والمعاينة |
| شعار شركة / صورة البروفايل | ارفع | تُحفَظ (الحفظ يرفضها لو Bunny غير مسجَّل نطاقه — راجع `bunny_media_hosts`) |
| صورة دردشة / بوستر بث / عنصر قائمة | ارفع | تظهر لدى الطرف الآخر |
| حذف إعلان / استبدال صورة | احذف | صف `img:…` فى `bunny_cleanup_queue` ثم يُحذف الملف |

## كيف تعرف أن الرفع ذهب إلى Bunny وليس الرجوع الاحتياطى؟ (SQL)
```sql
-- آخر ما رُفع: الصور الجديدة يجب أن تحتوى /ri/ (Bunny) لا res.cloudinary.com
select 'properties' t, count(*) filter (where media::text like '%/ri/%') bunny, count(*) filter (where media::text like '%res.cloudinary.com%') cloudinary
  from properties where created_at > now() - interval '3 days'
union all select 'profiles (الإجمالى: القديم يبقى Cloudinary — راقب نمو عمود bunny)', count(*) filter (where avatar_url like '%/ri/%'), count(*) filter (where avatar_url like '%res.cloudinary.com%')
  from profiles
union all select 'ad_banners', count(*) filter (where image_url like '%/ri/%'), count(*) filter (where image_url like '%res.cloudinary.com%')
  from ad_banners where created_at > now() - interval '3 days'
union all select 'sponsored_ads', count(*) filter (where media_url like '%/ri/%' or media_url ~ '/[0-9a-f-]{36}/play_'), count(*) filter (where media_url like '%res.cloudinary.com%')
  from sponsored_ads where created_at > now() - interval '3 days';
```
مؤشر إيجابى إضافى: `select count(*) from bunny_images where created_at > now() - interval '3 days';` (كل صورة نجحت على Bunny تضيف صفًا).
العمود `cloudinary` > 0 (فى الجداول المحدّدة بالأيام) بعد الاختبار = ذهب شىء عبر الرجوع الاحتياطى (راجع سبب تعذّر Bunny).
**أوقف الرجوع** عندما يكون `cloudinary = 0` لكل الشاشات.
