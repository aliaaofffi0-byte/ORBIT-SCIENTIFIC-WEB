/* fix88: quiet "who am I?" checks for visitors.
 * Many page scripts ask the server for the signed-in user (/api/auth/me, account, wallet…).
 * For a visitor every one of them answers 401, and the browser prints each 401 as a red console
 * error. Once the server has said "not signed in", this file answers those same checks with the
 * same 401 locally (no request, no red line) until the person signs in again.
 * Nothing changes for signed-in users, and no permission is decided here: the server still
 * checks every real request. Must load before the other scripts (first in <head>). */
(function () {
  'use strict';
  if (window.__orbitQuietAuth || !window.fetch) return;
  window.__orbitQuietAuth = true;

  var MARK = 'orbit_guest';
  var WHOAMI = /^\/api\/(auth\/me|account-center\/me|wallet\/(mine|referrals)|content\/(instructor-portal\/me|p2p\/me)|subscriptions\/mine|membership\/mine)$/;
  var SIGNIN = /^\/api\/auth\/(login|verify-email|2fa\/[a-z-]+|register)$/;

  function isGuest() { return document.cookie.split('; ').indexOf(MARK + '=1') >= 0; }
  function setGuest(on) {
    document.cookie = MARK + '=' + (on ? '1; max-age=86400' : '; max-age=0') + '; path=/; samesite=lax' + (location.protocol === 'https:' ? '; secure' : '');
  }
  function pathOf(input) {
    try { var u = new URL(typeof input === 'string' ? input : (input && input.url) || '', location.href); return u.origin === location.origin ? u.pathname : null; } catch (e) { return null; }
  }

  // fix98: tell the student why this phone was signed out (another phone signed in to the same account)
  function elsewhere(msg) {
    try { if (sessionStorage.getItem('orbit_elsewhere_shown')) return; sessionStorage.setItem('orbit_elsewhere_shown', '1'); } catch (e) {}
    var show = function () {
      if (document.getElementById('orbitElsewhere')) return;
      var d = document.createElement('div'); d.id = 'orbitElsewhere'; d.setAttribute('role', 'alert'); d.setAttribute('data-no-translate', '');
      d.style.cssText = 'position:fixed;top:12px;left:12px;right:12px;z-index:2147483600;max-width:560px;margin:0 auto;padding:14px 16px;border-radius:14px;background:#fff7e0;border:1.5px solid #f0b90b;color:#5c4000;font:600 14px/1.8 Tahoma,Arial,sans-serif;direction:rtl;box-shadow:0 14px 40px rgba(0,0,0,.18)';
      d.innerHTML = '<b style="display:block;font-size:15px;margin-bottom:4px">📱 خرجت من هذا الجهاز</b><span></span><div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><a href="/login.html" style="padding:8px 14px;border-radius:10px;background:#f0b90b;color:#181a20;text-decoration:none;font-weight:900">سجّل الدخول من جديد</a><button type="button" style="padding:8px 14px;border-radius:10px;border:1px solid #e0c27a;background:#fff;cursor:pointer;font:inherit">إغلاق</button></div>';
      d.querySelector('span').textContent = msg || 'تم تسجيل الدخول إلى حسابك من جهاز آخر.';
      d.querySelector('button').onclick = function () { d.remove(); };
      document.body.appendChild(d);
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }

  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var p = pathOf(input);
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (p && method === 'GET' && WHOAMI.test(p) && isGuest()) {
      return Promise.resolve(new Response('{"error":"unauthorized","message":"يجب تسجيل الدخول"}', { status: 401, headers: { 'Content-Type': 'application/json' } }));
    }
    return nativeFetch(input, init).then(function (res) {
      if (p) {
        if (res.status === 401 && method === 'GET' && WHOAMI.test(p)) {
          setGuest(true);
          if (p === '/api/auth/me') res.clone().json().then(function (d) { if (d && d.error === 'signed_in_elsewhere') elsewhere(d.message); }).catch(function () {});
        }
        else if (res.ok && (WHOAMI.test(p) || (method === 'POST' && SIGNIN.test(p)))) { setGuest(false); if (method === 'POST') { try { sessionStorage.removeItem('orbit_elsewhere_shown'); } catch (e) {} } }
      }
      return res;
    });
  };
})();
