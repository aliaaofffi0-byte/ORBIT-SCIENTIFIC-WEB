/* fix93: the lesson quiz under the video.
 * The course page already called window.orbitQuizLoad(lecture) for every lecture, but the function was
 * never shipped, so a student who finished a lecture never saw its quiz and the next lecture stayed locked.
 * Flow: locked until the lecture is watched -> "start" -> questions -> result.
 * Passing opens the next lecture (the page reloads and resumes there). The server decides everything:
 * watch time, right answers, retry pause and daily limit. */
(function () {
  'use strict';
  var BOX = 'orbitLessonQuiz';
  var poll = null, token = 0;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function en() { try { return (window.OrbitI18n && OrbitI18n.getLocale && OrbitI18n.getLocale() === 'en'); } catch (e) { return false; } }
  function t(ar, e) { return en() && e ? e : ar; }
  function api() { return window.OrbitAPI; }

  function css() {
    if (document.getElementById('orbitLessonQuizCss')) return;
    var st = document.createElement('style'); st.id = 'orbitLessonQuizCss';
    st.textContent = '#' + BOX + '{margin:16px 0 22px;padding:18px 20px;border:1px solid #dbe5f0;border-radius:18px;background:#fff;box-shadow:0 8px 24px rgba(15,23,42,.06);direction:rtl;font-family:inherit;color:#10233f}' +
      '#' + BOX + ' h3{margin:0 0 6px;font-size:18px}#' + BOX + ' p{margin:4px 0;color:#52627a;line-height:1.8}' +
      '#' + BOX + '.ok{border-color:#2ebd85;background:#f0fbf6}#' + BOX + '.wait{background:#f8fafc}' +
      '#' + BOX + ' .q{margin:16px 0;padding:14px;border:1px solid #e6edf5;border-radius:14px}#' + BOX + ' .q b{display:block;margin-bottom:10px;line-height:1.7}' +
      '#' + BOX + ' label{display:flex;gap:10px;align-items:flex-start;padding:9px 11px;margin:6px 0;border:1px solid #e6edf5;border-radius:11px;cursor:pointer;line-height:1.6}' +
      '#' + BOX + ' label:has(input:checked){border-color:#4d7cff;background:#f2f6ff}#' + BOX + ' input{margin-top:5px;accent-color:#4d7cff}' +
      '#' + BOX + ' .btn{display:inline-block;margin-top:12px;border:0;border-radius:13px;padding:12px 22px;font-weight:900;font-size:15px;color:#fff;background:linear-gradient(135deg,#15c5d8,#4d7cff);cursor:pointer;font-family:inherit}' +
      '#' + BOX + ' .btn[disabled]{opacity:.55;cursor:wait}#' + BOX + ' .err{color:#c0392b;font-weight:700}#' + BOX + ' .bar{height:8px;border-radius:9px;background:#e6edf5;overflow:hidden;margin:10px 0}#' + BOX + ' .bar i{display:block;height:100%;background:linear-gradient(135deg,#15c5d8,#4d7cff)}';
    document.head.appendChild(st);
  }

  function box() {
    var b = document.getElementById(BOX);
    if (b) return b;
    var player = document.getElementById('playerBox'); if (!player) return null;
    b = document.createElement('section'); b.id = BOX; b.setAttribute('data-no-translate', '');
    // under the "previous / next" buttons when they exist, otherwise under the video
    var anchor = player, n = player.nextElementSibling, k = 0;
    while (n && k < 4) { if (/الحلقة التالية|Next lecture/.test(n.textContent || '') && n.querySelector('button,a')) { anchor = n; break; } n = n.nextElementSibling; k++; }
    anchor.insertAdjacentElement('afterend', b);
    return b;
  }
  function clear() { var b = document.getElementById(BOX); if (b) b.remove(); if (poll) { clearInterval(poll); poll = null; } }

  function show(html, cls) { var b = box(); if (!b) return null; b.className = cls || ''; b.innerHTML = html; return b; }

  function status(lecture, my) {
    if (!api() || !api().lessonQuizStatus) return;
    api().lessonQuizStatus(lecture.id).then(function (s) {
      if (my !== token) return;
      if (!s || !s.quiz) { clear(); return; }
      var title = esc(t(s.quiz.title_ar, s.quiz.title_en) || t('اختبار الحلقة', 'Lecture quiz'));
      if (s.passed) {
        if (poll) { clearInterval(poll); poll = null; }
        var sc = s.last_attempt && s.last_attempt.passed ? ' (' + s.last_attempt.score_percent + '%)' : '';
        show('<h3>✅ ' + title + '</h3><p>' + t('اجتزت اختبار هذه الحلقة' + sc + '، والحلقة التالية مفتوحة لك.', 'You passed this quiz' + sc + '; the next lecture is open.') + '</p>', 'ok');
        return;
      }
      if (!s.watch_ready) {
        show('<h3>🔒 ' + title + '</h3><p>' + t('يُفتح الاختبار بعد إكمال مشاهدة الحلقة (نسبة المشاهدة المطلوبة تُحسب من وقت المشاهدة الفعلي، ولا يُحتسب تقديم الفيديو).', 'The quiz opens once you finish watching this lecture (real watching time counts; skipping ahead does not).') + '</p>', 'wait');
        if (!poll) poll = setInterval(function () { if (my === token && !document.hidden) status(lecture, my); }, 45000);
        return;
      }
      if (poll) { clearInterval(poll); poll = null; }
      var b = show('<h3>📝 ' + title + '</h3><p>' + t('أكملت مشاهدة الحلقة. أجب عن أسئلة الاختبار لتنتقل إلى الحلقة التالية. درجة النجاح ', 'You finished the lecture. Answer the quiz to move to the next lecture. Passing mark ') + '<b><bdi>' + Number(s.quiz.passing_percent) + '%</bdi></b>.</p>' +
        (s.last_attempt && s.last_attempt.status === 'completed' && !s.last_attempt.passed ? '<p>' + t('آخر محاولة: ', 'Last try: ') + s.last_attempt.score_percent + '%</p>' : '') +
        '<button type="button" class="btn" data-start>' + t('ابدأ الاختبار', 'Start the quiz') + '</button><p class="err" data-err></p>');
      if (b) b.querySelector('[data-start]').onclick = function () { start(lecture, my, this); };
    }).catch(function (e) {
      if (my !== token) return;
      if (e && (e.status === 401 || e.status === 403)) { clear(); return; }
      show('<p class="err">' + esc(e && e.message || t('تعذر تحميل الاختبار', 'Could not load the quiz')) + '</p>');
    });
  }

  function start(lecture, my, btn) {
    btn.disabled = true;
    api().startLessonQuiz(lecture.id).then(function (d) {
      if (my !== token) return;
      var qs = d.questions || [];
      var html = '<h3>📝 ' + t('اختبار الحلقة', 'Lecture quiz') + '</h3><p>' + t('اختر إجابة واحدة لكل سؤال. درجة النجاح ', 'Pick one answer per question. Passing mark ') + '<b><bdi>' + Number(d.quiz && d.quiz.passing_percent) + '%</bdi></b>.</p>' +
        '<div class="bar"><i style="width:0%" data-bar></i></div>';
      qs.forEach(function (q, i) {
        html += '<div class="q"><b>' + (i + 1) + '. ' + esc(t(q.question_ar, q.question_en)) + '</b>' +
          (q.choices || []).map(function (c, k) {
            var txt = (c && typeof c === 'object') ? t(c.text_ar || c.ar || c.text, c.text_en || c.en) : c;
            return '<label><input type="radio" name="q' + q.id + '" value="' + k + '"><span>' + esc(txt) + '</span></label>';
          }).join('') + '</div>';
      });
      html += '<button type="button" class="btn" data-send>' + t('إرسال الإجابات', 'Submit answers') + '</button><p class="err" data-err></p>';
      var b = show(html); if (!b) return;
      var bar = b.querySelector('[data-bar]');
      b.addEventListener('change', function () {
        var done = qs.filter(function (q) { return b.querySelector('input[name="q' + q.id + '"]:checked'); }).length;
        bar.style.width = (qs.length ? Math.round(done * 100 / qs.length) : 0) + '%';
      });
      b.querySelector('[data-send]').onclick = function () {
        var answers = {}, missing = 0;
        qs.forEach(function (q) { var c = b.querySelector('input[name="q' + q.id + '"]:checked'); if (c) answers[q.id] = Number(c.value); else missing++; });
        var err = b.querySelector('[data-err]');
        if (missing) { err.textContent = t('بقي ' + missing + ' ' + (missing === 1 ? 'سؤال' : 'أسئلة') + ' بدون إجابة.', missing + ' question(s) still unanswered.'); return; }
        var send = this; send.disabled = true; err.textContent = '';
        api().finishLessonQuiz(d.attempt.id, answers).then(function (r) {
          if (my !== token) return;
          if (r.passed) {
            var cert = r.certificate && (r.certificate.issued || r.certificate.id) ? '<p>🎓 ' + t('مبروك! أكملت الكورس وصدرت شهادتك.', 'Congratulations! You finished the course and your certificate is ready.') + '</p>' : '';
            var x = show('<h3>✅ ' + t('نجحت بنسبة ', 'You passed with ') + '<bdi>' + r.score_percent + '%</bdi></h3>' + cert +
              (r.next_lecture_id ? '<p>' + t('فُتحت لك الحلقة التالية.', 'The next lecture is open.') + '</p><button type="button" class="btn" data-next>' + t('انتقل إلى الحلقة التالية ←', 'Go to the next lecture →') + '</button>' : '<p>' + t('أكملت آخر حلقة. يمكنك الآن الانتقال إلى الاختبار النهائي.', 'That was the last lecture. You can now take the final exam.') + '</p><button type="button" class="btn" data-next>' + t('تحديث الصفحة', 'Refresh') + '</button>'), 'ok');
            if (x) x.querySelector('[data-next]').onclick = function () { location.reload(); };
          } else {
            var y = show('<h3>' + t('لم تنجح هذه المرة', 'Not passed this time') + ' (<bdi>' + r.score_percent + '%</bdi>)</h3><p>' + t('راجع الحلقة ثم أعد المحاولة بعد قليل. درجة النجاح ', 'Review the lecture and try again shortly. Passing mark ') + '<bdi>' + Number(d.quiz && d.quiz.passing_percent) + '%</bdi>.</p><button type="button" class="btn" data-again>' + t('حاول مرة أخرى', 'Try again') + '</button><p class="err" data-err></p>');
            if (y) y.querySelector('[data-again]').onclick = function () { start(lecture, my, this); };
          }
        }).catch(function (e) { send.disabled = false; err.textContent = (e && e.message) || t('تعذر الإرسال، حاول مرة ثانية.', 'Could not send, try again.'); });
      };
    }).catch(function (e) {
      btn.disabled = false;
      var b = document.getElementById(BOX), err = b && b.querySelector('[data-err]');
      var msg = e && e.code === 'quiz_has_no_questions' ? t('الاختبار قيد الإعداد ولم تُضف أسئلته بعد. تواصل مع الدعم.', 'This quiz has no questions yet. Please contact support.') : ((e && e.message) || t('تعذر بدء الاختبار', 'Could not start the quiz'));
      if (err) err.textContent = msg;
    });
  }

  window.orbitQuizLoad = function (lecture) {
    token++;
    if (poll) { clearInterval(poll); poll = null; }
    if (!lecture || lecture.locked || lecture.accessType !== 'full' || !lecture.id) { clear(); return; }
    css();
    var my = token;
    setTimeout(function () { if (my === token) status(lecture, my); }, 300);
  };
})();
