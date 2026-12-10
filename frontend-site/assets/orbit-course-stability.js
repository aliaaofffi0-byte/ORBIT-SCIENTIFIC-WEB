(function(){
  'use strict';

  const path = location.pathname || '';
  if (path !== '/course.html' && !path.endsWith('/course.html')) return;

  if (window.__ORBIT_COURSE_STABILITY_V1) return;
  window.__ORBIT_COURSE_STABILITY_V1 = true;

  let userActiveUntil = 0;
  let settled = false;

  function markUser(){
    userActiveUntil = Date.now() + 3000;
  }

  function userActive(){
    return Date.now() < userActiveUntil;
  }

  ['wheel','touchstart','pointerdown','keydown','click']
    .forEach(function(ev){
      window.addEventListener(ev, markUser, {
        passive:true,
        capture:true
      });
    });

  /* =========================================
     VISUAL STABILITY — COURSE ONLY
     ========================================= */

  const style = document.createElement('style');
  style.id = 'orbit-course-stability-style';

  style.textContent = `
    html[data-orbit-course-stable="1"],
    html[data-orbit-course-stable="1"] body {
      scroll-behavior:auto !important;
      overflow-anchor:none !important;
    }

    html[data-orbit-course-stable="1"] *,
    html[data-orbit-course-stable="1"] *::before,
    html[data-orbit-course-stable="1"] *::after {
      animation:none !important;
      transition:none !important;
    }

    html[data-orbit-course-stable="1"] img,
    html[data-orbit-course-stable="1"] video,
    html[data-orbit-course-stable="1"] iframe {
      max-width:100% !important;
    }
  `;

  (document.head || document.documentElement).appendChild(style);

  /* =========================================
     BLOCK BACKGROUND SCROLL JUMPS
     BUT KEEP REAL USER SCROLL WORKING
     ========================================= */

  const nativeScrollTo = window.scrollTo.bind(window);
  const nativeScrollBy = window.scrollBy.bind(window);

  window.scrollTo = function(){
    if (settled && !userActive()) {
      console.warn('[Orbit Course] background scrollTo blocked');
      return;
    }
    return nativeScrollTo.apply(window, arguments);
  };

  window.scrollBy = function(){
    if (settled && !userActive()) {
      console.warn('[Orbit Course] background scrollBy blocked');
      return;
    }
    return nativeScrollBy.apply(window, arguments);
  };

  if (Element.prototype.scrollIntoView) {
    const nativeScrollIntoView =
      Element.prototype.scrollIntoView;

    Element.prototype.scrollIntoView = function(){
      if (settled && !userActive()) {
        console.warn('[Orbit Course] background scrollIntoView blocked');
        return;
      }

      return nativeScrollIntoView.apply(this, arguments);
    };
  }

  /* =========================================
     DEDUPLICATE IDENTICAL GET REQUESTS ONLY
     POST/PROGRESS/QUIZ WRITES ARE UNTOUCHED
     ========================================= */

  if (window.fetch) {
    const nativeFetch = window.fetch.bind(window);
    const inflight = new Map();

    window.fetch = function(input, init){
      try {
        const method =
          String((init && init.method) || 'GET').toUpperCase();

        if (method !== 'GET') {
          return nativeFetch(input, init);
        }

        const raw =
          typeof input === 'string'
            ? input
            : (input && input.url ? input.url : '');

        const url =
          new URL(raw || location.href, location.href);

        if (url.origin !== location.origin) {
          return nativeFetch(input, init);
        }

        const key =
          method + ':' + url.pathname + url.search;

        if (inflight.has(key)) {
          return inflight.get(key).then(r => r.clone());
        }

        const request = nativeFetch(input, init);

        inflight.set(key, request);

        request.finally(function(){
          setTimeout(function(){
            inflight.delete(key);
          }, 1200);
        });

        return request.then(r => r.clone());

      } catch (_) {
        return nativeFetch(input, init);
      }
    };
  }

  /* =========================================
     SETTLE AFTER INITIAL COURSE RENDER
     ========================================= */

  function lock(){
    if (settled) return;

    settled = true;

    document.documentElement.setAttribute(
      'data-orbit-course-stable',
      '1'
    );

    console.log('[ORBIT COURSE STABILITY] LOCKED');
  }

  if (document.readyState === 'complete') {
    setTimeout(lock, 3500);
  } else {
    window.addEventListener('load', function(){
      setTimeout(lock, 3500);
    }, {once:true});
  }

  setTimeout(lock, 6500);

  console.log('[ORBIT COURSE STABILITY] ARMED');
})();
