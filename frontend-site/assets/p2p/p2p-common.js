/* Orbit P2P shared helpers */
(function () {
  var API = '/api/content';
  var P = window.OP = {};
  P.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  P.usd = function (c, signed) { c = Number(c) || 0; var sg = c < 0 ? '-' : (signed && c > 0 ? '+' : ''); return '\u2066' + sg + '$' + (Math.abs(c) / 100).toFixed(2) + '\u2069'; };
  P.iqd = function (n) { return (Number(n) || 0).toLocaleString('en-US') + ' د.ع'; };
  P.req = function (path, opt) {
    opt = opt || {};
    var o = { method: opt.method || 'GET', credentials: 'include', headers: {} };
    if (opt.form) { o.body = opt.form; }
    else if (opt.raw) { o.body = opt.raw; o.headers['Content-Type'] = opt.type; }
    else if (opt.body) { o.body = JSON.stringify(opt.body); o.headers['Content-Type'] = 'application/json'; }
    return fetch(API + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401) { P.login(); throw new Error('سجّل دخولك أولًا'); }
        if (!r.ok) throw new Error(d.message || 'صار خطأ، حاول مرة ثانية');
        return d;
      });
    });
  };
  P.login = function () { location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search); };
  P.time = function (s) { if (!s) return ''; var d = new Date(String(s).replace(' ', 'T') + 'Z'); return isNaN(d) ? s : d.toLocaleString('ar-IQ', { timeZone: 'Asia/Baghdad', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  P.toast = function (msg, bad) {
    var t = document.createElement('div'); t.className = 'op-toast' + (bad ? ' bad' : ''); t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.classList.add('on'); }, 10); setTimeout(function () { t.classList.remove('on'); setTimeout(function () { t.remove(); }, 300); }, 3500);
  };
  P.status = {
    pending_payment: ['بانتظار الدفع', 'warn'], paid: ['بانتظار تحرير الوكيل', 'info'], appeal: ['اعتراض — بمراجعة الإدارة', 'bad'],
    released: ['مكتمل', 'ok'], resolved_buyer: ['مكتمل بقرار الإدارة', 'ok'], resolved_agent: ['مرفوض بقرار الإدارة', 'muted'],
    cancelled: ['ملغي', 'muted'], expired: ['انتهى الوقت', 'muted']
  };
  // fix85: cash-out orders (side 'buy'): the agent pays the user, the user confirms.
  P.statusBuy = {
    pending_payment: ['بانتظار تحويل الوكيل', 'warn'], paid: ['بانتظار تأكيد الاستلام', 'info'], appeal: ['اعتراض — بمراجعة الإدارة', 'bad'],
    released: ['مكتمل', 'ok'], resolved_buyer: ['رجع الرصيد بقرار الإدارة', 'muted'], resolved_agent: ['مكتمل بقرار الإدارة', 'ok'],
    cancelled: ['ملغي — رجع الرصيد', 'muted'], expired: ['انتهى الوقت — رجع الرصيد', 'muted']
  };
  P.badge = function (st, side) { var s = (side === 'buy' ? P.statusBuy : P.status)[st] || [st, 'muted']; return '<span class="op-b op-' + s[1] + '">' + s[0] + '</span>'; };
  P.compress = function (file) {
    if (file.type === 'application/pdf') return Promise.resolve(file);
    return new Promise(function (res, rej) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () { var k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)); var c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(function (b) { b ? res(b) : rej(new Error('تعذر تجهيز الصورة')); }, 'image/jpeg', 0.85); };
      img.onerror = function () { rej(new Error('الملف مو صورة')); }; img.src = u;
    });
  };
  P.upload = function (path, file) { return P.compress(file).then(function (b) { var f = new FormData(); f.append('file', b, b.type === 'application/pdf' ? 'file.pdf' : 'image.jpg'); return P.req(path, { method: 'POST', form: f }); }); };
  P.header = function (active) {
    var h = document.getElementById('opHead'); if (!h) return;
    var tabs = [['/p2p.html', 'شراء رصيد', 'market'], ['/p2p.html?side=buy', 'سحب رصيد', 'cashout'], ['/p2p-orders.html', 'طلباتي ورصيدي', 'orders'], ['/p2p-agent.html', 'لوحة الوكيل', 'agent']];
    h.innerHTML = '<a class="op-brand" href="/" data-no-translate>ORB<span>I</span>T <small>P2P</small></a><nav>' + tabs.map(function (t) { return '<a href="' + t[0] + '"' + (t[2] === active ? ' class="on"' : '') + '>' + t[1] + '</a>'; }).join('') + '</nav><a class="op-home" href="/">← الرئيسية</a>';
  };
})();
