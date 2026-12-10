/* Orbit: experts market gate. While closed, visitors can only apply as experts. Admin opens it from the dashboard. */
(function () {
  'use strict';
  var NOTE = 'سوق الخبراء يفتح للطلبات قريبًا. نستقبل حاليًا طلبات انضمام الخبراء العلميين.';
  function hide(el) { if (el && el.style.display !== 'none') el.style.setProperty('display', 'none', 'important'); }
  function banner(where, before) {
    if (!where || document.getElementById('oreGateBanner')) return;
    var b = document.createElement('div');
    b.id = 'oreGateBanner';
    b.setAttribute('role', 'status');
    b.style.cssText = 'max-width:1100px;margin:16px auto;padding:16px 18px;border-radius:16px;background:linear-gradient(90deg,#efe9ff,#e8f6ff);color:#2a1f55;line-height:1.9;text-align:center;font-weight:700';
    b.innerHTML = '🚀 ' + NOTE + ' <a href="/research-expert-apply.html" style="color:#5b3df5;text-decoration:underline">انضم كخبير الآن</a>';
    if (before) where.parentNode.insertBefore(b, where); else where.insertBefore(b, where.firstChild);
  }
  function apply() {
    var p = location.pathname;
    // Home page entry
    var entry = document.getElementById('orbit-research-experts-entry');
    if (entry) {
      var a = entry.querySelector('a[href="/research-experts.html"]');
      if (a && !a.dataset.oreGate) {
        a.dataset.oreGate = '1'; a.textContent = 'سوق الخبراء — قريبًا'; a.removeAttribute('href');
        a.style.pointerEvents = 'none'; a.style.opacity = '.75';
        var n = document.createElement('p'); n.style.cssText = 'margin-top:10px;font-size:14px;opacity:.9'; n.textContent = NOTE;
        var row = a.closest('.ore-actions'); if (row) row.insertAdjacentElement('afterend', n);
      }
    }
    if (/research-experts\.html$/.test(p) || p === '/research-experts') {
      ['startProjectTop', 'startProjectHero', 'expertSearchForm', 'searchResult', 'emptyStartRequest', 'noMatchRequest'].forEach(function (id) { hide(document.getElementById(id)); });
      var cards = document.getElementById('cards');
      if (cards) { var sec = cards.closest('section') || cards; hide(sec); }
      var cats = document.getElementById('categories'); if (cats) cats.style.pointerEvents = 'none';
      [].slice.call(document.querySelectorAll('button')).forEach(function (b) { if (/إرسال طلب|ابدأ مشروعك/.test(b.textContent)) hide(b); });
      var main = document.querySelector('main') || document.body; banner(main.firstElementChild || main, !!main.firstElementChild);
    }
    if (/research-experts-dashboard\.html$/.test(p)) {
      ['create', 'requests'].forEach(function (t) {
        hide(document.querySelector('.side-menu [data-tab="' + t + '"]'));
        var s = document.getElementById(t); if (s && !s.classList.contains('hidden')) { var ov = document.querySelector('.side-menu [data-tab="overview"]'); if (ov) ov.click(); }
      });
      [].slice.call(document.querySelectorAll('#overview a, #overview button')).forEach(function (b) { if (/تصفح الخبراء|طلب/.test(b.textContent)) hide(b); });
      var dash = document.querySelector('.dashboard main') || document.querySelector('main'); if (dash) banner(dash, false);
    }
    if (/research-expert-profile\.html$/.test(p)) {
      ['order', 'startConversation', 'consult'].forEach(function (id) {
        var el = document.getElementById(id); if (!el) return;
        var box = el.tagName === 'BUTTON' || el.tagName === 'A' ? el : el;
        hide(box);
      });
      [].slice.call(document.querySelectorAll('button,a')).forEach(function (b) { if (/طلب خدمة|بدء محادثة|ابدأ مشروعك/.test(b.textContent)) hide(b); });
      var m = document.querySelector('main') || document.body; banner(m.firstElementChild || m, !!m.firstElementChild);
    }
  }
  fetch('/api/content/experts-market-status', { credentials: 'include' })
    .then(function (r) { return r.json(); })
    .then(function (d) { if (d && d.open) return; apply(); setInterval(apply, 1200); })
    .catch(function () { apply(); setInterval(apply, 1200); });
})();
