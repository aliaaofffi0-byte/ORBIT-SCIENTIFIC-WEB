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

- نقل السكربتات المكتوبة داخل الصفحات (90 سكربت) إلى ملفات مستقلة، لإزالة `unsafe-inline` (آخر جزء من H4، التحذير الوحيد بفحص الجاهزية).
- تقسيم `content.js` وترتيب ملفات اللوحة المكررة (M-q، مرحلة 4 بخطة الفحص).
- اختبار مسار الطلب ← العرض ← الطلب المدفوع ← التسليم في سوق الخبراء قبل فتحه.
- سوق الخبراء مغلق عند الإطلاق. الدفع P2P (مثل بايننس) مفتوح، ويُغلق بـ `ORBIT_P2P_ENABLED=0`.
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

## fix56 + fix57 (2026-12-11) — review H4 (admin pages off the public site)
- The dashboard nginx only serves listed files: added the expert management page and its css/js (`server-config/ops-snapshot/nginx/orbit-dashboard`), and placed the files. `https://orbitiraq.com/research-experts-admin.html` now only forwards to the dashboard.

## Off-site backup (2026-12-11) — review H12 (backups)
- Daily at 04:30 (server time) the full and database backups are uploaded encrypted (rclone crypt) to Google Drive through the owner's own Google OAuth client; 8 days kept. Scripts: `server-config/offsite/`. First upload and read-back checked (PASS).

## fix58 (2026-12-11) — review H12 (app no longer runs as root)
- The live backend runs as system user `orbit` (pm2 `uid`), keeping its environment; automatic rollback if health fails. `/root` is pass-through only and other `/root` folders are closed to other users, so the app cannot read backup keys or other root files. Database-writing cron jobs and the notifications/crossref services run as `orbit`; deploys hand new files to `orbit` (`server-config/deploy.sh`). Script: `server-config/fix58/`.

## fix59 + fix61 (2026-12-11) — staging review accounts
- Staging has one account per role for the independent re-check (2 students, instructor, admin); passwords generated on the server and given by the owner. Removed after the review.
- Staging had `ORBIT_ADMIN_2FA_OPTIONAL=1` in its `.env` (left from earlier testing): removed. Admin without 2FA is now refused on staging too (live never had it).

## Review status (report of 2026-12-10, main @ 6fde319)
| Group | Status |
| --- | --- |
| C1, C2, C3, C5 | Fixed (C3: automatic payment routes deleted, not hidden) |
| C4 | Fixed differently by owner decision: P2P balance purchase activates at once (Binance-style), recorded as approved by the system, never by the buyer; server kill switch `ORBIT_P2P_ENABLED` |
| H1–H3, H5–H13 | Fixed |
| H4 | Fixed except `unsafe-inline` (90 inline scripts): escaping, admin pages only on the dashboard, `https:` removed from script-src |
| M-a … M-p | Fixed |
| M-q | Partly: paymentsV2.js 3010 → 364 lines, dead assistants removed; content.js split and dashboard file clean-up remain |
| Low items | Fixed |
| Acceptance 1–3 | Checked on a fresh clone: `npm ci && npm run migrate && npm start` on an empty DB works; `npm test` 43/43; `/api/health` shows version and commit |
| Acceptance 4 | Waiting for the independent re-check |

## fix62 + fix63 (2026-12-11) — second review, high items
- Fresh install accepts manual P2P payments: migration 041 removes the old 001_init `payment_method IN ('mastercard','zaincash')` CHECKs from `subscriptions`/`user_memberships` (production never had them); test `fresh-install.test.js` builds the database from migrations only. Tests 44/44.
- Old expert market (pm2 `orbit-research-experts`, port 4025, ran as root) stopped and removed; nginx `/research-experts` answers 410; `/opt/orbit-research-experts` closed (700).
- Root never runs code the app can change: `/root/backend` is `root:orbit`, read-only for `orbit`; only `data/`, `uploads/`, `storage/`, `logs/` belong to `orbit`; `.env` 640. Avatar job runs as `orbit` from `/usr/local/lib/orbit/`. Deploys keep this ownership.
- Staging runs as its own user `orbit-staging` (backend and mail catcher) with its own `node_modules` (was a link into the live app); it cannot read live settings or data. Public upload folders are configurable (`PUBLIC_UPLOADS_DIR`, `PUBLIC_WEB_ROOT`), so staging writes to its own folders. Staging is still on the same server: full separation needs a second server.

## fix64 (2026-12-11) — second review conditions (written from the review's notes; to be confirmed against the reviewer's list)
P2P instant activation (Binance-style) is kept, with these guards:
1. Approved as the system (`reviewed_by` NULL), never the buyer (fix51).
2. Server kill switch `ORBIT_P2P_ENABLED=0` (fix51).
3. Money enters P2P only through an admin top-up of an agent (ledger `topup`, note required); a buyer's balance only comes from an agent's release or an admin's appeal decision.
4. Daily spend limit per account from balance: `ORBIT_P2P_DAILY_SPEND_CAP_CENTS` (default 50000 = $500).
5. The referral commission on a balance purchase is held (`p2p_held_commissions`, migration 042) until an admin releases or rejects it; an admin cannot review a commission that is theirs.
6. Daily reconciliation: top-ups − withdrawals = agents + students + spent on courses, plus every instant activation of the day: `GET /api/content/admin/p2p/reconciliation`, a screen under "وكلاء P2P" in the dashboard, and a morning e-mail to the admins (`scripts/p2p-daily-report.js`, cron 08:17 Baghdad, user `orbit`).

`unsafe-inline` stays for now, held by tests (`test/csp-inline.test.js`):
1. `script-src` is exactly `'self' 'unsafe-inline' blob: https://assets.mediadelivery.net` (no `https:`, no `unsafe-eval`), with `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`.
2. Inline scripts (90) and inline handlers (102) may only go down; new code goes in files (the new admin screen is `assets/orbit-admin-p2p-checks.js`).
3. Pages that show what users typed escape it (an escape helper or `orbit-safe-html.js`).
Target for removing the last inline scripts: to be agreed with the reviewer (proposed: 31 Jan 2027).

## fix66 (2026-12-11) — P2P feedback, like Binance
- After a completed order (`released` or decided for the buyer) the buyer rates the agent 👍/👎 with a short comment (one per order, editable): `POST /api/content/p2p/orders/:id/feedback`, table `p2p_feedback` (migration 043).
- Agent stats show the positive rate and the number of ratings on the market list and in the order; `GET /api/content/p2p/agents/:id/feedback` lists recent ratings with the buyer's name masked.
- Order page: rating box in `assets/p2p/p2p-feedback.js` (external file, no new inline script). Test `p2p-feedback.test.js`; tests 51/51.

## fix74 — third review (Dr. Ibraheem, e3e5a70)
- Publication support from balance: one db.transaction (no hand-opened BEGIN), target journal checked before any money moves; a failure rolls back the payment too.
- Repeats: every balance payment takes an Idempotency-Key and refuses the same purchase from the same account inside 120 s (409 duplicate_request). Five clicks at once: one accepted.
- Plans: an active plan is never replaced (409 active_membership, warning on the checkout page).
- Referral commission on plans paid from balance is held for an admin, like courses (migration 044).
- Plans have a $1000 daily cap from balance (annual Diamond), courses keep $500.
- Journal Explorer from balance: one shared function for both routes (refused while active).
- Tests run with the production setting ORBIT_MANUAL_PAYMENTS=0; 11 new tests for the review points.
- Reconciliation matches amounts per ledger row, not only counts.
- /api/health/backup for the outside monitor (503 when the hourly Drive copy is older than 2 h).
- server-config/fix74: alerts to owner + platform mailbox, 2-hour hourly-copy alert, weekly report, monthly restore test, old .env copies shredded, staging review accounts.
