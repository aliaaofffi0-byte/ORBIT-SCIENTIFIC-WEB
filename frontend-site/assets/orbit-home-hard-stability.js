(function () {
  'use strict';

  const path = location.pathname || '/';
  if (path !== '/' && path !== '/index.html') return;

  if (window.__ORBIT_HOME_HARD_STABILITY_V1) return;
  window.__ORBIT_HOME_HARD_STABILITY_V1 = true;

  const nativeSetInterval = window.setInterval.bind(window);
  const nativeClearInterval = window.clearInterval.bind(window);
  const nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  const NativeMutationObserver = window.MutationObserver;

  const fastIntervals = new Set();
  const observers = new Set();
  const inflight = new Map();

  window.__ORBIT_HOME_STABLE_LOCKED = false;

  /* ---------------------------------------
     1. Track rapid intervals on HOME only
  --------------------------------------- */
  window.setInterval = function (fn, delay, ...args) {
    const ms = Number(delay) || 0;

    if (window.__ORBIT_HOME_STABLE_LOCKED && ms < 1000) {
      return setTimeout(function () {
        try { fn(...args); } catch (_) {}
      }, 0);
    }

    const id = nativeSetInterval(fn, delay, ...args);

    if (ms < 1000) {
      fastIntervals.add(id);
    }

    return id;
  };

  window.clearInterval = function (id) {
    fastIntervals.delete(id);
    return nativeClearInterval(id);
  };

  /* ---------------------------------------
     2. Track MutationObservers on HOME only
  --------------------------------------- */
  if (NativeMutationObserver) {
    window.MutationObserver = function (callback) {
      const observer = new NativeMutationObserver(function (records, obs) {
        if (window.__ORBIT_HOME_STABLE_LOCKED) return;

        try {
          callback(records, obs);
        } catch (err) {
          console.error('[Orbit Home Stability observer]', err);
        }
      });

      observers.add(observer);
      return observer;
    };

    window.MutationObserver.prototype = NativeMutationObserver.prototype;
  }

  /* ---------------------------------------
     3. Deduplicate HOME API storms
  --------------------------------------- */
  if (nativeFetch) {
    window.fetch = function (input, init) {
      try {
        const method =
          String((init && init.method) || 'GET').toUpperCase();

        const raw =
          typeof input === 'string'
            ? input
            : (input && input.url ? input.url : '');

        const u = new URL(raw || location.href, location.href);

        const protectedRequest =
          method === 'GET' &&
          u.origin === location.origin &&
          (
            u.pathname === '/' ||
            u.pathname === '/index.html' ||
            u.pathname === '/api/auth/me' ||
            u.pathname === '/api/career/status' ||
            u.pathname === '/api/content/instructors'
          );

        if (!protectedRequest) {
          return nativeFetch(input, init);
        }

        const key = method + ':' + u.pathname;

        if (inflight.has(key)) {
          return inflight.get(key).then(r => r.clone());
        }

        const promise = nativeFetch(input, init);

        inflight.set(key, promise);

        promise.finally(function () {
          setTimeout(function () {
            inflight.delete(key);
          }, 1200);
        });

        return promise.then(r => r.clone());

      } catch (_) {
        return nativeFetch(input, init);
      }
    };
  }

  /* ---------------------------------------
     4. Final HOME stability lock
  --------------------------------------- */
  function lockHome() {
    if (window.__ORBIT_HOME_STABLE_LOCKED) return;

    window.__ORBIT_HOME_STABLE_LOCKED = true;

    fastIntervals.forEach(function (id) {
      try { nativeClearInterval(id); } catch (_) {}
    });

    fastIntervals.clear();

    observers.forEach(function (observer) {
      try { observer.disconnect(); } catch (_) {}
    });

    observers.clear();

    document.documentElement.setAttribute(
      'data-orbit-home-stable',
      '1'
    );

    console.log('[ORBIT HOME] HARD STABILITY LOCK: ACTIVE');
  }

  if (document.readyState === 'complete') {
    setTimeout(lockHome, 4000);
  } else {
    window.addEventListener(
      'load',
      function () {
        setTimeout(lockHome, 4000);
      },
      { once: true }
    );
  }

  console.log('[ORBIT HOME] HARD STABILITY GUARD: LOADED');
})();
