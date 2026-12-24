/* orbit-udemy-course-v1: Udemy-style layout on top of the existing course page logic */
(function () {
  if (window.__ouCourse) return; window.__ouCourse = 1;
  var slug = new URLSearchParams(location.search).get('slug');
  if (!slug) return;
  function en() { try { return window.OrbitI18n && OrbitI18n.getLocale() === 'en'; } catch (e) { return false; } }
  function L(a, b) { return en() ? b : a; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function fmtDur(sec) {
    sec = Number(sec) || 0; if (!sec) return '';
    var h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    if (h) return h + L(' س ', 'h ') + (m ? m + L(' د', 'm') : '');
    return m + L(' دقيقة', ' min');
  }

  var CSS = '' +
    'body.ou{font-family:Tahoma,"Segoe UI",Arial,sans-serif;background:#fff}' +
    'body.ou .ou-hero{background:#1c1d1f;color:#fff;padding:34px 16px 30px}' +
    'body.ou .ou-hero-in{max-width:1180px;margin:auto;padding-inline-end:calc(360px + 32px)}' +
    'body.ou .ou-crumb{color:#cec0fc;font-size:13px;font-weight:700;margin-bottom:12px}body.ou .ou-crumb a{color:#cec0fc}' +
    'body.ou .ou-hero .course-title{font-size:32px;line-height:1.35;margin:0 0 10px;color:#fff}' +
    'body.ou .ou-hero .course-desc{color:#e6e6e6;font-size:17px;line-height:1.8;margin:0 0 14px}' +
    'body.ou .ou-meta{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:14px;color:#e6e6e6;align-items:center}' +
    'body.ou .ou-tag{background:#eceb98;color:#3d3c0a;font-weight:800;font-size:12px;padding:3px 8px;border-radius:4px}' +
    'body.ou .ou-by{margin-top:10px;font-size:14px}body.ou .ou-by a{color:#cec0fc;text-decoration:underline}' +
    'body.ou .wrap{grid-template-columns:minmax(0,1fr) 360px;gap:32px;padding-top:26px}' +
    'body.ou.ou-sales aside.side-card{margin-top:-250px;position:sticky;top:84px;padding:0;overflow:hidden;border-radius:10px;border:1px solid #d1d7dc;box-shadow:0 2px 4px rgba(0,0,0,.08),0 4px 12px rgba(0,0,0,.08);z-index:3}' +
    'body.ou.ou-sales aside .player{border-radius:0;box-shadow:none}' +
    'body.ou .ou-buy{padding:20px 22px}' +
    'body.ou .cta-btn{border-radius:6px;background:#a435f0;font-size:16px;padding:15px}body.ou .cta-btn:hover{background:#8710d8}' +
    'body.ou .ou-guar{font-size:12px;color:#6a6f73;text-align:center;margin:10px 0 0}' +
    'body.ou .ou-inc h4{margin:18px 0 8px;font-size:15px}body.ou .ou-inc ul{list-style:none;padding:0;margin:0;font-size:14px;line-height:2}body.ou .ou-inc li:before{content:"✓";color:#1e6055;font-weight:900;margin-inline-end:8px}' +
    'body.ou .ou-box{border:1px solid #d1d7dc;padding:22px 24px;margin:0 0 30px}body.ou .ou-box h2,body.ou .ou-sec h2{font-size:24px;margin:0 0 14px}' +
    'body.ou .ou-learn ul{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;font-size:14px;line-height:1.6}body.ou .ou-learn li{display:flex;gap:10px}body.ou .ou-learn li:before{content:"✓";font-weight:900}' +
    'body.ou .ou-sec{margin:0 0 32px}' +
    'body.ou .ou-curr-head{display:flex;justify-content:space-between;align-items:center;font-size:14px;color:#2d2f31;margin-bottom:8px;flex-wrap:wrap;gap:6px}body.ou .ou-curr-head button{background:none;border:0;color:#5022c3;font-weight:800;cursor:pointer;font-size:14px}' +
    'body.ou .ou-curr{border:1px solid #d1d7dc}' +
    'body.ou .ou-mod{border-bottom:1px solid #d1d7dc}body.ou .ou-mod:last-child{border-bottom:0}' +
    'body.ou .ou-mod>summary{list-style:none;cursor:pointer;background:#f7f9fa;padding:15px 18px;display:flex;justify-content:space-between;gap:10px;font-weight:800;font-size:15px}' +
    'body.ou .ou-mod>summary::-webkit-details-marker{display:none}body.ou .ou-mod>summary:before{content:"⌄";margin-inline-end:10px;transition:transform .2s;display:inline-block}body.ou .ou-mod:not([open])>summary:before{transform:rotate(90deg)}' +
    'body.ou .ou-mod>summary span:first-child{flex:1}body.ou .ou-mod>summary small{font-weight:400;color:#6a6f73;font-size:13px;white-space:nowrap}' +
    'body.ou .ou-row{display:flex;align-items:center;gap:12px;padding:11px 18px;font-size:14px;cursor:pointer;color:#2d2f31}body.ou .ou-row:hover{background:#f7f9fa}' +
    'body.ou .ou-row .ou-ic{width:22px;text-align:center;color:#6a6f73}body.ou .ou-row .ou-t{flex:1}body.ou .ou-row .ou-d{color:#6a6f73;font-size:13px;white-space:nowrap}' +
    'body.ou .ou-row .ou-prev{color:#5022c3;text-decoration:underline;font-size:13px;margin-inline-end:10px}' +
    'body.ou .ou-row.locked{cursor:pointer}body.ou .ou-row.done .ou-ic{color:#1e6055}body.ou .ou-row.cur{background:#e9e2fc}body.ou .ou-row.cur .ou-t{font-weight:800}' +
    'body.ou .ou-soon{background:#fff4d6;color:#8a5a00;font-size:12px;font-weight:800;padding:2px 8px;border-radius:999px;margin-inline-start:8px}' +
    'body.ou #lectureList{display:none!important}' +
    'body.ou .ou-ins{display:flex;gap:16px;align-items:flex-start}body.ou .ou-ins img,body.ou .ou-ins .ou-av{width:96px;height:96px;border-radius:50%;object-fit:cover;flex:none;background:linear-gradient(135deg,#15c5d8,#4d7cff);color:#fff;display:grid;place-items:center;font-size:34px;font-weight:900}' +
    'body.ou .ou-ins h3{margin:0 0 4px;color:#5022c3;font-size:19px;text-decoration:underline}body.ou .ou-ins p{margin:6px 0 0;line-height:1.8;color:#2d2f31;font-size:14px;white-space:pre-line}' +
    'body.ou .program-outline{margin:0}' +
    'body.ou .ou-more{max-height:260px;overflow:hidden;position:relative}body.ou .ou-more.open{max-height:none}body.ou .ou-more:not(.open):after{content:"";position:absolute;inset:auto 0 0 0;height:80px;background:linear-gradient(transparent,#fff)}' +
    'body.ou .ou-morebtn{background:none;border:0;color:#5022c3;font-weight:800;cursor:pointer;padding:8px 0;font-size:14px}' +
    /* learning mode */
    'body.ou.ou-learnmode .ou-hero{padding:16px}body.ou.ou-learnmode .ou-hero-in{padding:0;display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}' +
    'body.ou.ou-learnmode .ou-hero .course-title{font-size:20px;margin:0}body.ou.ou-learnmode .ou-hero .course-desc,body.ou.ou-learnmode .ou-meta,body.ou.ou-learnmode .ou-by,body.ou.ou-learnmode .ou-crumb{display:none}' +
    'body.ou .ou-prog{display:flex;align-items:center;gap:10px;font-size:14px;color:#fff}body.ou .ou-ring{--p:0;width:42px;height:42px;border-radius:50%;background:conic-gradient(#a435f0 calc(var(--p)*1%),#3e4143 0);display:grid;place-items:center}body.ou .ou-ring:before{content:"🏆";width:32px;height:32px;border-radius:50%;background:#1c1d1f;display:grid;place-items:center;font-size:15px}' +
    'body.ou.ou-learnmode .wrap{max-width:1500px;grid-template-columns:minmax(0,1fr) 380px;padding:0;gap:0}' +
    'body.ou.ou-learnmode .wrap>div:first-child{padding:0 0 30px}body.ou.ou-learnmode .player{border-radius:0;box-shadow:none}' +
    'body.ou.ou-learnmode aside.side-card{border-radius:0;box-shadow:none;border:0;border-inline-start:1px solid #d1d7dc;padding:0;top:68px;max-height:calc(100vh - 68px);overflow:auto}' +
    'body.ou.ou-learnmode aside .ou-side-h{padding:16px 18px;font-weight:800;font-size:16px;border-bottom:1px solid #d1d7dc;display:flex;justify-content:space-between}' +
    'body.ou.ou-learnmode aside .ou-curr{border:0}body.ou.ou-learnmode aside #priceLine,body.ou.ou-learnmode aside #discountChip,body.ou.ou-learnmode aside #ctaBtn,body.ou.ou-learnmode aside .ou-inc,body.ou.ou-learnmode aside .ou-guar{display:none!important}' +
    'body.ou.ou-learnmode aside #statusNote{margin:10px}' +
    'body.ou .ou-nav{display:flex;justify-content:space-between;gap:10px;padding:12px 24px;border-bottom:1px solid #d1d7dc}body.ou .ou-nav button{border:1px solid #2d2f31;background:#fff;padding:9px 16px;font-weight:800;cursor:pointer;border-radius:4px}body.ou .ou-nav button:disabled{opacity:.4;cursor:default}' +
    'body.ou .ou-tabs{display:flex;gap:22px;padding:0 24px;border-bottom:1px solid #d1d7dc;overflow:auto}body.ou .ou-tabs button{background:none;border:0;padding:14px 0;font-weight:800;color:#6a6f73;cursor:pointer;border-bottom:2px solid transparent;white-space:nowrap}body.ou .ou-tabs button.on{color:#2d2f31;border-bottom-color:#2d2f31}' +
    'body.ou .ou-pane{padding:24px;display:none}body.ou .ou-pane.on{display:block}body.ou .ou-pane .course-desc{color:#2d2f31}' +
    'body.ou.ou-learnmode #examSection{position:static;box-shadow:none}' +
    '@media(max-width:980px){body.ou .ou-hero-in{padding:0}body.ou .wrap,body.ou.ou-learnmode .wrap{grid-template-columns:1fr}body.ou.ou-sales aside.side-card{margin-top:0;position:static;order:-1}body.ou.ou-learnmode aside.side-card{position:static;max-height:none;border:0;border-top:1px solid #d1d7dc}body.ou .ou-learn ul{grid-template-columns:1fr}body.ou .ou-hero .course-title{font-size:25px}body.ou .ou-box{padding:18px}}';

  function addCss() { var s = document.createElement('style'); s.id = 'orbit-udemy-css'; s.textContent = CSS; document.head.appendChild(s); }

  var state = { lectures: [], course: {}, full: false, progress: null, cur: null, built: false };

  function buildHero() {
    var wrap = document.querySelector('.wrap'); if (!wrap || $('ouHero')) return;
    var hero = document.createElement('section'); hero.className = 'ou-hero'; hero.id = 'ouHero';
    hero.innerHTML = '<div class="ou-hero-in"><div class="ou-txt"><div class="ou-crumb"><a href="/courses.html">' + L('الكورسات', 'Courses') + '</a> › <span id="ouCat"></span></div></div><div class="ou-prog" id="ouProg" style="display:none"><div class="ou-ring" id="ouRing"></div><span id="ouProgTxt"></span></div></div>';
    wrap.parentNode.insertBefore(hero, wrap);
    var txt = hero.querySelector('.ou-txt');
    txt.appendChild($('courseTitle')); txt.appendChild($('courseDesc'));
    var meta = document.createElement('div'); meta.className = 'ou-meta'; meta.id = 'ouMeta'; txt.appendChild(meta);
    var by = document.createElement('div'); by.className = 'ou-by'; by.id = 'ouBy'; txt.appendChild(by);
  }

  function groupModules(lectures) {
    var mods = [], map = {};
    lectures.forEach(function (l, i) {
      var k = (en() ? l.module_title_en : l.module_title_ar) || l.module_title_ar || L('محتوى الكورس', 'Course content');
      if (!map[k]) { map[k] = { title: k, items: [] }; mods.push(map[k]); }
      map[k].items.push({ l: l, i: i });
    });
    return mods;
  }

  function lecDone(l) { return !!(l.progress && l.progress.completed && (!l.quiz || l.quiz.passed)); }

  function renderCurriculum(host, compact) {
    var mods = groupModules(state.lectures);
    var total = state.lectures.reduce(function (a, l) { return a + (Number(l.duration_seconds) || 0); }, 0);
    var html = '';
    if (!compact) html += '<div class="ou-curr-head"><span>' + mods.length + L(' قسم', ' sections') + ' • ' + state.lectures.length + L(' حلقة', ' lectures') + (total ? ' • ' + L('المدة الكلية ', 'total ') + fmtDur(total) : '') + '</span><button type="button" id="ouExpand">' + L('توسيع كل الأقسام', 'Expand all sections') + '</button></div>';
    html += '<div class="ou-curr">';
    mods.forEach(function (m, mi) {
      var d = m.items.reduce(function (a, x) { return a + (Number(x.l.duration_seconds) || 0); }, 0);
      var done = m.items.filter(function (x) { return lecDone(x.l); }).length;
      html += '<details class="ou-mod"' + (mi === 0 || compact ? ' open' : '') + '><summary><span>' + esc(m.title) + '</span><small>' + (state.full ? done + ' / ' : '') + m.items.length + L(' حلقة', ' lectures') + (d ? ' • ' + fmtDur(d) : '') + '</small></summary>';
      m.items.forEach(function (x) {
        var l = x.l, locked = !(l.unlocked && l.access), dn = lecDone(l);
        var ic = dn ? '✔' : (locked ? '🔒' : '▶');
        var prev = !state.full && l.is_free_preview ? '<span class="ou-prev">' + L('معاينة', 'Preview') + '</span>' : '';
        html += '<div class="ou-row' + (locked ? ' locked' : '') + (dn ? ' done' : '') + (state.cur === l.id ? ' cur' : '') + '" data-id="' + l.id + '"><span class="ou-ic">' + ic + '</span><span class="ou-t">' + esc(en() ? (l.title_en || l.title_ar) : l.title_ar) + '</span>' + prev + '<span class="ou-d">' + fmtDur(l.duration_seconds) + '</span></div>';
      });
      html += '</details>';
    });
    soonModules().forEach(function (t) {
      html += '<details class="ou-mod"><summary><span>' + esc(t) + ' <span class="ou-soon">' + L('قريبًا', 'Coming soon') + '</span></span><small></small></summary></details>';
    });
    html += '</div>';
    host.innerHTML = html;
    var ex = host.querySelector('#ouExpand');
    if (ex) ex.onclick = function () { var all = host.querySelectorAll('.ou-mod'), open = [].some.call(all, function (d) { return !d.open; }); [].forEach.call(all, function (d) { d.open = open; }); ex.textContent = open ? L('طي كل الأقسام', 'Collapse all sections') : L('توسيع كل الأقسام', 'Expand all sections'); };
    [].forEach.call(host.querySelectorAll('.ou-row'), function (r) { r.onclick = function () { openLecture(Number(r.dataset.id)); }; });
  }

  function soonModules() {
    var out = [];
    [].forEach.call(document.querySelectorAll('#programOutline .program-module summary'), function (s) {
      var t = s.textContent.replace(/^\s*\d+\.\s*/, '').trim();
      if (/قريب|Coming soon/i.test(t)) out.push(t.replace(/\s*—\s*(قريبًا|Coming soon)\s*$/i, ''));
    });
    return out;
  }

  function ouToast(msg) {
    var t = document.getElementById('ouToast');
    if (!t) { t = document.createElement('div'); t.id = 'ouToast'; t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;background:#1c1d1f;color:#fff;padding:12px 18px;border-radius:12px;font:700 14px Tahoma,Arial,sans-serif;max-width:90vw;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.25);transition:opacity .3s'; document.body.appendChild(t); }
    t.textContent = msg; t.style.opacity = '1'; clearTimeout(t._h); t._h = setTimeout(function () { t.style.opacity = '0'; }, 2600);
  }
  function origItems() { return [].slice.call(document.querySelectorAll('#lectureList .lecture')); }
  function openLecture(id) {
    var l = state.lectures.filter(function (x) { return x.id === id; })[0]; if (!l) return;
    var title = l.title_ar, items = origItems(), target = null;
    items.forEach(function (el) { var b = el.querySelector('b'); if (b && (b.textContent.trim() === String(l.title_ar).trim() || b.textContent.trim() === String(l.title_en || '').trim())) target = target || el; });
    if (!target) { var idx = state.lectures.indexOf(l); target = items[idx]; }
    if (!target) return;
    if (state.full && !(l.unlocked && l.access)) { ouToast(L('كمّل الحلقة السابقة أولًا حتى تنفتح هذي الحلقة', 'Finish the previous lecture first')); return; }
    target.click();
    if (!target.classList.contains('locked')) {
      state.cur = id; markCur();
      var pb = $('playerBox'); if (pb && (window.innerWidth < 980 || !document.body.classList.contains('ou-learnmode'))) pb.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
  function markCur() {
    [].forEach.call(document.querySelectorAll('.ou-row'), function (r) { r.classList.toggle('cur', Number(r.dataset.id) === state.cur); });
    var nav = $('ouNav'); if (!nav) return;
    var acc = state.lectures.filter(function (l) { return l.unlocked && l.access; });
    var i = acc.map(function (l) { return l.id; }).indexOf(state.cur);
    nav.querySelector('[data-d="-1"]').disabled = i <= 0;
    nav.querySelector('[data-d="1"]').disabled = i < 0 || i >= acc.length - 1;
  }

  function learnLayout() {
    document.body.classList.add('ou-learnmode');
    var main = document.querySelector('.wrap > div'), aside = document.querySelector('.wrap > aside');
    var pb = $('playerBox');
    var nav = document.createElement('div'); nav.className = 'ou-nav'; nav.id = 'ouNav';
    nav.innerHTML = '<button type="button" data-d="-1">→ ' + L('الحلقة السابقة', 'Previous') + '</button><button type="button" data-d="1">' + L('الحلقة التالية', 'Next') + ' ←</button>';
    pb.parentNode.insertBefore(nav, pb.nextSibling);
    [].forEach.call(nav.querySelectorAll('button'), function (b) { b.onclick = function () { var acc = state.lectures.filter(function (l) { return l.unlocked && l.access; }); var i = acc.map(function (l) { return l.id; }).indexOf(state.cur); var n = acc[i + Number(b.dataset.d)]; if (n) openLecture(n.id); }; });
    var tabs = document.createElement('div'); tabs.className = 'ou-tabs';
    tabs.innerHTML = '<button type="button" class="on" data-p="ouPaneOv">' + L('نظرة عامة', 'Overview') + '</button><button type="button" data-p="ouPaneEx">' + L('الاختبار النهائي والشهادة', 'Final exam & certificate') + '</button><button type="button" data-p="ouPanePr">' + L('تفاصيل البرنامج', 'Program details') + '</button>';
    nav.parentNode.insertBefore(tabs, nav.nextSibling);
    var ov = document.createElement('div'); ov.className = 'ou-pane on'; ov.id = 'ouPaneOv';
    var ex = document.createElement('div'); ex.className = 'ou-pane'; ex.id = 'ouPaneEx';
    var pr = document.createElement('div'); pr.className = 'ou-pane'; pr.id = 'ouPanePr';
    tabs.parentNode.insertBefore(ov, tabs.nextSibling); ov.parentNode.insertBefore(ex, ov.nextSibling); ex.parentNode.insertBefore(pr, ex.nextSibling);
    var d = document.createElement('p'); d.className = 'course-desc'; d.textContent = state.course.description_ar || ''; ov.appendChild(d);
    ov.appendChild(instructorSection());
    ex.appendChild($('examSection'));
    (function () { var tries = 0; var iv = setInterval(function () { tries++; var es = $('examSection'); var has = es && es.offsetParent !== null && (es.textContent || '').replace(/\s+/g, '').length >= 15; var n = $('ouExamSoon'); if (has) { if (n) n.remove(); } else if (!n && tries >= 6) { n = document.createElement('div'); n.id = 'ouExamSoon'; n.style.cssText = 'padding:22px;border:1px dashed #b9a9e8;border-radius:14px;background:#f7f4ff;line-height:1.9;text-align:center;font-weight:700;color:#3d2a7a'; n.textContent = L('الاختبار النهائي يتوفر قريبًا — بعد ما تكمّل الحلقات راح يظهر هنا، ومعه الشهادة.', 'The final exam is coming soon — it will appear here with the certificate.'); ex.insertBefore(n, ex.firstChild); } if (tries > 60) clearInterval(iv); }, 500); })();
    pr.appendChild($('programOutline'));
    [].forEach.call(tabs.querySelectorAll('button'), function (b) { b.onclick = function () { [].forEach.call(tabs.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); }); [ov, ex, pr].forEach(function (p) { p.classList.toggle('on', p.id === b.dataset.p); }); }; });
    var h = document.createElement('div'); h.className = 'ou-side-h'; h.innerHTML = '<span>' + L('محتوى الكورس', 'Course content') + '</span>';
    var cur = document.createElement('div'); cur.id = 'ouCurrSide';
    aside.insertBefore(cur, aside.firstChild); aside.insertBefore(h, cur);
    renderCurriculum(cur, true);
    updateProgress();
  }

  function instructorSection() {
    var c = state.course, sec = document.createElement('div'); sec.className = 'ou-sec'; sec.id = 'ouInstructor';
    if (!c.instructor_name) return sec;
    var ph = c.instructor_photo ? '<img src="' + esc(c.instructor_photo) + '" alt="">' : '<div class="ou-av">' + esc(String(c.instructor_name).trim().charAt(0)) + '</div>';
    sec.innerHTML = '<h2>' + L('المدرب', 'Instructor') + '</h2><div class="ou-ins">' + ph + '<div><h3>' + esc(c.instructor_name) + '</h3><p>' + esc(c.instructor_bio || '') + '</p></div></div>';
    return sec;
  }

  function salesLayout() {
    document.body.classList.add('ou-sales');
    var main = document.querySelector('.wrap > div'), aside = document.querySelector('.wrap > aside');
    var pb = $('playerBox');
    aside.insertBefore(pb, aside.firstChild);
    var buy = document.createElement('div'); buy.className = 'ou-buy';
    ['priceLine', 'discountChip', 'ctaBtn', 'statusNote'].forEach(function (id) { if ($(id)) buy.appendChild($(id)); });
    var g = document.createElement('p'); g.className = 'ou-guar'; g.textContent = L('الدفع آمن، والتفعيل بعد مراجعة الطلب', 'Secure payment, activated after review'); buy.appendChild(g);
    var inc = document.createElement('div'); inc.className = 'ou-inc'; inc.id = 'ouInc'; buy.appendChild(inc);
    aside.appendChild(buy);
    if ($('instructorRow')) $('instructorRow').style.display = 'none';

    var learn = document.createElement('div'); learn.className = 'ou-box ou-learn'; learn.id = 'ouLearn'; learn.style.display = 'none';
    var curSec = document.createElement('div'); curSec.className = 'ou-sec'; curSec.innerHTML = '<h2>' + L('محتوى الكورس', 'Course content') + '</h2><div id="ouCurrMain"></div>';
    var prSec = document.createElement('div'); prSec.className = 'ou-sec'; prSec.innerHTML = '<h2>' + L('تفاصيل البرنامج', 'Program details') + '</h2>';
    var more = document.createElement('div'); more.className = 'ou-more'; more.appendChild($('programOutline')); prSec.appendChild(more);
    var mb = document.createElement('button'); mb.type = 'button'; mb.className = 'ou-morebtn'; mb.textContent = L('عرض المزيد ⌄', 'Show more ⌄'); mb.onclick = function () { more.classList.toggle('open'); mb.textContent = more.classList.contains('open') ? L('عرض أقل ⌃', 'Show less ⌃') : L('عرض المزيد ⌄', 'Show more ⌄'); }; prSec.appendChild(mb);
    main.insertBefore(learn, main.firstChild);
    main.insertBefore(curSec, learn.nextSibling);
    main.insertBefore(prSec, curSec.nextSibling);
    main.insertBefore(instructorSection(), prSec.nextSibling);
    renderCurriculum($('ouCurrMain'), false);
  }

  function fillMeta() {
    var c = state.course, n = state.lectures.length;
    var tt = (en() ? (c.title_en || c.title_ar) : c.title_ar); if (tt) { var te = document.querySelector('title'); if (te) { te.setAttribute('data-ar', c.title_ar + ' | Orbit'); te.setAttribute('data-en', (c.title_en || c.title_ar) + ' | Orbit'); } document.title = tt + ' | Orbit'; }
    var total = state.lectures.reduce(function (a, l) { return a + (Number(l.duration_seconds) || 0); }, 0);
    if ($('ouCat')) $('ouCat').textContent = c.category || L('كورس', 'Course');
    var upd = c.updated_at ? new Date(String(c.updated_at).replace(' ', 'T') + 'Z') : null;
    var meta = [];
    if (n) meta.push('▶ ' + n + L(' حلقة', ' lectures'));
    if (total) meta.push('⏱ ' + fmtDur(total));
    if (upd && !isNaN(upd)) meta.push('🗓 ' + L('آخر تحديث ', 'Last updated ') + upd.toLocaleDateString(en() ? 'en-GB' : 'ar-IQ', { month: 'long', year: 'numeric' }));
    meta.push('🌐 ' + L('العربية', 'Arabic'));
    if ($('ouMeta')) $('ouMeta').innerHTML = '<span class="ou-tag">' + L('شهادة إتمام', 'Certificate') + '</span>' + meta.map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('');
    if ($('ouBy') && c.instructor_name) $('ouBy').innerHTML = L('إعداد: ', 'Created by ') + '<a href="#ouInstructor">' + esc(c.instructor_name) + '</a>';
    var inc = $('ouInc');
    if (inc) {
      var li = [];
      if (n) li.push(n + L(' حلقة فيديو', ' video lectures') + (total ? ' (' + fmtDur(total) + ')' : ''));
      li.push(L('اختبارات قصيرة بعد الحلقات', 'Short quizzes after lectures'));
      li.push(L('اختبار نهائي', 'Final exam'));
      li.push(L('شهادة إتمام قابلة للتحقق', 'Verifiable certificate of completion'));
      li.push(L('المشاهدة من الموبايل والكمبيوتر', 'Watch on mobile and desktop'));
      inc.innerHTML = '<h4>' + L('هذا الكورس يتضمن:', 'This course includes:') + '</h4><ul>' + li.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    }
  }

  function fillLearnBox() {
    var box = $('ouLearn'); if (!box) return;
    var items = [].slice.call(document.querySelectorAll('#programOutline .program-module li')).map(function (x) { return x.textContent.trim(); }).filter(Boolean);
    var soon = soonModules();
    if (soon.length) {
      items = [];
      [].forEach.call(document.querySelectorAll('#programOutline .program-module'), function (m) {
        var t = (m.querySelector('summary') || {}).textContent || '';
        if (/قريب|Coming soon/i.test(t)) return;
        [].forEach.call(m.querySelectorAll('li'), function (x) { items.push(x.textContent.trim()); });
      });
    }
    if (!items.length) return;
    box.innerHTML = '<h2>' + L('ماذا ستتعلم', "What you'll learn") + '</h2><ul>' + items.slice(0, 10).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    box.style.display = '';
  }

  function updateProgress() {
    if (!state.full || !state.progress) return;
    var p = state.progress; $('ouProg').style.display = '';
    $('ouRing').style.setProperty('--p', p.percent || 0);
    $('ouProgTxt').textContent = L('تقدمك: ', 'Progress: ') + (p.completed || 0) + ' / ' + (p.total || 0);
    if (Number(p.percent) >= 100 && window.OrbitMMRelated) window.OrbitMMRelated(slug, document.querySelector('.ou-tabs')); // fix104
  }

  function load() {
    return fetch('/api/lms/courses/' + encodeURIComponent(slug) + '/classroom', { credentials: 'include', cache: 'no-store' }).then(function (r) { return r.json(); });
  }

  function build(d) {
    if (state.built || !d || !d.course) return;
    state.built = true;
    state.course = d.course; state.lectures = d.lectures || []; state.full = !!(d.access && d.access.full); state.progress = d.progress;
    fetch('/api/courses/' + encodeURIComponent(slug)).then(function (r) { return r.json(); }).then(function (x) {
      var c = x.course || {}; ['instructor_photo', 'instructor_bio', 'instructor_name'].forEach(function (k) { if (c[k] && !state.course[k]) state.course[k] = c[k]; });
      var ins = $('ouInstructor'); if (ins) { var n = instructorSection(); ins.parentNode.replaceChild(n, ins); }
      fillMeta();
    }).catch(function () {});
    if (!state.full && window.OrbitMMSales) { window.OrbitMMSales(state, openLecture); return; } // fix104: the Medmastery-style page
    document.body.classList.add('ou');
    buildHero();
    if (state.full) learnLayout(); else salesLayout();
    fillMeta();
    var tries = 0, iv = setInterval(function () {
      tries++;
      if (document.querySelector('#programOutline .program-module') || tries > 20) {
        clearInterval(iv);
        if (!state.full) { fillLearnBox(); renderCurriculum($('ouCurrMain'), false); } else renderCurriculum($('ouCurrSide'), true);
      }
      var a = origItems().length; if (a && state.cur == null) { var cur = state.lectures.filter(function (l) { return l.unlocked && l.access && !lecDone(l); })[0] || state.lectures.filter(function (l) { return l.unlocked && l.access; })[0]; if (cur && state.full) { state.cur = cur.id; markCur(); } }
    }, 300);
    if (state.full) setInterval(function () {
      if (document.hidden) return;
      load().then(function (n) { if (!n || !n.lectures) return; state.lectures = n.lectures; state.progress = n.progress; renderCurriculum($('ouCurrSide'), true); updateProgress(); markCur(); }).catch(function () {});
    }, 45000);
  }

  function start() {
    if (!$('playerBox') || !document.querySelector('.wrap > aside')) return;
    addCss();
    load().then(build).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
