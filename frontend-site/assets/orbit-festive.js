/* fix118: occasions on the site. On the first visit of the day during an occasion (Eid, Christmas,
 * New Year, Ramadan...), a short greeting opens with its icon (a tree, a crescent, fireworks...), then a
 * small icon stays in the corner. During the new-year offer a thin ribbon tells new accounts about
 * their 10% (and visitors that signing up gives it). Everything comes from /api/content/occasions/current. */
(function () {
  'use strict';
  if (window.__orbitFestive) return; window.__orbitFestive = 1;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  var today = new Date().toISOString().slice(0, 10);
  // fix119: stay out of the way where people are busy (signing in, paying, watching, trading):
  // there the greeting waits for the next ordinary page, and the corner icon is on the home page only.
  var path = location.pathname.replace(/\/+$/, '') || '/';
  var BUSY = /(^|\/)(login|checkout[\w-]*|course|p2p[\w-]*|verify|research-expert-apply)\.html$/.test(path);
  var HOME = path === '/' || /\/index\.html$/.test(path);
  var NO_RIBBON = /(^|\/)(login|course|checkout[\w-]*|p2p[\w-]*)\.html$/.test(path);
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var CSS =
    '#ofSplash{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:radial-gradient(circle at 50% 40%,rgba(15,58,82,.96),rgba(4,14,28,.97));opacity:0;transition:opacity .5s ease;cursor:pointer;direction:rtl}' +
    '#ofSplash.on{opacity:1}#ofSplash .ofIn{text-align:center;padding:24px;max-width:520px;transform:translateY(14px) scale(.96);transition:transform .7s cubic-bezier(.2,.8,.2,1)}#ofSplash.on .ofIn{transform:none}' +
    '#ofSplash .ofEmoji{font-size:clamp(90px,22vw,150px);line-height:1;filter:drop-shadow(0 0 28px rgba(252,213,53,.45));animation:ofFloat 3.2s ease-in-out infinite}' +
    '#ofSplash .ofBrand{margin-top:14px;color:#fcd535;font:800 13px/1 Tahoma,Arial,sans-serif;letter-spacing:4px}' +
    '#ofSplash h2{margin:12px 0 6px;color:#fff;font:800 clamp(26px,6vw,40px)/1.4 Tahoma,Arial,sans-serif}' +
    '#ofSplash p{margin:0;color:#cfe0ee;font:400 16px/1.9 Tahoma,Arial,sans-serif}#ofSplash small{display:block;margin-top:18px;color:#7f97ad;font:12px Tahoma,Arial,sans-serif}' +
    '#ofSplash i{position:absolute;width:6px;height:6px;border-radius:50%;background:#fff;opacity:.0;animation:ofFall linear infinite}' +
    '#ofBadge{position:fixed;bottom:96px;left:16px;z-index:60;width:52px;height:52px;border-radius:50%;display:grid;place-items:center;font-size:28px;cursor:pointer;border:1px solid rgba(252,213,53,.4);background:radial-gradient(circle at 30% 30%,rgba(252,213,53,.25),rgba(7,26,47,.92) 70%);box-shadow:0 10px 30px rgba(0,0,0,.3),0 0 0 4px rgba(252,213,53,.08);animation:ofGlow 3s ease-in-out infinite}' +
    '#ofTip{position:fixed;bottom:158px;left:16px;z-index:61;max-width:260px;padding:12px 14px;border-radius:14px;background:#0b2545;color:#fff;border:1px solid rgba(252,213,53,.3);font:14px/1.8 Tahoma,Arial,sans-serif;direction:rtl;box-shadow:0 14px 40px rgba(0,0,0,.35)}' +
    '#ofRibbon{position:relative;z-index:50;direction:rtl;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;padding:9px 14px 9px 44px;background:linear-gradient(90deg,#0b2545,#0f3a52,#0b2545);background-size:200% 100%;animation:ofSlide 12s ease-in-out infinite;color:#fff;font:700 14px/1.7 Tahoma,Arial,sans-serif;text-align:center;border-bottom:1px solid rgba(252,213,53,.3)}' +
    '#ofRibbon b{color:#fcd535}#ofRibbon a{color:#10233f;background:#fcd535;border-radius:999px;padding:3px 14px;text-decoration:none;font-weight:800}#ofRibbon button{position:absolute;left:10px;top:50%;transform:translateY(-50%);background:none;border:0;color:#cfe0ee;font-size:20px;cursor:pointer}' +
    '@keyframes ofFloat{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-10px) rotate(2deg)}}' +
    '@keyframes ofGlow{0%,100%{box-shadow:0 10px 30px rgba(0,0,0,.3),0 0 0 4px rgba(252,213,53,.08)}50%{box-shadow:0 10px 30px rgba(0,0,0,.3),0 0 0 8px rgba(252,213,53,.16)}}' +
    '@keyframes ofFall{0%{transform:translateY(-10vh);opacity:0}10%{opacity:.85}100%{transform:translateY(105vh);opacity:0}}' +
    '@keyframes ofSlide{0%,100%{background-position:0% 0}50%{background-position:100% 0}}' +
    '@media (prefers-reduced-motion:reduce){#ofSplash .ofEmoji,#ofBadge,#ofRibbon,#ofSplash i{animation:none!important}}' +
    '@media (max-width:640px){#ofBadge{left:10px;top:118px;bottom:auto;width:40px;height:40px;font-size:20px}#ofTip{top:164px;bottom:auto;left:10px}#ofRibbon{font-size:12.5px;padding:7px 10px 7px 38px;gap:6px;line-height:1.6}#ofRibbon a{padding:1px 10px}#ofRibbon button{left:6px;font-size:18px;width:28px;height:28px}}';

  function style() { if (document.getElementById('ofStyle')) return; var s = document.createElement('style'); s.id = 'ofStyle'; s.textContent = CSS; document.head.appendChild(s); }

  function splash(o) {
    if (BUSY) return;
    var key = 'orbit_occ_' + o.campaign + '_' + today; if (get(key)) return badge(o);
    set(key, '1');
    var d = document.createElement('div'); d.id = 'ofSplash'; d.setAttribute('data-no-translate', ''); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', o.title);
    var flakes = '';
    if (!reduce && (o.icon === 'tree' || o.icon === 'fireworks' || o.icon === 'crescent' || o.icon === 'star' || o.icon === 'lantern')) {
      for (var i = 0; i < 26; i++) flakes += '<i style="left:' + Math.round(Math.random() * 100) + '%;animation-duration:' + (4 + Math.random() * 5).toFixed(1) + 's;animation-delay:' + (-Math.random() * 6).toFixed(1) + 's;' + (o.icon === 'tree' ? '' : 'background:#fcd535;width:4px;height:4px;') + '"></i>';
    }
    d.innerHTML = flakes + '<div class="ofIn"><div class="ofEmoji">' + esc(o.emoji) + '</div><div class="ofBrand">ORBIT</div><h2>' + esc(o.title) + '</h2>' + (o.line ? '<p>' + esc(o.line) + '</p>' : '<p>' + esc(o.name) + '</p>') + '<small>اضغط للمتابعة</small></div>';
    document.body.appendChild(d);
    requestAnimationFrame(function () { requestAnimationFrame(function () { d.classList.add('on'); }); });
    var closed = false;
    function close() { if (closed) return; closed = true; d.classList.remove('on'); setTimeout(function () { d.remove(); badge(o); }, 500); }
    d.addEventListener('click', close); document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    setTimeout(close, 3800);
  }

  function badge(o) {
    if (!HOME || document.getElementById('ofBadge')) return;
    var b = document.createElement('button'); b.id = 'ofBadge'; b.type = 'button'; b.setAttribute('data-no-translate', ''); b.setAttribute('aria-label', o.title); b.textContent = o.emoji;
    b.addEventListener('click', function () {
      var t = document.getElementById('ofTip'); if (t) { t.remove(); return; }
      t = document.createElement('div'); t.id = 'ofTip'; t.setAttribute('data-no-translate', '');
      t.innerHTML = '<b style="color:#fcd535">' + esc(o.title) + '</b><br>' + esc(o.line || o.name) + '<br><span style="color:#9fb6c9;font-size:12px">— أسرة أوربت</span>';
      document.body.appendChild(t); setTimeout(function () { t && t.remove(); }, 6000);
    });
    document.body.appendChild(b);
  }

  function ribbon(p) {
    if (NO_RIBBON || !p || !p.active || p.eligible === false) return;
    var key = 'orbit_offer_ribbon_' + today; if (get(key)) return;
    var r = document.createElement('div'); r.id = 'ofRibbon'; r.setAttribute('data-no-translate', '');
    r.innerHTML = p.eligible
      ? '🎁 <span>خصمك <b>' + Number(p.percent) + '%</b> على كل الخدمات لحد <b>15 يناير</b>، ينحسب وحده عند الدفع</span>'
      : '🎁 <span>سجّل وخذ خصم <b>' + Number(p.percent) + '%</b> على كل الخدمات لحد <b>15 يناير</b></span><a href="/login.html#register">سجّل</a>';
    var x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'إغلاق'); x.textContent = '×';
    x.addEventListener('click', function () { set(key, '1'); r.remove(); });
    r.appendChild(x);
    document.body.insertBefore(r, document.body.firstChild);
  }

  function start() {
    fetch('/api/content/occasions/current', { credentials: 'include', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) return; style();
      ribbon(j.promo);
      if (j.occasion) splash(j.occasion);
    }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
