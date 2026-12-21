/**
 * Orbit shared API client.
 * All requests go to the real backend with credentials (httpOnly session cookie).
 * NOTHING here uses localStorage/sessionStorage as a data store - the backend
 * (via the session cookie) is the single source of truth for who is logged in.
 */
(function (global) {
  // In production, serve the frontend from the same domain behind Nginx and
  // proxy /api to the backend, so this can stay relative. For local dev where
  // the frontend is opened on a different port, set window.ORBIT_API_BASE first.
  // Always use the API on the same origin that served the frontend.
  // This works locally on any port and on the production domain.
  // ORBIT_API_BASE remains available only for an intentional separate API host.
  const API_BASE = global.ORBIT_API_BASE || '/api';

  async function request(path, options = {}) {
    // fix86: a request that hangs gives up after 30 s with a clear message, instead of a page that waits forever.
    const ctrl = typeof AbortController === 'function' && !options.signal ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 30000) : null;
    let res;
    try {
    res = await fetch(API_BASE + path, {
      ...(ctrl ? { signal: ctrl.signal } : {}),
      credentials: 'include',
      headers: { ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), 'Accept-Language': (global.OrbitI18n ? OrbitI18n.getLocale() : (localStorage.getItem('orbit_locale') || 'ar')), 'X-Orbit-Locale': (global.OrbitI18n ? OrbitI18n.getLocale() : (localStorage.getItem('orbit_locale') || 'ar')), ...(options.headers || {}) },
      ...options,
    });
    } catch (e) {
      const err = new Error(e && e.name === 'AbortError' ? 'الخادم تأخر بالرد. تأكد من الإنترنت وحاول مرة ثانية.' : 'تعذر الاتصال بالخادم. تأكد من الإنترنت وحاول مرة ثانية.');
      err.code = 'network'; err.status = 0; throw err;
    } finally { if (timer) clearTimeout(timer); }
    let data = null;
    try { data = await res.json(); } catch (e) { /* no body */ }
    if (!res.ok) {
      const fallback = (data && data.message) || 'حدث خطأ';
      const err = new Error(
  global.OrbitI18n && typeof global.OrbitI18n.errorMessage === 'function'
    ? global.OrbitI18n.errorMessage(data && data.error, fallback)
    : fallback
);
      err.status = res.status;
      err.code = data && data.error;
      err.field = data && data.field;
      err.captchaRequired = !!(data && data.captchaRequired);
      err.data = data;
      throw err;
    }
    if (data && data.user && data.user.locale && global.OrbitI18n) { localStorage.setItem('orbit_locale', data.user.locale); OrbitI18n.setLocale(data.user.locale); }
    return data;
  }

  const OrbitAPI = {
    // ---- Auth ----
    register: (payload) => request('/auth/register', { method: 'POST', body: JSON.stringify({ ...payload, locale: global.OrbitI18n ? OrbitI18n.getLocale() : (localStorage.getItem('orbit_locale') || 'ar') }) }),
    verifyEmail: (payload) => request('/auth/verify-email', { method: 'POST', body: JSON.stringify(payload) }),
    resendVerification: (email) => request('/auth/verification/resend', { method: 'POST', body: JSON.stringify({ email }) }),
    login: (payload) => request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
    logout: () => request('/auth/logout', { method: 'POST' }),
    me: () => request('/auth/me'),
    setLocale: (locale) => request('/auth/locale', { method: 'POST', body: JSON.stringify({ locale }) }),
    requestPasswordReset: (email) => request('/auth/password-reset/request', { method: 'POST', body: JSON.stringify({ email }) }),
    confirmPasswordReset: (payload) => request('/auth/password-reset/confirm', { method: 'POST', body: JSON.stringify(payload) }),

    // ---- Courses ----
    listCourses: () => request('/courses'),
    getCourse: (slug) => request('/courses/' + encodeURIComponent(slug)),

    // ---- Subscriptions (per-course purchases) ----
    requestSubscription: (formData) => request('/subscriptions', { method: 'POST', body: formData }),
    mySubscriptions: () => request('/subscriptions/mine'),

    // ---- Membership tiers ----
    listTiers: () => request('/membership/tiers'),
    myMembership: () => request('/membership/mine'),
    requestMembership: (formData) => request('/membership/subscribe', { method: 'POST', body: formData }),

    // ---- Wallet / Orbit Partner Program ----
    myWallet: () => request('/wallet/mine'),
    myWithdrawals: () => request('/wallet/withdrawals/mine'),
    requestWithdrawal: (payload) => request('/wallet/withdrawals', { method: 'POST', body: JSON.stringify(payload) }),
    myReferrals: () => request('/wallet/referrals'),
    myReferralProgram: () => request('/wallet/referral-program'),
    upgradeReferralWithWallet: () => request('/wallet/referral-program/upgrade/wallet', { method: 'POST' }),
    myNotifications: () => request('/wallet/notifications/mine'),
    markNotificationRead: (id) => request(`/wallet/notifications/${id}/read`, { method: 'POST' }),

    // ---- Competitions ----
    myCompetitions: () => request('/competitions/mine'),
    startCompetition: (id) => request(`/competitions/${id}/start`, { method: 'POST' }),
    answerCompetition: (attemptId, questionId, selectedIndex) =>
      request(`/competitions/attempts/${attemptId}/answer`, { method: 'POST', body: JSON.stringify({ questionId, selectedIndex }) }),
    reportViolation: (attemptId, reason) =>
      request(`/competitions/attempts/${attemptId}/violation`, { method: 'POST', body: JSON.stringify({ reason }) }),
    finishCompetition: (attemptId) => request(`/competitions/attempts/${attemptId}/finish`, { method: 'POST' }),

    // ---- Content ----
    listInstructors: () => request('/content/instructors'),
    listArticles: () => request('/content/articles'),
    listOpenAccess: () => request('/content/open-access'),
    listTrips: () => request('/content/trips'),
    requestConsultation: (payload) => request('/content/consultations', { method: 'POST', body: JSON.stringify(payload) }),
    myConsultations: () => request('/content/consultations/mine'),

    // ---- Learning: progress, exams, certificates ----
    completeLecture: (lectureId) => request(`/learning/lectures/${lectureId}/complete`, { method: 'POST' }),
    courseProgress: (courseId) => request(`/learning/courses/${courseId}/progress`),

    // ---- LMS lesson progress + quizzes ----
    lmsLectureProgress: (lectureId, payload) =>
      request(`/lms/lectures/${lectureId}/progress`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }),

    lessonQuizStatus: (lectureId) =>
      request(`/lms/lectures/${lectureId}/quiz/status`),

    startLessonQuiz: (lectureId) =>
      request(`/lms/lectures/${lectureId}/quiz/start`, {
        method: 'POST'
      }),

    finishLessonQuiz: (attemptId, answers) =>
      request(`/lms/quiz-attempts/${attemptId}/finish`, {
        method: 'POST',
        body: JSON.stringify({ answers })
      }),
    courseExamStatus: (courseId) => request(`/learning/courses/${courseId}/exam`),
    startExam: (examId) => request(`/learning/exams/${examId}/start`, { method: 'POST' }),
    answerExam: (attemptId, questionId, selectedIndex) =>
      request(`/learning/exam-attempts/${attemptId}/answer`, { method: 'POST', body: JSON.stringify({ questionId, selectedIndex }) }),
    finishExam: (attemptId) => request(`/learning/exam-attempts/${attemptId}/finish`, { method: 'POST' }),
    myCertificates: () => request('/learning/certificates/mine'),
    verifyCertificate: (code) => request(`/learning/certificates/verify/${encodeURIComponent(code)}`),

    // ---- Career Hub ----
    careerStatus: () => request('/career/status'),
    careerJobs: () => request('/career/jobs'),
    applyToJob: (jobId) => request(`/career/jobs/${jobId}/apply`, { method: 'POST' }),
    myApplications: () => request('/career/applications/mine'),

    // ---- Admin ----
    admin: {
      stats: () => request('/admin/stats'),
      users: () => request('/admin/users'),
      setUserStatus: (id, status) => request(`/admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
      subscriptions: (status) => request('/admin/subscriptions' + (status ? '?status=' + status : '')),
      approveSubscription: (id) => request(`/admin/subscriptions/${id}/approve`, { method: 'POST' }),
      rejectSubscription: (id, reason) => request(`/admin/subscriptions/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
      memberships: (status) => request('/admin/memberships' + (status ? '?status=' + status : '')),
      approveMembership: (id) => request(`/admin/memberships/${id}/approve`, { method: 'POST' }),
      rejectMembership: (id, reason) => request(`/admin/memberships/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
      courses: () => request('/admin/courses'),
      createCourse: (payload) => request('/admin/courses', { method: 'POST', body: JSON.stringify(payload) }),
      updateCourse: (id, payload) => request(`/admin/courses/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
      addLecture: (courseId, payload) => request(`/admin/courses/${courseId}/lectures`, { method: 'POST', body: JSON.stringify(payload) }),
      getExam: (courseId) => request(`/admin/courses/${courseId}/exam`),
      createExam: (courseId, payload) => request(`/admin/courses/${courseId}/exam`, { method: 'POST', body: JSON.stringify(payload) }),
      updateExam: (examId, payload) => request(`/admin/exams/${examId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
      addExamQuestion: (examId, payload) => request(`/admin/exams/${examId}/questions`, { method: 'POST', body: JSON.stringify(payload) }),
      certificates: () => request('/admin/certificates'),
      courseCareerCategories: (courseId) => request(`/admin/courses/${courseId}/career-categories`),
      setCourseCareerCategories: (courseId, categories) => request(`/admin/courses/${courseId}/career-categories`, { method: 'PUT', body: JSON.stringify({ categories }) }),
      jobs: () => request('/admin/jobs'),
      createJob: (payload) => request('/admin/jobs', { method: 'POST', body: JSON.stringify(payload) }),
      updateJob: (id, payload) => request(`/admin/jobs/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
      deleteJob: (id) => request(`/admin/jobs/${id}`, { method: 'DELETE' }),
      jobApplications: (id) => request(`/admin/jobs/${id}/applications`),
      withdrawals: (status) => request('/admin/withdrawals' + (status ? '?status=' + status : '')),
      completeWithdrawal: (id) => request(`/admin/withdrawals/${id}/complete`, { method: 'POST' }),
      rejectWithdrawal: (id, reason) => request(`/admin/withdrawals/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
      sendNotification: (payload) => request('/admin/notifications', { method: 'POST', body: JSON.stringify(payload) }),
      auditLogs: () => request('/admin/audit-logs'),
    },
  };

  global.OrbitAPI = OrbitAPI;
})(window);
