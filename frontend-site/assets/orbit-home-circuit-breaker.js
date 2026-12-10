(function () {
  'use strict';

  const HOME =
    location.pathname === '/' ||
    location.pathname === '/index.html';

  if (!HOME) return;
  if (window.__ORBIT_HOME_CIRCUIT_BREAKER_V1) return;

  window.__ORBIT_HOME_CIRCUIT_BREAKER_V1 = true;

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
  const nativeFetch = window.fetch
    ? window.fetch.bind(window)
    : null;

  const intervals = new Map();
  const timeouts = new Map();
  const observers = new Map();
  const rafs = new Set();
  const inflight = new Map();

  let circuitOpen = false;
  let recentUserActivityUntil = 0;

  function userActive() {
    return Date.now() < recentUserActivityUntil;
  }

  function markUserActivity() {
    recentUserActivityUntil = Date.now() + 2500;
  }

  [
    'click',
    'touchstart',
    'pointerdown',
    'keydown'
  ].forEach(function (type) {
    window.addEventListener(
      type,
      markUserActivity,
      { passive: true, capture: true }
    );
  });

  /* ============================================
     TRACK + CONTROL FAST INTERVALS
     ============================================ */

  window.setInterval = function (fn, delay, ...args) {
    const ms = Number(delay) || 0;

    if (
      circuitOpen &&
      ms < 1500 &&
      !userActive()
    ) {
      console.warn(
        '[Orbit Home Circuit] blocked background interval',
        ms
      );
      return 0;
    }

    const id = nativeSetInterval(fn, delay, ...args);

    intervals.set(id, {
      delay: ms,
      created: Date.now()
    });

    return id;
  };

  window.clearInterval = function (id) {
    intervals.delete(id);
    return nativeClearInterval(id);
  };

  /* ============================================
     TRACK + CONTROL RAPID TIMEOUT CHAINS
     ============================================ */

  window.setTimeout = function (fn, delay, ...args) {
    const ms = Number(delay) || 0;

    if (
      circuitOpen &&
      ms < 500 &&
      !userActive()
    ) {
      console.warn(
        '[Orbit Home Circuit] blocked rapid timeout',
        ms
      );
      return 0;
    }

    let id;

    const wrapped = function () {
      timeouts.delete(id);

      try {
        return typeof fn === 'function'
          ? fn(...args)
          : (console.warn('[Orbit] string timer ignored'), undefined);
      } catch (e) {
        console.error(
          '[Orbit Home Circuit timeout]',
          e
        );
      }
    };

    id = nativeSetTimeout(wrapped, delay);

    timeouts.set(id, {
      delay: ms,
      created: Date.now()
    });

    return id;
  };

  window.clearTimeout = function (id) {
    timeouts.delete(id);
    return nativeClearTimeout(id);
  };

  /* ============================================
     TRACK MUTATION OBSERVERS
     ============================================ */

  if (NativeMO) {
    window.MutationObserver = function (callback) {
      const meta = {
        calls: 0,
        records: 0,
        created: Date.now()
      };

      const obs = new NativeMO(function (records, observer) {
        meta.calls += 1;
        meta.records += records.length;

        if (
          circuitOpen &&
          !userActive() &&
          meta.calls > 10
        ) {
          try {
            observer.disconnect();
          } catch (_) {}

          console.warn(
            '[Orbit Home Circuit] hot observer disconnected'
          );

          return;
        }

        try {
          callback(records, observer);
        } catch (e) {
          console.error(
            '[Orbit Home Circuit observer]',
            e
          );
        }
      });

      observers.set(obs, meta);

      return obs;
    };

    window.MutationObserver.prototype =
      NativeMO.prototype;
  }

  /* ============================================
     CONTROL BACKGROUND RAF LOOPS
     ============================================ */

  if (nativeRAF) {
    window.requestAnimationFrame = function (callback) {
      if (
        circuitOpen &&
        !userActive()
      ) {
        return 0;
      }

      let id;

      id = nativeRAF(function (ts) {
        rafs.delete(id);

        try {
          callback(ts);
        } catch (e) {
          console.error(
            '[Orbit Home Circuit RAF]',
            e
          );
        }
      });

      rafs.add(id);

      return id;
    };
  }

  if (nativeCancelRAF) {
    window.cancelAnimationFrame = function (id) {
      rafs.delete(id);
      return nativeCancelRAF(id);
    };
  }

  /* ============================================
     DEDUPLICATE SAME GET REQUESTS
     ============================================ */

  if (nativeFetch) {
    window.fetch = function (input, init) {
      try {
        const method =
          String(
            (init && init.method) ||
            'GET'
          ).toUpperCase();

        if (method !== 'GET') {
          return nativeFetch(input, init);
        }

        const raw =
          typeof input === 'string'
            ? input
            : input && input.url
              ? input.url
              : '';

        const u =
          new URL(
            raw || location.href,
            location.href
          );

        if (u.origin !== location.origin) {
          return nativeFetch(input, init);
        }

        const key =
          method +
          ':' +
          u.pathname +
          u.search;

        if (inflight.has(key)) {
          return inflight
            .get(key)
            .then(r => r.clone());
        }

        const request =
          nativeFetch(input, init);

        inflight.set(key, request);

        request.finally(function () {
          nativeSetTimeout(function () {
            inflight.delete(key);
          }, 1800);
        });

        return request.then(r => r.clone());

      } catch (_) {
        return nativeFetch(input, init);
      }
    };
  }

  /* ============================================
     CIRCUIT BREAKER
     ============================================ */

  function openCircuit(reason) {
    if (circuitOpen) return;

    circuitOpen = true;

    /*
      Stop ONLY rapid background repeaters.
      Long/normal intervals are preserved.
    */
    intervals.forEach(function (meta, id) {
      if (meta.delay < 1500) {
        try {
          nativeClearInterval(id);
        } catch (_) {}

        intervals.delete(id);
      }
    });

    /*
      Stop rapid pending timeout chains.
    */
    timeouts.forEach(function (meta, id) {
      if (meta.delay < 500) {
        try {
          nativeClearTimeout(id);
        } catch (_) {}

        timeouts.delete(id);
      }
    });

    /*
      Disconnect only observers that were
      continuously active.
    */
    observers.forEach(function (meta, obs) {
      if (
        meta.calls > 10 ||
        meta.records > 100
      ) {
        try {
          obs.disconnect();
        } catch (_) {}
      }
    });

    /*
      Cancel background animation frames.
    */
    if (nativeCancelRAF) {
      rafs.forEach(function (id) {
        try {
          nativeCancelRAF(id);
        } catch (_) {}
      });

      rafs.clear();
    }

    document.documentElement.setAttribute(
      'data-orbit-home-circuit',
      'OPEN'
    );

    console.warn(
      '[ORBIT HOME CIRCUIT BREAKER] OPEN:',
      reason
    );
  }

  /* ============================================
     DETECT RAPID PAGE BOOT STORM
     ============================================ */

  try {
    const key =
      '__orbit_home_boot_history_v1';

    const now = Date.now();

    let list = JSON.parse(
      sessionStorage.getItem(key) ||
      '[]'
    );

    list = list
      .filter(t => now - t < 10000);

    list.push(now);

    sessionStorage.setItem(
      key,
      JSON.stringify(list)
    );

    if (list.length >= 3) {
      nativeSetTimeout(function () {
        openCircuit('rapid-page-boot');
      }, 800);
    }

  } catch (_) {}

  /* ============================================
     DETECT DOM STORM
     ============================================ */

  if (NativeMO) {
    let mutationCount = 0;

    const detector =
      new NativeMO(function (records) {
        mutationCount += records.length;
      });

    const startDetector = function () {
      if (!document.documentElement) return;

      detector.observe(
        document.documentElement,
        {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true
        }
      );

      nativeSetInterval(function () {
        const count = mutationCount;
        mutationCount = 0;

        if (count > 250) {
          openCircuit(
            'dom-storm-' + count
          );
        }
      }, 1000);
    };

    if (document.documentElement) {
      startDetector();
    } else {
      document.addEventListener(
        'DOMContentLoaded',
        startDetector,
        { once: true }
      );
    }
  }

  /*
    FINAL FAILSAFE:
    even if the exact offender cannot be identified,
    after initial rendering we stop only rapid
    background repeaters.
  */
  window.addEventListener(
    'load',
    function () {
      nativeSetTimeout(function () {
        openCircuit('home-final-stability-lock');
      }, 6000);
    },
    { once: true }
  );

  console.log(
    '[ORBIT HOME CIRCUIT BREAKER] ARMED'
  );
})();
