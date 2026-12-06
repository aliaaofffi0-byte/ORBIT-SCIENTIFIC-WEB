(function () {
  'use strict';

  if (window.__ORBIT_STABILITY_GUARD_LOADED) return;
  window.__ORBIT_STABILITY_GUARD_LOADED = true;

  /* =====================================================
     1) Deduplicate identical GET requests for a short time
     ===================================================== */
  if (window.fetch && !window.__ORBIT_FETCH_STABILITY_V1) {
    window.__ORBIT_FETCH_STABILITY_V1 = true;

    const nativeFetch = window.fetch.bind(window);
    const inflight = new Map();

    window.fetch = function(input, init) {
      try {
        const method = String((init && init.method) || 'GET').toUpperCase();
        const url = typeof input === 'string'
          ? input
          : (input && input.url ? input.url : '');

        const dedupe =
          method === 'GET' &&
          (
            url.includes('/api/auth/me') ||
            url.includes('/api/career/status') ||
            url.includes('/api/content/instructors')
          );

        if (!dedupe) {
          return nativeFetch(input, init);
        }

        const key = method + '::' + url;

        if (inflight.has(key)) {
          return inflight.get(key).then(r => r.clone());
        }

        const p = nativeFetch(input, init)
          .then(r => {
            setTimeout(() => inflight.delete(key), 250);
            return r;
          })
          .catch(err => {
            inflight.delete(key);
            throw err;
          });

        inflight.set(key, p);

        return p.then(r => r.clone());

      } catch (_) {
        return nativeFetch(input, init);
      }
    };
  }

  /* =====================================================
     2) Prevent accidental rapid same-page reload storms
     ===================================================== */
  try {
    const key = '__orbit_page_boot_' + location.pathname;
    const now = Date.now();
    const previous = Number(sessionStorage.getItem(key) || 0);

    sessionStorage.setItem(key, String(now));

    if (previous && (now - previous) < 350) {
      console.warn('[Orbit Stability] rapid page boot detected');
    }
  } catch (_) {}

  /* =====================================================
     3) Global one-time boot helper for future scripts
     ===================================================== */
  window.OrbitRunOnce = window.OrbitRunOnce || function(name, fn) {
    const key = '__orbit_once_' + String(name);

    if (window[key]) return false;

    window[key] = true;

    try {
      fn();
      return true;
    } catch (err) {
      window[key] = false;
      throw err;
    }
  };

  console.log('[Orbit Stability Guard] active');
})();
