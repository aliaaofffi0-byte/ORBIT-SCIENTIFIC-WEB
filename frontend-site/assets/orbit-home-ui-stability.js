(function(){
  'use strict';

  const p = location.pathname || '/';
  if (p !== '/' && p !== '/index.html') return;

  if (window.__ORBIT_HOME_UI_STABILITY_V1) return;
  window.__ORBIT_HOME_UI_STABILITY_V1 = true;

  const nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  const nativeSetInterval = window.setInterval.bind(window);
  const nativeClearInterval = window.clearInterval.bind(window);
  const NativeMutationObserver = window.MutationObserver;

  const intervals = new Set();
  const observers = new Set();
  const inflight = new Map();

  let locked = false;

  /* Prevent fast repeated intervals */
  window.setInterval = function(fn, delay, ...args){
    const ms = Number(delay) || 0;

    if (locked && ms < 1500) {
      return 0;
    }

    const id = nativeSetInterval(fn, delay, ...args);

    if (ms < 1500) intervals.add(id);

    return id;
  };

  window.clearInterval = function(id){
    intervals.delete(id);
    return nativeClearInterval(id);
  };

  /* Track DOM observers */
  if (NativeMutationObserver) {
    window.MutationObserver = function(cb){
      const obs = new NativeMutationObserver(function(records, observer){
        if (locked) return;
        return cb(records, observer);
      });

      observers.add(obs);
      return obs;
    };

    window.MutationObserver.prototype = NativeMutationObserver.prototype;
  }

  /* Deduplicate same GET requests */
  if (nativeFetch) {
    window.fetch = function(input, init){
      try {
        const method = String((init && init.method) || 'GET').toUpperCase();

        if (method !== 'GET') {
          return nativeFetch(input, init);
        }

        const raw =
          typeof input === 'string'
            ? input
            : (input && input.url ? input.url : '');

        const u = new URL(raw || location.href, location.href);

        if (u.origin !== location.origin) {
          return nativeFetch(input, init);
        }

        const key = u.pathname + u.search;

        if (inflight.has(key)) {
          return inflight.get(key).then(r => r.clone());
        }

        const req = nativeFetch(input, init);

        inflight.set(key, req);

        req.finally(function(){
          setTimeout(function(){
            inflight.delete(key);
          }, 1200);
        });

        return req.then(r => r.clone());

      } catch (_) {
        return nativeFetch(input, init);
      }
    };
  }

  /* Lock unstable repeaters after page settles */
  function stabilize(){
    if (locked) return;

    locked = true;

    intervals.forEach(function(id){
      try { nativeClearInterval(id); } catch(_) {}
    });

    intervals.clear();

    observers.forEach(function(obs){
      try { obs.disconnect(); } catch(_) {}
    });

    observers.clear();

    document.documentElement.setAttribute(
      'data-orbit-home-ui-stable',
      '1'
    );

    console.log('[ORBIT HOME UI] STABLE');
  }

  if (document.readyState === 'complete') {
    setTimeout(stabilize, 5000);
  } else {
    window.addEventListener('load', function(){
      setTimeout(stabilize, 5000);
    }, {once:true});
  }

  console.log('[ORBIT HOME UI] GUARD LOADED');
})();
