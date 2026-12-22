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

  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var p = pathOf(input);
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (p && method === 'GET' && WHOAMI.test(p) && isGuest()) {
      return Promise.resolve(new Response('{"error":"unauthorized","message":"يجب تسجيل الدخول"}', { status: 401, headers: { 'Content-Type': 'application/json' } }));
    }
    return nativeFetch(input, init).then(function (res) {
      if (p) {
        if (res.status === 401 && method === 'GET' && WHOAMI.test(p)) setGuest(true);
        else if (res.ok && (WHOAMI.test(p) || (method === 'POST' && SIGNIN.test(p)))) setGuest(false);
      }
      return res;
    });
  };
})();
