/* fix104: the course page for a visitor or a student who has not bought it, laid out the way
 * Medmastery shows a course (one clear column, read from top to bottom):
 *   library link -> title -> chips (specialty, video course, language) + "by" -> intro video ->
 *   summary -> numbers (lessons, time, quizzes, certificate) -> price + one big button ->
 *   about Orbit -> "what's in it for you" -> "after this course you'll be able to" -> button ->
 *   teachers -> "what's inside" (chapters: lessons with time, free badge, quizzes; sign-up band).
 * And, for a student who finished a course: courses of the same specialty (OrbitMMRelated).
 * Orbit's own colours and words; the existing logic (price, buying, preview, video) is reused:
 * the big buttons press the page's own #ctaBtn. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function en() { try { return window.OrbitI18n && OrbitI18n.getLocale() === 'en'; } catch (e) { return false; } }
  function L(a, b) { return en() ? b : a; }
  function cnt(n, one, two, many) { n = Number(n) || 0; return n === 1 ? one : n === 2 ? two : n + ' ' + many; }
  function dur(sec) {
    sec = Number(sec) || 0; if (!sec) return '';
    var h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    var hw = function (n) { return en() ? n + 'h' : n === 1 ? 'ساعة' : n === 2 ? 'ساعتان' : n <= 10 ? n + ' ساعات' : n + ' ساعة'; };
    var mw = function (n) { return en() ? n + ' min' : n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتان' : n <= 10 ? n + ' دقائق' : n + ' دقيقة'; };
    if (h) return hw(h) + (m ? L(' و', ' ') + mw(m) : '');
    return mw(m);
  }
  function clock(sec) { sec = Math.round(Number(sec) || 0); if (!sec) return ''; var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60, p = function (x) { return (x < 10 ? '0' : '') + x; }; return (h ? h + ':' + p(m) : m) + ':' + p(s); }
  function usd(c) { var v = (Number(c) || 0) / 100; return '$' + (v % 1 ? v.toFixed(2) : String(v)); }

  var CSS =
    'body.mm{background:#fff;font-family:inherit}' +
    'body.mm .wrap{display:block!important;max-width:1040px!important;padding:26px 18px 0!important}' +
    'body.mm .wrap>div,body.mm .wrap>aside{display:block}' +
    'body.mm aside.side-card{position:static!important;box-shadow:none!important;border:0!important;padding:0!important;margin:0!important;background:none!important}' +
    'body.mm #lectureList,body.mm #programOutline,body.mm #instructorRow,body.mm .ou-hero{display:none!important}' +
    '.mm-lib{font-size:13px;font-weight:800;letter-spacing:.6px;color:#5c7a99;text-decoration:none}' +
    'body.mm .course-title{font-size:clamp(26px,4vw,40px)!important;line-height:1.35!important;color:#16304f!important;margin:10px 0 16px!important}' +
    '.mm-chips{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;margin-bottom:22px}' +
    '.mm-chip{display:inline-flex;align-items:center;gap:6px;padding:7px 16px;border-radius:999px;border:1.5px solid #2c4a6b;color:#2c4a6b;font-weight:800;font-size:14px;text-decoration:none;background:#fff}' +
    '.mm-chip.sp{border-color:#15b5d0;color:#0f9bb5}.mm-by{color:#5c7a99;font-weight:700;font-size:15px}.mm-by a{color:inherit}' +
    'body.mm #playerBox{border-radius:20px!important;overflow:hidden;box-shadow:0 18px 40px rgba(16,35,63,.14)!important;margin:0 0 22px!important}' +
    'body.mm .course-desc{font-size:17px!important;line-height:1.95!important;color:#2c3e55!important;margin:0 0 16px!important}' +
    '.mm-stats{display:flex;flex-wrap:wrap;gap:8px 22px;color:#5c7a99;font-weight:800;font-size:15px;margin:0 0 18px}' +
    '.mm-buy{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:8px}.mm-buy .price-line{margin:0!important}' +
    'body.mm #ctaBtn{display:block;width:100%;border:0;border-radius:999px!important;padding:17px 22px!important;font-size:18px!important;font-weight:900;background:linear-gradient(135deg,#15c5d8,#4d7cff)!important;color:#fff!important;box-shadow:0 12px 26px rgba(77,124,255,.28);cursor:pointer}' +
    '.mm-btn{display:inline-block;border:0;border-radius:999px;padding:15px 34px;font-size:17px;font-weight:900;background:linear-gradient(135deg,#15c5d8,#4d7cff);color:#fff;cursor:pointer;font-family:inherit;box-shadow:0 12px 26px rgba(77,124,255,.25)}' +
    '.mm-sec{margin:56px 0 0}.mm-sec>h2{text-align:center;font-size:clamp(23px,3vw,32px);color:#16304f;margin:0 0 26px}' +
    '.mm-label{font-size:13px;font-weight:900;letter-spacing:.6px;color:#5c7a99;margin:0 0 16px}' +
    '.mm-about{position:relative;border-radius:26px;padding:28px 30px;background:#fff;margin-top:44px}' +
    '.mm-about:before{content:"";position:absolute;inset:0;border-radius:26px;padding:6px;background:linear-gradient(180deg,#7fd8ea,#f3a0a6);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}' +
    '.mm-about h3{margin:0 0 10px;font-size:22px;color:#16304f}.mm-about p{margin:0;line-height:1.9;color:#2c3e55}' +
    '.mm-why{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:26px;text-align:center}' +
    '.mm-why i{font-style:normal;display:grid;place-items:center;width:132px;height:132px;margin:0 auto 14px;border-radius:50%;background:#eaf4f8;font-size:60px;box-shadow:inset 0 0 0 10px #f5fafc}' +
    '.mm-why b{display:block;font-size:19px;color:#16304f;margin-bottom:8px}.mm-why span{color:#4a5d73;line-height:1.8}' +
    '.mm-out{display:grid;gap:14px}.mm-out div{display:flex;align-items:center;gap:16px;padding:20px 24px;border-radius:24px;background:#e8f5fb;color:#22384f;font-size:17px;line-height:1.7}' +
    '.mm-out div:before{content:"✓";flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:#7fd3ea;color:#16304f;font-weight:900;font-size:20px}' +
    '.mm-center{text-align:center;margin-top:28px}' +
    '.mm-teach{display:grid;gap:26px}.mm-t{display:grid;gap:12px}.mm-t .h{display:flex;align-items:center;gap:16px}' +
    '.mm-t img,.mm-t .av{width:96px;height:96px;border-radius:50%;object-fit:cover;border:3px solid #fff;box-shadow:0 0 0 1px #cfd8e3;flex:none}' +
    '.mm-t .av{display:grid;place-items:center;background:linear-gradient(135deg,#15c5d8,#4d7cff);color:#fff;font-size:36px;font-weight:900}' +
    '.mm-t b{font-size:20px;color:#16304f}.mm-t p{margin:0;color:#2c3e55;line-height:1.9}' +
    '.mm-t a{justify-self:start;border:2px solid #16304f;border-radius:999px;padding:9px 22px;color:#16304f;font-weight:800;text-decoration:none}' +
    '.mm-inside{margin:56px -18px 0;padding:40px 18px 50px;background:#b3e2f2}' +
    '.mm-inside>h2{text-align:center;font-size:clamp(23px,3vw,32px);color:#16304f;margin:0 0 24px}' +
    '.mm-in{max-width:1040px;margin:auto;display:grid;gap:22px}' +
    '.mm-band{text-align:center;padding:10px 0 6px;color:#16304f;font-size:19px;line-height:1.7}.mm-band .mm-btn{margin-top:12px}' +
    '.mm-ch{position:relative;background:#fff;border-radius:22px;overflow:visible;box-shadow:0 8px 24px rgba(16,35,63,.08)}' +
    '.mm-ch .in{padding:22px 24px 6px}.mm-ch small.k{display:block;font-size:12.5px;font-weight:900;letter-spacing:.6px;color:#5c7a99;padding-bottom:10px;border-bottom:1px solid #e3ebf2;margin-bottom:14px}' +
    '.mm-ch h3{margin:0 0 6px;font-size:21px;color:#16304f}.mm-ch p{margin:0 0 14px;color:#4a5d73;line-height:1.8}' +
    '.mm-ch .sum{display:flex;justify-content:space-between;align-items:center;font-weight:900;color:#16304f;padding:10px 0;border-bottom:1px solid #e3ebf2}' +
    '.mm-row{display:flex;align-items:center;gap:14px;padding:12px 0;border-bottom:1px solid #eef3f7;cursor:pointer}.mm-row:last-child{border-bottom:0}' +
    '.mm-row .ic{flex:none;display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:#5cbf7a;color:#fff;font-size:15px}' +
    '.mm-row.lock .ic{background:#e9eef3;color:#7b8ba0}.mm-row.quiz .ic{background:#fff;border:1.5px solid #9fb1c4;color:#16304f;font-size:18px}' +
    '.mm-row b{flex:1;font-size:16px;color:#16304f}.mm-row span.t{color:#4a5d73;font-weight:700;white-space:nowrap}' +
    '.mm-row span.q{background:#e8eef4;color:#2c4a6b;border-radius:999px;padding:3px 11px;font-size:12.5px;font-weight:900}' +
    '.mm-free{position:absolute;top:-16px;inset-inline-end:-10px;display:grid;place-items:center;width:78px;height:78px;border-radius:50%;background:#5cbf7a;border:4px solid #fff;color:#fff;font-weight:900;font-size:17px;transform:rotate(-14deg);box-shadow:0 6px 16px rgba(0,0,0,.12)}' +
    '.mm-soon{position:absolute;top:-14px;inset-inline-end:-6px;background:#ffc861;color:#3a2a00;border:3px solid #fff;border-radius:999px;padding:6px 14px;font-weight:900;transform:rotate(-8deg)}' +
    '.mm-tog{display:flex;justify-content:flex-end;align-items:center;gap:8px;background:#2f4b66;color:#d6ecf7;border-radius:0 0 22px 22px;padding:13px 22px;font-weight:900;font-size:13.5px;letter-spacing:.4px;cursor:pointer;border:0;width:100%;font-family:inherit}' +
    '.mm-ch.closed .rows{display:none}' +
    '.mm-rel{margin:22px 0;border-radius:24px;padding:22px;background:linear-gradient(135deg,#0b2545,#164b7a);color:#fff}' +
    '.mm-rel h3{margin:0 0 4px;font-size:21px;color:#fff}.mm-rel>p{margin:0 0 14px;opacity:.85}' +
    '.mm-rel .g{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}' +
    '.mm-rel a.c{display:flex;flex-direction:column;gap:6px;padding:16px;border-radius:18px;background:#fff;color:#16304f;text-decoration:none}' +
    '.mm-rel a.c small{color:#5c7a99;font-weight:700}.mm-rel a.c b{font-size:16px;line-height:1.6}.mm-rel a.c em{font-style:normal;margin-top:auto;font-weight:900;color:#2f5fe0}' +
    '.mm-rel .sp{display:inline-block;align-self:flex-start;border:1.5px solid #15b5d0;color:#0f9bb5;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:900}' +
    '@media(max-width:720px){.mm-why{grid-template-columns:1fr}.mm-why i{width:110px;height:110px;font-size:50px}.mm-out div{padding:16px;font-size:16px;border-radius:20px}.mm-out div:before{width:34px;height:34px}.mm-ch .in{padding:18px 16px 4px}.mm-free{width:64px;height:64px;font-size:14px;inset-inline-end:-4px}.mm-row b{font-size:15px}.mm-about{padding:22px 20px}}';

  function addCss() { if ($('mmCss')) return; var s = document.createElement('style'); s.id = 'mmCss'; s.textContent = CSS; document.head.appendChild(s); }

  // "after this course you'll be able to": the topics of the program's ready parts
  function outcomes() {
    var items = [];
    [].forEach.call(document.querySelectorAll('#programOutline .program-module'), function (m) {
      var t = (m.querySelector('summary') || {}).textContent || '';
      if (/قريب|Coming soon/i.test(t)) return;
      [].forEach.call(m.querySelectorAll('li'), function (x) { var v = x.textContent.trim(); if (v) items.push(v); });
    });
    return items.slice(0, 8);
  }
  function soon() {
    var out = [];
    [].forEach.call(document.querySelectorAll('#programOutline .program-module summary'), function (s) {
      var t = s.textContent.replace(/^\s*\d+\.\s*/, '').trim();
      if (/قريب|Coming soon/i.test(t)) out.push(t.replace(/\s*—\s*(قريبًا|Coming soon)\s*$/i, ''));
    });
    return out;
  }
  function chapters(lectures) {
    var named = lectures.some(function (l) { return l.module_title_ar || l.module_title_en; });
    if (!named) return lectures.map(function (l) { return { title: en() ? (l.title_en || l.title_ar) : l.title_ar, items: [l], single: true }; });
    var out = [], map = {};
    lectures.forEach(function (l) {
      var k = (en() ? l.module_title_en : l.module_title_ar) || l.module_title_ar || L('محتوى الكورس', 'Course content');
      if (!map[k]) { map[k] = { title: k, items: [] }; out.push(map[k]); }
      map[k].items.push(l);
    });
    return out;
  }

  function press() { var b = $('ctaBtn'); if (b && b.style.display !== 'none') b.click(); else { var p = $('playerBox'); if (p) p.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }

  window.OrbitMMSales = function (st, openLecture) {
    addCss(); document.body.classList.add('mm');
    var c = st.course, lec = st.lectures || [];
    var main = document.querySelector('.wrap > div'), aside = document.querySelector('.wrap > aside'); if (!main) return;
    var title = $('courseTitle'), desc = $('courseDesc'), pb = $('playerBox');

    // top: library link, title, chips
    var top = document.createElement('div'); top.id = 'mmTop'; top.setAttribute('data-no-translate', '');
    top.innerHTML = '<a class="mm-lib" href="/courses.html">' + L('مكتبة الكورسات', 'COURSE LIBRARY') + '</a>';
    main.insertBefore(top, main.firstChild);
    top.appendChild(title);
    var chips = document.createElement('div'); chips.className = 'mm-chips'; chips.id = 'mmChips'; top.appendChild(chips);
    main.insertBefore(pb, top.nextSibling);
    main.insertBefore(desc, pb.nextSibling);

    var quizzes = lec.filter(function (l) { return l.quiz; }).length;
    var total = lec.reduce(function (a, l) { return a + (Number(l.duration_seconds) || 0); }, 0);
    var stats = document.createElement('div'); stats.className = 'mm-stats'; stats.setAttribute('data-no-translate', '');
    stats.innerHTML = [lec.length ? '📚 ' + cnt(lec.length, L('درس واحد', '1 lesson'), L('درسان', '2 lessons'), L('دروس', 'lessons')) : '', total ? '⏱ ' + dur(total) : '', quizzes ? '⚡ ' + cnt(quizzes, L('اختبار واحد', '1 quiz'), L('اختباران', '2 quizzes'), L('اختبارات', 'quizzes')) : '', '🎓 ' + L('شهادة إتمام', 'Certificate')].filter(Boolean).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('');
    main.insertBefore(stats, desc.nextSibling);

    var buy = document.createElement('div'); buy.id = 'mmBuy';
    var row = document.createElement('div'); row.className = 'mm-buy';
    ['priceLine', 'discountChip'].forEach(function (id) { if ($(id)) row.appendChild($(id)); });
    buy.appendChild(row); if ($('ctaBtn')) buy.appendChild($('ctaBtn')); if ($('statusNote')) buy.appendChild($('statusNote'));
    main.insertBefore(buy, stats.nextSibling);
    if (aside) aside.style.display = 'none';

    var after = buy;
    function add(node) { main.insertBefore(node, after.nextSibling); after = node; return node; }

    var about = document.createElement('div'); about.className = 'mm-about'; about.setAttribute('data-no-translate', '');
    about.innerHTML = '<h3>' + L('أوربت: منصة علمية طبية عربية', 'Orbit: an Arabic medical and scientific platform') + '</h3><p>' + L('كورسات يقدّمها أساتذة ومختصون، مبنية على المصادر العلمية، وبالعربية لتفهم كل خطوة. تتعلّم بالفيديو، وتختبر نفسك بعد كل درس، وتحصل على شهادة عند الإكمال.', 'Courses by specialists, built on scientific sources, in Arabic so every step is clear. Learn by video, test yourself after each lesson, and get a certificate when you finish.') + '</p>';
    add(about);

    var why = document.createElement('div'); why.className = 'mm-sec'; why.setAttribute('data-no-translate', '');
    why.innerHTML = '<h2>' + L('ماذا ستستفيد؟', "What's in it for you?") + '</h2><div class="mm-why">' +
      '<div><i>🎯</i><b>' + L('أتقن المهارات الأهم', 'Master the key skills') + '</b><span>' + L('نركّز على ما تحتاجه فعلًا في المختبر والبحث والعمل.', 'We focus on what you really need in the lab, research and work.') + '</span></div>' +
      '<div><i>⏳</i><b>' + L('تعلّم بوقتك', 'Learn on your time') + '</b><span>' + L('دروس قصيرة ومرتّبة تُكملها من الهاتف أو الحاسوب في الوقت الذي يناسبك.', 'Short, ordered lessons you finish on your phone or computer, whenever suits you.') + '</span></div>' +
      '<div><i>💡</i><b>' + L('وفّر وقتك وفلوسك', 'Save time and money') + '</b><span>' + L('بلا سفر ولا دورات حضورية مكلفة، ويبقى المحتوى متاحًا لك.', 'No travel or costly in-person courses, and the content stays with you.') + '</span></div></div>';
    add(why);

    var outSec = add(document.createElement('div')); outSec.className = 'mm-sec'; outSec.id = 'mmOut'; outSec.setAttribute('data-no-translate', ''); outSec.style.display = 'none';

    var teach = document.createElement('div'); teach.className = 'mm-sec'; teach.id = 'mmTeach'; teach.setAttribute('data-no-translate', ''); teach.style.display = 'none';
    add(teach);

    var inside = document.createElement('div'); inside.className = 'mm-inside'; inside.id = 'mmInside'; inside.setAttribute('data-no-translate', '');
    add(inside);

    function fillChips(cc) {
      var by = cc.instructor_name ? '<span class="mm-by">' + L('بواسطة ', 'by ') + '<a href="#mmTeach">' + esc(cc.instructor_name) + '</a></span>' : '';
      chips.innerHTML = (cc.category ? '<a class="mm-chip sp" href="/courses.html?category=' + encodeURIComponent(cc.category) + '">' + esc(cc.category) + '</a>' : '') +
        '<span class="mm-chip">' + L('كورس فيديو', 'VIDEO COURSE') + '</span><span class="mm-chip">🌐 ' + L('العربية', 'Arabic') + '</span>' + by;
      if (cc.instructor_name) {
        var ph = cc.instructor_photo ? '<img src="' + esc(cc.instructor_photo) + '" alt="">' : '<div class="av">' + esc(String(cc.instructor_name).trim().charAt(0)) + '</div>';
        teach.innerHTML = '<p class="mm-label">' + L('مدرّبو هذا الكورس', 'TEACHERS OF THIS COURSE') + '</p><div class="mm-teach"><div class="mm-t"><div class="h">' + ph + '<b>' + esc(cc.instructor_name) + '</b></div>' +
          (cc.instructor_bio ? '<p>' + esc(cc.instructor_bio) + '</p>' : '') + (cc.instructor_id ? '<a href="/instructor.html?id=' + encodeURIComponent(cc.instructor_id) + '">' + L('صفحة المدرّب', 'Teacher profile') + '</a>' : '') + '</div></div>';
        teach.style.display = '';
      }
    }
    fillChips(c);
    fetch('/api/courses/' + encodeURIComponent(c.slug || new URLSearchParams(location.search).get('slug')), { credentials: 'include' }).then(function (r) { return r.json(); }).then(function (x) {
      var cc = x.course || {}; ['instructor_photo', 'instructor_bio', 'instructor_name', 'instructor_id', 'category'].forEach(function (k) { if (cc[k] != null && c[k] == null) c[k] = cc[k]; });
      fillChips(c);
    }).catch(function () {});

    function fillOutcomes() {
      var it = outcomes(); if (!it.length) return false;
      outSec.innerHTML = '<h2>' + L('بعد إكمال هذا الكورس ستتمكّن من', "After completing this course, you'll be able to") + '</h2><div class="mm-out">' + it.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</div>' +
        '<div class="mm-center"><button type="button" class="mm-btn" id="mmGo2">' + L('ابدأ الآن!', 'Get started now!') + '</button></div>';
      outSec.style.display = ''; $('mmGo2').onclick = press; return true;
    }

    function fillInside() {
      var ch = chapters(lec), guest = !(st.access && st.access.authenticated);
      var html = '<h2>' + L('ماذا يحتوي الكورس؟', "What's inside") + '</h2><div class="mm-in">';
      ch.forEach(function (m, i) {
        var free = m.items.some(function (l) { return l.is_free_preview || (l.access && !st.full); });
        var t = m.items.reduce(function (a, l) { return a + (Number(l.duration_seconds) || 0); }, 0);
        if (i === 1 && guest) html += '<div class="mm-band">' + L('أنشئ حسابك <b>المجاني</b> وابدأ تطوير مهاراتك الآن!', 'Sign up for a <b>FREE</b> account and start now!') + '<br><button type="button" class="mm-btn" data-mm="go">' + L('جرّب مجانًا', 'Try for free') + '</button></div>';
        html += '<div class="mm-ch' + (i > 1 ? ' closed' : '') + '">' + (free ? '<span class="mm-free">' + L('مجاني', 'FREE') + '</span>' : '') +
          '<div class="in"><small class="k">' + L('الفصل ', 'CHAPTER ') + (i + 1) + '</small><h3>' + esc(m.title) + '</h3>' +
          '<div class="sum"><span>📖 ' + esc(cnt(m.items.length, L('درس واحد', '1 Lesson'), L('درسان', '2 Lessons'), L('دروس', 'Lessons'))) + '</span><span>' + esc(clock(t)) + '</span></div><div class="rows">';
        m.items.forEach(function (l) {
          var open = l.access || l.is_free_preview;
          html += '<div class="mm-row' + (open ? '' : ' lock') + '" data-id="' + l.id + '"><span class="ic">' + (open ? '▶' : '🔒') + '</span><b>' + esc(en() ? (l.title_en || l.title_ar) : l.title_ar) + '</b><span class="t">' + esc(clock(l.duration_seconds)) + '</span></div>';
          if (l.quiz) html += '<div class="mm-row quiz' + (open ? '' : ' lock') + '" data-id="' + l.id + '"><span class="ic">🏅</span><b>' + esc((en() ? l.quiz.title_en : l.quiz.title_ar) || L('اختبار الدرس', 'Lesson quiz')) + '</b><span class="q">' + L('اختبار', 'Quiz') + '</span></div>';
        });
        html += '</div></div><button type="button" class="mm-tog">' + (i > 1 ? L('عرض التفاصيل ▾', 'SHOW DETAILS ▾') : L('إخفاء التفاصيل ▴', 'HIDE DETAILS ▴')) + '</button></div>';
      });
      soon().forEach(function (t, k) {
        html += '<div class="mm-ch"><span class="mm-soon">' + L('قريبًا', 'Soon') + '</span><div class="in"><small class="k">' + L('الفصل ', 'CHAPTER ') + (ch.length + k + 1) + '</small><h3>' + esc(t) + '</h3><p>' + L('يُضاف هذا الجزء قريبًا ضمن الاشتراك نفسه.', 'This part is coming soon, in the same subscription.') + '</p></div></div>';
      });
      html += '</div>';
      inside.innerHTML = html;
      inside.onclick = function (e) {
        if (e.target.closest('[data-mm="go"]')) { press(); return; }
        var tg = e.target.closest('.mm-tog'); if (tg) { var card = tg.closest('.mm-ch'); var cl = card.classList.toggle('closed'); tg.textContent = cl ? L('عرض التفاصيل ▾', 'SHOW DETAILS ▾') : L('إخفاء التفاصيل ▴', 'HIDE DETAILS ▴'); return; }
        var r = e.target.closest('.mm-row'); if (!r) return;
        if (r.classList.contains('lock')) { press(); return; }
        if (openLecture) openLecture(Number(r.dataset.id));
        if (pb) pb.scrollIntoView({ behavior: 'smooth', block: 'center' });
      };
    }
    fillInside();
    var tries = 0, iv = setInterval(function () { tries++; var ok = fillOutcomes(); if (ok || tries > 20) { clearInterval(iv); fillInside(); } }, 300);
  };

  // A student who finished the course: courses of the same specialty
  window.OrbitMMRelated = function (slug, host) {
    if (!host || $('mmRel')) return;
    addCss();
    var box = document.createElement('div'); box.className = 'mm-rel'; box.id = 'mmRel'; box.setAttribute('data-no-translate', '');
    host.parentNode.insertBefore(box, host);
    fetch('/api/courses/' + encodeURIComponent(slug), { credentials: 'include' }).then(function (r) { return r.json(); }).then(function (x) {
      var rel = (x.related || []).filter(function (r) { return !r.owned; });
      var same = rel.filter(function (r) { return !r.other_specialty; });
      var cat = (x.course || {}).category;
      if (!rel.length) { box.innerHTML = '<h3>🎉 ' + L('مبروك! أكملت الكورس', 'Congratulations! You finished the course') + '</h3><p>' + L('سنُعلمك عند نزول كورس جديد في الاختصاص نفسه.', "We'll tell you when a new course in this specialty arrives.") + '</p>'; return; }
      box.innerHTML = '<h3>🎉 ' + L('مبروك! أكملت الكورس', 'Congratulations! You finished the course') + '</h3><p>' +
        (same.length && cat ? L('واصل طريقك بكورسات من الاختصاص نفسه: ', 'Keep going with courses in the same specialty: ') + esc(cat) : L('كورسات مقترحة لك:', 'Suggested for you:')) + '</p><div class="g">' +
        (same.length ? same : rel).slice(0, 4).map(function (r) {
          return '<a class="c" href="/course.html?slug=' + encodeURIComponent(r.slug) + '">' + (r.category ? '<span class="sp">' + esc(r.category) + '</span>' : '') + '<b>' + esc(en() ? (r.title_en || r.title_ar) : r.title_ar) + '</b>' +
            (r.instructor_name ? '<small>' + esc(r.instructor_name) + '</small>' : '') + '<em>' + L('عرض الكورس ←', 'View course →') + (r.price_cents ? ' <bdi>' + usd(r.price_cents) + '</bdi>' : '') + '</em></a>';
        }).join('') + '</div>';
    }).catch(function () { box.remove(); });
  };
})();
