(function(){
  'use strict';

  const p = location.pathname || '';
  if (p !== '/course.html' && !p.endsWith('/course.html')) return;

  if (window.__ORBIT_COURSE_HARD_FREEZE_V1) return;
  window.__ORBIT_COURSE_HARD_FREEZE_V1 = true;

  const NativeMO = window.MutationObserver;

  const nativeSetInterval = window.setInterval.bind(window);
  const nativeClearInterval = window.clearInterval.bind(window);

  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeClearTimeout = window.clearTimeout.bind(window);

  const nativeRAF = window.requestAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : null;

  const nativeCancelRAF = window.cancelAnimationFrame
    ? window.cancelAnimationFrame.bind(window)
    : null;

  const intervals = new Set();
  const timeouts = new Set();
  const observers = new Set();
  const rafs = new Set();

  let frozen = false;
  let userUntil = 0;

  function markUser(){
    userUntil = Date.now() + 2500;
  }

  function userActive(){
    return Date.now() < userUntil;
  }

  [
    'click',
    'pointerdown',
    'touchstart',
    'wheel',
    'keydown',
    'input'
  ].forEach(function(ev){
    window.addEventListener(ev, markUser, {
      capture:true,
      passive:true
    });
  });

  /* =========================
     TRACK ALL INTERVALS
     ========================= */
  window.setInterval = function(fn, delay, ...args){
    if (frozen) return 0;

    const id = nativeSetInterval(fn, delay, ...args);
    intervals.add(id);

    return id;
  };

  window.clearInterval = function(id){
    intervals.delete(id);
    return nativeClearInterval(id);
  };

  /* =========================
     TRACK TIMEOUTS
     ========================= */
  window.setTimeout = function(fn, delay, ...args){
    const ms = Number(delay) || 0;

    if (frozen && ms < 1000) return 0;

    let id;

    const wrapped = function(){
      timeouts.delete(id);

      if (typeof fn === 'function') {
        return fn(...args);
      }

      return (console.warn('[Orbit] string timer ignored'), undefined);
    };

    id = nativeSetTimeout(wrapped, delay);
    timeouts.add(id);

    return id;
  };

  window.clearTimeout = function(id){
    timeouts.delete(id);
    return nativeClearTimeout(id);
  };

  /* =========================
     TRACK ALL OBSERVERS
     ========================= */
  if (NativeMO) {
    window.MutationObserver = function(cb){
      const observer = new NativeMO(function(records, instance){
        if (frozen) return;

        try {
          cb(records, instance);
        } catch(e){
          console.error('[Orbit Course Observer]', e);
        }
      });

      observers.add(observer);
      return observer;
    };

    window.MutationObserver.prototype = NativeMO.prototype;
  }

  /* =========================
     TRACK RAF
     ========================= */
  if (nativeRAF) {
    window.requestAnimationFrame = function(cb){
      if (frozen) return 0;

      let id;

      id = nativeRAF(function(ts){
        rafs.delete(id);
        cb(ts);
      });

      rafs.add(id);
      return id;
    };
  }

  if (nativeCancelRAF) {
    window.cancelAnimationFrame = function(id){
      rafs.delete(id);
      return nativeCancelRAF(id);
    };
  }

  /* =========================
     BLOCK BACKGROUND SCROLL
     ========================= */
  const nativeScrollTo = window.scrollTo.bind(window);
  const nativeScrollBy = window.scrollBy.bind(window);

  window.scrollTo = function(){
    if (frozen && !userActive()) return;
    return nativeScrollTo.apply(window, arguments);
  };

  window.scrollBy = function(){
    if (frozen && !userActive()) return;
    return nativeScrollBy.apply(window, arguments);
  };

  if (Element.prototype.scrollIntoView) {
    const nativeSIV = Element.prototype.scrollIntoView;

    Element.prototype.scrollIntoView = function(){
      if (frozen && !userActive()) return;
      return nativeSIV.apply(this, arguments);
    };
  }

  /* =========================
     FINAL HARD FREEZE
     ========================= */
  function freezeCourse(){
    if (frozen) return;

    /*
      لا نقفل أثناء استخدام المستخدم للواجهة.
    */
    if (userActive()) {
      nativeSetTimeout(freezeCourse, 1200);
      return;
    }

    frozen = true;

    intervals.forEach(function(id){
      try { nativeClearInterval(id); } catch(_) {}
    });
    intervals.clear();

    timeouts.forEach(function(id){
      try { nativeClearTimeout(id); } catch(_) {}
    });
    timeouts.clear();

    observers.forEach(function(obs){
      try { obs.disconnect(); } catch(_) {}
    });
    observers.clear();

    if (nativeCancelRAF) {
      rafs.forEach(function(id){
        try { nativeCancelRAF(id); } catch(_) {}
      });
      rafs.clear();
    }

    document.documentElement.setAttribute(
      'data-orbit-course-hard-frozen',
      '1'
    );

    const style = document.createElement('style');
    style.id = 'orbit-course-hard-freeze-style';

    style.textContent = `
      html[data-orbit-course-hard-frozen="1"],
      html[data-orbit-course-hard-frozen="1"] body {
        scroll-behavior:auto !important;
        overflow-anchor:none !important;
      }

      html[data-orbit-course-hard-frozen="1"] *,
      html[data-orbit-course-hard-frozen="1"] *::before,
      html[data-orbit-course-hard-frozen="1"] *::after {
        animation:none !important;
        transition:none !important;
      }

      html[data-orbit-course-hard-frozen="1"] iframe,
      html[data-orbit-course-hard-frozen="1"] video {
        pointer-events:auto !important;
      }
    `;

    document.head.appendChild(style);

    console.warn(
      '[ORBIT COURSE HARD FREEZE] ACTIVE'
    );
  }

  /* =========================
     WAIT FOR REAL COURSE CONTENT
     ========================= */
  function waitForCourse(){
    let tries = 0;

    const waiter = nativeSetInterval(function(){
      tries++;

      const iframe = document.querySelector('iframe');
      const video = document.querySelector('video');

      const bodyText =
        (document.body.innerText || '').trim();

      const contentReady =
        bodyText.length > 700;

      if (
        iframe ||
        video ||
        contentReady ||
        tries >= 100
      ) {
        nativeClearInterval(waiter);

        /*
          نخلي السكربتات الأصلية تكمل تحميل
          التفاصيل والمحاضرات أولاً.
        */
        nativeSetTimeout(
          freezeCourse,
          3500
        );
      }
    },100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      waitForCourse,
      {once:true}
    );
  } else {
    waitForCourse();
  }

  /*
    Failsafe نهائي بعد 12 ثانية.
  */
  nativeSetTimeout(
    freezeCourse,
    12000
  );

  console.log(
    '[ORBIT COURSE HARD FREEZE] ARMED'
  );
})();
