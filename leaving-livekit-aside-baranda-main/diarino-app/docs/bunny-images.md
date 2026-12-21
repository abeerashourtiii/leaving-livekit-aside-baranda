# Bunny — كل الصور الجديدة (ريلز الصور، صور الإعلانات، البانرات، المساحات الإعلانية، الشعارات، البروفايل، الدردشة، الإعلان الممول…)

> ⚠ **Bunny Stream مكتبة فيديو ولا تستضيف صورًا.** صور «ريلز الصور» تُخزَّن فى **Bunny Edge Storage** (Storage Zone) وتُخدَّم من **Pull Zone (CDN)** فى نفس حساب Bunny.
> شكل العرض كما هو: مصفوفة صور متتالية بانتقال خفيف (تلاشٍ + إزاحة 28px) + تحرك تلقائى + إزاحة يمين/يسار يدويًا (لا فيديو ولا مشغّل 0:00).

## التدفق
التطبيق ← `bunny-image-upload` (Edge Function: جلسة غير مجهولة + حد يومى + فحص بايتات JPEG/PNG/WEBP ≤ 8MB) ← Storage `ri/<userId>/<imageId>.<ext>` ← رابط `https://<CDN>/ri/...` يُحفظ فى `properties.media` + سجل ملكية `bunny_images`.
العرض: `cldOptimized()` يضيف `?width=…&quality=…` لروابط Bunny (يعمل مع **Bunny Optimizer**؛ بدونه تُعرض الصورة كما رُفعت).
الحذف/التنظيف: triggers على `properties` ← طابور `bunny_cleanup_queue` بمفتاح `img:<uuid>` ← `bunny-cleanup` (بعد التأكد أنها غير مستخدمة) + فحص يتامى (≥48 ساعة).
الرجوع الآمن: لو الدالة غير مهيّأة/تعذّر الاتصال/الصورة >8MB/نوع غير مدعوم (HEIC) ← الصورة تُرفع على Cloudinary كما كان (إلا مع `EXPO_PUBLIC_BUNNY_STREAM_STRICT=1`). الصور القديمة على Cloudinary تبقى كما هى.

## الإعداد (مرة واحدة)
1. Bunny ← **Storage** ← Add Storage Zone (منطقة أوروبا مثل الفيديو) ← انسخ **Password** (ليس Read-only).
2. Bunny ← **CDN** ← Add Pull Zone (Origin = Storage Zone) ← انسخ نطاقه (`xxx.b-cdn.net`) أو اربط نطاقًا مخصصًا. فعّل **Optimizer** (موصى به لتصغير الصور عند العرض) وCache.
3. الأسرار: `supabase secrets set BUNNY_STORAGE_ZONE=… BUNNY_STORAGE_ACCESS_KEY=… BUNNY_IMAGE_CDN_HOSTNAME=xxx.b-cdn.net` (اختيارى `BUNNY_STORAGE_HOST=ny.storage.bunnycdn.com` لمنطقة غير Falkenstein).
4. `supabase db push` (migration `20261218000000_bunny_images_policy_56.sql`) ثم `supabase functions deploy bunny-image-upload` و`bunny-cleanup`.
5. التفعيل فى التطبيق = نفس `EXPO_PUBLIC_BUNNY_STREAM=1` (تعطيل الصور وحدها: `EXPO_PUBLIC_BUNNY_IMAGES=0`).
6. لا تغيّر CSP/النطاقات على الويب إن كانت الصور تُحمَّل من `*.b-cdn.net`؛ ولنطاق مخصص أضفه لـ `img-src` فى `public/_headers` إن وُجد.

## اختبار سريع
انشر إعلان صور (≥2) ← تحقق من ظهور ملف تحت `ri/<userId>/` فى Storage وصف فى `bunny_images` ← افتحه فى الريلز: تحرك تلقائى + انتقال ناعم + إزاحة يمين/يسار ← عدّل الإعلان واحذف صورة/احذف الإعلان ← يظهر صف `img:…` فى `bunny_cleanup_queue` ويُحذف الملف خلال دقائق.


## قرار «Bunny حصريًا» (migration `20261219000000_all_media_bunny_policy_57.sql`)
- **كل رفع جديد** للصور → Bunny Storage (`uploadImage` فى `lib/mediaUpload.ts`)، وللفيديو (الإعلان/الريلز/فيديو الإعلان الممول المخصص ≤60ث) → Bunny Stream. **Cloudinary للعرض القديم فقط** (الروابط المخزّنة سابقًا تبقى تعمل كما هى).
- **الاستثناء الوحيد**: الملفات الصوتية (موسيقى الأدمن `AdminMusic`) ما زالت على Cloudinary لأن القرار شمل الصور والفيديو فقط.
- قص البانرات/المساحات: الأصل كامل على Bunny ومواصفات القص فى الرابط (`?cr=x,y,w,h,sw,sh[&pad=1]`) ويطبّقها `AdImage` عند العرض.
- قاعدة البيانات تتحقق من روابط Bunny فى صور البروفايل والإعلان الممول (`is_bunny_image_url` / `is_bunny_video_url`: نمط الرابط + الملف مسجَّل باسم المالك + نطاق الـ CDN مسجَّل فى `bunny_media_hosts` تلقائيًا عند الرفع).
- التنظيف: أى سجل يحمل صورًا (إعلان/بروفايل/بانر/مساحة/ممول/قائمة/خدمات/بث/دردشة/شركة) عند حذفه أو تغيير صورته ← طابور Bunny ← حذف من Storage بعد التأكد أنها غير مستخدمة.

## كل المتغيرات المطلوبة
| النوع | الاسم | القيمة |
|---|---|---|
| Supabase Secret | `BUNNY_STREAM_API_KEY` | مفتاح مكتبة الفيديو (موجود) |
| Supabase Secret | `BUNNY_STREAM_LIBRARY_ID` | رقم المكتبة (موجود) |
| Supabase Secret | `BUNNY_STREAM_CDN_HOSTNAME` | نطاق CDN للفيديو `vz-xxxx.b-cdn.net` (موجود) |
| Supabase Secret | `BUNNY_STORAGE_ZONE` | اسم الـ Storage Zone |
| Supabase Secret | `BUNNY_STORAGE_ACCESS_KEY` | **Password** للـ Storage Zone (ليس Read-only) |
| Supabase Secret | `BUNNY_IMAGE_CDN_HOSTNAME` | نطاق الـ Pull Zone للصور `xxx.b-cdn.net` أو نطاق مخصص |
| Supabase Secret (اختيارى) | `BUNNY_STORAGE_HOST` | `storage.bunnycdn.com` (Falkenstein، الافتراضى) أو `ny.storage.bunnycdn.com`… |
| Supabase Secret (اختيارى) | `BUNNY_UPLOAD_DAILY_LIMIT` | حد الرفع اليومى للمستخدم (الافتراضى 60) |
| EXPO_PUBLIC (EAS) | `EXPO_PUBLIC_BUNNY_STREAM` | افتراضيًا مفعّل؛ `0` = إيقاف طارئ للفيديو على Bunny |
| EXPO_PUBLIC (EAS) | `EXPO_PUBLIC_BUNNY_IMAGES` | افتراضيًا مفعّل؛ `0` = إيقاف طارئ للصور على Bunny |
| EXPO_PUBLIC (EAS) | `EXPO_PUBLIC_CLOUDINARY_FALLBACK` | غير مضبوط (افتراضى). `1` = رجوع **طارئ** لـ Cloudinary عند تعذّر Bunny |
| EXPO_PUBLIC (EAS) | `EXPO_PUBLIC_BUNNY_STREAM_STRICT` | غير مضبوط. `1` يمنع أى رجوع لـ Cloudinary حتى مع FALLBACK |
إعدادات Bunny.net: Storage Zone + Pull Zone (Origin = الـ Storage Zone) + **Optimizer مفعّل** على الـ Pull Zone + (اختيارى) نطاق مخصص مثل `img.shahir.site` مع شهادة SSL مجانية.
