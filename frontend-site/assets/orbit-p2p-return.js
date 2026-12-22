/* fix89: bring the student back to the purchase they started.
 * checkout -> p2p.html?amount=..&back=/checkout-v3.html?... : the purchase page is remembered for 24 hours.
 * p2p.html shows a short note; p2p-order.html shows "الرصيد نزل — ارجع وكمّل الشراء" once the balance arrives.
 * Only same-site checkout pages are accepted as a return address. */
(function () {
  'use strict';
  var KEY = 'orbit_p2p_back';
  function safe(u) { return typeof u === 'string' && /^\/checkout(-v3)?\.html\?[\w%=&.\-]*$/.test(u) ? u : null; }
  function save(u) { try { localStorage.setItem(KEY, JSON.stringify({ u: u, t: Date.now() })); } catch (e) {} }
  function load() { try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); return o && Date.now() - o.t < 864e5 ? safe(o.u) : null; } catch (e) { return null; } }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }
  var q = new URLSearchParams(location.search);
  var fromUrl = safe(q.get('back'));
  if (fromUrl) save(fromUrl);
  var back = fromUrl || load();
  if (!back) return;
  var css = 'display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:12px auto;max-width:1100px;padding:12px 16px;border-radius:12px;font-family:Tahoma,Arial,sans-serif;line-height:1.7;direction:rtl';
  var btn = 'display:inline-block;padding:9px 16px;border-radius:10px;font-weight:900;text-decoration:none;white-space:nowrap';
  function place(el) {
    var wrap = document.querySelector('.op-wrap');
    if (wrap && !document.getElementById('root')) { wrap.insertBefore(el, wrap.firstChild); return; }
    var root = document.getElementById('root') || wrap || document.body.firstElementChild;
    root.parentNode.insertBefore(el, root);
  }
  if (/\/p2p\.html$/.test(location.pathname) && q.get('side') !== 'buy') {
    var n = document.createElement('div'); n.id = 'opReturnNote';
    n.style.cssText = css + ';background:#fffbea;border:1px solid #fcd535;color:#5b4a00';
    n.innerHTML = '<span>🛒 بعد ما ينزل الرصيد بحسابك، ارجع وكمّل عملية الشراء اللي بديت بيها.</span><a href="' + back + '" style="' + btn + ';background:#fcd535;color:#181a20">ارجع لصفحة الدفع</a>';
    place(n);
    return;
  }
  if (/\/p2p-order\.html$/.test(location.pathname)) {
    var id = Number(q.get('id')); if (!id) return;
    var shown = false;
    var tick = function () {
      if (shown) return;
      fetch('/api/content/p2p/orders/' + id, { credentials: 'include' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (!d || !d.order || d.role !== 'buyer' || d.order.side === 'buy') return;
        var st = d.order.status;
        if (st === 'released' || st === 'resolved_buyer') {
          shown = true;
          var n = document.createElement('div'); n.id = 'opReturnDone';
          n.style.cssText = css + ';background:#e8f8f1;border:2px solid #2ebd85;color:#0f5c3c;font-size:16px';
          n.innerHTML = '<b>✅ نزل الرصيد بحسابك! هسه تكدر تكمّل الشراء.</b><a href="' + back + '" style="' + btn + ';background:#2ebd85;color:#fff">كمّل الشراء ←</a>';
          n.querySelector('a').addEventListener('click', clear);
          place(n);
        }
      }).catch(function () {});
    };
    tick(); setInterval(tick, 10000);
  }
})();
