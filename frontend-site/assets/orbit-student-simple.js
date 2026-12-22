/* fix103: a very simple student panel. What a student comes for is first; nothing is repeated;
 * empty sections are not shown.
 * Order: greeting with ONE big button (continue my course / choose a course) -> my courses ->
 * my plan -> 6 big shortcuts (+ "more") -> wallet -> available courses -> certificates, competitions,
 * jobs (only when they have something). The four number tiles are removed: the plan card and the
 * wallet already say the same. The plan's "cancel" button moves to a quiet link under the plan card. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function css() {
    var st = document.createElement('style'); st.id = 'orbitSimpleCss';
    st.textContent =
      '#statsGrid{display:none!important}' +
      '.welcome{padding:24px 26px!important;border-radius:24px!important}.welcome h1{font-size:clamp(24px,3.4vw,34px)!important;margin-bottom:6px!important}' +
      '.welcome .continue-btn{display:none!important}.welcome #opCancelPlan{display:none!important}' +
      '#osGo{position:relative;z-index:2;display:flex;align-items:center;justify-content:center;gap:10px;margin-top:16px;width:100%;max-width:460px;padding:16px 20px;border-radius:16px;background:linear-gradient(135deg,#15c5d8,#4d7cff);color:#fff;font-weight:900;font-size:17px;text-decoration:none;box-shadow:0 12px 26px rgba(21,197,216,.35)}' +
      '#osGo small{display:block;font-weight:700;font-size:12.5px;opacity:.9}' +
      '#orbitHub.os-few a:nth-child(n+7),#orbitHub.os-few button:nth-child(n+7){display:none}' +
      '#osMore{display:block;margin:-14px auto 24px;border:0;background:none;color:#2f5fe0;font-weight:800;font-size:15px;cursor:pointer;font-family:inherit}' +
      '.orbit-hub a,.orbit-hub button{padding:18px!important}.orbit-hub b{font-size:16px!important}' +
      '.os-hide{display:none!important}' +
      '.orbit-hub{grid-template-columns:repeat(3,minmax(0,1fr))!important}' +
      '#wallet{display:flex;align-items:center;gap:6px 14px;flex-wrap:wrap;padding:18px 22px!important}#wallet h3{margin:0!important;flex:1 1 auto}#wallet .op-bal-label{margin:0!important}#wallet .wallet-balance{font-size:30px!important}' +
      '#osCancelWrap{text-align:center;margin:10px 0 0}#osCancelWrap button{border:0;background:none;color:#8a94a6;font-size:13px;text-decoration:underline;cursor:pointer;font-family:inherit}' +
      /* the plan's benefits as a short list of rows, not big cards */
      '#orbitPlan .op-perks{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))!important;gap:8px!important}' +
      '#orbitPlan .op-perk{flex-direction:row!important;align-items:center!important;gap:12px!important;padding:12px 14px!important;border-radius:16px!important}' +
      '#orbitPlan .op-perk i{width:40px!important;height:40px!important;font-size:20px!important;flex:none}' +
      '#orbitPlan .op-perk small{display:none!important}#orbitPlan .op-perk b{flex:1;font-size:15px!important}#orbitPlan .op-perk em{margin:0!important;white-space:nowrap}' +
      '#orbitPlan .op-perk[data-op="support"]{display:none!important}' +
      '@media(max-width:560px){.orbit-hub{grid-template-columns:repeat(2,minmax(0,1fr))!important}.welcome{padding:20px!important}#osGo{max-width:none;font-size:16px}#orbitPlan .op-stats{display:none!important}#orbitPlan .op-card{padding:18px!important}}';
    document.head.appendChild(st);
  }

  function place(list) { // put each node after the previous one, in this order
    var content = document.querySelector('.content'); if (!content) return;
    var anchor = document.querySelector('.welcome'); if (!anchor) return;
    list.forEach(function (n) { if (n && n.parentNode) { anchor.parentNode.insertBefore(n, anchor.nextSibling); anchor = n; } });
  }

  function arrange() {
    var coursesHead = $('courses'), courseGrid = $('courseGrid');
    var hub = $('orbitHub'), hubHead = hub && hub.previousElementSibling;
    var catHead = $('orbitCatalogHead'), cat = $('orbitCatalog');
    var dash = document.querySelector('.dashboard-grid');
    var order = [coursesHead, courseGrid, $('orbitPlan'), hubHead, hub, $('osMore'), dash, catHead, cat];
    ['certificates', 'competitions', 'careerHub'].forEach(function (id) { var h = $(id); if (h) { order.push(h); order.push(h.nextElementSibling); } });
    place(order.filter(Boolean));
  }

  function shortHub() {
    var hub = $('orbitHub'); if (!hub || $('osMore')) return;
    // the 6 a student needs most; the rest behind "more"
    var first = ['#orbitCatalogHead', '/p2p.html', '/p2p-orders.html', '#certificates', 'ac:orbitSupportCenter', 'ac:orbitAccountSettings'];
    var items = [].slice.call(hub.children);
    var key = function (el) { return el.getAttribute('href') || ('ac:' + el.getAttribute('data-ac')); };
    items.sort(function (a, b) { var x = first.indexOf(key(a)), y = first.indexOf(key(b)); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y); }).forEach(function (el) { hub.appendChild(el); });
    var rest = items.filter(function (el) { return first.indexOf(key(el)) < 0 && getComputedStyle(el).display !== 'none'; }).length;
    if (!rest) return;
    hub.classList.add('os-few');
    var more = document.createElement('button'); more.id = 'osMore'; more.type = 'button'; more.setAttribute('data-no-translate', '');
    more.textContent = 'المزيد (' + rest + ') ▾';
    more.onclick = function () { var few = hub.classList.toggle('os-few'); more.textContent = few ? 'المزيد (' + rest + ') ▾' : 'إخفاء ▴'; };
    hub.parentNode.insertBefore(more, hub.nextSibling);
    var h = hub.previousElementSibling; if (h && h.querySelector('h2')) { h.querySelector('h2').setAttribute('data-no-translate', ''); h.querySelector('h2').textContent = 'اختصارات'; }
  }

  // one big button: continue the first active course, or choose a course
  function goButton() {
    var w = document.querySelector('.welcome > div'); if (!w || $('osGo')) return;
    fetch('/api/subscriptions/mine', { credentials: 'include' }).then(function (r) { return r.ok ? r.json() : { subscriptions: [] }; }).catch(function () { return { subscriptions: [] }; }).then(function (d) {
      if ($('osGo')) return;
      var act = (d.subscriptions || []).filter(function (s) { return s.status === 'active' && s.slug; });
      var a = document.createElement('a'); a.id = 'osGo'; a.setAttribute('data-no-translate', '');
      if (act.length) {
        var c = act[0];
        a.href = '/course.html?slug=' + encodeURIComponent(c.slug);
        a.innerHTML = '<span>▶</span><span>أكمل التعلّم<small>' + esc(c.title_ar || c.course_title_ar || c.title || '') + '</small></span>';
      } else {
        a.href = '#orbitCatalogHead';
        a.innerHTML = '<span>📚</span><span>اختر أول كورس لك</span>';
        a.addEventListener('click', function (e) { var el = $('orbitCatalogHead'); if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
      }
      w.appendChild(a);
    });
  }

  // hide what has nothing in it (it comes back by itself when it has something)
  function hideEmpty() {
    var emptyText = /لا توجد|ماكو|لا يوجد|يتطلب/;
    [['competitions', 'competitionsList'], ['certificates', 'certificatesList'], ['careerHub', 'careerHubList']].forEach(function (p) {
      var h = $(p[0]), box = $(p[1]); if (!h || !box) return;
      var empty = !box.querySelector('button, a') && (emptyText.test(box.textContent) || !box.textContent.trim());
      h.classList.toggle('os-hide', empty); box.classList.toggle('os-hide', empty);
    });
    // "my recent requests": only while something waits or was refused
    var req = $('requests'), list = $('requestsList');
    if (req && list) {
      var waiting = /قيد المراجعة|مرفوض|بانتظار/.test(list.textContent);
      req.classList.toggle('os-hide', !waiting);
      var dash = document.querySelector('.dashboard-grid'); if (dash) dash.style.gridTemplateColumns = waiting ? '' : '1fr';
    }
    // the certificates shortcut only when there is a certificate
    var hub = $('orbitHub'), cert = hub && hub.querySelector('a[href="#certificates"]');
    if (cert) cert.classList.toggle('os-hide', !!($('certificates') && $('certificates').classList.contains('os-hide')));
  }

  function moveCancel() {
    var b = $('opCancelPlan'), card = document.querySelector('#orbitPlan .op-card'); if (!b || !card || $('osCancelWrap')) return;
    var wrap = document.createElement('div'); wrap.id = 'osCancelWrap'; wrap.setAttribute('data-no-translate', '');
    card.parentNode.insertBefore(wrap, card.nextSibling); wrap.appendChild(b); b.removeAttribute('style'); b.textContent = 'إلغاء الباقة';
  }

  // "available courses" lists only what the student does not have yet (their own are in "my courses")
  function catalogOthers() {
    var cat = $('orbitCatalog'), head = $('orbitCatalogHead'); if (!cat || !head) return;
    var cards = [].slice.call(cat.querySelectorAll('.orbit-cat')); if (!cards.length) return;
    var left = 0;
    cards.forEach(function (c) { var own = !c.querySelector('a.buy'); c.classList.toggle('os-hide', own); if (!own) left++; });
    // no course yet: "my courses" would only say so; the list below is the next step
    var grid = $('courseGrid'), mineHead = $('courses');
    var none = !!grid && !grid.querySelector('.course') && !!grid.querySelector('.empty-state') && /لم تشترك|لا توجد|ماكو/.test(grid.textContent);
    if (grid && mineHead) { grid.classList.toggle('os-hide', none); mineHead.classList.toggle('os-hide', none); }
    var h = head.querySelector('h2'); if (h) { h.setAttribute('data-no-translate', ''); h.textContent = none ? 'اختر كورسك' : 'كورسات أخرى لك'; }
    head.classList.toggle('os-hide', !left); cat.classList.toggle('os-hide', !left);
    var link = document.querySelector('#courses a[href="#orbitCatalogHead"]'); if (link) link.classList.toggle('os-hide', !left);
    var sc = document.querySelector('#orbitHub a[href="#orbitCatalogHead"]'); if (sc) sc.classList.toggle('os-hide', !left);
  }

  function tick() { shortHub(); arrange(); hideEmpty(); moveCancel(); catalogOthers(); }
  function start() {
    if (!document.querySelector('.welcome')) return;
    css(); goButton(); tick();
    var n = 0, t = setInterval(function () { tick(); if (++n > 12) clearInterval(t); }, 700);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
