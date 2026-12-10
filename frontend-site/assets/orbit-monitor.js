/* orbit-monitor-v1: client-side error & performance monitoring for Orbit */
(function () {
  if (window.__orbitMon) return; window.__orbitMon = 1;
  var ENDPOINT = '/api/content/telemetry';
  var queue = [], sent = 0, seen = {}, MAX = 40;
  var SLOW_PAGE_MS = 6000, SLOW_API_MS = 4000;
  function net() {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return { online: navigator.onLine, type: c && c.effectiveType || null, down: c && c.downlink || null, rtt: c && c.rtt || null, save: !!(c && c.saveData) };
  }
  function page() {
    var q = new URLSearchParams(location.search), keep = [];
    ['slug', 'purpose', 'tab', 'id'].forEach(function (k) { if (q.get(k)) keep.push(k + '=' + String(q.get(k)).slice(0, 60)); });
    return location.host + location.pathname + (keep.length ? '?' + keep.join('&') : '');
  }
  function cleanUrl(u) {
    try { var x = new URL(u, location.href); return (x.host === location.host ? '' : x.host) + x.pathname.replace(/\/\d+(?=\/|$)/g, '/:id').replace(/[0-9a-f]{16,}/gi, ':hash'); } catch (e) { return String(u).slice(0, 120); }
  }
  function push(kind, title, detail, dur) {
    if (sent + queue.length >= MAX) return;
    var key = kind + '|' + title;
    if (seen[key]) return; seen[key] = 1;
    queue.push({ kind: kind, title: String(title).slice(0, 300), page: page(), detail: detail || {}, duration_ms: dur ? Math.round(dur) : null, net: net(),
      vp: window.innerWidth + 'x' + window.innerHeight, lang: document.documentElement.lang || '', t: Date.now() });
    if (queue.length >= 10) flush();
  }
  function flush(useBeacon) {
    if (!queue.length) return;
    var batch = queue.splice(0, queue.length); sent += batch.length;
    var body = JSON.stringify({ events: batch });
    try {
      if (useBeacon && navigator.sendBeacon) { navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' })); return; }
      (window.__orbitNativeFetch || fetch)(ENDPOINT, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  window.OrbitMonitor = { report: function (title, detail) { push('custom', title, detail); } };

  /* JS errors + failed resources */
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && (t.src || t.href)) {
      var tag = (t.tagName || '').toLowerCase();
      if (tag === 'img' || tag === 'script' || tag === 'link' || tag === 'video' || tag === 'iframe') push('resource_fail', 'تعذر تحميل ' + tag + ': ' + cleanUrl(t.src || t.href), { tag: tag });
      return;
    }
    var msg = e.message || 'Script error';
    if (/ResizeObserver loop|Script error\.?$/.test(msg)) return;
    push('js_error', msg, { src: cleanUrl(e.filename || ''), line: e.lineno, col: e.colno, stack: e.error && e.error.stack ? String(e.error.stack).slice(0, 800) : '' });
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason; var msg = r && (r.message || r.toString && r.toString()) || 'Unhandled promise rejection';
    if (/AbortError|Failed to fetch|NetworkError|Load failed/i.test(msg)) return; // counted by the fetch hook
    push('js_error', 'Promise: ' + msg, { stack: r && r.stack ? String(r.stack).slice(0, 800) : '' });
  });

  /* fetch + XHR */
  var leaving = false;
  window.addEventListener('beforeunload', function () { leaving = true; });
  window.addEventListener('pagehide', function () { leaving = true; });
  function apiResult(method, url, status, dur, err) {
    if (String(url).indexOf(ENDPOINT) >= 0) return;
    if (leaving || (document.visibilityState === 'hidden' && (err || dur > SLOW_API_MS))) return; // navigation aborts and throttled background tabs are not real problems
    var u = cleanUrl(url), m = (method || 'GET').toUpperCase();
    if (err) { push('api_fail', 'فشل الاتصال: ' + m + ' ' + u, { status: 0, error: String(err).slice(0, 120) }, dur); netHint(); return; }
    if (status >= 500 || status === 429 || status === 413 || status === 415) push('api_fail', 'خطأ ' + status + ': ' + m + ' ' + u, { status: status }, dur);
    else if (dur > SLOW_API_MS) push('api_slow', 'طلب بطيء: ' + m + ' ' + u, { status: status }, dur);
  }
  if (window.fetch) {
    var nf = window.fetch; window.__orbitNativeFetch = nf.bind(window);
    window.fetch = function (input, init) {
      var t0 = performance.now(), url = typeof input === 'string' ? input : (input && input.url) || '', method = (init && init.method) || (input && input.method) || 'GET';
      return nf.apply(this, arguments).then(function (r) { apiResult(method, url, r.status, performance.now() - t0); return r; },
        function (e) { if (!(e && e.name === 'AbortError')) apiResult(method, url, 0, performance.now() - t0, e && e.message || e); throw e; });
    };
  }
  var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__om = m; this.__ou = u; return XO.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    var x = this, t0 = performance.now();
    x.addEventListener('loadend', function () { apiResult(x.__om, x.__ou, x.status, performance.now() - t0, x.status === 0 ? 'network' : null); });
    return XS.apply(this, arguments);
  };

  /* page load performance */
  var lcp = 0;
  try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { lcp = Math.max(lcp, e.startTime); }); }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  window.addEventListener('load', function () {
    setTimeout(function () {
      var n = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      if (!n) return;
      var load = n.loadEventEnd || n.duration, ttfb = n.responseStart - n.requestStart;
      var slowRes = [];
      try { performance.getEntriesByType('resource').forEach(function (r) { if (r.duration > 3000) slowRes.push(cleanUrl(r.name) + ' ' + Math.round(r.duration) + 'ms'); }); } catch (e) {}
      if (load > SLOW_PAGE_MS || lcp > SLOW_PAGE_MS || ttfb > 2500)
        push('page_slow', 'تحميل بطيء للصفحة', { ttfb: Math.round(ttfb), dom: Math.round(n.domContentLoadedEventEnd), load: Math.round(load), lcp: Math.round(lcp), slow_files: slowRes.slice(0, 5) }, Math.max(load, lcp));
    }, 2500);
  });

  /* offline / weak network banner for the user */
  var bar = null, hideT = null;
  function banner(txt, color) {
    if (!document.body) return;
    if (!bar) { bar = document.createElement('div'); bar.id = 'orbitNetBar'; bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483000;padding:10px 14px;text-align:center;font:600 14px Tahoma,Arial,sans-serif;color:#fff;direction:rtl;transition:transform .25s;transform:translateY(-110%)';
      document.body.appendChild(bar); }
    bar.textContent = txt; bar.style.background = color; bar.style.transform = 'translateY(0)';
    clearTimeout(hideT);
  }
  function hideBanner(ms) { clearTimeout(hideT); hideT = setTimeout(function () { if (bar) bar.style.transform = 'translateY(-110%)'; }, ms || 0); }
  var lastHint = 0;
  function netHint() { if (Date.now() - lastHint < 30000) return; lastHint = Date.now(); if (navigator.onLine) { banner('الاتصال ضعيف، إذا ما ظهر شي حدّث الصفحة بعد شوية', '#b7791f'); hideBanner(6000); } }
  window.addEventListener('offline', function () { banner('انقطع الاتصال بالإنترنت — راح نكمل أول ما يرجع', '#c53030'); push('net_offline', 'المستخدم فقد الاتصال بالإنترنت', {}); });
  window.addEventListener('online', function () { banner('رجع الاتصال ✓', '#2f855a'); hideBanner(2500); });

  setInterval(function () { flush(false); }, 10000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(true); });
  window.addEventListener('pagehide', function () { flush(true); });
})();
