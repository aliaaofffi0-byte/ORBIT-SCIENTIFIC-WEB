const {
 passedQuiz,
 watchSatisfied,
 isLectureUnlocked
} = require('../utils/lectureAccess');
const express = require('express');
const { signEmbed } = require('../utils/bunnySecurity');
const { previewPolicy } = require('../utils/previewPolicy');
// ORBIT_LMS_BUNNY_SECURITY_V1
const crypto = require('crypto');
const db = require('../db/connection');
const { attachUser, requireAuth, requireAdmin } = require('../middleware/auth');
const { courseHasFullAccess } = require('../db/access');
const { issueCertificateIfEligible, isLectureWatchSatisfied } = require('../utils/completion');
const { logAction } = require('../utils/audit');

const router = express.Router();

// ORBIT_FREE_INTRO_MAX_SECONDS
// A free course introduction must never exceed 10 minutes.
const ORBIT_FREE_INTRO_MAX_SECONDS = 600;

function validateOrbitFreeIntroduction(payload) {
  if (!payload || Number(payload.is_free_preview) !== 1) return null;

  const duration = Number(payload.duration_seconds || 0);

  if (!Number.isFinite(duration) || duration <= 0) {
    return {
      error: 'intro_duration_required',
      message: 'يجب تحديد مدة فيديو مقدمة الكورس قبل جعله مجانيًا'
    };
  }

  if (duration > ORBIT_FREE_INTRO_MAX_SECONDS) {
    return {
      error: 'intro_too_long',
      message: 'فيديو مقدمة الكورس المجاني يجب ألا يتجاوز 10 دقائق'
    };
  }

  return null;
}
// END ORBIT_FREE_INTRO_MAX_SECONDS

const clamp = (n, min, max) => Math.max(min, Math.min(max, Number(n) || 0));
const shuffle = (arr) => [...arr].sort(() => crypto.randomInt(0, 2) ? 1 : -1);
const parseJson = (value, fallback) => { try { return JSON.parse(value); } catch { return fallback; } };

function courseAccess(userId, courseId) {
  return !!userId && courseHasFullAccess(userId, courseId);
}

function lectureAccess(userId, lecture, context = {}) {
  if (context.hasFullAccess) return true;
  return !!context.isPreviewLecture;
}

function normalizeBunny(value) {
  if (!value) return null;
  const raw = String(value).trim();
  if (raw.startsWith('bunny:')) return raw;
  const uuid = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  return uuid ? `bunny:${uuid[0]}` : raw;
}

function safeLecture(lecture, userId, context = {}) {
  const p = userId ? db.prepare('SELECT * FROM video_progress WHERE user_id=? AND lecture_id=?').get(userId, lecture.id) : null;
  const quiz = db.prepare('SELECT id,title_ar,title_en,passing_percent,questions_per_attempt,active FROM lesson_quizzes WHERE lecture_id=?').get(lecture.id);
  const unlocked = isLectureUnlocked(userId, lecture, context);
  const access = lectureAccess(userId, lecture, context);
  const previewSeconds = context.previewSeconds || null;
  const source = context.isPreviewLecture && !context.hasFullAccess ? (lecture.preview_video_url && lecture.preview_video_url !== lecture.video_url ? lecture.preview_video_url : null) : lecture.video_url;
  const normalizedSource = normalizeBunny(source);
  const bunnyId =
    normalizedSource && normalizedSource.startsWith('bunny:')
      ? normalizedSource.slice(6)
      : null;
  const bunnyPlayback = unlocked && access && bunnyId ? signEmbed(bunnyId) : null;

  return {
    id: lecture.id,
    course_id: lecture.course_id,
    title_ar: lecture.title_ar,
    title_en: lecture.title_en,
    module_title_ar: lecture.module_title_ar,
    module_title_en: lecture.module_title_en,
    sort_order: lecture.sort_order,
    duration_seconds: lecture.duration_seconds,
    is_free_preview: !!context.isPreviewLecture,
    preview_limit_seconds: previewSeconds,
    preview_source: null,
    required_watch_percent: lecture.required_watch_percent,
    unlocked,
    access,
    video_url: unlocked && access && !bunnyId && normalizedSource
      ? `/api/courses/lectures/${lecture.id}/${context.hasFullAccess ? 'video' : 'preview'}`
      : null,
    embed_url: unlocked && access && bunnyId ? (bunnyPlayback?.url || null) : null,
    playbackProvider: bunnyId ? 'bunny' : 'local',

    // ORBIT_NATIVE_VIDEO_METADATA_V1
    // Add-only metadata for native iOS playback.
    // Same access/unlock protection as embed_url.
    video_id: unlocked && access && bunnyId
      ? bunnyId
      : null,

    stream_url: null,

    mp4_url: null,
    progress: p ? {
      position_seconds: previewSeconds ? Math.min(p.position_seconds, previewSeconds) : p.position_seconds,
      watched_seconds: p.watched_seconds,
      completed: !!p.completed,
      last_seen_at: p.last_seen_at,
    } : { position_seconds: 0, watched_seconds: 0, completed: false },
    quiz: quiz ? { ...quiz, active: !!quiz.active, passed: userId ? passedQuiz(userId, lecture.id) : false } : null,
  };
}

router.get('/courses/:slug/classroom', attachUser, (req, res) => {
  const course = db.prepare(`SELECT c.*, i.name instructor_name, i.name_en instructor_name_en FROM courses c LEFT JOIN instructors i ON i.id=c.instructor_id WHERE c.slug=? AND c.status='active'`).get(req.params.slug);
  if (!course) return res.status(404).json({ error: 'not_found' });

  const lectures = db.prepare('SELECT * FROM lectures WHERE course_id=? AND published=1 ORDER BY sort_order,id').all(course.id);
  const userId = req.user && req.user.id;
  const hasFullAccess = courseAccess(userId, course.id);
  // ORBIT_INTRO_VIDEO_V2
  // A free video is an explicit course introduction, never a timed
  // preview cut from the first paid lecture.
  const introLecture = lectures.find(lecture =>
    previewPolicy(lecture, lectures, false).mode === 'preview'
  ) || null;

  const previewLectureId = introLecture ? introLecture.id : null;
  const previewSeconds = introLecture && !hasFullAccess
    ? previewPolicy(introLecture, lectures, false).seconds : null;

  const safe = lectures.map((lecture) => safeLecture(lecture, userId, {
    hasFullAccess,
    isPreviewLecture: !!introLecture && lecture.id === introLecture.id,
    previewSeconds: !hasFullAccess && introLecture?.id === lecture.id
      ? previewSeconds : null,
  }));

  const completed = safe.filter((lecture) => lecture.progress.completed && (!lecture.quiz || lecture.quiz.passed)).length;
  const certificate = userId ? db.prepare('SELECT * FROM certificates WHERE user_id=? AND course_id=?').get(userId, course.id) : null;
  const announcements = db.prepare('SELECT id,title_ar,title_en,body_ar,body_en,created_at FROM course_announcements WHERE course_id=? AND published=1 ORDER BY created_at DESC').all(course.id);

  res.json({
    course,
    access: { authenticated: !!userId, full: hasFullAccess, preview_seconds: previewSeconds, preview_lecture_id: previewLectureId },
    lectures: safe,
    progress: { completed, total: safe.length, percent: safe.length ? Math.round(completed * 100 / safe.length) : 0 },
    certificate,
    announcements,
  });
});

router.post('/lectures/:id/progress', requireAuth, (req, res) => {
  const lecture = db.prepare('SELECT * FROM lectures WHERE id=?').get(req.params.id);
  if (!lecture || !lecture.published) return res.status(404).json({ error: 'not_found' });

  const hasFullAccess = courseAccess(req.user.id, lecture.course_id);
  if (!hasFullAccess) {
    return res.status(403).json({
      error:'full_course_access_required'
    });
  }
 

  const isPreviewLecture = false;

  const previewSeconds = null;
  const context = { hasFullAccess, isPreviewLecture, previewSeconds: null };

  if (!lectureAccess(req.user.id, lecture, context)) return res.status(403).json({ error: 'no_access' });
  if (!isLectureUnlocked(req.user.id, lecture, context)) return res.status(423).json({ error: 'lesson_locked' });

  const duration = Number(lecture.duration_seconds);
  const hardLimit = (Number.isFinite(duration) && duration > 0 ? duration : 0);
  const requestedPosition = clamp(req.body.position_seconds, 0, hardLimit);
  const requestedDelta = clamp(req.body.watched_delta_seconds, 0, 20);
  const old = db.prepare('SELECT * FROM video_progress WHERE user_id=? AND lecture_id=?').get(req.user.id, lecture.id);

  let elapsedAllowance = 0;
  if (old && old.last_seen_at) {
    const lastSeen = Date.parse(String(old.last_seen_at).replace(' ', 'T') + 'Z');
    if (Number.isFinite(lastSeen)) elapsedAllowance = clamp(Math.floor((Date.now() - lastSeen) / 1000), 0, 20);
  }

  const acceptedDelta = Math.min(requestedDelta, elapsedAllowance);
  const previousWatched = old ? Number(old.watched_seconds) || 0 : 0;
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const watched = safeDuration > 0
    ? clamp(previousWatched + acceptedDelta, 0, safeDuration)
    : 0;
  const maxPosition = Math.max(old ? Number(old.max_position_seconds) || 0 : 0, requestedPosition);
  const pct = safeDuration > 0 ? Math.floor(watched * 100 / safeDuration) : 0;
  const configuredRequired = Number(lecture.required_watch_percent);
  const requiredPercent = Number.isFinite(configuredRequired) && configuredRequired > 0
    ? Math.min(100, Math.max(1, configuredRequired))
    : 85;

  // Completion is derived exclusively from accumulated watch time.
  // Client ended=true and reaching the final seek position are not proof.
  const completed = safeDuration > 0 && watched * 100 >= safeDuration * requiredPercent ? 1 : 0;

  if (requestedDelta > elapsedAllowance + 2 || Number(req.body.position_seconds) > hardLimit + 2) {
    db.prepare(`INSERT INTO lms_security_events(user_id,event_type,lecture_id,ip_address,user_agent,metadata_json) VALUES(?,?,?,?,?,?)`).run(
      req.user.id,
      'suspicious_progress',
      lecture.id,
      req.ip,
      String(req.get('user-agent') || '').slice(0, 500),
      JSON.stringify({ requestedDelta, elapsedAllowance, requestedPosition: req.body.position_seconds, hardLimit })
    );
  }

  db.prepare(`INSERT INTO video_progress(user_id,lecture_id,course_id,position_seconds,watched_seconds,duration_seconds,max_position_seconds,completed,last_seen_at)
    VALUES(?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(user_id,lecture_id) DO UPDATE SET
      position_seconds=excluded.position_seconds,
      watched_seconds=MAX(video_progress.watched_seconds,excluded.watched_seconds),
      duration_seconds=excluded.duration_seconds,
      max_position_seconds=MAX(video_progress.max_position_seconds,excluded.max_position_seconds),
      completed=excluded.completed,
      last_seen_at=datetime('now')`)
    .run(req.user.id, lecture.id, lecture.course_id, requestedPosition, watched, safeDuration, maxPosition, completed);

  if (completed && hasFullAccess) {
    db.prepare(`INSERT INTO lecture_progress(user_id,lecture_id,course_id)
      VALUES(?,?,?) ON CONFLICT(user_id,lecture_id) DO NOTHING`)
      .run(req.user.id, lecture.id, lecture.course_id);
  } else if (hasFullAccess) {
    // Remove any stale completion created by the former bypass.
    db.prepare('DELETE FROM lecture_progress WHERE user_id=? AND lecture_id=?')
      .run(req.user.id, lecture.id);
  }

  if (completed && hasFullAccess) {
    issueCertificateIfEligible(req.user.id, lecture.course_id);
  }
  const next = db.prepare('SELECT id FROM lectures WHERE course_id=? AND published=1 AND (sort_order>? OR (sort_order=? AND id>?)) ORDER BY sort_order,id LIMIT 1').get(lecture.course_id, lecture.sort_order, lecture.sort_order, lecture.id);

  res.json({
    ok: true,
    position_seconds: requestedPosition,
    watched_seconds: watched,
    watch_percent: pct,
    completed: !!completed,
    preview_exhausted: false,
    preview_limit_seconds: null,
    quiz_passed: passedQuiz(req.user.id, lecture.id),
    next_lecture_id: next && next.id,
  });
});

router.get('/lectures/:id/quiz/status', requireAuth, (req,res) => {
  const lecture = db.prepare('SELECT * FROM lectures WHERE id=? AND published=1').get(req.params.id);
  if (!lecture) return res.status(404).json({error:'not_found'});
  if (!courseAccess(req.user.id, lecture.course_id)) return res.status(403).json({error:'no_access'});
  const quiz = db.prepare('SELECT * FROM lesson_quizzes WHERE lecture_id=? AND active=1').get(lecture.id);
  if (!quiz) return res.json({quiz:null,passed:true});
  const last = db.prepare(`SELECT id,score_percent,passed,status,started_at,finished_at FROM lesson_quiz_attempts WHERE user_id=? AND lecture_id=? ORDER BY id DESC LIMIT 1`).get(req.user.id,lecture.id);
  res.json({quiz:{id:quiz.id,title_ar:quiz.title_ar,title_en:quiz.title_en,passing_percent:quiz.passing_percent,questions_per_attempt:quiz.questions_per_attempt},watch_ready:watchSatisfied(req.user.id,lecture),passed:passedQuiz(req.user.id,lecture.id),last_attempt:last||null});
});

router.post('/lectures/:id/quiz/start', requireAuth, (req,res) => {
  const lecture = db.prepare('SELECT * FROM lectures WHERE id=? AND published=1').get(req.params.id);
  if (!lecture) return res.status(404).json({error:'not_found'});
  if (!courseAccess(req.user.id, lecture.course_id)) return res.status(403).json({error:'no_access'});
  if (!watchSatisfied(req.user.id,lecture)) return res.status(423).json({error:'watch_incomplete',message:'يجب إكمال نسبة المشاهدة المطلوبة أولاً'});
  const quiz = db.prepare('SELECT * FROM lesson_quizzes WHERE lecture_id=? AND active=1').get(lecture.id);
  if (!quiz) return res.status(404).json({error:'no_quiz'});
  const existing = db.prepare(`SELECT * FROM lesson_quiz_attempts WHERE quiz_id=? AND user_id=? AND status='in_progress' ORDER BY id DESC LIMIT 1`).get(quiz.id,req.user.id);
  let attempt=existing;
  if (!attempt) {
    // ORBIT_QUIZ_RETRY_LIMIT_V1 (review M-f): a failed quiz can be retried after a pause,
    // and at most 8 times a day, so the question bank cannot be harvested by rapid retries.
    const lastFail = db.prepare(`SELECT finished_at FROM lesson_quiz_attempts WHERE quiz_id=? AND user_id=? AND status='completed' AND passed=0 ORDER BY id DESC LIMIT 1`).get(quiz.id, req.user.id);
    const waitMin = Number(process.env.ORBIT_QUIZ_RETRY_MINUTES || 10);
    if (lastFail && lastFail.finished_at) {
      const left = Math.ceil((new Date(String(lastFail.finished_at).replace(' ', 'T') + 'Z').getTime() + waitMin * 60000 - Date.now()) / 60000);
      if (left > 0) return res.status(429).json({ error: 'retry_later', retry_after_minutes: left, message: 'راجع الدرس وحاول مرة ثانية بعد ' + left + ' دقيقة' });
    }
    const today = db.prepare(`SELECT COUNT(*) c FROM lesson_quiz_attempts WHERE quiz_id=? AND user_id=? AND started_at > datetime('now','-1 day')`).get(quiz.id, req.user.id).c;
    if (today >= 8) return res.status(429).json({ error: 'daily_limit', message: 'وصلت الحد اليومي لمحاولات هذا الاختبار. حاول باچر.' });
    const ids = shuffle(db.prepare('SELECT id FROM lesson_quiz_questions WHERE quiz_id=? AND active=1').all(quiz.id).map(x=>x.id)).slice(0,quiz.questions_per_attempt);
    if (!ids.length) return res.status(409).json({error:'quiz_has_no_questions'});
    const info=db.prepare(`INSERT INTO lesson_quiz_attempts(quiz_id,lecture_id,user_id,question_ids_json) VALUES(?,?,?,?)`).run(quiz.id,lecture.id,req.user.id,JSON.stringify(ids));
    attempt=db.prepare('SELECT * FROM lesson_quiz_attempts WHERE id=?').get(info.lastInsertRowid);
  }
  const ids=parseJson(attempt.question_ids_json,[]); const marks=ids.map(()=>'?').join(',');
  const questions=ids.length?db.prepare(`SELECT id,question_ar,question_en,choices_json,difficulty FROM lesson_quiz_questions WHERE id IN (${marks})`).all(...ids):[];
  res.json({attempt:{id:attempt.id,started_at:attempt.started_at},quiz:{passing_percent:quiz.passing_percent},questions:questions.map(q=>({...q,choices:parseJson(q.choices_json,[]),choices_json:undefined}))});
});

router.post('/quiz-attempts/:id/finish', requireAuth, (req,res) => {
  const attempt=db.prepare(`
    SELECT a.*, q.passing_percent, q.active AS quiz_active,
           l.course_id, l.published AS lecture_published
    FROM lesson_quiz_attempts a
    JOIN lesson_quizzes q ON q.id=a.quiz_id
    JOIN lectures l ON l.id=a.lecture_id
    WHERE a.id=? AND a.user_id=?
  `).get(req.params.id,req.user.id);
  if(!attempt||attempt.status!=='in_progress') return res.status(404).json({error:'not_found'});
  if (!attempt.lecture_published || Number(attempt.quiz_active) !== 1) {
    return res.status(404).json({error:'not_found'});
  }
  if (!courseAccess(req.user.id, attempt.course_id)) {
    return res.status(403).json({error:'no_access'});
  }
  const ids=parseJson(attempt.question_ids_json,[]); const answers=req.body.answers||{}; let correct=0;
  const results=[];
  for(const id of ids){const q=db.prepare('SELECT correct_index,explanation_ar,explanation_en FROM lesson_quiz_questions WHERE id=?').get(id); const selected=Number(answers[id]); const ok=q&&selected===q.correct_index; if(ok)correct++; results.push({question_id:id,correct:!!ok,explanation_ar:q&&q.explanation_ar,explanation_en:q&&q.explanation_en});}
  const score=ids.length?Math.round(correct*100/ids.length):0; const passed=score>=attempt.passing_percent;
  db.prepare(`UPDATE lesson_quiz_attempts SET answers_json=?,score_percent=?,passed=?,status='completed',finished_at=datetime('now') WHERE id=?`).run(JSON.stringify(answers),score,passed?1:0,attempt.id);
  logAction({actorId:req.user.id,action:passed?'lesson_quiz_passed':'lesson_quiz_failed',targetType:'lesson_quiz_attempt',targetId:attempt.id,meta:{score}});
  const lecture=db.prepare('SELECT * FROM lectures WHERE id=?').get(attempt.lecture_id);
  const next=lecture&&db.prepare('SELECT id FROM lectures WHERE course_id=? AND published=1 AND (sort_order>? OR (sort_order=? AND id>?)) ORDER BY sort_order,id LIMIT 1').get(lecture.course_id,lecture.sort_order,lecture.sort_order,lecture.id);

  // Re-check every certificate condition after a passing lesson quiz.
  const certificate = passed && lecture
    ? issueCertificateIfEligible(req.user.id, lecture.course_id)
    : null;

  res.json({
    score_percent:score,
    passed,
    // review M-f: which answers were right (and the explanations) are shown only after passing.
    results: passed ? results : [],
    next_lecture_id:passed&&next?next.id:null,
    certificate
  });
});


// ORBIT_LMS_IDOR_PROTECTION_V1
function orbitAccessibleLecture(req, res) {
  const lecture = db.prepare(
    'SELECT * FROM lectures WHERE id=? AND published=1'
  ).get(req.params.id);

  if (!lecture) {
    res.status(404).json({ error:'not_found' });
    return null;
  }

  const hasFullAccess =
    courseAccess(req.user.id, lecture.course_id);

  const isPreviewLecture = false;

  const context = {
    hasFullAccess,
    isPreviewLecture,
    previewSeconds: null
  };

  if (!lectureAccess(req.user.id, lecture, context)) {
    res.status(403).json({ error:'no_access' });
    return null;
  }

  if (!isLectureUnlocked(req.user.id, lecture, context)) {
    res.status(423).json({ error:'lesson_locked' });
    return null;
  }

  return lecture;
}

router.get('/lectures/:id/notes', requireAuth, (req,res)=>{
  const lecture = orbitAccessibleLecture(req,res);
  if(!lecture) return;

  res.json({
    notes:db.prepare(
      'SELECT * FROM lesson_notes WHERE user_id=? AND lecture_id=? ORDER BY position_seconds,id'
    ).all(req.user.id,lecture.id),

    bookmarks:db.prepare(
      'SELECT * FROM lesson_bookmarks WHERE user_id=? AND lecture_id=? ORDER BY position_seconds,id'
    ).all(req.user.id,lecture.id)
  });
});
router.post('/lectures/:id/notes', requireAuth, (req,res)=>{
  const lecture = orbitAccessibleLecture(req,res);
  if(!lecture) return;

  const text=String(req.body.note_text||'').trim();
  if(!text) return res.status(400).json({error:'empty_note'});

  const i=db.prepare(
    'INSERT INTO lesson_notes(user_id,lecture_id,position_seconds,note_text) VALUES(?,?,?,?)'
  ).run(
    req.user.id,
    lecture.id,
    clamp(req.body.position_seconds,0,999999),
    text.slice(0,5000)
  );

  res.status(201).json({id:i.lastInsertRowid});
});
router.post('/lectures/:id/bookmarks', requireAuth, (req,res)=>{
  const lecture = orbitAccessibleLecture(req,res);
  if(!lecture) return;

  const i=db.prepare(
    'INSERT INTO lesson_bookmarks(user_id,lecture_id,position_seconds,label) VALUES(?,?,?,?)'
  ).run(
    req.user.id,
    lecture.id,
    clamp(req.body.position_seconds,0,999999),
    String(req.body.label||'').slice(0,150)
  );

  res.status(201).json({id:i.lastInsertRowid});
});
router.delete('/notes/:id', requireAuth, (req,res)=>{db.prepare('DELETE FROM lesson_notes WHERE id=? AND user_id=?').run(req.params.id,req.user.id);res.json({ok:true});});
router.delete('/bookmarks/:id', requireAuth, (req,res)=>{db.prepare('DELETE FROM lesson_bookmarks WHERE id=? AND user_id=?').run(req.params.id,req.user.id);res.json({ok:true});});

router.post('/certificates/:id/request', requireAuth, (req,res)=>{
  const cert=db.prepare('SELECT * FROM certificates WHERE id=? AND user_id=?').get(req.params.id,req.user.id); if(!cert)return res.status(404).json({error:'not_found'});
  db.prepare(`INSERT INTO certificate_requests(certificate_id,user_id,course_id,name_ar,name_en,status) VALUES(?,?,?,?,?,'approved') ON CONFLICT(certificate_id) DO UPDATE SET name_ar=excluded.name_ar,name_en=excluded.name_en`).run(cert.id,req.user.id,cert.course_id,String(req.body.name_ar||'').slice(0,150),String(req.body.name_en||'').slice(0,150));
  res.json({ok:true,status:'approved',career_unlocked:true,certificate_code:cert.certificate_code});
});

// Admin LMS management
router.get('/admin/courses/:courseId/lessons', requireAdmin, (req,res)=>{const rows=db.prepare(`SELECT l.*,q.id quiz_id,q.passing_percent,q.questions_per_attempt,(SELECT COUNT(*) FROM lesson_quiz_questions qq WHERE qq.quiz_id=q.id AND qq.active=1) question_count FROM lectures l LEFT JOIN lesson_quizzes q ON q.lecture_id=l.id WHERE l.course_id=? ORDER BY l.sort_order,l.id`).all(req.params.courseId);res.json({lessons:rows});});
router.patch('/admin/lessons/:id', requireAdmin, (req,res)=>{const allowed=['title_ar','title_en','module_title_ar','module_title_en','video_url','sort_order','duration_seconds','required_watch_percent','quiz_required','published'];const sets=[],vals=[];for(const k of allowed)if(req.body[k]!==undefined){sets.push(`${k}=?`);vals.push(req.body[k]);}
if(req.body.video_url!==undefined){
 const previous=db.prepare(
 'SELECT video_url FROM lectures WHERE id=?'
 ).get(req.params.id);
 if(!previous)return res.status(404).json({error:'not_found'});
 if(String(previous.video_url)!==String(req.body.video_url)){
  sets.push('preview_video_url=NULL','is_free_preview=0');
 }
}
if(!sets.length)return res.status(400).json({error:'no_fields'});vals.push(req.params.id);db.prepare(`UPDATE lectures SET ${sets.join(',')},updated_at=datetime('now') WHERE id=?`).run(...vals);res.json({ok:true});});
router.post('/admin/lessons/:id/quiz', requireAdmin, (req,res)=>{const l=db.prepare('SELECT id FROM lectures WHERE id=?').get(req.params.id);if(!l)return res.status(404).json({error:'not_found'});db.prepare(`INSERT INTO lesson_quizzes(lecture_id,title_ar,title_en,passing_percent,questions_per_attempt,active) VALUES(?,?,?,?,?,1) ON CONFLICT(lecture_id) DO UPDATE SET title_ar=excluded.title_ar,title_en=excluded.title_en,passing_percent=excluded.passing_percent,questions_per_attempt=excluded.questions_per_attempt,active=1,updated_at=datetime('now')`).run(l.id,req.body.title_ar||'اختبار الحلقة',req.body.title_en||'Lesson Quiz',clamp(req.body.passing_percent||70,1,100),clamp(req.body.questions_per_attempt||5,1,100));res.json({ok:true,quiz:db.prepare('SELECT * FROM lesson_quizzes WHERE lecture_id=?').get(l.id)});});
router.post('/admin/quizzes/:id/questions', requireAdmin, (req,res)=>{const choices=req.body.choices;if(!Array.isArray(choices)||choices.length<2)return res.status(400).json({error:'invalid_choices'});const ci=Number(req.body.correct_index);if(ci<0||ci>=choices.length)return res.status(400).json({error:'invalid_correct_index'});const i=db.prepare(`INSERT INTO lesson_quiz_questions(quiz_id,question_ar,question_en,choices_json,correct_index,explanation_ar,explanation_en,difficulty) VALUES(?,?,?,?,?,?,?,?)`).run(req.params.id,req.body.question_ar,req.body.question_en,JSON.stringify(choices),ci,req.body.explanation_ar||null,req.body.explanation_en||null,['easy','medium','hard'].includes(req.body.difficulty)?req.body.difficulty:'medium');res.status(201).json({id:i.lastInsertRowid});});
router.get('/admin/quizzes/:id/questions', requireAdmin, (req,res)=>res.json({questions:db.prepare('SELECT * FROM lesson_quiz_questions WHERE quiz_id=? ORDER BY id').all(req.params.id).map(q=>({...q,choices:parseJson(q.choices_json,[])}))}));
router.delete('/admin/quiz-questions/:id', requireAdmin, (req,res)=>{db.prepare('UPDATE lesson_quiz_questions SET active=0 WHERE id=?').run(req.params.id);res.json({ok:true});});
router.post('/admin/courses/:id/announcements', requireAdmin, (req,res)=>{const i=db.prepare('INSERT INTO course_announcements(course_id,title_ar,title_en,body_ar,body_en,created_by) VALUES(?,?,?,?,?,?)').run(req.params.id,req.body.title_ar,req.body.title_en,req.body.body_ar,req.body.body_en,req.user.id);res.status(201).json({id:i.lastInsertRowid});});
router.get('/admin/security-events', requireAdmin, (req,res)=>res.json({events:db.prepare('SELECT * FROM lms_security_events ORDER BY created_at DESC LIMIT 500').all()}));



// ===== ORBIT CMS PHASE 1A ADMIN CONTENT API =====

// ----------------------------------------------------------
// COURSES
// ----------------------------------------------------------

router.get('/admin/content/courses', requireAdmin, (req,res)=>{
  const courses=db.prepare(`
    SELECT
      c.*,
      i.name instructor_name,
      i.name_en instructor_name_en,
      (SELECT COUNT(*) FROM course_modules m WHERE m.course_id=c.id) module_count,
      (SELECT COUNT(*) FROM lectures l WHERE l.course_id=c.id) lesson_count
    FROM courses c
    LEFT JOIN instructors i ON i.id=c.instructor_id
    ORDER BY c.sort_order,c.id
  `).all();

  res.json({courses});
});

router.get('/admin/content/courses/:id', requireAdmin, (req,res)=>{
  const course=db.prepare(`
    SELECT c.*,i.name instructor_name,i.name_en instructor_name_en
    FROM courses c
    LEFT JOIN instructors i ON i.id=c.instructor_id
    WHERE c.id=?
  `).get(req.params.id);

  if(!course) return res.status(404).json({error:'not_found'});

  res.json({course});
});

router.post('/admin/content/courses', requireAdmin, (req,res)=>{
  try{
    const titleAr=String(req.body.title_ar||'').trim();
    const titleEn=String(req.body.title_en||'').trim();
    const slug=String(req.body.slug||'').trim().toLowerCase();

    if(!titleAr || !titleEn || !slug){
      return res.status(400).json({
        error:'missing_fields',
        message:'العنوان العربي والإنكليزي والرابط المختصر مطلوبة'
      });
    }

    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)){
      return res.status(400).json({
        error:'invalid_slug',
        message:'الرابط المختصر يجب أن يحتوي أحرف إنكليزية وأرقام وشرطات فقط'
      });
    }

    if(db.prepare('SELECT id FROM courses WHERE slug=?').get(slug)){
      return res.status(409).json({
        error:'slug_exists',
        message:'الرابط المختصر مستخدم في كورس آخر'
      });
    }

    let instructorId=req.body.instructor_id ? Number(req.body.instructor_id) : null;

    if(instructorId && !db.prepare('SELECT id FROM instructors WHERE id=?').get(instructorId)){
      return res.status(400).json({
        error:'invalid_instructor',
        message:'المدرب المحدد غير موجود'
      });
    }

    const appleProductId =
      String(req.body.apple_product_id || '').trim() || null;

    if (
      appleProductId &&
      !/^com\.orbitiraq\.orbitscientific\.course\.[A-Za-z0-9._-]+$/.test(
        appleProductId
      )
    ) {
      return res.status(400).json({
        error:'invalid_apple_product_id',
        message:'Apple Product ID غير صالح'
      });
    }

    if (
      appleProductId &&
      db.prepare(
        'SELECT id FROM courses WHERE apple_product_id=? LIMIT 1'
      ).get(appleProductId)
    ) {
      return res.status(409).json({
        error:'apple_product_id_exists',
        message:'Apple Product ID مستخدم لكورس آخر'
      });
    }

    const r=db.prepare(`
      INSERT INTO courses(
        title_ar,title_en,slug,
        description_ar,description_en,
        price_cents,currency,free_seconds,
        instructor_id,category,status,
        cover_image_url,apple_product_id,sort_order
      )
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      titleAr,
      titleEn,
      slug,
      String(req.body.description_ar||'').trim() || null,
      String(req.body.description_en||'').trim() || null,
      Math.max(0,Number(req.body.price_cents||0)),
      String(req.body.currency||'USD').trim().toUpperCase(),
      Math.max(0,Number(req.body.free_seconds ?? 600)),
      instructorId,
      String(req.body.category||'').trim() || null,
      ['draft','active','archived'].includes(req.body.status) ? req.body.status : 'draft',
      String(req.body.cover_image_url||'').trim() || null,
      appleProductId,
      Number(req.body.sort_order||0)
    );

    res.status(201).json({
      ok:true,
      id:Number(r.lastInsertRowid),
      course:db.prepare('SELECT * FROM courses WHERE id=?').get(r.lastInsertRowid)
    });

  }catch(e){
    console.error('[cms create course]',e);
    res.status(500).json({
      error:'course_create_failed',
      message:'تعذر إنشاء الكورس'
    });
  }
});

router.patch('/admin/content/courses/:id', requireAdmin, (req,res)=>{
  try{
    const course=db.prepare('SELECT * FROM courses WHERE id=?').get(req.params.id);
    if(!course) return res.status(404).json({error:'not_found'});

    const allowed=[
      'title_ar','title_en','description_ar','description_en',
      'price_cents','currency','free_seconds','instructor_id',
      'category','status','cover_image_url','apple_product_id','sort_order'
    ];

    const sets=[];
    const vals=[];

    for(const k of allowed){
      if(req.body[k]===undefined) continue;

      let value=req.body[k];

      if(k==='apple_product_id'){
        value=String(value||'').trim() || null;

        if(
          value &&
          !/^com\.orbitiraq\.orbitscientific\.course\.[A-Za-z0-9._-]+$/.test(value)
        ){
          return res.status(400).json({
            error:'invalid_apple_product_id',
            message:'Apple Product ID غير صالح'
          });
        }

        if(value){
          const otherProduct =
            db.prepare(
              'SELECT id FROM courses WHERE apple_product_id=? AND id<>? LIMIT 1'
            ).get(value,course.id);

          if(otherProduct){
            return res.status(409).json({
              error:'apple_product_id_exists',
              message:'Apple Product ID مستخدم لكورس آخر'
            });
          }
        }
      }

      if(k==='instructor_id'){
        value=value ? Number(value) : null;
        if(value && !db.prepare('SELECT id FROM instructors WHERE id=?').get(value)){
          return res.status(400).json({error:'invalid_instructor'});
        }
      }

      if(k==='price_cents' || k==='free_seconds'){
        value=Math.max(0,Number(value||0));
      }

      if(k==='sort_order') value=Number(value||0);

      if(k==='currency'){
        value=String(value||'USD').trim().toUpperCase();
      }

      if(k==='status' && !['draft','active','archived'].includes(value)){
        return res.status(400).json({error:'invalid_status'});
      }

      sets.push(`${k}=?`);
      vals.push(value);
    }

    if(req.body.slug!==undefined){
      const slug=String(req.body.slug||'').trim().toLowerCase();

      if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)){
        return res.status(400).json({error:'invalid_slug'});
      }

      const other=db.prepare('SELECT id FROM courses WHERE slug=? AND id<>?')
        .get(slug,course.id);

      if(other) return res.status(409).json({error:'slug_exists'});

      sets.push('slug=?');
      vals.push(slug);
    }

    if(!sets.length) return res.status(400).json({error:'no_fields'});

    vals.push(course.id);

    db.prepare(`
      UPDATE courses
      SET ${sets.join(',')},updated_at=datetime('now')
      WHERE id=?
    `).run(...vals);

    res.json({
      ok:true,
      course:db.prepare('SELECT * FROM courses WHERE id=?').get(course.id)
    });

  }catch(e){
    console.error('[cms update course]',e);
    res.status(500).json({error:'course_update_failed'});
  }
});

// Safe removal: never destroy student history.
router.post('/admin/content/courses/:id/archive', requireAdmin, (req,res)=>{
  const r=db.prepare(`
    UPDATE courses
    SET status='archived',updated_at=datetime('now')
    WHERE id=?
  `).run(req.params.id);

  if(!r.changes) return res.status(404).json({error:'not_found'});

  res.json({ok:true,status:'archived'});
});


// ----------------------------------------------------------
// MODULES
// ----------------------------------------------------------

router.get('/admin/content/courses/:courseId/modules', requireAdmin, (req,res)=>{
  const course=db.prepare('SELECT id FROM courses WHERE id=?').get(req.params.courseId);
  if(!course) return res.status(404).json({error:'course_not_found'});

  const modules=db.prepare(`
    SELECT
      m.*,
      (SELECT COUNT(*) FROM lectures l WHERE l.module_id=m.id) lesson_count
    FROM course_modules m
    WHERE m.course_id=?
    ORDER BY m.sort_order,m.id
  `).all(course.id);

  res.json({modules});
});

router.post('/admin/content/courses/:courseId/modules', requireAdmin, (req,res)=>{
  const course=db.prepare('SELECT id FROM courses WHERE id=?').get(req.params.courseId);
  if(!course) return res.status(404).json({error:'course_not_found'});

  const titleAr=String(req.body.title_ar||'').trim();
  const titleEn=String(req.body.title_en||'').trim();

  if(!titleAr && !titleEn){
    return res.status(400).json({
      error:'missing_title',
      message:'اكتب اسم الوحدة'
    });
  }

  const r=db.prepare(`
    INSERT INTO course_modules(
      course_id,title_ar,title_en,
      description_ar,description_en,
      sort_order,published
    )
    VALUES(?,?,?,?,?,?,?)
  `).run(
    course.id,
    titleAr || null,
    titleEn || null,
    String(req.body.description_ar||'').trim() || null,
    String(req.body.description_en||'').trim() || null,
    Number(req.body.sort_order||0),
    req.body.published===false || Number(req.body.published)===0 ? 0 : 1
  );

  res.status(201).json({
    ok:true,
    id:Number(r.lastInsertRowid),
    module:db.prepare('SELECT * FROM course_modules WHERE id=?').get(r.lastInsertRowid)
  });
});

router.patch('/admin/content/modules/:id', requireAdmin, (req,res)=>{
  const module=db.prepare('SELECT * FROM course_modules WHERE id=?').get(req.params.id);
  if(!module) return res.status(404).json({error:'not_found'});

  const allowed=[
    'title_ar','title_en',
    'description_ar','description_en',
    'sort_order','published'
  ];

  const sets=[];
  const vals=[];

  for(const k of allowed){
    if(req.body[k]!==undefined){
      sets.push(`${k}=?`);
      vals.push(
        k==='sort_order' || k==='published'
          ? Number(req.body[k]||0)
          : req.body[k]
      );
    }
  }

  if(!sets.length) return res.status(400).json({error:'no_fields'});

  vals.push(module.id);

  db.prepare(`
    UPDATE course_modules
    SET ${sets.join(',')},updated_at=datetime('now')
    WHERE id=?
  `).run(...vals);

  res.json({
    ok:true,
    module:db.prepare('SELECT * FROM course_modules WHERE id=?').get(module.id)
  });
});

router.delete('/admin/content/modules/:id', requireAdmin, (req,res)=>{
  const module=db.prepare('SELECT * FROM course_modules WHERE id=?').get(req.params.id);
  if(!module) return res.status(404).json({error:'not_found'});

  const count=db.prepare(`
    SELECT COUNT(*) c FROM lectures WHERE module_id=?
  `).get(module.id).c;

  if(count>0){
    return res.status(409).json({
      error:'module_has_lessons',
      message:'لا يمكن حذف الوحدة لأنها تحتوي حلقات. انقل أو احذف الحلقات أولاً.'
    });
  }

  db.prepare('DELETE FROM course_modules WHERE id=?').run(module.id);
  res.json({ok:true});
});


// ----------------------------------------------------------
// LESSONS / VIDEOS
// ----------------------------------------------------------

router.get('/admin/content/modules/:moduleId/lessons', requireAdmin, (req,res)=>{
  const module=db.prepare('SELECT * FROM course_modules WHERE id=?').get(req.params.moduleId);
  if(!module) return res.status(404).json({error:'module_not_found'});

  const lessons=db.prepare(`
    SELECT
      l.*,
      q.id quiz_id,
      q.passing_percent,
      q.questions_per_attempt
    FROM lectures l
    LEFT JOIN lesson_quizzes q ON q.lecture_id=l.id
    WHERE l.module_id=?
    ORDER BY l.sort_order,l.id
  `).all(module.id);

  res.json({lessons});
});

router.post('/admin/content/modules/:moduleId/lessons', requireAdmin, (req,res)=>{
  const module=db.prepare('SELECT * FROM course_modules WHERE id=?').get(req.params.moduleId);
  if(!module) return res.status(404).json({error:'module_not_found'});

  const titleAr=String(req.body.title_ar||'').trim();
  const titleEn=String(req.body.title_en||'').trim();
  const videoUrl=String(req.body.video_url||'').trim();

  if(!titleAr || !titleEn || !videoUrl){
    return res.status(400).json({
      error:'missing_fields',
      message:'عنوان الحلقة عربي وإنكليزي ورابط الفيديو مطلوبة'
    });
  }

  const r=db.prepare(`
    INSERT INTO lectures(
      course_id,module_id,
      title_ar,title_en,
      video_url,preview_video_url,
      module_title_ar,module_title_en,
      sort_order,duration_seconds,
      is_free_preview,
      required_watch_percent,
      quiz_required,published
    )
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    module.course_id,
    module.id,
    titleAr,
    titleEn,
    videoUrl,
    null,
    module.title_ar || null,
    module.title_en || null,
    Number(req.body.sort_order||0),
    Math.max(0,Number(req.body.duration_seconds||0)),
    0,
    Math.min(100,Math.max(1,Number(req.body.required_watch_percent||85))),
    (req.body.quiz_required===false || Number(req.body.quiz_required)===0 ? 0 : 1),
    req.body.published===false || Number(req.body.published)===0 ? 0 : 1
  );

  res.status(201).json({
    ok:true,
    id:Number(r.lastInsertRowid),
    lesson:db.prepare('SELECT * FROM lectures WHERE id=?').get(r.lastInsertRowid)
  });
});

router.patch('/admin/content/lessons/:id', requireAdmin, (req,res)=>{
  const lesson=db.prepare('SELECT * FROM lectures WHERE id=?').get(req.params.id);
  if(!lesson) return res.status(404).json({error:'not_found'});

  const allowed=[
    'title_ar','title_en',
    'video_url',
    'sort_order','duration_seconds',
    'required_watch_percent',
    'quiz_required','published'
  ];

  const sets=[];
  const vals=[];

  for(const k of allowed){
    if(req.body[k]===undefined) continue;

    let value=req.body[k];

    if([
      'sort_order','duration_seconds',
      'required_watch_percent',
      'quiz_required','published'
    ].includes(k)){
      value=Number(value||0);
    }

    if(k==='required_watch_percent'){
      value=Math.min(100,Math.max(1,value||85));
    }

    sets.push(`${k}=?`);
    vals.push(value);
  }

  // Moving a lesson to another module is allowed only inside the same course.
  if(req.body.module_id!==undefined){
    const target=db.prepare('SELECT * FROM course_modules WHERE id=?')
      .get(Number(req.body.module_id));

    if(!target || Number(target.course_id)!==Number(lesson.course_id)){
      return res.status(400).json({
        error:'invalid_module',
        message:'الوحدة المحددة لا تتبع نفس الكورس'
      });
    }

    sets.push('module_id=?','module_title_ar=?','module_title_en=?');
    vals.push(target.id,target.title_ar,target.title_en);
  }


  if(req.body.video_url !== undefined &&
     String(req.body.video_url) !== String(lesson.video_url)){
    sets.push('preview_video_url=NULL','is_free_preview=0');
  }

  if(!sets.length) return res.status(400).json({error:'no_fields'});

  vals.push(lesson.id);

  db.prepare(`
    UPDATE lectures
    SET ${sets.join(',')},updated_at=datetime('now')
    WHERE id=?
  `).run(...vals);

  res.json({
    ok:true,
    lesson:db.prepare('SELECT * FROM lectures WHERE id=?').get(lesson.id)
  });
});

// Safe lesson removal: hide it instead of destroying progress/history.
router.post('/admin/content/lessons/:id/unpublish', requireAdmin, (req,res)=>{
  const r=db.prepare(`
    UPDATE lectures
    SET published=0,updated_at=datetime('now')
    WHERE id=?
  `).run(req.params.id);

  if(!r.changes) return res.status(404).json({error:'not_found'});

  res.json({ok:true,published:false});
});

// ===== END ORBIT CMS PHASE 1A ADMIN CONTENT API =====


// ============================================================
// ORBIT_ADMIN_INSTRUCTOR_CONTENT_MANAGER_FINAL_V2
// Admin -> Instructor -> Courses -> Lessons -> Quizzes
// ============================================================

router.get('/admin/instructors/:instructorId/courses', requireAdmin, (req,res)=>{
  const instructorId = Number(req.params.instructorId);

  if(!Number.isInteger(instructorId) || instructorId <= 0){
    return res.status(400).json({error:'invalid_instructor'});
  }

  const instructor = db.prepare(`
    SELECT id,name,name_en
    FROM instructors
    WHERE id=?
  `).get(instructorId);

  if(!instructor){
    return res.status(404).json({error:'instructor_not_found'});
  }

  const courses = db.prepare(`
    SELECT
      c.*,
      (
        SELECT COUNT(*)
        FROM lectures l
        WHERE l.course_id=c.id
      ) AS lesson_count
    FROM courses c
    WHERE c.instructor_id=?
    ORDER BY c.sort_order,c.id
  `).all(instructorId);

  res.json({
    instructor,
    courses
  });
});


router.get('/admin/instructor-lessons/:id/quiz-manager', requireAdmin, (req,res)=>{
  const lectureId = Number(req.params.id);

  const lecture = db.prepare(`
    SELECT
      l.*,
      c.instructor_id,
      c.title_ar AS course_title_ar,
      c.title_en AS course_title_en
    FROM lectures l
    JOIN courses c ON c.id=l.course_id
    WHERE l.id=?
  `).get(lectureId);

  if(!lecture){
    return res.status(404).json({error:'lesson_not_found'});
  }

  const quiz = db.prepare(`
    SELECT *
    FROM lesson_quizzes
    WHERE lecture_id=?
  `).get(lectureId);

  let questions=[];

  if(quiz){
    questions = db.prepare(`
      SELECT *
      FROM lesson_quiz_questions
      WHERE quiz_id=?
        AND active=1
      ORDER BY id
    `).all(quiz.id).map(row=>{
      let choices=[];

      try{
        choices=JSON.parse(row.choices_json || '[]');
      }catch(_){}

      return {
        ...row,
        choices
      };
    });
  }

  res.json({
    lecture,
    quiz,
    questions
  });
});


router.patch('/admin/quizzes/:id', requireAdmin, (req,res)=>{
  const id = Number(req.params.id);

  const quiz = db.prepare(`
    SELECT *
    FROM lesson_quizzes
    WHERE id=?
  `).get(id);

  if(!quiz){
    return res.status(404).json({error:'quiz_not_found'});
  }

  const sets=[];
  const vals=[];

  if(req.body.title_ar !== undefined){
    sets.push('title_ar=?');
    vals.push(req.body.title_ar);
  }

  if(req.body.title_en !== undefined){
    sets.push('title_en=?');
    vals.push(req.body.title_en);
  }

  if(req.body.passing_percent !== undefined){
    const n=Math.max(
      1,
      Math.min(
        100,
        Number(req.body.passing_percent) || 70
      )
    );

    sets.push('passing_percent=?');
    vals.push(n);
  }

  if(req.body.questions_per_attempt !== undefined){
    const n=Math.max(
      1,
      Math.min(
        100,
        Number(req.body.questions_per_attempt) || 1
      )
    );

    sets.push('questions_per_attempt=?');
    vals.push(n);
  }

  if(req.body.active !== undefined){
    sets.push('active=?');
    vals.push(req.body.active ? 1 : 0);
  }

  if(!sets.length){
    return res.status(400).json({error:'no_fields'});
  }

  sets.push("updated_at=datetime('now')");
  vals.push(id);

  db.prepare(`
    UPDATE lesson_quizzes
    SET ${sets.join(',')}
    WHERE id=?
  `).run(...vals);

  res.json({
    ok:true,
    quiz:db.prepare(`
      SELECT *
      FROM lesson_quizzes
      WHERE id=?
    `).get(id)
  });
});


router.delete('/admin/quizzes/:id', requireAdmin, (req,res)=>{
  const id = Number(req.params.id);

  const quiz = db.prepare(`
    SELECT id
    FROM lesson_quizzes
    WHERE id=?
  `).get(id);

  if(!quiz){
    return res.status(404).json({error:'quiz_not_found'});
  }

  db.prepare(`
    UPDATE lesson_quizzes
    SET
      active=0,
      updated_at=datetime('now')
    WHERE id=?
  `).run(id);

  res.json({ok:true});
});


router.patch('/admin/quiz-questions/:id', requireAdmin, (req,res)=>{
  const id=Number(req.params.id);

  const old=db.prepare(`
    SELECT *
    FROM lesson_quiz_questions
    WHERE id=?
  `).get(id);

  if(!old){
    return res.status(404).json({error:'question_not_found'});
  }

  let choices;

  if(req.body.choices !== undefined){
    choices=req.body.choices;
  }else{
    try{
      choices=JSON.parse(old.choices_json || '[]');
    }catch(_){
      choices=[];
    }
  }

  if(!Array.isArray(choices) || choices.length < 2){
    return res.status(400).json({
      error:'invalid_choices'
    });
  }

  const correct =
    req.body.correct_index !== undefined
      ? Number(req.body.correct_index)
      : Number(old.correct_index);

  if(
    !Number.isInteger(correct) ||
    correct < 0 ||
    correct >= choices.length
  ){
    return res.status(400).json({
      error:'invalid_correct_index'
    });
  }

  const difficulty =
    ['easy','medium','hard'].includes(req.body.difficulty)
      ? req.body.difficulty
      : old.difficulty;

  db.prepare(`
    UPDATE lesson_quiz_questions
    SET
      question_ar=?,
      question_en=?,
      choices_json=?,
      correct_index=?,
      explanation_ar=?,
      explanation_en=?,
      difficulty=?
    WHERE id=?
  `).run(
    req.body.question_ar !== undefined
      ? req.body.question_ar
      : old.question_ar,

    req.body.question_en !== undefined
      ? req.body.question_en
      : old.question_en,

    JSON.stringify(choices),
    correct,

    req.body.explanation_ar !== undefined
      ? req.body.explanation_ar
      : old.explanation_ar,

    req.body.explanation_en !== undefined
      ? req.body.explanation_en
      : old.explanation_en,

    difficulty,
    id
  );

  res.json({ok:true});
});




module.exports=router;
