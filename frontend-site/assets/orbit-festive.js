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
    '.ofTw{animation:ofTwinkle 1.8s ease-in-out infinite}#ofSplash .ofTree{width:clamp(130px,34vw,190px);height:auto;display:block;margin:auto}#ofBadge .ofTree{width:32px;height:38px;display:block}' +
    '@keyframes ofTwinkle{0%,100%{opacity:1}50%{opacity:.25}}' +
    '#ofBadge.ofGone{opacity:0;transform:scale(.6);pointer-events:none}#ofBadge{transition:opacity .35s ease,transform .35s ease}' +
    '@keyframes ofFloat{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-10px) rotate(2deg)}}' +
    '@keyframes ofGlow{0%,100%{box-shadow:0 10px 30px rgba(0,0,0,.3),0 0 0 4px rgba(252,213,53,.08)}50%{box-shadow:0 10px 30px rgba(0,0,0,.3),0 0 0 8px rgba(252,213,53,.16)}}' +
    '@keyframes ofFall{0%{transform:translateY(-10vh);opacity:0}10%{opacity:.85}100%{transform:translateY(105vh);opacity:0}}' +
    '@keyframes ofSlide{0%,100%{background-position:0% 0}50%{background-position:100% 0}}' +
    '@media (prefers-reduced-motion:reduce){#ofSplash .ofEmoji,#ofBadge,#ofRibbon,#ofSplash i,.ofTw{animation:none!important}}' +
    '@media (max-width:640px){#ofBadge{left:10px;top:118px;bottom:auto;width:40px;height:40px;font-size:20px}#ofTip{top:164px;bottom:auto;left:10px}#ofRibbon{font-size:12.5px;padding:7px 10px 7px 38px;gap:6px;line-height:1.6}#ofRibbon a{padding:1px 10px}#ofRibbon button{left:6px;font-size:18px;width:28px;height:28px}}';

  function style() { if (document.getElementById('ofStyle')) return; var s = document.createElement('style'); s.id = 'ofStyle'; s.textContent = CSS; document.head.appendChild(s); }


  // fix121: a drawn tree (layered branches, garland, ornaments, twinkling lights, a glowing star)
  // instead of the emoji, for Christmas and New Year.
  function treeSvg(px, id, simple) {
    var g = 'ofT' + id, seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    var top = 34, base = 196, cx = 100, out = '', tips = '', lights = '', orn = '';
    // five drooping tiers, back (dark) to front (lighter), each with a scalloped lower edge
    var T = [[34, 74, 26], [58, 104, 40], [84, 136, 54], [112, 168, 68], [140, 198, 82]];
    T.forEach(function (t, k) {
      var y0 = t[0], y1 = t[1], w = t[2], d = 'M' + cx + ' ' + y0, n = 6 + k * 2;
      d += ' Q' + (cx - w * 0.45) + ' ' + (y0 + (y1 - y0) * 0.55) + ' ' + (cx - w) + ' ' + y1;
      for (var q = 0; q < n; q++) { var x1 = cx - w + (2 * w) * (q + 1) / n, xm = x1 - w / n; d += ' Q' + xm.toFixed(1) + ' ' + (y1 - 6 - rnd() * 4).toFixed(1) + ' ' + x1.toFixed(1) + ' ' + (y1 + (rnd() * 3 - 1)).toFixed(1); }
      d += ' Q' + (cx + w * 0.45) + ' ' + (y0 + (y1 - y0) * 0.55) + ' ' + cx + ' ' + y0 + ' Z';
      out += '<path d="' + d + '" fill="url(#' + g + 'g)"/>';
      if (simple) return;
      // needles: short strokes fanning down and out from the trunk line
      var cnt = 70 + k * 40;
      for (var m = 0; m < cnt; m++) {
        var fy = rnd(), y = y0 + 6 + fy * (y1 - y0 - 6), half = w * (0.25 + 0.75 * fy) * (0.55 + rnd() * 0.45), side = rnd() < 0.5 ? -1 : 1;
        var x = cx + side * half * rnd(), len = 4 + rnd() * 7, ang = (side < 0 ? 200 : -20) + (rnd() * 50 - 10) * side;
        var a = ang * Math.PI / 180, x2 = x + Math.cos(a) * len * (side < 0 ? -1 : 1) * -1, y2 = y + Math.abs(Math.sin(a)) * len * 0.6 + 2;
        var c = ['#0e5a2c', '#13703a', '#1b8a47', '#26a557', '#3cbf6c'][Math.min(4, Math.floor(fy * 3 + rnd() * 2.2))];
        tips += '<path d="M' + x.toFixed(1) + ' ' + y.toFixed(1) + ' L' + x2.toFixed(1) + ' ' + y2.toFixed(1) + '" stroke="' + c + '" stroke-width="' + (1 + rnd() * 1.2).toFixed(2) + '" stroke-linecap="round" opacity=".9"/>';
      }
      // a snow line on each tier edge
      tips += '<path d="M' + (cx - w * 0.9) + ' ' + (y1 - 2) + ' Q' + cx + ' ' + (y1 + 4) + ' ' + (cx + w * 0.9) + ' ' + (y1 - 2) + '" stroke="#f2f8ff" stroke-width="1.6" fill="none" opacity=".55" stroke-linecap="round"/>';
    });
    // garlands of warm lights that wrap around the tree
    var L = [[52, 14], [82, 26], [112, 38], [144, 52], [176, 64]], colors = ['#fff2a8', '#ffd166', '#ff8fa3', '#9be7ff', '#ffffff'], k2 = 0;
    L.forEach(function (r) {
      var y = r[0], w = r[1];
      for (var q = 0; q <= 8; q++) {
        var t = q / 8, x = cx - w + 2 * w * t, yy = y + Math.sin(t * Math.PI) * 9;
        lights += '<circle class="ofTw" style="animation-delay:' + (-(k2 * 0.29) % 2).toFixed(2) + 's" cx="' + x.toFixed(1) + '" cy="' + yy.toFixed(1) + '" r="' + (simple ? 3 : 2.4) + '" fill="' + colors[k2 % 5] + '" filter="url(#' + g + 'b)"/>';
        k2++;
      }
    });
    // glass ornaments with a shine
    var O = [[86, 70, 0], [116, 92, 1], [72, 118, 2], [128, 126, 3], [100, 112, 1], [58, 150, 1], [142, 152, 0], [94, 160, 3], [116, 182, 2], [70, 186, 0], [148, 188, 1], [40, 190, 3]];
    O.forEach(function (a) { orn += '<circle cx="' + a[0] + '" cy="' + a[1] + '" r="6" fill="url(#' + g + 'o' + a[2] + ')"/><ellipse cx="' + (a[0] - 2) + '" cy="' + (a[1] - 2.4) + '" rx="1.6" ry="1.1" fill="#fff" opacity=".85"/>'; });
    var ornColors = ['#d62839', '#f4b400', '#2f80ed', '#9b51e0'];
    var defs = '<defs>' +
      '<linearGradient id="' + g + 'g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0a4021"/><stop offset=".45" stop-color="#156b36"/><stop offset=".7" stop-color="#1d8243"/><stop offset="1" stop-color="#0b4a25"/></linearGradient>' +
      '<linearGradient id="' + g + 't" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4a2810"/><stop offset=".5" stop-color="#8b5a2b"/><stop offset="1" stop-color="#3b1f0b"/></linearGradient>' +
      '<radialGradient id="' + g + 's"><stop offset="0" stop-color="#fffbe0"/><stop offset=".45" stop-color="#ffd23f"/><stop offset="1" stop-color="#d99300"/></radialGradient>' +
      '<radialGradient id="' + g + 'glow"><stop offset="0" stop-color="#ffe680" stop-opacity=".95"/><stop offset="1" stop-color="#ffe680" stop-opacity="0"/></radialGradient>' +
      '<filter id="' + g + 'b" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      ornColors.map(function (c, k) { return '<radialGradient id="' + g + 'o' + k + '" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".22" stop-color="' + c + '"/><stop offset=".85" stop-color="' + c + '"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient>'; }).join('') +
      '</defs>';
    return '<svg class="ofTree" width="' + px + '" height="' + Math.round(px * 1.2) + '" viewBox="0 0 200 240" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' + defs +
      '<ellipse cx="100" cy="226" rx="74" ry="9" fill="#000" opacity=".28"/>' +
      '<ellipse cx="100" cy="220" rx="66" ry="9" fill="#f4f9ff"/><ellipse cx="80" cy="218" rx="20" ry="3" fill="#fff"/>' +
      '<rect x="90" y="192" width="20" height="28" rx="3" fill="url(#' + g + 't)"/>' +
      '<rect x="78" y="208" width="18" height="13" rx="2" fill="#c1121f"/><rect x="86" y="208" width="2.4" height="13" fill="#ffd166"/>' +
      '<rect x="108" y="212" width="16" height="9" rx="2" fill="#2f80ed"/><rect x="115" y="212" width="2.2" height="9" fill="#fff"/>' +
      out + tips + orn + lights +
      '<circle cx="100" cy="28" r="24" fill="url(#' + g + 'glow)" class="ofTw" style="animation-duration:2.6s"/>' +
      '<path d="M100 12 L105.6 24.4 L119 26 L109 35.2 L111.8 48.4 L100 41.6 L88.2 48.4 L91 35.2 L81 26 L94.4 24.4 Z" fill="url(#' + g + 's)" stroke="#fff6c8" stroke-width="1"/>' +
      '</svg>';
  }
  var treeN = 0;
  function iconHtml(o, px) { return o.icon === 'tree' ? treeSvg(px, ++treeN, px < 60) : esc(o.emoji); }

  function splash(o) {
    if (BUSY) return;
    var key = 'orbit_occ_' + o.campaign + '_' + today; if (get(key)) return badge(o);
    set(key, '1');
    var d = document.createElement('div'); d.id = 'ofSplash'; d.setAttribute('data-no-translate', ''); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', o.title);
    var flakes = '';
    if (!reduce && (o.icon === 'tree' || o.icon === 'fireworks' || o.icon === 'crescent' || o.icon === 'star' || o.icon === 'lantern')) {
      for (var i = 0; i < 26; i++) flakes += '<i style="left:' + Math.round(Math.random() * 100) + '%;animation-duration:' + (4 + Math.random() * 5).toFixed(1) + 's;animation-delay:' + (-Math.random() * 6).toFixed(1) + 's;' + (o.icon === 'tree' ? '' : 'background:#fcd535;width:4px;height:4px;') + '"></i>';
    }
    d.innerHTML = flakes + '<div class="ofIn"><div class="ofEmoji">' + iconHtml(o, 150) + '</div><div class="ofBrand">ORBIT</div><h2>' + esc(o.title) + '</h2>' + (o.line ? '<p>' + esc(o.line) + '</p>' : '<p>' + esc(o.name) + '</p>') + '<small>اضغط للمتابعة</small></div>';
    document.body.appendChild(d);
    requestAnimationFrame(function () { requestAnimationFrame(function () { d.classList.add('on'); }); });
    var closed = false;
    function close() { if (closed) return; closed = true; d.classList.remove('on'); setTimeout(function () { d.remove(); badge(o); }, 500); }
    d.addEventListener('click', close); d.addEventListener('touchmove', close, { passive: true }); d.addEventListener('wheel', close, { passive: true }); document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
    setTimeout(close, 3800);
  }

  function badge(o) {
    if (!HOME || document.getElementById('ofBadge')) return;
    var b = document.createElement('button'); b.id = 'ofBadge'; b.type = 'button'; b.setAttribute('data-no-translate', ''); b.setAttribute('aria-label', o.title); b.innerHTML = iconHtml(o, 30);
    b.addEventListener('click', function () {
      var t = document.getElementById('ofTip'); if (t) { t.remove(); return; }
      t = document.createElement('div'); t.id = 'ofTip'; t.setAttribute('data-no-translate', '');
      t.innerHTML = '<b style="color:#fcd535">' + esc(o.title) + '</b><br>' + esc(o.line || o.name) + '<br><span style="color:#9fb6c9;font-size:12px">— أسرة أوربت</span>';
      document.body.appendChild(t); setTimeout(function () { t && t.remove(); }, 6000);
    });
    document.body.appendChild(b);
    // fix121: the first move of the page (a finger or the mouse wheel) puts the tree away
    var y0 = window.scrollY;
    function away() {
      if (Math.abs(window.scrollY - y0) < 8 && arguments[0] && arguments[0].type === 'scroll') return;
      ['scroll', 'touchmove', 'wheel'].forEach(function (t) { window.removeEventListener(t, away); });
      var t = document.getElementById('ofTip'); if (t) t.remove();
      b.classList.add('ofGone'); setTimeout(function () { b.remove(); }, 400);
    }
    setTimeout(function () { ['scroll', 'touchmove', 'wheel'].forEach(function (t) { window.addEventListener(t, away, { passive: true }); }); }, 300);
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
