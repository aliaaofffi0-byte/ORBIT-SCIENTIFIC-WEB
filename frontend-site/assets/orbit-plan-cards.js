/* fix114: a member does not see their own plan as something to buy. Their plan card says
 * "باقتك الحالية"; each higher plan says how much they pay now to move up (the difference for
 * the days left); lower plans are dimmed. Guests and people without a plan see the cards as before. */
(function () {
  'use strict';
  function usd(c) { var v = (Number(c) || 0) / 100; return '$' + (v % 1 ? v.toFixed(2) : String(v)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(v) { return String(v || '').slice(0, 10); }
  var CSS = '.opc-badge{display:inline-block;margin:0 0 10px;padding:5px 12px;border-radius:999px;background:#5dbd78;color:#fff;font-weight:800;font-size:13px}' +
    '.opc-note{margin:10px 0 0;padding:10px 12px;border-radius:12px;background:rgba(51,176,222,.12);border:1px solid rgba(51,176,222,.35);font-size:13.5px;line-height:1.8}' +
    '.opc-note b{font-size:16px}.opc-low{opacity:.75}.opc-cur{box-shadow:0 0 0 3px #5dbd78 inset!important}' +
    '.tier .opc-tag{margin-top:6px;font-size:12px;font-weight:800;color:#1a8f62}.tier .opc-tag.up{color:#0b6e99}.tier .opc-tag.low{color:#8a8f98}';

  function checkoutUrl(o) { return '/checkout-v3.html?purpose=membership&tier=' + encodeURIComponent(o.code) + '&cycle=' + (o.cycle || 'monthly'); }

  function homeCards(st) {
    var cards = document.querySelectorAll('.plans-grid .plan-card'); if (!cards.length) return;
    var opt = {}; st.options.forEach(function (o) { opt[o.code] = o; });
    [].forEach.call(cards, function (card) {
      var code = ['bronze', 'gold', 'diamond'].filter(function (c) { return card.classList.contains(c); })[0]; if (!code) return;
      var btn = card.querySelector('.plan-action'); if (!btn) return;
      var link = document.createElement('a'); link.className = btn.className; link.setAttribute('data-no-translate', '');
      link.style.textDecoration = 'none'; link.style.textAlign = 'center';
      if (code === st.active.code) {
        card.classList.add('opc-cur');
        var top = card.querySelector('.plan-top'); if (top && !card.querySelector('.opc-badge')) { var b = document.createElement('div'); b.className = 'opc-badge'; b.setAttribute('data-no-translate', ''); b.textContent = '✓ باقتك الحالية'; top.parentNode.insertBefore(b, top); }
        link.textContent = 'باقتك الحالية ✓'; link.href = '/student.html';
        note(card, 'فعّالة لغاية <b dir="ltr">' + esc(day(st.active.expires_at)) + '</b>' + (st.active.renewal_window ? ' · <a href="' + checkoutUrl({ code: code, cycle: st.active.billing_cycle }) + '">جدّد باقتك</a>' : ''));
      } else if (opt[code]) {
        var o = opt[code];
        link.textContent = 'ادفع الفرق وطوّر باقتك'; link.href = checkoutUrl(o);
        note(card, o.mode === 'difference'
          ? 'تدفع الفرق بس للأيام الباقية: <b dir="ltr">' + usd(o.price_cents) + '</b><br>المزايا تبدأ هسه، وباقتك تنتهي بنفس موعدها.'
          : 'طوّرها ويه التجديد: <b dir="ltr">' + usd(o.price_cents) + '</b> لمدة كاملة جديدة.');
      } else {
        card.classList.add('opc-low');
        link.textContent = '✨ باقتك الحالية تتمتع بميزات أفضل'; link.removeAttribute('href'); link.style.pointerEvents = 'none';
      }
      btn.parentNode.replaceChild(link, btn);
    });
  }
  function note(card, html) {
    var n = card.querySelector('.opc-note'); if (!n) { n = document.createElement('div'); n.className = 'opc-note'; n.setAttribute('data-no-translate', ''); var a = card.querySelector('.plan-actions'); card.insertBefore(n, a || null); }
    n.innerHTML = html;
  }

  // membership.html draws its tier buttons itself (and again on every click): label them each time
  function tierButtons(st) {
    var box = document.getElementById('tiersBox'); if (!box) return;
    var opt = {}; st.options.forEach(function (o) { opt[o.code] = o; });
    function paint() {
      [].forEach.call(box.querySelectorAll('[data-tier]'), function (t) {
        if (t.querySelector('.opc-tag')) return;
        var code = t.getAttribute('data-tier'), tag = document.createElement('div'); tag.setAttribute('data-no-translate', '');
        if (code === st.active.code) { tag.className = 'opc-tag'; tag.textContent = '✓ باقتك الحالية'; }
        else if (opt[code]) { tag.className = 'opc-tag up'; tag.textContent = (opt[code].mode === 'difference' ? 'ادفع الفرق ' : 'طوّرها بـ ') + usd(opt[code].price_cents) + ' وطوّر باقتك'; }
        else { tag.className = 'opc-tag low'; tag.textContent = '✨ باقتك الحالية تتمتع بميزات أفضل'; t.classList.add('opc-low'); }
        t.appendChild(tag);
      });
    }
    paint(); new MutationObserver(paint).observe(box, { childList: true });
  }

  function start() {
    fetch('/api/membership/plan-state', { credentials: 'include', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (st) {
      if (!st || !st.active) return;
      var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
      homeCards(st); tierButtons(st);
    }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
