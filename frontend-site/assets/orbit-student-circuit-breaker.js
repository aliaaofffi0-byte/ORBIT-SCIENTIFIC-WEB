(function () {
  'use strict';

  const path = location.pathname || '';

  if (
    path !== '/student.html' &&
    !path.endsWith('/student.html')
  ) return;

  if (window.__ORBIT_STUDENT_CIRCUIT_BREAKER_V1) return;
  window.__ORBIT_STUDENT_CIRCUIT_BREAKER_V1 = true;

  const NativeMO = window.MutationObserver;

  const nativeSetInterval =
    window.setInterval.bind(window);

  const nativeClearInterval =
    window.clearInterval.bind(window);

  const nativeSetTimeout =
    window.setTimeout.bind(window);

  const nativeClearTimeout =
    window.clearTimeout.bind(window);

  const nativeRAF =
    window.requestAnimationFrame
      ? window.requestAnimationFrame.bind(window)
      : null;

  const nativeCancelRAF =
    window.cancelAnimationFrame
      ? window.cancelAnimationFrame.bind(window)
      : null;

  const nativeFetch =
    window.fetch
      ? window.fetch.bind(window)
      : null;

  const intervals = new Map();
  const timeouts = new Map();
  const observers = new Map();
  const rafs = new Set();
  const inflight = new Map();

  let circuitOpen = false;
  let userActivityUntil = 0;

  function markUserActivity() {
    userActivityUntil = Date.now() + 3000;
  }

  function userActive() {
    return Date.now() < userActivityUntil;
  }

  [
    'click',
    'touchstart',
    'pointerdown',
    'keydown',
    'input'
  ].forEach(function (eventName) {
    window.addEventListener(
      eventName,
      markUserActivity,
      {
        passive: true,
        capture: true
      }
    );
  });

  /* =====================================================
     FAST INTERVAL CONTROL
     ===================================================== */

  window.setInterval = function (fn, delay, ...args) {

    const ms = Number(delay) || 0;

    if (
      circuitOpen &&
      ms < 1500 &&
      !userActive()
    ) {
      console.warn(
        '[Orbit Student Circuit] interval blocked:',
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
        delay: ms,
        created: Date.now()
      }
    );

    return id;
  };

  window.clearInterval = function (id) {

    intervals.delete(id);

    return nativeClearInterval(id);
  };

  /* =====================================================
     RAPID TIMEOUT CHAIN CONTROL
     ===================================================== */

  window.setTimeout = function (fn, delay, ...args) {

    const ms = Number(delay) || 0;

    if (
      circuitOpen &&
      ms < 400 &&
      !userActive()
    ) {
      console.warn(
        '[Orbit Student Circuit] rapid timeout blocked:',
        ms
      );

      return 0;
    }

    let id;

    const wrapped = function () {

      timeouts.delete(id);

      try {

        if (typeof fn === 'function') {
          return fn(...args);
        }

        return (console.warn('[Orbit] string timer ignored'), undefined);

      } catch (err) {

        console.error(
          '[Orbit Student timeout]',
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
        delay: ms,
        created: Date.now()
      }
    );

    return id;
  };

  window.clearTimeout = function (id) {

    timeouts.delete(id);

    return nativeClearTimeout(id);
  };

  /* =====================================================
     MUTATION OBSERVER CONTROL
     ===================================================== */

  if (NativeMO) {

    window.MutationObserver =
      function (callback) {

        const meta = {
          calls: 0,
          records: 0,
          created: Date.now()
        };

        const observer =
          new NativeMO(
            function (
              records,
              instance
            ) {

              meta.calls += 1;
              meta.records += records.length;

              if (
                circuitOpen &&
                !userActive() &&
                (
                  meta.calls > 12 ||
                  meta.records > 150
                )
              ) {

                try {
                  instance.disconnect();
                } catch (_) {}

                console.warn(
                  '[Orbit Student Circuit] hot observer disconnected'
                );

                return;
              }

              try {

                callback(
                  records,
                  instance
                );

              } catch (err) {

                console.error(
                  '[Orbit Student observer]',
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

  /* =====================================================
     RAF LOOP CONTROL
     ===================================================== */

  if (nativeRAF) {

    window.requestAnimationFrame =
      function (callback) {

        if (
          circuitOpen &&
          !userActive()
        ) {
          return 0;
        }

        let id;

        id =
          nativeRAF(
            function (timestamp) {

              rafs.delete(id);

              try {

                callback(timestamp);

              } catch (err) {

                console.error(
                  '[Orbit Student RAF]',
                  err
                );
              }
            }
          );

        rafs.add(id);

        return id;
      };
  }

  if (nativeCancelRAF) {

    window.cancelAnimationFrame =
      function (id) {

        rafs.delete(id);

        return nativeCancelRAF(id);
      };
  }

  /* =====================================================
     DEDUPLICATE STUDENT GET REQUESTS
     ===================================================== */

  if (nativeFetch) {

    window.fetch =
      function (input, init) {

        try {

          const method =
            String(
              (init && init.method) ||
              'GET'
            ).toUpperCase();

          if (method !== 'GET') {
            return nativeFetch(
              input,
              init
            );
          }

          const raw =
            typeof input === 'string'
              ? input
              : (
                  input &&
                  input.url
                    ? input.url
                    : ''
                );

          const url =
            new URL(
              raw || location.href,
              location.href
            );

          if (
            url.origin !==
            location.origin
          ) {
            return nativeFetch(
              input,
              init
            );
          }

          const protectedRequest =
            url.pathname === '/api/auth/me' ||
            url.pathname.includes('/api/student') ||
            url.pathname.includes('/api/lms') ||
            url.pathname.includes('/api/subscription') ||
            url.pathname.includes('/api/membership') ||
            url.pathname.includes('/api/wallet') ||
            url.pathname.includes('/api/career') ||
            url.pathname.includes('/api/certificates') ||
            url.pathname.includes('/api/competitions');

          if (!protectedRequest) {

            return nativeFetch(
              input,
              init
            );
          }

          const key =
            method +
            ':' +
            url.pathname +
            url.search;

          if (inflight.has(key)) {

            return inflight
              .get(key)
              .then(
                response =>
                  response.clone()
              );
          }

          const request =
            nativeFetch(
              input,
              init
            );

          inflight.set(
            key,
            request
          );

          request.finally(
            function () {

              nativeSetTimeout(
                function () {

                  inflight.delete(
                    key
                  );

                },
                1500
              );
            }
          );

          return request.then(
            response =>
              response.clone()
          );

        } catch (_) {

          return nativeFetch(
            input,
            init
          );
        }
      };
  }

  /* =====================================================
     CIRCUIT OPEN
     ===================================================== */

  function openCircuit(reason) {

    if (circuitOpen) return;

    circuitOpen = true;

    intervals.forEach(
      function (meta, id) {

        if (meta.delay < 1500) {

          try {
            nativeClearInterval(id);
          } catch (_) {}

          intervals.delete(id);
        }
      }
    );

    timeouts.forEach(
      function (meta, id) {

        if (meta.delay < 400) {

          try {
            nativeClearTimeout(id);
          } catch (_) {}

          timeouts.delete(id);
        }
      }
    );

    observers.forEach(
      function (meta, observer) {

        if (
          meta.calls > 12 ||
          meta.records > 150
        ) {

          try {
            observer.disconnect();
          } catch (_) {}
        }
      }
    );

    if (nativeCancelRAF) {

      rafs.forEach(
        function (id) {

          try {
            nativeCancelRAF(id);
          } catch (_) {}
        }
      );

      rafs.clear();
    }

    document.documentElement
      .setAttribute(
        'data-orbit-student-circuit',
        'OPEN'
      );

    console.warn(
      '[ORBIT STUDENT CIRCUIT BREAKER] OPEN:',
      reason
    );
  }

  /* =====================================================
     DETECT STUDENT READY STATE
     ===================================================== */

  function waitForStudentReady() {

    let tries = 0;

    const timer =
      nativeSetInterval(
        function () {

          tries += 1;

          const htmlReady =
            document.documentElement
              .classList
              .contains(
                'orbit-student-ready'
              );

          const userName =
            document.getElementById(
              'userName'
            );

          const nameReady =
            userName &&
            userName.textContent &&
            userName.textContent.trim() &&
            userName.textContent.trim() !== '...';

          if (
            htmlReady ||
            nameReady ||
            tries >= 80
          ) {

            nativeClearInterval(
              timer
            );

            nativeSetTimeout(
              function () {

                openCircuit(
                  htmlReady || nameReady
                    ? 'student-ready'
                    : 'student-ready-failsafe'
                );

              },
              1800
            );
          }

        },
        100
      );
  }

  /* =====================================================
     DOM STORM DETECTOR
     ===================================================== */

  if (NativeMO) {

    let mutationCount = 0;

    const detector =
      new NativeMO(
        function (records) {

          mutationCount +=
            records.length;
        }
      );

    function startDetector() {

      if (
        !document.documentElement
      ) return;

      detector.observe(
        document.documentElement,
        {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true
        }
      );

      nativeSetInterval(
        function () {

          const count =
            mutationCount;

          mutationCount = 0;

          if (
            count > 300 &&
            !userActive()
          ) {

            openCircuit(
              'student-dom-storm-' +
              count
            );
          }

        },
        1000
      );
    }

    if (
      document.documentElement
    ) {

      startDetector();

    } else {

      document.addEventListener(
        'DOMContentLoaded',
        startDetector,
        {
          once: true
        }
      );
    }
  }

  if (
    document.readyState ===
    'loading'
  ) {

    document.addEventListener(
      'DOMContentLoaded',
      waitForStudentReady,
      {
        once: true
      }
    );

  } else {

    waitForStudentReady();
  }

  /* Absolute failsafe */
  window.addEventListener(
    'load',
    function () {

      nativeSetTimeout(
        function () {

          openCircuit(
            'student-final-failsafe'
          );

        },
        10000
      );

    },
    {
      once: true
    }
  );

  console.log(
    '[ORBIT STUDENT CIRCUIT BREAKER] ARMED'
  );

})();
