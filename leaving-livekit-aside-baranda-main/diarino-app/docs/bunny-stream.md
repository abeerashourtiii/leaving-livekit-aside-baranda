# Bunny Stream — فيديوهات الريلز الجديدة

الفيديوهات **الجديدة** (الريلز) تُرفع مباشرةً من التطبيق (أندرويد/آيفون/الويب) إلى Bunny Stream؛ الصور والفيديوهات القديمة تبقى على Cloudinary بلا أى تغيير.

## 1) إعدادات مكتبة الفيديو فى Bunny (من لوحة Bunny، مرة واحدة)
Stream → Video Library → (مكتبتك):
- **Delivery Network**: Standard، منطقة **Europe** مفعّلة و**Middle East & Africa (MEA) معطَّلة**؛ التخزين Single region = Europe.
- **Encoding → Resolutions**: فعّل **360p و480p و720p فقط** (ألغِ 1080p و4K).
- **Encoding → Keep original files**: **OFF** (يُحذف الملف الأصلى بعد انتهاء الترميز).
- **Encoding → MP4 Fallback**: **ON** (ملفات `play_360p/480p/720p.mp4` — يعتمد عليها الويب shahir.site؛ الموبايل يشغّل HLS).
- HDR → SDR tone-mapping يتولّاه Bunny تلقائيًا؛ الصورة المصغّرة `thumbnail.jpg` تُولَّد تلقائيًا.
- (اختيارى) **Allowed Domains/Referrers** على الـ Pull Zone: `shahir.site` — يمنع تضمين الفيديوهات خارج موقعك. لا تفعّل Token Authentication (التطبيق لا يوقّع روابط المشاهدة).

## 2) أسرار Supabase (Edge Functions Secrets)
```
supabase secrets set BUNNY_STREAM_API_KEY=<مفتاح API الخاص بالمكتبة (Library API Key)>
supabase secrets set BUNNY_STREAM_LIBRARY_ID=<رقم المكتبة>
supabase secrets set BUNNY_STREAM_CDN_HOSTNAME=<اسم نطاق الـ CDN مثل vz-xxxxxxxx-xxx.b-cdn.net>
# اختيارية
supabase secrets set BUNNY_UPLOAD_DAILY_LIMIT=60        # الافتراضى = UPLOAD_DAILY_LIMIT أو 60
supabase secrets set BUNNY_TUS_EXPIRE_SECONDS=21600     # صلاحية توقيع الرفع (الافتراضى 6 ساعات)
# موجود أصلًا ويُستخدم أيضًا لجدولة التنظيف:
# supabase secrets set CLEANUP_CRON_SECRET=<نفس سر cloudinary-cleanup>
```
**مفتاح Bunny لا يوضع أبدًا فى متغيرات `EXPO_PUBLIC_*` ولا فى كود التطبيق.**

## 3) متغيرات بيئة التطبيق (EAS / ملف .env / Cloudflare Pages للويب)
```
EXPO_PUBLIC_BUNNY_STREAM=1          # يفعّل الرفع إلى Bunny للفيديوهات الجديدة (بدونه يبقى Cloudinary)
EXPO_PUBLIC_BUNNY_STREAM_STRICT=1   # (اختيارى) لا رجوع لـ Cloudinary لو Bunny غير متاح
```
لا توجد أى متغيرات `EXPO_PUBLIC_` أخرى لـ Bunny: الروابط وبيانات الرفع تأتى من الدالة `bunny-create-video` عند كل رفع. إعدادات Cloudinary (`EXPO_PUBLIC_CLOUDINARY_*`, `EXPO_PUBLIC_SIGNED_UPLOADS*`) تبقى كما هى.

## 4) النشر
```
supabase db push                                   # migrations: 20261207000000_bunny_stream.sql ثم 20261207000100_policy_version_52.sql
supabase functions deploy bunny-create-video
supabase functions deploy bunny-cleanup            # verify_jwt=false محدَّدة فى supabase/config.toml
```
جدولة التنظيف (نفس نموذج Cloudinary — pg_cron/pg_net): استدعاء `bunny-cleanup` برأس `x-cleanup-secret` كل ~15 دقيقة (`{"mode":"process"}`) ويوميًا `{"mode":"scan","dryRun":false}` لليتامى. حذف الإعلان من التطبيق ينفّذ `process_own` فورًا لصاحبه.

## 5) كيف يعمل
- **الرفع**: التطبيق ← `bunny-create-video` (تحقق من الجلسة + حد يومى + تسجيل الملكية فى `bunny_videos`) ← يرفع الملف إلى Bunny بـ TUS مباشرةً مع شريط تقدّم الرفع نفسه. الضغط المحلى الحالى على أندرويد يبقى (يقلّل حجم الرفع) ثم يضغط Bunny ويعالج HDR ويولّد HLS + MP4 + thumbnail.
- **الحفظ**: `properties.bunny_video_id / bunny_hls_url / bunny_mp4_url / bunny_thumbnail_url`، و`media[]` يحمل الفيديو بـ `url` = رابط MP4 (فتبقى كل الأماكن القديمة التى تتوقع .mp4 شغّالة). صورة الغلاف: لو المعلن اختار غلافًا مخصصًا يُرفع على Cloudinary، وإلا تُستخدم `thumbnail.jpg` من Bunny.
- **التشغيل**: أندرويد/آيفون ← HLS (`playlist.m3u8`)، الويب ← MP4 (`play_720p.mp4` مع تراجع 480p/360p). الفيديو الجديد قد يحتاج ثوانٍ/دقائق لينتهى ترميزه — المشغّل يعيد المحاولة تلقائيًا (حتى 12 مرة كل 4 ثوانٍ).
- **الحذف**: triggers قاعدة البيانات تُدخل الفيديو للطابور عند حذف الإعلان/الحساب أو استبدال الفيديو، و`bunny-cleanup` يحذفه نهائيًا من Bunny بعد التأكد أنه غير مستخدم فى أى إعلان/مسودة.
- **الأمان**: trigger يمنع ربط إعلان بفيديو لا يملكه صاحبه؛ الجداول/الدوال لـ service_role فقط.

## 6) التحميل المسبق الموفّر للرصيد (Preload)
الهدف: تشغيل فورى عند السحب بدون دفع Bandwidth على فيديوهات لا يشاهدها المستخدم. الإعدادات كلها فى `lib/reelPreload.ts` (+ `lib/videoBuffer.ts`، `lib/reelWarmup.ts`):
- **الريل +1 و+2 فقط** (`PRELOAD_AHEAD = 2`) — **لا تحميل للريل السابق** (`PRELOAD_BEHIND = 0`).
- **الريل +1** يتجهّز فورًا؛ **+2** يتجهّز بعد أن يستقر المستخدم على الريل الحالى `PRELOAD_DWELL_MS` (1.2ث) فلا يُحمَّل شىء أثناء التمرير السريع. تسخين الـ CDN يُؤجَّل `WARM_DEBOUNCE_MS` (0.9ث، وأول تشغيل بلا تأخير).
- **كمية التحميل لكل ريل جار**: الموبايل (HLS) ≈ أول قطعتين ≈ 5–8ث عبر `preferredForwardBufferDuration = 5s` للجيران (ExoPlayer/AVPlayer يوقف التحميل عند بلوغه)؛ الويب (MP4) تسخين Range لأول `WARM_BYTES_BUNNY` = 1.5MB ≈ 5–8ث من 720p، والمتصفح يحمّل metadata فقط للمشغّلات غير النشطة.
- **باقى الفيديو** يُسحب فقط عندما يصبح الريل هو النشط (buffer النشط ≈ 11ث للأمام ويتجدد أثناء المشاهدة).
- إغلاق التطبيق أو الخروج مبكرًا: أقصى ما حُمِّل مسبقًا ≈ 5–8ث × ريلين. فيديوهات Cloudinary القديمة تتبع نفس النافذة (تسخين 2MB كما كان).
- **تُطبَّق نفس النافذة على كل شاشات الريلز**: تبويب الريلز وعارض نتائج البحث/المعلن (`app/property/[id]/reel.tsx` — كان يركّب مشغّلات ±3 أى 7 فتحوّل إلى +1/+2 فقط مع dwell وتسخين) وفيديو الإعلان الممول فى الريلز (`SponsoredVideo` يضبط buffer الجار ≈5ث).
- لضبط الاستهلاك: خفّض `NEIGHBOR_FORWARD_BUFFER_SEC` (فى `videoBuffer.ts`) أو `WARM_BYTES_BUNNY`، أو اجعل `PRELOAD_AHEAD = 1`.
