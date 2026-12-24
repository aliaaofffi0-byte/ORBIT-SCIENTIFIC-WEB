/* fix113: the home page "join as an agent" section is for people who are not agents.
 * An agent (or someone whose request waits) sees their own agency instead: its state,
 * its numbers and one button into it. A signed-in student does not see "create your account". */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function usd(c) { var v = (Number(c) || 0) / 100; return '$' + (v % 1 ? v.toFixed(2) : String(v)); }

  function agency(m) {
    var sec = document.getElementById('orbit-agent-entry'); if (!sec || !m || !m.agent) return;
    var a = m.agent, box = sec.querySelector('.oag-box'); if (!box) return;
    var head, text, btn, feats;
    if (a.status === 'active') {
      head = 'وكالتك في أوربت' + (a.display_name ? '، ' + esc(a.display_name) : '');
      text = 'وكالتك فعّالة. ادخل لوكالتك حتى تتابع الطلبات، وإعلانات البيع والسحب، ورصيدك، وكل حركة بيها.';
      btn = 'ادخل لوكالتك';
      feats = ['💰 الرصيد المتاح: <b dir="ltr">' + usd(a.available_cents) + '</b>', '🔒 المحجوز بطلبات: <b dir="ltr">' + usd(a.locked_cents) + '</b>',
        '📋 طلبات مفتوحة: <b>' + (Number(m.open_orders) || 0) + '</b>', '⏳ عملاء ينتظرون شحن رصيدك: <b>' + (Number(a.waiting_customers) || 0) + '</b>'];
    } else if (a.status === 'pending') {
      head = 'طلب وكالتك قيد المراجعة';
      text = 'استلمنا طلبك، والإدارة تراجع معلوماتك وهويتك. أول ما ينقبل الطلب تنفتح وكالتك وتگدر تنشر إعلاناتك.';
      btn = 'تابع طلب وكالتك';
      feats = ['✓ وصل طلبك للإدارة', '⏳ المراجعة بالعادة خلال وقت قصير', '📞 راح نتواصل وياك على رقمك إذا احتجنا شي'];
    } else if (a.status === 'suspended') {
      head = 'وكالتك موقوفة مؤقتًا';
      text = 'وكالتك موقوفة حاليًا من الإدارة. ادخل لوكالتك حتى تشوف السبب وطلباتك ورصيدك.';
      btn = 'تفاصيل وكالتك';
      feats = ['💰 رصيدك محفوظ: <b dir="ltr">' + usd(a.balance_cents) + '</b>', '📞 للاستفسار تواصل ويه الإدارة'];
    } else {
      head = 'طلب الوكالة ما انقبل';
      text = 'ادخل لصفحة الوكالة حتى تشوف ملاحظة الإدارة على طلبك.';
      btn = 'تفاصيل طلبك';
      feats = ['📝 تگدر تشوف سبب الرفض بصفحة الوكالة', '📞 للاستفسار تواصل ويه الإدارة'];
    }
    box.setAttribute('data-no-translate', '');
    box.innerHTML = '<div><div class="oag-eyebrow">Orbit P2P · وكالتك</div><h2>' + head + '</h2><p>' + text + '</p>' +
      '<div class="oag-actions"><a class="oag-btn oag-primary" href="/p2p-agent.html">' + btn + ' ←</a><a class="oag-btn oag-secondary" href="/p2p.html">سوق P2P</a></div></div>' +
      '<div class="oag-features">' + feats.map(function (f) { return '<div class="oag-feature">' + f + '</div>'; }).join('') + '</div>';
  }

  // the agents market page: "want to be an agent? apply" becomes the way into the agency
  function marketLine(m) {
    if (!m.agent) return;
    [].forEach.call(document.querySelectorAll('a[href="/p2p-agent.html"]'), function (l) {
      if (!/قدّم|قدم/.test(l.textContent)) return;
      var p = l.parentElement; if (!p || p.id === 'orbit-agent-entry') return;
      if (p.tagName === 'P') { p.setAttribute('data-no-translate', ''); p.innerHTML = 'إنت وكيل بأوربت. <a href="/p2p-agent.html" style="color:#c99400;font-weight:800">ادخل لوكالتك ←</a>'; }
    });
  }

  // a signed-in person is not asked to create an account
  function cta() {
    var c = document.querySelector('main .container.cta'); if (!c) return;
    c.setAttribute('data-no-translate', '');
    c.innerHTML = '<div><h2>كمّل رحلتك في مدار المعرفة</h2><p>كورساتك وشهاداتك ورصيدك كلها بلوحتك.</p></div><a class="btn btn-primary" href="/student.html">لوحتي</a>';
  }

  function start() {
    fetch('/api/content/p2p/me', { credentials: 'include', cache: 'no-store' }).then(function (r) {
      if (!r.ok) return null; cta(); return r.json();
    }).then(function (m) { if (m) { agency(m); marketLine(m); } }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
