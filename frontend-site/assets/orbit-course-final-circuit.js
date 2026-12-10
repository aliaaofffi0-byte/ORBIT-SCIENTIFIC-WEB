(function(){
  'use strict';

  const path = location.pathname || '';
  if (path !== '/course.html' && !path.endsWith('/course.html')) return;

  if (window.__ORBIT_COURSE_FINAL_CIRCUIT_V1) return;
  window.__ORBIT_COURSE_FINAL_CIRCUIT_V1 = true;

  const NativeMO = window.MutationObserver;

  const nativeSetInterval = window.setInterval.bind(window);
  const nativeClearInterval = window.clearInterval.bind(window);

  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeClearTimeout = window.clearTimeout.bind(window);

  const intervals = new Map();
  const timeouts = new Map();
  const observers = new Map();

  let locked = false;
  let userActiveUntil = 0;

  function markUser(){
    userActiveUntil = Date.now() + 4000;
  }

  function userActive(){
    return Date.now() < userActiveUntil;
  }

  [
    'click',
    'pointerdown',
    'touchstart',
    'wheel',
    'keydown',
    'input'
  ].forEach(function(ev){
    window.addEventListener(
      ev,
      markUser,
      {
        capture:true,
        passive:true
      }
    );
  });

  /* ==================================================
     TRACK FAST INTERVALS
     ================================================== */

  window.setInterval = function(fn, delay, ...args){

    const ms = Number(delay) || 0;

    if (
      locked &&
      ms < 1500 &&
      !userActive()
    ) {
      console.warn(
        '[Orbit Course] blocked background interval',
        ms
      );

      return 0;
    }

    const id =
      nativeSetInterval(
        fn,
        delay,
        ...args
      );

    intervals.set(
      id,
      {
        delay:ms,
        created:Date.now()
      }
    );

    return id;
  };

  window.clearInterval = function(id){

    intervals.delete(id);

    return nativeClearInterval(id);
  };


  /* ==================================================
     TRACK RAPID TIMEOUT CHAINS
     ================================================== */

  window.setTimeout = function(fn, delay, ...args){

    const ms = Number(delay) || 0;

    if (
      locked &&
      ms < 300 &&
      !userActive()
    ) {
      console.warn(
        '[Orbit Course] blocked rapid timeout',
        ms
      );

      return 0;
    }

    let id;

    const wrapped = function(){

      timeouts.delete(id);

      try {

        if (typeof fn === 'function') {
          return fn(...args);
        }

        return undefined;

      } catch(err) {

        console.error(
          '[Orbit Course timeout]',
          err
        );
      }
    };

    id =
      nativeSetTimeout(
        wrapped,
        delay
      );

    timeouts.set(
      id,
      {
        delay:ms,
        created:Date.now()
      }
    );

    return id;
  };

  window.clearTimeout = function(id){

    timeouts.delete(id);

    return nativeClearTimeout(id);
  };


  /* ==================================================
     TRACK MUTATION OBSERVERS
     ================================================== */

  if (NativeMO) {

    window.MutationObserver =
      function(callback){

        const meta = {
          calls:0,
          records:0,
          created:Date.now()
        };

        const observer =
          new NativeMO(
            function(records, instance){

              meta.calls++;
              meta.records += records.length;

              if (
                locked &&
                !userActive() &&
                (
                  meta.calls > 12 ||
                  meta.records > 180
                )
              ) {

                try {
                  instance.disconnect();
                } catch(_) {}

                console.warn(
                  '[Orbit Course] hot observer disconnected'
                );

                return;
              }

              try {

                callback(
                  records,
                  instance
                );

              } catch(err) {

                console.error(
                  '[Orbit Course observer]',
                  err
                );
              }
            }
          );

        observers.set(
          observer,
          meta
        );

        return observer;
      };

    window.MutationObserver.prototype =
      NativeMO.prototype;
  }


  /* ==================================================
     STABILITY LOCK
     ================================================== */

  function lockCourse(){

    if (locked) return;

    /*
      Do not freeze while the user is actively clicking,
      scrolling, watching controls, etc.
    */
    if (userActive()) {
      nativeSetTimeout(
        lockCourse,
        1200
      );
      return;
    }

    locked = true;

    /*
      Kill only rapid background intervals.
      Longer timers remain available.
    */
    intervals.forEach(
      function(meta, id){

        if (meta.delay < 1500) {

          try {
            nativeClearInterval(id);
          } catch(_) {}

          intervals.delete(id);
        }
      }
    );

    /*
      Remove only rapid pending timeout chains.
    */
    timeouts.forEach(
      function(meta, id){

        if (meta.delay < 300) {

          try {
            nativeClearTimeout(id);
          } catch(_) {}

          timeouts.delete(id);
        }
      }
    );

    /*
      Disconnect only observers that behaved abnormally.
    */
    observers.forEach(
      function(meta, observer){

        if (
          meta.calls > 12 ||
          meta.records > 180
        ) {

          try {
            observer.disconnect();
          } catch(_) {}
        }
      }
    );

    document.documentElement
      .setAttribute(
        'data-orbit-course-final-stable',
        '1'
      );

    /*
      Stop visual bouncing without touching iframe/video.
    */
    const style =
      document.createElement('style');

    style.id =
      'orbit-course-final-stable-style';

    style.textContent = `
      html[data-orbit-course-final-stable="1"],
      html[data-orbit-course-final-stable="1"] body {
        scroll-behavior:auto !important;
        overflow-anchor:none !important;
      }

      html[data-orbit-course-final-stable="1"] main *,
      html[data-orbit-course-final-stable="1"] .course-content *,
      html[data-orbit-course-final-stable="1"] .course-layout * {
        transition-duration:0s !important;
      }
    `;

    document.head.appendChild(style);

    console.warn(
      '[ORBIT COURSE FINAL CIRCUIT] STABLE'
    );
  }


  /* ==================================================
     WAIT UNTIL COURSE CONTENT EXISTS
     ================================================== */

  function waitForContent(){

    let checks = 0;

    const waiter =
      nativeSetInterval(
        function(){

          checks++;

          const iframe =
            document.querySelector(
              'iframe'
            );

          const video =
            document.querySelector(
              'video'
            );

          const substantialText =
            (document.body.innerText || '')
              .trim()
              .length > 500;

          if (
            iframe ||
            video ||
            substantialText ||
            checks >= 80
          ) {

            nativeClearInterval(
              waiter
            );

            /*
              Give original course scripts time
              to finish rendering details/videos.
            */
            nativeSetTimeout(
              lockCourse,
              3000
            );
          }

        },
        100
      );
  }

  if (document.readyState === 'loading') {

    document.addEventListener(
      'DOMContentLoaded',
      waitForContent,
      {once:true}
    );

  } else {

    waitForContent();
  }

  /*
    Absolute failsafe.
  */
  nativeSetTimeout(
    lockCourse,
    12000
  );

  console.log(
    '[ORBIT COURSE FINAL CIRCUIT] ARMED'
  );

})();
