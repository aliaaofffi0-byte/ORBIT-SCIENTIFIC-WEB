# ملاحظات المطوّر: شنو تغيّر قبل نسخة الإطلاق

نسخة الإطلاق: 10 كانون الأول 2026. فحص الجاهزية: 64 ناجح، 0 فاشل، تحذير واحد (H4)، والنتيجة READY.
النسخة الاحتياطية المقفلة للإطلاق: `/root/orbit-backups/launch/orbit-LAUNCH-2026-12-10.tar.gz`.

كل إصلاح جُرّب أولاً على نسخة معزولة من آخر نسخة احتياطية (منفذ 4099 وقاعدة بيانات منفصلة)، ثم طُبّق على الموقع الحي مع نسخة احتياطية قبل التطبيق.

| الإصلاح | شنو تغيّر | الملفات |
| --- | --- | --- |
| fix44 | اختبار فقط، بدون تغيير على الموقع: صرف مستحقات الخبير بـ 25 ضغطة متزامنة صُرف مرة واحدة. ورُفض الصرف عند وجود نزاع، وقبل انتهاء مهلة الاعتراض، وقبل موافقة الطالب، ومن الطالب أو الزائر (10/10). | لا شيء |
| fix43 | إيميل دخول ثانٍ لحساب الأدمن (جدول `user_login_emails`)، ورمز استعادة 2FA من 8 أرقام يُرسل للإيميلين (جدول `totp_recovery_codes`) مع حد طلب واحد كل دقيقة. التسجيل يرفض الإيميل الثاني. عُطّل حساب الطالب القديم رقم 29 ولم يُحذف (13/13). | `src/routes/auth.js`، صفحتا `login.html` |
| fix41 | فحص ClamAV: يكشف EICAR وملف clam.pdf. حماية الرفع ترفض الملف المصاب (400)، وتوقف الرفع (503) إذا تعطّل الفاحص. | لا شيء |
| fix40 | اختبار قبول كامل على نسخة معزولة (36/36): التسجيل، والدفع، وقفل الحلقات، والكويز، والامتحان، والشهادة، والتحقق منها، والخروج. وجُرّب استرجاع نسخة كاملة. | لا شيء |
| fix39 | سياسة احتفاظ النسخ: 24 ساعية، و7 يومية، و4 أسبوعية، و3 شهرية. فحص الجاهزية v2.3 (فحص المعاينة V4 وسجل النسخ B5). توحيد ملف nginx. | `/root/orbit-backup/`، `/root/orbit-readiness-check.sh`، nginx |
| fix38 | تنظيف بيانات الاختبار، وسحب كود قفل الحلقات للمراجعة. | لا تغيير على الكود |
| fix37 | سكربتات النسخ الاحتياطي والاسترجاع، مع نسخة أمان قبل أي استرجاع. | `/root/orbit-backup/` |
| fix36 | حذف `unsafe-eval` من سياسة CSP. | nginx |
| fix35 | كويزات للحلقات 1 إلى 3. | قاعدة البيانات (`lesson_quizzes`) |
| fix34 | منع إعادة رفع نفس إثبات الدفع (بصمة الملف، 409)، ورفع حد الطلبات إلى 2000 بالدقيقة، وتقييم واحد لكل طلب، ونسخ احتياطية. | `src/middleware/upload.js`، `server.js` |
| fix27 إلى fix32 | اختبارات كاملة للأدوار الخمسة وإصلاح ما ظهر فيها. ومعها كويزات الحلقات وتقارير الجاهزية. | عدة ملفات |

## باقي بعد الإطلاق

- نقل السكربتات المكتوبة داخل الصفحات إلى ملفات مستقلة، لإزالة `unsafe-inline` (التحذير H4).
- اختبار مسار الطلب ← العرض ← الطلب المدفوع ← التسليم في سوق الخبراء قبل فتحه.
- سوق الخبراء وسوق P2P مغلقان عند الإطلاق.
- مطابقة المدفوعات اليدوية مع كشف الحساب يومياً في الأسابيع الأولى.
- مراجعة الدكتور علي هادي لأسئلة الكويزات والامتحان، وربط حسابه عند وصول إيميله.

## fix49 — review H1, H2, H13 (2026-12-10)
- Per-account login lockout (10 failures per account+IP, 30 per account, 15-minute block); table `orbit_login_attempts` (migration 036).
- Email verification needs the account password; registering again on an unverified email replaces its password (account pre-hijack).
- 2FA setup/enable need the current password; new admins enrol 2FA from the dashboard login page.
- Reset links, reset codes, 2FA recovery codes and verification codes are consumed atomically.
- `Cache-Control: no-store` on every /api/auth answer.
- Payment-proof dedupe uses the app database, claims atomically, releases failed uploads, fails closed; PNG proofs must end at IEND.
- A conversation can only be opened with an active, not suspended expert.

## fix51 — review H5, H6, H7, M-h (2026-12-10)
- Apple purchases: production accepts only App Store receipts (Sandbox only with ORBIT_APPLE_ALLOW_SANDBOX=1).
- Competitions: time limit checked on the server; a prize course is created pending and needs admin approval (no proof needed, no new competition).
- Lesson delete: archived to `orbit_deleted_records` (migration 037), then deleted following foreign keys only; one implementation for both admin routes.
- Sessions: 30-day maximum age; changing the password or turning off 2FA signs out the other devices.
- P2P (Binance-style) is the payment method: open by default (ORBIT_P2P_ENABLED=0 closes it); paying from balance activates the course at once, approved by the system, never by the buyer.

## fix52 (2026-12-10)
- 2FA recovery: the e-mailed code is removed; ten printed one-time codes (hashed, migration 038) are shown when 2FA is turned on and can be renewed from security.html with password + app code.
- Payments are P2P (Binance-style) and manual proof only: the ZainCash API, card gateway, recurring charging and Apple in-app purchase routes and services are deleted; old PHASE8 test scripts and test-openai.js removed.
- Off-site backup: encrypted daily copy to Google Drive with rclone (server-config/offsite/).

## fix53 (2026-12-10) — review H9 + low items
- ALLOWED_ORIGINS and PUBLIC_BASE_URL from .env; staging runs the same files as production; no hardcoded /root paths.
- /api/health returns the package version and the deployed Git commit (REVISION file written by the deploy).
- Server starts without an OpenAI key; anas-v4 style examples optional; /auth/me reports emailVerified; nobody approves their own payment; bank/transfer detail changes are audited; reset token never in a URL; old ../frontend mount removed; dashboard loads its own copies of scripts (no cross-origin scripts); .env.example cleaned (NODE_ENV=production); server IP removed from STAGING.md; nginx gzip config.
- M-i: payment proofs never served by /uploads, however the path is encoded.

## fix54 (2026-12-10) — review medium items
- M-a experts are judged only on their own messages; M-g conversation status follows fixed steps (only the expert marks "agreed", closed stays closed for participants).
- M-b visitors get 15 assistant messages a day; new paid translations are budgeted per address and per day; the unused anas-v3 assistant is removed.
- M-c the assistant no longer reads internal settings/competitions, and the visitor's text is passed as data.
- M-d virus scanning no longer blocks the server; conversation access is checked before any upload.
- M-e users can only point to and delete their own profile picture.
- M-f failed quizzes hide the right answers and need a 10-minute pause (8 a day); a failed final exam waits 24 hours; exam questions are shuffled per attempt.
- M-j the server stores the dinar amount to transfer and the rate used (migration 039).
- M-n password checks no longer block the server (async bcrypt).
- M-o admin user/subscription lists are paged.
- M-p a user with money records cannot be hard-deleted (migration 040 trigger).
- M-m tables are created only by migrations, never at startup.
- M-q dead code removed (anas-v3, old migrations folders).

## fix55 (2026-12-10) — review H4 (rest)
- Expert management page moved to dashboard.orbitiraq.com; the public address only forwards there.
- CSP script-src no longer allows any https: site, only this site and assets.mediadelivery.net (video player). 'unsafe-inline' stays until the inline scripts are moved to files.
