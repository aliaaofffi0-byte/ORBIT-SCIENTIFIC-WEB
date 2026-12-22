/* fix96: the student panel holds everything a student needs, so there is no reason to go back to the home page:
 * 1) "أكمل ما بدأته" when the student came from a course or a payment page (login.html sends ?continue=...)
 * 2) one grid of shortcuts: courses, top up, my balance and orders, plans, Orbit Publish, journal, certificates,
 *    support, settings, referral, become an agent
 * 3) the available courses right here, with price and a subscribe button */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  var usd = function (c) { return '$' + ((Number(c) || 0) / 100).toFixed(2).replace(/\.00$/, ''); };

  function css() {
    var st = document.createElement('style'); st.id = 'orbitHubCss';
    st.textContent =
      '#orbitContinue{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 18px;padding:16px 18px;border-radius:18px;background:linear-gradient(135deg,#fff7e0,#fff);border:1.5px solid #f0b90b;color:#5c4000}' +
      '#orbitContinue b{font-size:16px}#orbitContinue a{padding:11px 18px;border-radius:12px;background:#f0b90b;color:#181a20;font-weight:900;text-decoration:none;white-space:nowrap}' +
      '.orbit-hub{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin:0 0 26px}' +
      '.orbit-hub a,.orbit-hub button{display:flex;flex-direction:column;gap:6px;align-items:flex-start;text-align:right;padding:15px;border-radius:16px;background:#fff;border:1px solid var(--border,rgba(16,35,63,.1));color:var(--text,#10233f);text-decoration:none;font-family:inherit;cursor:pointer;box-shadow:0 8px 22px rgba(7,26,47,.05);transition:transform .15s,box-shadow .15s}' +
      '.orbit-hub a:hover,.orbit-hub button:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(77,124,255,.15)}' +
      '.orbit-hub i{font-style:normal;font-size:22px;width:40px;height:40px;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,rgba(21,197,216,.14),rgba(77,124,255,.14))}' +
      '.orbit-hub b{font-size:14.5px}.orbit-hub small{color:var(--muted,#617086);font-size:12px;line-height:1.5}' +
      '#orbitCatalog .orbit-cat{display:flex;flex-direction:column;justify-content:space-between;gap:10px;padding:16px;border-radius:18px;background:#fff;border:1px solid var(--border,rgba(16,35,63,.1))}' +
      '#orbitCatalog .orbit-cat b{font-size:15.5px;line-height:1.6}#orbitCatalog .orbit-cat small{color:var(--muted,#617086)}' +
      '#orbitCatalog .orbit-cat .row{display:flex;align-items:center;justify-content:space-between;gap:8px}' +
      '#orbitCatalog .orbit-cat .p{font-weight:900;font-size:18px;direction:ltr}#orbitCatalog .orbit-cat .p s{color:#9aa5b5;font-size:13px;font-weight:600;margin-left:6px}' +
      '#orbitCatalog .orbit-cat a{padding:10px 14px;border-radius:12px;font-weight:900;text-decoration:none;white-space:nowrap}' +
      '#orbitCatalog .orbit-cat a.buy{background:linear-gradient(135deg,#7b3fe4,#a43be8);color:#fff}#orbitCatalog .orbit-cat a.view{background:#f2f6ff;color:#2f5fe0}' +
      '@media(max-width:560px){.orbit-hub{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.orbit-hub a,.orbit-hub button{padding:12px}}';
    document.head.appendChild(st);
  }

  // where the student was going before signing in
  function continueBox() {
    var q = new URLSearchParams(location.search), c = q.get('continue') || '';
    if (!/^\/(course\.html\?[\w%=&.-]*|checkout(-v3)?\.html\?[\w%=&.-]*|p2p[\w-]*\.html(\?[\w%=&.-]*)?|publish(\.html)?|membership\.html)$/.test(c)) return;
    var label = /^\/course/.test(c) ? 'الكورس الذي اخترته' : /checkout/.test(c) ? 'عملية الدفع' : /p2p/.test(c) ? 'شحن الرصيد' : /publish/.test(c) ? 'Orbit Publish' : 'الباقة';
    var box = document.createElement('div'); box.id = 'orbitContinue';
    box.innerHTML = '<div><b>👋 أهلًا بك! أكمل من حيث توقفت</b><div style="margin-top:4px">كنت على وشك فتح ' + esc(label) + '.</div></div><a href="' + esc(c) + '">أكمل الآن ←</a>';
    var w = document.querySelector('.welcome'); (w && w.parentNode ? w.parentNode : document.body).insertBefore(box, w || null);
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
  }

  function hub() {
    var stats = $('statsGrid'); if (!stats || $('orbitHub')) return;
    var head = document.createElement('div'); head.className = 'section-head'; head.innerHTML = '<h2>كل ما تحتاجه</h2>';
    var g = document.createElement('section'); g.className = 'orbit-hub'; g.id = 'orbitHub';
    var items = [
      ['📚', 'الكورسات المتاحة', 'اختر كورسك وابدأ', '#orbitCatalogHead'],
      ['💳', 'اشحن رصيدك', 'من وكلاء أوربت', '/p2p.html'],
      ['💰', 'رصيدي وطلباتي', 'الرصيد والسحب والطلبات', '/p2p-orders.html'],
      ['⭐', 'الباقات', 'خصومات وكورسات أكثر', '/membership.html'],
      ['🔎', 'Orbit Publish', 'ابحث عن مجلة لبحثك', '/publish#journal-search'],
      ['📰', 'المجلة العلمية', 'العدد الحالي', '/journal.html'],
      ['🎓', 'شهاداتي', 'شهادات الإتمام', '#certificates'],
      ['💬', 'الدعم الفني', 'نجيبك بسرعة', 'ac:orbitSupportCenter'],
      ['⚙️', 'إعدادات الحساب', 'الاسم والصورة وكلمة المرور', 'ac:orbitAccountSettings'],
      ['🔗', 'ادعُ أصدقاءك', 'كود الإحالة والأرباح', '/partner.html'],
      ['🤝', 'انضم كوكيل', 'بِع الرصيد واربح', '/p2p-agent.html']
    ];
    g.innerHTML = items.map(function (it) {
      var inner = '<i>' + it[0] + '</i><b>' + esc(it[1]) + '</b><small>' + esc(it[2]) + '</small>';
      return it[3].indexOf('ac:') === 0 ? '<button type="button" data-ac="' + it[3].slice(3) + '">' + inner + '</button>' : '<a href="' + it[3] + '">' + inner + '</a>';
    }).join('');
    stats.parentNode.insertBefore(head, stats.nextSibling); head.parentNode.insertBefore(g, head.nextSibling);
    g.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ac]'); if (b) { var t = document.querySelector('#sidebar [data-ac-open="' + b.getAttribute('data-ac') + '"]') || document.querySelector('[data-ac-open="' + b.getAttribute('data-ac') + '"]'); if (t) t.click(); return; }
      var a = e.target.closest('a[href^="#"]'); if (a) { var el = document.querySelector(a.getAttribute('href')); if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
    });
    // the old "browse all courses" link pointed to the home page
    var old = document.querySelector('#courses a[href*="index.html#courses"]'); if (old) { old.setAttribute('href', '#orbitCatalogHead'); old.textContent = 'كورسات أخرى ↓'; }
  }

  function catalog() {
    var anchor = document.querySelector('.dashboard-grid'); if (!anchor || $('orbitCatalog')) return;
    var head = document.createElement('div'); head.className = 'section-head'; head.id = 'orbitCatalogHead'; head.innerHTML = '<h2>الكورسات المتاحة</h2>';
    var grid = document.createElement('section'); grid.className = 'course-grid'; grid.id = 'orbitCatalog'; grid.innerHTML = '<div class="empty-state">جاري التحميل...</div>';
    anchor.parentNode.insertBefore(head, anchor); anchor.parentNode.insertBefore(grid, anchor);
    Promise.all([
      fetch('/api/courses', { credentials: 'include' }).then(function (r) { return r.json(); }),
      fetch('/api/subscriptions/mine', { credentials: 'include' }).then(function (r) { return r.ok ? r.json() : { subscriptions: [] }; }).catch(function () { return { subscriptions: [] }; })
    ]).then(function (res) {
      var mine = {}; (res[1].subscriptions || []).forEach(function (s) { if (s.status === 'active') mine[s.slug] = 1; });
      var list = (res[0].courses || []);
      if (!list.length) { grid.innerHTML = '<div class="empty-state">لا توجد كورسات متاحة حاليًا.</div>'; return; }
      grid.innerHTML = list.map(function (c) {
        var p = c.pricing || {}, fin = p.finalPriceCents != null ? p.finalPriceCents : c.price_cents, orig = p.originalPriceCents;
        var own = mine[c.slug] || (orig > 0 && fin === 0); // fix100: a plan that opens all courses
        return '<article class="orbit-cat"><div><b>' + esc(c.title_ar || c.title_en) + '</b><br><small>' + esc(c.instructor_name || '') + '</small></div>' +
          '<div class="row"><span class="p">' + (own ? '✓' : usd(fin) + (orig && orig > fin ? '<s>' + usd(orig) + '</s>' : '')) + '</span>' +
          (own ? '<a class="view" href="/course.html?slug=' + encodeURIComponent(c.slug) + '">افتح الكورس</a>'
               : '<span style="display:flex;gap:6px"><a class="view" href="/course.html?slug=' + encodeURIComponent(c.slug) + '">التفاصيل</a><a class="buy" href="/checkout-v3.html?purpose=course&slug=' + encodeURIComponent(c.slug) + '">اشترك</a></span>') +
          '</div></article>';
      }).join('');
    }).catch(function () { grid.innerHTML = '<div class="empty-state">تعذر تحميل الكورسات، حدّث الصفحة.</div>'; });
  }

  function start() { css(); continueBox(); hub(); catalog(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
