/* fix99: discourage recording of paid lectures.
 * No website can make screen recording impossible (a second phone can always film the screen), so this does
 * what can be done on our side:
 *  - a moving watermark with the platform's name (and, fainter, the account number) over the video, so any recording
 *    shows who leaked it;
 *  - the video's own full-screen button is replaced by ours, which keeps the watermark in full screen;
 *  - the watermark comes back if someone removes it in the browser tools, and the video is covered if the
 *    watermark cannot be shown.
 * Hardware DRM (Bunny MediaCage Enterprise: Widevine/FairPlay) can additionally turn recordings black on
 * supported devices; it is switched on in the Bunny account, not here. */
(function () {
  'use strict';
  var me = null, timer = null;

  // fix107: the mark shows the platform's name. The second, fainter mark keeps only the account
  // number (no name or e-mail), so a leaked recording can still be traced to an account.
  function label(faint) {
    if (!me) return '';
    var name = ((me.firstName || me.first_name || '') + ' ' + (me.lastName || me.last_name || '')).trim() || me.email || '';
    return faint ? 'orbitiraq.com · #' + me.id : 'Orbit platform' + (name ? ' · ' + name : ''); // fix109: platform + student name
  }

  function css() {
    if (document.getElementById('orbitGuardCss')) return;
    var st = document.createElement('style'); st.id = 'orbitGuardCss';
    st.textContent =
      '.orbit-wm{position:absolute;z-index:5;pointer-events:none;user-select:none;-webkit-user-select:none;white-space:nowrap;direction:ltr;font:700 clamp(10px,1.6vw,15px)/1.3 Tahoma,Arial,sans-serif;color:rgba(255,255,255,.42);text-shadow:0 0 3px rgba(0,0,0,.65);transition:top 1.2s ease,left 1.2s ease}' +
      '.orbit-wm.faint{color:rgba(255,255,255,.16);font-size:clamp(9px,1.2vw,12px);transform:rotate(-18deg)}' +
      '.orbit-fs{position:absolute;z-index:6;top:8px;left:8px;width:36px;height:36px;border:0;border-radius:10px;background:rgba(0,0,0,.45);color:#fff;font-size:18px;cursor:pointer;display:grid;place-items:center}' +
      '.orbit-fs:hover{background:rgba(0,0,0,.7)}' +
      '.orbit-guard-wrap.orbit-pseudo-fs{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;padding-top:0!important;z-index:2147483000!important;background:#000!important}' +
      '.orbit-guard-wrap:fullscreen{padding-top:0!important;width:100%!important;height:100%!important}' +
      '.orbit-guard-wrap:-webkit-full-screen{padding-top:0!important;width:100%!important;height:100%!important}' +
      '.orbit-cover{position:absolute;inset:0;z-index:7;background:#000;color:#fff;display:grid;place-items:center;font:700 15px Tahoma,Arial,sans-serif;text-align:center;padding:20px}';
    document.head.appendChild(st);
  }

  function place(el, wrap) {
    var w = wrap.clientWidth || 640, h = wrap.clientHeight || 360;
    var ew = el.offsetWidth || 260, eh = el.offsetHeight || 20;
    el.style.left = Math.max(6, Math.random() * (w - ew - 12)) + 'px';
    el.style.top = Math.max(6, Math.random() * (h - eh - 12)) + 'px';
  }

  function guard(wrap) {
    if (!me) return;
    var iframe = wrap.querySelector('iframe'); if (!iframe) return;
    if (wrap.classList.contains('orbit-guard-wrap')) return; // already done (tick keeps it fresh); avoids an observer loop
    wrap.classList.add('orbit-guard-wrap');
    // the player's own full screen would leave the watermark behind: use ours instead
    ['allowfullscreen', 'webkitallowfullscreen', 'mozallowfullscreen'].forEach(function (a) { iframe.removeAttribute(a); });
    iframe.setAttribute('allow', (iframe.getAttribute('allow') || '').replace(/fullscreen;?/g, '').replace(/picture-in-picture;?/g, ''));
    var a = wrap.querySelector('.orbit-wm:not(.faint)');
    if (!a) { a = document.createElement('div'); a.className = 'orbit-wm'; a.setAttribute('aria-hidden', 'true'); a.setAttribute('data-no-translate', ''); wrap.appendChild(a); }
    var b = wrap.querySelector('.orbit-wm.faint');
    if (!b) { b = document.createElement('div'); b.className = 'orbit-wm faint'; b.setAttribute('aria-hidden', 'true'); b.setAttribute('data-no-translate', ''); wrap.appendChild(b); }
    a.textContent = label(false); b.textContent = label(true);
    place(a, wrap); place(b, wrap);
    if (!wrap.querySelector('.orbit-fs')) {
      var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'orbit-fs'; btn.title = 'ملء الشاشة'; btn.setAttribute('aria-label', 'ملء الشاشة'); btn.textContent = '⛶';
      btn.onclick = function () {
        var fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        if (fsEl || wrap.classList.contains('orbit-pseudo-fs')) {
          if (fsEl) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
          wrap.classList.remove('orbit-pseudo-fs'); return;
        }
        var req = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
        if (req) { try { var p = req.call(wrap); if (p && p.catch) p.catch(function () { wrap.classList.add('orbit-pseudo-fs'); }); } catch (e) { wrap.classList.add('orbit-pseudo-fs'); } }
        else wrap.classList.add('orbit-pseudo-fs'); // iPhone: the page itself fills the screen
        try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(function () {}); } catch (e) {}
      };
      wrap.appendChild(btn);
    }
  }

  function scan() {
    var box = document.getElementById('playerBox'); if (!box) return;
    var wraps = [].filter.call(box.querySelectorAll('div'), function (d) { return d.querySelector(':scope > iframe[src*="mediadelivery"], :scope > iframe:not([src])'); });
    wraps.forEach(guard);
  }

  function tick() {
    var box = document.getElementById('playerBox'); if (!box) return;
    [].forEach.call(box.querySelectorAll('.orbit-guard-wrap'), function (wrap) {
      var marks = wrap.querySelectorAll('.orbit-wm');
      // someone removed or hid the watermark in the browser tools: cover the video until the page is reloaded
      var broken = marks.length < 2 || [].some.call(marks, function (m) { var s = getComputedStyle(m); return s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05 || !m.textContent; });
      if (broken && !wrap.querySelector('.orbit-cover')) {
        var c = document.createElement('div'); c.className = 'orbit-cover'; c.textContent = 'تم إيقاف العرض. حدّث الصفحة لمتابعة المشاهدة.';
        wrap.appendChild(c); return;
      }
      [].forEach.call(marks, function (m) { m.textContent = label(m.classList.contains('faint')); place(m, wrap); });
    });
  }

  function start() {
    css();
    fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      me = d && d.user; if (!me) return;
      scan();
      var box = document.getElementById('playerBox');
      if (box) new MutationObserver(function (list) { if (list.some(function (m) { return [].some.call(m.addedNodes, function (n) { return n.nodeType === 1 && !(n.classList && (n.classList.contains('orbit-wm') || n.classList.contains('orbit-fs') || n.classList.contains('orbit-cover'))); }); })) scan(); }).observe(box, { childList: true, subtree: true });
      if (!timer) timer = setInterval(tick, 12000);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') [].forEach.call(document.querySelectorAll('.orbit-pseudo-fs'), function (w) { w.classList.remove('orbit-pseudo-fs'); }); });
    }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
