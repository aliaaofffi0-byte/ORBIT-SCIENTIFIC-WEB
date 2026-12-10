# Orbit API map

Generated 2026-12-10 10:53 from the live server.

- Backend routes found: 349
- API paths called by the frontend: 108
- Frontend calls with no matching backend route: 26
- Backend routes never called by a page: 260

## Backend mounts (server.js)

| Prefix | File |
| --- | --- |
| `/api/account-center` | `backend/src/routes/account-center.js` |
| `/api/admin` | `backend/src/routes/admin.js` |
| `/api/anas` | `backend/src/routes/anas.js` |
| `/api/anas-v3` | `backend/src/routes/anasV3.js` |
| `/api/auth` | `backend/src/routes/auth.js` |
| `/api/career` | `backend/src/routes/career.js` |
| `/api/competitions` | `backend/src/routes/competitions.js` |
| `/api/content` | `backend/src/routes/content.js` |
| `/api/courses` | `backend/src/routes/courses.js` |
| `/api/learning` | `backend/src/routes/learning.js` |
| `/api/lms` | `backend/src/routes/lms.js` |
| `/api/magazine` | `backend/src/routes/magazine.js` |
| `/api/membership` | `backend/src/routes/membership.js` |
| `/api/payment-methods` | `backend/src/routes/paymentMethods.js` |
| `/api/payments-v2` | `backend/src/routes/paymentsV2.js` |
| `/api/protected-files` | `backend/src/routes/protectedFiles.js` |
| `/api/publish` | `backend/src/routes/publish.js` |
| `/api/research-experts` | `backend/src/routes/researchExperts.js` |
| `/api/subscriptions` | `backend/src/routes/subscriptions.js` |
| `/api/wallet` | `backend/src/routes/wallet.js` |

## Frontend call -> backend route

| Path called | Backend route | Called from |
| --- | --- | --- |
| `/api` | **not found** | frontend-site/sw.js |
| `/api/account-center/avatar` | POST `/api/account-center/avatar` (backend/src/routes/account-center.js)<br>DELETE `/api/account-center/avatar` (backend/src/routes/account-center.js) | frontend-site/assets/orbit-account-center.js |
| `/api/account-center/delete-reason` | POST `/api/account-center/delete-reason` (backend/src/routes/account-center.js) | frontend-site/assets/orbit-account-center.js |
| `/api/account-center/me` | GET `/api/account-center/me` (backend/src/routes/account-center.js) | frontend-site/assets/orbit-account-center.js, frontend-site/student.html |
| `/api/account-center/notifications` | PATCH `/api/account-center/notifications` (backend/src/routes/account-center.js) | frontend-site/assets/orbit-account-center.js |
| `/api/account-center/profile` | PATCH `/api/account-center/profile` (backend/src/routes/account-center.js) | frontend-site/assets/orbit-account-center.js |
| `/api/admin` | **not found** | frontend-dashboard/admin.html |
| `/api/admin/course-instructor-sync` | POST `/api/admin/course-instructor-sync` (backend/src/routes/admin.js) | frontend-site/assets/orbit-course-instructor-form-v1.js |
| `/api/admin/instructor-photo-upload` | POST `/api/admin/instructor-photo-upload` (backend/src/routes/admin.js) | frontend-site/assets/orbit-course-instructor-form-v1.js |
| `/api/anas/admin/conversations` | GET `/api/anas/admin/conversations` (backend/src/routes/anas.js) | frontend-site/support.html |
| `/api/anas/archive` | GET `/api/anas/archive` (backend/src/routes/anas.js) | frontend-site/assets/anas.js |
| `/api/anas/message` | POST `/api/anas/message` (backend/src/routes/anas.js) | frontend-dashboard/assets/anas.js, frontend-site/anas-v4/assets/anas-v4.js, frontend-site/assets/anas.js |
| `/api/anas/mine/X` | GET `/api/anas/mine/:id` (backend/src/routes/anas.js) | frontend-dashboard/assets/anas.js, frontend-site/assets/anas.js |
| `/api/auth` | **not found** | frontend-dashboard/login.html, frontend-site/login.html |
| `/api/auth/admin-2fa/enroll/start` | POST `/api/auth/admin-2fa/enroll/start` (backend/src/routes/auth.js) — email + password, admin without 2FA only | frontend-dashboard/login.html |
| `/api/auth/admin-2fa/enroll/finish` | POST `/api/auth/admin-2fa/enroll/finish` (backend/src/routes/auth.js) — email + password + code | frontend-dashboard/login.html |
| `/api/auth/2fa-recovery/request` | POST `/api/auth/2fa-recovery/request` (backend/src/routes/auth.js) | frontend-dashboard/login.html, frontend-site/login.html |
| `/api/auth/2fa/enable` | POST `/api/auth/2fa/enable` (backend/src/routes/auth.js) | frontend-dashboard/security.html |
| `/api/auth/2fa/setup` | POST `/api/auth/2fa/setup` (backend/src/routes/auth.js) | frontend-dashboard/security.html |
| `/api/auth/account` | DELETE `/api/auth/account` (backend/src/routes/auth.js) | frontend-site/assets/orbit-account-center.js |
| `/api/auth/change-password` | POST `/api/auth/change-password` (backend/src/routes/auth.js) | frontend-site/assets/orbit-account-center.js |
| `/api/auth/locale` | POST `/api/auth/locale` (backend/src/routes/auth.js) | frontend-site/assets/i18n.js |
| `/api/auth/login` | POST `/api/auth/login` (backend/src/routes/auth.js) | frontend-site/research-auth-gate.js |
| `/api/auth/logout` | POST `/api/auth/logout` (backend/src/routes/auth.js) | frontend-site/assets/orbit-account-center.js, frontend-site/assets/orbit-home-safe-controls.js, frontend-site/assets/orbit-student-safe-controls.js |
| `/api/auth/me` | GET `/api/auth/me` (backend/src/routes/auth.js) | frontend-dashboard/assets/anas.js, frontend-site/assets/anas.js, frontend-site/assets/orbit-home-hard-stability.js ... |
| `/api/career` | **not found** | frontend-site/assets/orbit-student-circuit-breaker.js |
| `/api/career/status` | GET `/api/career/status` (backend/src/routes/career.js) | frontend-site/assets/orbit-home-hard-stability.js, frontend-site/assets/orbit-stability-guard.js |
| `/api/certificates` | **not found** | frontend-site/assets/orbit-student-circuit-breaker.js |
| `/api/competitions` | **not found** | frontend-site/assets/orbit-student-circuit-breaker.js |
| `/api/content` | **not found** | frontend-dashboard/admin.html, frontend-site/assets/p2p/p2p-common.js |
| `/api/content/admin/course-cover` | POST `/api/content/admin/course-cover` (backend/src/routes/content.js) | frontend-dashboard/admin.html |
| `/api/content/admin/exchange-rate` | GET `/api/content/admin/exchange-rate` (backend/src/routes/content.js)<br>POST `/api/content/admin/exchange-rate` (backend/src/routes/content.js) | frontend-dashboard/admin.html |
| `/api/content/admin/expert-profiles` | GET `/api/content/admin/expert-profiles` (backend/src/routes/content.js) | frontend-dashboard/admin.html |
| `/api/content/admin/experts-market` | POST `/api/content/admin/experts-market` (backend/src/routes/content.js) | frontend-dashboard/admin.html |
| `/api/content/admin/instructor-accounts` | POST `/api/content/admin/instructor-accounts` (backend/src/routes/content.js) | frontend-dashboard/admin.html |
| `/api/content/admin/instructors-basic` | GET `/api/content/admin/instructors-basic` (backend/src/routes/content.js) | frontend-dashboard/admin.html |
| `/api/content/admin/lessons` | **not found** | frontend-dashboard/admin.html |
| `/api/content/exchange-rate` | GET `/api/content/exchange-rate` (backend/src/routes/content.js) | frontend-site/checkout-v3.html |
| `/api/content/experts-market-status` | GET `/api/content/experts-market-status` (backend/src/routes/content.js) | frontend-dashboard/admin.html, frontend-site/assets/orbit-experts-gate.js |
| `/api/content/i18n/translate` | POST `/api/content/i18n/translate` (backend/src/routes/content.js) | frontend-dashboard/assets/i18n.js, frontend-site/assets/i18n.js, frontend-site/assets/orbit-language-strict-v1.js |
| `/api/content/instructor-portal` | **not found** | frontend-site/instructor-panel.html |
| `/api/content/instructor-portal/courses` | **not found** | frontend-dashboard/admin.html |
| `/api/content/instructor-portal/me` | GET `/api/content/instructor-portal/me` (backend/src/routes/content.js) | frontend-site/assets/orbit-account-center.js |
| `/api/content/instructors` | GET `/api/content/instructors` (backend/src/routes/content.js) | frontend-dashboard/assets/instructor-card-links.js, frontend-dashboard/assets/orbit-root-mobile-v16.js, frontend-site/assets/orbit-home-hard-stability.js ... |
| `/api/content/instructors/X/profile` | GET `/api/content/instructors/:id/profile` (backend/src/routes/content.js) | frontend-site/instructor.html |
| `/api/content/instructors/X/reviews` | POST `/api/content/instructors/:id/reviews` (backend/src/routes/content.js) | frontend-site/instructor.html |
| `/api/content/instructors/directory` | GET `/api/content/instructors/directory` (backend/src/routes/content.js) | frontend-site/assets/orbit-dynamic-instructors-v1.js |
| `/api/content/membership/cancel-mine` | POST `/api/content/membership/cancel-mine` (backend/src/routes/content.js) | frontend-site/student.html |
| `/api/content/p2p/me` | GET `/api/content/p2p/me` (backend/src/routes/content.js) | frontend-site/assets/orbit-pay-balance.js |
| `/api/content/p2p/orders` | POST `/api/content/p2p/orders` (backend/src/routes/content.js)<br>GET `/api/content/p2p/orders` (backend/src/routes/content.js) | frontend-site/p2p-order.html |
| `/api/content/p2p/pay-course` | POST `/api/content/p2p/pay-course` (backend/src/routes/content.js) | frontend-site/assets/orbit-pay-balance.js |
| `/api/content/telemetry` | POST `/api/content/telemetry` (backend/src/routes/content.js) | frontend-site/assets/orbit-monitor.js |
| `/api/courses` | GET `/api/courses/` (backend/src/routes/courses.js) | frontend-dashboard/assets/orbit-desktop-parity-v15.js, frontend-dashboard/assets/orbit-mobile-root-fix-v7.js, frontend-dashboard/assets/orbit-root-mobile-v16.js ... |
| `/api/expert-conversations` | **not found** | frontend-dashboard/admin.html, frontend-site/research-experts-dashboard.html |
| `/api/expert-conversations/attachments/X/download` | **not found** | frontend-dashboard/admin.html |
| `/api/expert-conversations/conversations` | **not found** | frontend-site/research-expert-profile.html |
| `/api/learning/certificates/verify` | **not found** | frontend-site/verify.html |
| `/api/learning/courses/mine` | GET `/api/learning/courses/mine` (backend/src/routes/learning.js) | frontend-site/assets/orbit-main-workspace-v1.js |
| `/api/lms` | **not found** | frontend-site/assets/orbit-admin-instructor-manager-v1.js, frontend-site/assets/orbit-student-circuit-breaker.js |
| `/api/lms/admin/content` | **not found** | frontend-dashboard/admin.html |
| `/api/lms/admin/content/courses` | GET `/api/lms/admin/content/courses` (backend/src/routes/lms.js)<br>POST `/api/lms/admin/content/courses` (backend/src/routes/lms.js) | frontend-dashboard/admin.html |
| `/api/lms/courses` | **not found** | frontend-site/assets/orbit-udemy-course.js, frontend-site/course.html |
| `/api/lms/lectures` | **not found** | frontend-site/course.html |
| `/api/magazine` | **not found** | frontend-dashboard/admin.html |
| `/api/magazine/admin/issues` | GET `/api/magazine/admin/issues` (backend/src/routes/magazine.js)<br>POST `/api/magazine/admin/issues` (backend/src/routes/magazine.js) | frontend-dashboard/admin.html |
| `/api/magazine/archive` | GET `/api/magazine/archive` (backend/src/routes/magazine.js) | frontend-site/journal.html |
| `/api/magazine/featured` | GET `/api/magazine/featured` (backend/src/routes/magazine.js) | frontend-site/index.html, frontend-site/journal.html |
| `/api/membership` | **not found** | frontend-site/assets/orbit-student-circuit-breaker.js |
| `/api/membership/mine` | GET `/api/membership/mine` (backend/src/routes/membership.js) | frontend-site/checkout-v3.html, frontend-site/membership.html |
| `/api/membership/subscribe` | POST `/api/membership/subscribe` (backend/src/routes/membership.js) | frontend-site/assets/orbit-checkout-v3.js, frontend-site/membership.html |
| `/api/membership/tiers` | GET `/api/membership/tiers` (backend/src/routes/membership.js) | frontend-site/membership.html |
| `/api/payment-methods` | GET `/api/payment-methods/` (backend/src/routes/paymentMethods.js) | frontend-dashboard/admin.html, frontend-site/assets/orbit-publish.js, frontend-site/assets/payment-methods-dynamic.js |
| `/api/protected-files/proofs` | **not found** | frontend-dashboard/admin.html |
| `/api/publish` | **not found** | frontend-site/assets/orbit-publish-admin.js, frontend-site/assets/orbit-publish.js |
| `/api/publish/admin` | **not found** | frontend-dashboard/assets/orbit-publish-admin.js |
| `/api/research-experts/activation-payment` | POST `/api/research-experts/activation-payment` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/admin/applications` | GET `/api/research-experts/admin/applications` (backend/src/routes/researchExperts.js) | frontend-dashboard/admin.html, frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/applications/X/decision` | POST `/api/research-experts/admin/applications/:id/decision` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/applications/X/verify-activation-payment` | POST `/api/research-experts/admin/applications/:id/verify-activation-payment` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/dashboard` | GET `/api/research-experts/admin/dashboard` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/disputes` | GET `/api/research-experts/admin/disputes` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/disputes/X/resolve` | POST `/api/research-experts/admin/disputes/:id/resolve` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/orders` | GET `/api/research-experts/admin/orders` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/orders/X/verify-payment` | POST `/api/research-experts/admin/orders/:id/verify-payment` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/payouts` | GET `/api/research-experts/admin/payouts` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/payouts/X/pay` | POST `/api/research-experts/admin/payouts/:id/pay` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/violations` | GET `/api/research-experts/admin/violations` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/admin/violations/X/review` | POST `/api/research-experts/admin/violations/:id/review` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-admin.html |
| `/api/research-experts/apply` | POST `/api/research-experts/apply` (backend/src/routes/researchExperts.js) | frontend-dashboard/assets/research-expert-apply.js, frontend-site/assets/research-expert-apply.js, frontend-site/research-expert-apply.html |
| `/api/research-experts/experts` | GET `/api/research-experts/experts` (backend/src/routes/researchExperts.js) | frontend-site/research-expert-profile.html, frontend-site/research-experts-dashboard.html, frontend-site/research-experts.html |
| `/api/research-experts/my-application` | GET `/api/research-experts/my-application` (backend/src/routes/researchExperts.js) | frontend-site/research-expert-apply.html, frontend-site/research-experts-dashboard.html |
| `/api/research-experts/my-orders` | GET `/api/research-experts/my-orders` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/my-requests` | GET `/api/research-experts/my-requests` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/offers/X/accept` | POST `/api/research-experts/offers/:id/accept` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/orders/X/approve` | POST `/api/research-experts/orders/:id/approve` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/orders/X/deliver` | POST `/api/research-experts/orders/:id/deliver` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/orders/X/messages` | GET `/api/research-experts/orders/:id/messages` (backend/src/routes/researchExperts.js)<br>POST `/api/research-experts/orders/:id/messages` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/orders/X/payment-proof` | POST `/api/research-experts/orders/:id/payment-proof` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/orders/X/revision` | POST `/api/research-experts/orders/:id/revision` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/requests` | POST `/api/research-experts/requests` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/requests/X/offers` | POST `/api/research-experts/requests/:id/offers` (backend/src/routes/researchExperts.js)<br>GET `/api/research-experts/requests/:id/offers` (backend/src/routes/researchExperts.js) | frontend-site/research-experts-dashboard.html |
| `/api/research-experts/services` | GET `/api/research-experts/services` (backend/src/routes/researchExperts.js) | frontend-dashboard/assets/research-expert-apply.js, frontend-site/assets/research-expert-apply.js, frontend-site/research-expert-apply.html ... |
| `/api/student` | **not found** | frontend-site/assets/orbit-student-circuit-breaker.js |
| `/api/subscription` | **not found** | frontend-site/assets/orbit-student-circuit-breaker.js |
| `/api/subscriptions` | POST `/api/subscriptions/` (backend/src/routes/subscriptions.js) | frontend-site/assets/orbit-checkout-v3.js |
| `/api/wallet` | **not found** | frontend-site/assets/orbit-student-circuit-breaker.js |
| `/api/wallet/mine` | GET `/api/wallet/mine` (backend/src/routes/wallet.js) | frontend-site/wallet.html |
| `/api/wallet/referrals` | GET `/api/wallet/referrals` (backend/src/routes/wallet.js) | frontend-site/assets/orbit-account-center.js |
| `/api/wallet/withdrawals` | POST `/api/wallet/withdrawals` (backend/src/routes/wallet.js) | frontend-site/wallet.html |
| `/api/wallet/withdrawals/mine` | GET `/api/wallet/withdrawals/mine` (backend/src/routes/wallet.js) | frontend-site/wallet.html |

## Backend routes not called by any page

(Many are called by the dashboard through dynamic URLs, or by mobile/admin tools.)

- GET `/api/account-center/admin/users` — backend/src/routes/account-center.js
- POST `/api/admin/articles` — backend/src/routes/admin.js
- DELETE `/api/admin/articles/:id` — backend/src/routes/admin.js
- GET `/api/admin/audit-logs` — backend/src/routes/admin.js
- GET `/api/admin/certificates` — backend/src/routes/admin.js
- GET `/api/admin/competitions` — backend/src/routes/admin.js
- PATCH `/api/admin/course-reviews/:id/status` — backend/src/routes/admin.js
- POST `/api/admin/courses` — backend/src/routes/admin.js
- GET `/api/admin/courses` — backend/src/routes/admin.js
- GET `/api/admin/courses/:courseId/exam` — backend/src/routes/admin.js
- POST `/api/admin/courses/:courseId/exam` — backend/src/routes/admin.js
- POST `/api/admin/courses/:courseId/lectures` — backend/src/routes/admin.js
- PATCH `/api/admin/courses/:id` — backend/src/routes/admin.js
- PUT `/api/admin/courses/:id/career-categories` — backend/src/routes/admin.js
- GET `/api/admin/courses/:id/career-categories` — backend/src/routes/admin.js
- DELETE `/api/admin/exam-questions/:id` — backend/src/routes/admin.js
- PATCH `/api/admin/exams/:id` — backend/src/routes/admin.js
- POST `/api/admin/exams/:id/questions` — backend/src/routes/admin.js
- POST `/api/admin/instructor-account-links` — backend/src/routes/admin.js
- GET `/api/admin/instructor-account-links` — backend/src/routes/admin.js
- DELETE `/api/admin/instructor-account-links/:id` — backend/src/routes/admin.js
- PATCH `/api/admin/instructor-account-links/:id/status` — backend/src/routes/admin.js
- PATCH `/api/admin/instructor-articles/:id` — backend/src/routes/admin.js
- DELETE `/api/admin/instructor-articles/:id` — backend/src/routes/admin.js
- GET `/api/admin/instructor-profiles` — backend/src/routes/admin.js
- POST `/api/admin/instructors` — backend/src/routes/admin.js
- PATCH `/api/admin/instructors/:id` — backend/src/routes/admin.js
- GET `/api/admin/instructors/:id/articles` — backend/src/routes/admin.js
- POST `/api/admin/instructors/:id/articles` — backend/src/routes/admin.js
- PATCH `/api/admin/instructors/:id/profile` — backend/src/routes/admin.js
- GET `/api/admin/jobs` — backend/src/routes/admin.js
- POST `/api/admin/jobs` — backend/src/routes/admin.js
- DELETE `/api/admin/jobs/:id` — backend/src/routes/admin.js
- PATCH `/api/admin/jobs/:id` — backend/src/routes/admin.js
- GET `/api/admin/jobs/:id/applications` — backend/src/routes/admin.js
- DELETE `/api/admin/lectures/:id` — backend/src/routes/admin.js
- PATCH `/api/admin/membership-tiers/:id` — backend/src/routes/admin.js
- GET `/api/admin/memberships` — backend/src/routes/admin.js
- POST `/api/admin/memberships/:id/approve` — backend/src/routes/admin.js
- POST `/api/admin/memberships/:id/reject` — backend/src/routes/admin.js
- POST `/api/admin/notifications` — backend/src/routes/admin.js
- GET `/api/admin/question-bank` — backend/src/routes/admin.js
- POST `/api/admin/question-bank` — backend/src/routes/admin.js
- DELETE `/api/admin/question-bank/:id` — backend/src/routes/admin.js
- PUT `/api/admin/settings/:key` — backend/src/routes/admin.js
- GET `/api/admin/settings/:key` — backend/src/routes/admin.js
- GET `/api/admin/stats` — backend/src/routes/admin.js
- GET `/api/admin/subscriptions` — backend/src/routes/admin.js
- POST `/api/admin/subscriptions/:id/approve` — backend/src/routes/admin.js
- POST `/api/admin/subscriptions/:id/reject` — backend/src/routes/admin.js
- GET `/api/admin/users` — backend/src/routes/admin.js
- PATCH `/api/admin/users/:id/role` — backend/src/routes/admin.js
- PATCH `/api/admin/users/:id/status` — backend/src/routes/admin.js
- GET `/api/admin/withdrawals` — backend/src/routes/admin.js
- POST `/api/admin/withdrawals/:id/complete` — backend/src/routes/admin.js
- POST `/api/admin/withdrawals/:id/reject` — backend/src/routes/admin.js
- POST `/api/anas-v3/chat/stream` — backend/src/routes/anasV3.js
- POST `/api/anas-v3/conversations` — backend/src/routes/anasV3.js
- GET `/api/anas-v3/conversations` — backend/src/routes/anasV3.js
- DELETE `/api/anas-v3/conversations/:id` — backend/src/routes/anasV3.js
- GET `/api/anas-v3/conversations/:id/messages` — backend/src/routes/anasV3.js
- POST `/api/anas-v3/feedback` — backend/src/routes/anasV3.js
- GET `/api/anas-v3/status` — backend/src/routes/anasV3.js
- GET `/api/anas/admin/conversations/:id` — backend/src/routes/anas.js
- POST `/api/anas/admin/conversations/:id/assign` — backend/src/routes/anas.js
- POST `/api/anas/admin/conversations/:id/reply` — backend/src/routes/anas.js
- POST `/api/anas/admin/conversations/:id/return-to-anas` — backend/src/routes/anas.js
- PATCH `/api/anas/admin/conversations/:id/status` — backend/src/routes/anas.js
- GET `/api/anas/archive/:id` — backend/src/routes/anas.js
- POST `/api/auth/2fa/disable` — backend/src/routes/auth.js
- POST `/api/auth/logout-all` — backend/src/routes/auth.js
- POST `/api/auth/password-reset/confirm` — backend/src/routes/auth.js
- POST `/api/auth/password-reset/otp/request` — backend/src/routes/auth.js
- POST `/api/auth/password-reset/otp/verify` — backend/src/routes/auth.js
- POST `/api/auth/password-reset/request` — backend/src/routes/auth.js
- POST `/api/auth/register` — backend/src/routes/auth.js
- GET `/api/auth/sessions` — backend/src/routes/auth.js
- DELETE `/api/auth/sessions/:id` — backend/src/routes/auth.js
- POST `/api/auth/verification/resend` — backend/src/routes/auth.js
- POST `/api/auth/verify-email` — backend/src/routes/auth.js (needs email, code and the account password)
- GET `/api/career/applications/mine` — backend/src/routes/career.js
- GET `/api/career/jobs` — backend/src/routes/career.js
- POST `/api/career/jobs/:id/apply` — backend/src/routes/career.js
- POST `/api/competitions/:id/start` — backend/src/routes/competitions.js
- POST `/api/competitions/attempts/:attemptId/answer` — backend/src/routes/competitions.js
- POST `/api/competitions/attempts/:attemptId/finish` — backend/src/routes/competitions.js
- POST `/api/competitions/attempts/:attemptId/violation` — backend/src/routes/competitions.js
- GET `/api/competitions/mine` — backend/src/routes/competitions.js
- POST `/api/content/admin/expert-profiles/:userId/reactivate` — backend/src/routes/content.js
- POST `/api/content/admin/expert-profiles/:userId/suspend` — backend/src/routes/content.js
- DELETE `/api/content/admin/lessons/:id` — backend/src/routes/content.js
- POST `/api/content/admin/memberships/:id/cancel` — backend/src/routes/content.js
- GET `/api/content/admin/memberships/active` — backend/src/routes/content.js
- GET `/api/content/admin/monitor/issues` — backend/src/routes/content.js
- PATCH `/api/content/admin/monitor/issues/:id` — backend/src/routes/content.js
- GET `/api/content/admin/monitor/issues/:id/events` — backend/src/routes/content.js
- GET `/api/content/admin/monitor/summary` — backend/src/routes/content.js
- GET `/api/content/admin/p2p/agents` — backend/src/routes/content.js
- POST `/api/content/admin/p2p/agents/:id/balance` — backend/src/routes/content.js
- GET `/api/content/admin/p2p/agents/:id/id-doc` — backend/src/routes/content.js
- GET `/api/content/admin/p2p/agents/:id/ledger` — backend/src/routes/content.js
- POST `/api/content/admin/p2p/agents/:id/status` — backend/src/routes/content.js
- GET `/api/content/admin/p2p/orders` — backend/src/routes/content.js
- POST `/api/content/admin/p2p/orders/:id/resolve` — backend/src/routes/content.js
- GET `/api/content/articles` — backend/src/routes/content.js
- POST `/api/content/consultations` — backend/src/routes/content.js
- GET `/api/content/consultations/mine` — backend/src/routes/content.js
- GET `/api/content/instructor-portal/courses/:courseId/exam` — backend/src/routes/content.js
- POST `/api/content/instructor-portal/courses/:courseId/exam` — backend/src/routes/content.js
- GET `/api/content/instructor-portal/courses/:courseId/results` — backend/src/routes/content.js
- DELETE `/api/content/instructor-portal/exam-questions/:id` — backend/src/routes/content.js
- PATCH `/api/content/instructor-portal/exams/:examId` — backend/src/routes/content.js
- POST `/api/content/instructor-portal/exams/:examId/questions` — backend/src/routes/content.js
- GET `/api/content/open-access` — backend/src/routes/content.js
- GET `/api/content/p2p/ads` — backend/src/routes/content.js
- GET `/api/content/p2p/agent/ads` — backend/src/routes/content.js
- POST `/api/content/p2p/agent/ads` — backend/src/routes/content.js
- PATCH `/api/content/p2p/agent/ads/:id` — backend/src/routes/content.js
- POST `/api/content/p2p/agent/apply` — backend/src/routes/content.js
- POST `/api/content/p2p/agent/id-doc` — backend/src/routes/content.js
- PUT `/api/content/p2p/agent/methods` — backend/src/routes/content.js
- GET `/api/content/p2p/ledger` — backend/src/routes/content.js
- GET `/api/content/p2p/orders/:id` — backend/src/routes/content.js
- POST `/api/content/p2p/orders/:id/appeal` — backend/src/routes/content.js
- POST `/api/content/p2p/orders/:id/cancel` — backend/src/routes/content.js
- POST `/api/content/p2p/orders/:id/messages` — backend/src/routes/content.js
- POST `/api/content/p2p/orders/:id/paid` — backend/src/routes/content.js
- POST `/api/content/p2p/orders/:id/proof` — backend/src/routes/content.js
- GET `/api/content/p2p/orders/:id/proof` — backend/src/routes/content.js
- POST `/api/content/p2p/orders/:id/release` — backend/src/routes/content.js
- GET `/api/content/trips` — backend/src/routes/content.js
- GET `/api/courses/:slug` — backend/src/routes/courses.js
- GET `/api/courses/lectures/:lectureId/preview` — backend/src/routes/courses.js
- GET `/api/courses/lectures/:lectureId/video` — backend/src/routes/courses.js
- GET `/api/health` — backend/server.js
- GET `/api/learning/certificates/mine` — backend/src/routes/learning.js
- GET `/api/learning/certificates/verify/:code` — backend/src/routes/learning.js
- GET `/api/learning/courses/:courseId/exam` — backend/src/routes/learning.js
- GET `/api/learning/courses/:courseId/progress` — backend/src/routes/learning.js
- POST `/api/learning/exam-attempts/:attemptId/answer` — backend/src/routes/learning.js
- POST `/api/learning/exam-attempts/:attemptId/finish` — backend/src/routes/learning.js
- POST `/api/learning/exams/:id/start` — backend/src/routes/learning.js
- POST `/api/learning/lectures/:id/complete` — backend/src/routes/learning.js
- GET `/api/lms/admin/content/courses/:courseId/modules` — backend/src/routes/lms.js
- POST `/api/lms/admin/content/courses/:courseId/modules` — backend/src/routes/lms.js
- GET `/api/lms/admin/content/courses/:id` — backend/src/routes/lms.js
- PATCH `/api/lms/admin/content/courses/:id` — backend/src/routes/lms.js
- POST `/api/lms/admin/content/courses/:id/archive` — backend/src/routes/lms.js
- PATCH `/api/lms/admin/content/lessons/:id` — backend/src/routes/lms.js
- POST `/api/lms/admin/content/lessons/:id/unpublish` — backend/src/routes/lms.js
- DELETE `/api/lms/admin/content/modules/:id` — backend/src/routes/lms.js
- PATCH `/api/lms/admin/content/modules/:id` — backend/src/routes/lms.js
- GET `/api/lms/admin/content/modules/:moduleId/lessons` — backend/src/routes/lms.js
- POST `/api/lms/admin/content/modules/:moduleId/lessons` — backend/src/routes/lms.js
- GET `/api/lms/admin/courses/:courseId/lessons` — backend/src/routes/lms.js
- POST `/api/lms/admin/courses/:id/announcements` — backend/src/routes/lms.js
- GET `/api/lms/admin/instructor-lessons/:id/quiz-manager` — backend/src/routes/lms.js
- GET `/api/lms/admin/instructors/:instructorId/courses` — backend/src/routes/lms.js
- PATCH `/api/lms/admin/lessons/:id` — backend/src/routes/lms.js
- POST `/api/lms/admin/lessons/:id/quiz` — backend/src/routes/lms.js
- PATCH `/api/lms/admin/quiz-questions/:id` — backend/src/routes/lms.js
- DELETE `/api/lms/admin/quiz-questions/:id` — backend/src/routes/lms.js
- DELETE `/api/lms/admin/quizzes/:id` — backend/src/routes/lms.js
- PATCH `/api/lms/admin/quizzes/:id` — backend/src/routes/lms.js
- GET `/api/lms/admin/quizzes/:id/questions` — backend/src/routes/lms.js
- POST `/api/lms/admin/quizzes/:id/questions` — backend/src/routes/lms.js
- GET `/api/lms/admin/security-events` — backend/src/routes/lms.js
- DELETE `/api/lms/bookmarks/:id` — backend/src/routes/lms.js
- POST `/api/lms/certificates/:id/request` — backend/src/routes/lms.js
- GET `/api/lms/courses/:slug/classroom` — backend/src/routes/lms.js
- POST `/api/lms/lectures/:id/bookmarks` — backend/src/routes/lms.js
- GET `/api/lms/lectures/:id/notes` — backend/src/routes/lms.js
- POST `/api/lms/lectures/:id/notes` — backend/src/routes/lms.js
- POST `/api/lms/lectures/:id/progress` — backend/src/routes/lms.js
- POST `/api/lms/lectures/:id/quiz/start` — backend/src/routes/lms.js
- GET `/api/lms/lectures/:id/quiz/status` — backend/src/routes/lms.js
- DELETE `/api/lms/notes/:id` — backend/src/routes/lms.js
- POST `/api/lms/quiz-attempts/:id/finish` — backend/src/routes/lms.js
- DELETE `/api/magazine/admin/articles/:id` — backend/src/routes/magazine.js
- PATCH `/api/magazine/admin/articles/:id` — backend/src/routes/magazine.js
- PATCH `/api/magazine/admin/issues/:id` — backend/src/routes/magazine.js
- DELETE `/api/magazine/admin/issues/:id` — backend/src/routes/magazine.js
- POST `/api/magazine/admin/issues/:id/archive` — backend/src/routes/magazine.js
- POST `/api/magazine/admin/issues/:id/articles` — backend/src/routes/magazine.js
- POST `/api/magazine/admin/issues/:id/feature` — backend/src/routes/magazine.js
- POST `/api/magazine/admin/issues/:id/publish` — backend/src/routes/magazine.js
- POST `/api/magazine/admin/issues/:id/restore` — backend/src/routes/magazine.js
- GET `/api/magazine/issues` — backend/src/routes/magazine.js
- GET `/api/magazine/issues/:id` — backend/src/routes/magazine.js
- GET `/api/magazine/issues/:id/cover` — backend/src/routes/magazine.js
- GET `/api/magazine/issues/:id/pdf` — backend/src/routes/magazine.js
- POST `/api/payment-methods/admin` — backend/src/routes/paymentMethods.js
- GET `/api/payment-methods/admin` — backend/src/routes/paymentMethods.js
- DELETE `/api/payment-methods/admin/:id` — backend/src/routes/paymentMethods.js
- PATCH `/api/payment-methods/admin/:id` — backend/src/routes/paymentMethods.js
- GET `/api/payments-v2/apple/app-account-token` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/apple/verify-course-purchase` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/apple/verify-membership-purchase` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/card/checkout` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/card/status` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/manual-policy` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/membership/quote` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/membership/recurring/mine` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/methods` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/provider-status` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/recurring/:id/cancel` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/recurring/:id/resume` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/recurring/mine` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/recurring/process-due` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/transactions` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/transactions/mine` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/zaincash/course/:courseId/start` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/zaincash/referral-upgrade/start` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/zaincash/return/failure` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/zaincash/return/success` — backend/src/routes/paymentsV2.js
- GET `/api/payments-v2/zaincash/transaction/:id/status` — backend/src/routes/paymentsV2.js
- POST `/api/payments-v2/zaincash/webhook` — backend/src/routes/paymentsV2.js
- GET `/api/protected-files/proofs/:filename` — backend/src/routes/protectedFiles.js
- POST `/api/publish/access/request` — backend/src/routes/publish.js
- GET `/api/publish/admin/access` — backend/src/routes/publish.js
- GET `/api/publish/admin/access-requests` — backend/src/routes/publish.js
- POST `/api/publish/admin/access-requests/:id/approve` — backend/src/routes/publish.js
- POST `/api/publish/admin/access-requests/:id/reject` — backend/src/routes/publish.js
- POST `/api/publish/admin/access/:userId/extend` — backend/src/routes/publish.js
- POST `/api/publish/admin/access/:userId/revoke` — backend/src/routes/publish.js
- GET `/api/publish/admin/cases` — backend/src/routes/publish.js
- GET `/api/publish/admin/cases/:id` — backend/src/routes/publish.js
- POST `/api/publish/admin/cases/:id/approve` — backend/src/routes/publish.js
- POST `/api/publish/admin/cases/:id/reject` — backend/src/routes/publish.js
- POST `/api/publish/admin/cases/:id/status` — backend/src/routes/publish.js
- GET `/api/publish/admin/dashboard` — backend/src/routes/publish.js
- POST `/api/publish/admin/decisions/:id/review` — backend/src/routes/publish.js
- GET `/api/publish/admin/journals` — backend/src/routes/publish.js
- GET `/api/publish/admin/journals/:id` — backend/src/routes/publish.js
- POST `/api/publish/admin/journals/:id/history` — backend/src/routes/publish.js
- POST `/api/publish/admin/journals/import-json` — backend/src/routes/publish.js
- GET `/api/publish/cases/:id` — backend/src/routes/publish.js
- POST `/api/publish/cases/:id/decision` — backend/src/routes/publish.js
- POST `/api/publish/cases/:id/status` — backend/src/routes/publish.js
- GET `/api/publish/cases/mine` — backend/src/routes/publish.js
- GET `/api/publish/config` — backend/src/routes/publish.js
- GET `/api/publish/journals/:id` — backend/src/routes/publish.js
- POST `/api/publish/journals/:id/save` — backend/src/routes/publish.js
- DELETE `/api/publish/journals/:id/save` — backend/src/routes/publish.js
- POST `/api/publish/journals/compare` — backend/src/routes/publish.js
- GET `/api/publish/journals/saved` — backend/src/routes/publish.js
- GET `/api/publish/journals/search` — backend/src/routes/publish.js
- POST `/api/publish/publication/request` — backend/src/routes/publish.js
- GET `/api/publish/status` — backend/src/routes/publish.js
- POST `/api/research-experts/admin/services` — backend/src/routes/researchExperts.js
- POST `/api/research-experts/consultations` — backend/src/routes/researchExperts.js
- GET `/api/research-experts/experts/:slug` — backend/src/routes/researchExperts.js
- GET `/api/research-experts/files/:name` — backend/src/routes/researchExperts.js
- POST `/api/research-experts/orders/:id/disputes` — backend/src/routes/researchExperts.js
- POST `/api/research-experts/orders/:id/review` — backend/src/routes/researchExperts.js
- GET `/api/subscriptions/mine` — backend/src/routes/subscriptions.js
- POST `/api/wallet/notifications/:id/read` — backend/src/routes/wallet.js
- GET `/api/wallet/notifications/mine` — backend/src/routes/wallet.js
- GET `/api/wallet/referral-program` — backend/src/routes/wallet.js
- POST `/api/wallet/referral-program/upgrade/wallet` — backend/src/routes/wallet.js
