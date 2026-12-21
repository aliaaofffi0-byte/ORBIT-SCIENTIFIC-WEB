/* ORBIT_ADMIN_P2P_CHECKS_V1 (second review): inside "وكلاء P2P", a daily money check
 * (top-ups − withdrawals = agents + students + spent on courses) and the referral commissions
 * on balance purchases that wait for an admin. External file: no new inline script. */
(function () {
  'use strict';
  var API = '/api/content';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function usd(c) { return '$' + ((Number(c) || 0) / 100).toFixed(2); }
  function req(p, o) {
    o = o || {};
    return fetch(API + p, { method: o.method || 'GET', credentials: 'include', headers: o.body ? { 'Content-Type': 'application/json' } : {}, body: o.body ? JSON.stringify(o.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.message || d.error || 'خطأ'); return d; }); });
  }
  function box() {
    var app = document.getElementById('p2pApp'); if (!app || document.getElementById('p2pChecks')) return;
    var d = document.createElement('div'); d.id = 'p2pChecks';
    d.innerHTML = '<h3 style="margin-top:6px">مطابقة يومية</h3><div style="margin-bottom:8px"><input type="date" id="p2pDay" style="padding:8px;border-radius:8px;border:1px solid #cdd8e5"> <button class="act-btn" id="p2pDayGo">عرض</button></div><div id="p2pRec">جاري التحميل...</div>' +
      '<h3 style="margin-top:22px">عمولات إحالة تنتظر موافقتك (شراء من الرصيد)</h3><div id="p2pHeld">جاري التحميل...</div>';
    app.parentNode.insertBefore(d, app.nextSibling);
    var day = document.getElementById('p2pDay'); day.value = new Date().toISOString().slice(0, 10);
    document.getElementById('p2pDayGo').onclick = loadRec; loadRec(); loadHeld();
  }
  function loadRec() {
    var out = document.getElementById('p2pRec');
    req('/admin/p2p/reconciliation?day=' + encodeURIComponent(document.getElementById('p2pDay').value)).then(function (r) {
      var t = r.totals;
      out.innerHTML = '<p><b>' + (r.balanced ? '✅ متطابق' : '⚠️ يحتاج مراجعة') + '</b> — تمويل الوكلاء ودفعات المنصة ' + usd(t.funded_in_cents) + ' = الوكلاء ' + usd(t.agents_balance_cents) + ' + المستخدمين ' + usd(t.buyers_balance_cents) + ' + صُرف ' + usd(t.spent_on_courses_cents) + ' + محجوز بطلبات سحب ' + usd(t.cashout_held_cents) + ' (الفرق ' + usd(t.difference_cents) + ')<br>' +
        // fix85: money the platform paid into balances (10% referral, 25% instructor share)
        'دفعتها المنصة للأرصدة (إحالة + حصص المدربين): ' + usd(t.platform_paid_cents) + '<br>' +
        // fix74: amounts, not only counts
        'صُرف من الرصيد بهذا اليوم: ' + usd(r.spent_today_cents) + ' — منه مطابق لطلبات مفعّلة: ' + usd(r.matched_amount_cents) + '<br>' +
        ((r.unmatched_spends || []).length ? '⚠️ خصم بدون طلب مفعّل: ' + r.unmatched_spends.map(function (x) { return '#' + Number(x.id) + ' ' + usd(x.amount_cents) + ' (' + esc(x.note) + ')'; }).join('، ') + '<br>' : '') +
        ((r.amount_mismatches || []).length ? '⚠️ مبلغ مختلف: ' + r.amount_mismatches.map(function (x) { return '#' + Number(x.ledger_id) + ' خُصم ' + usd(x.ledger_amount_cents) + ' والطلب ' + usd(x.item_amount_cents) + ' (' + esc(x.kind) + ')'; }).join('، ') + '<br>' : '') +
        'اعتراضات مفتوحة: ' + Number(r.open_appeals) + '</p>' +
        (r.instant_activations.length ? '<table><thead><tr><th>#</th><th>الطالب</th><th>الكورس</th><th>المبلغ</th><th>الوقت</th></tr></thead><tbody>' + r.instant_activations.map(function (a) { return '<tr><td>' + Number(a.subscription_id) + '</td><td>' + esc(a.email) + '</td><td>' + esc(a.course) + '</td><td>' + usd(a.price_paid_cents) + '</td><td>' + esc(a.reviewed_at) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p style="color:#617086">ماكو كورسات تفعّلت من الرصيد بهذا اليوم.</p>');
    }).catch(function (e) { out.textContent = e.message; });
  }
  function loadHeld() {
    var out = document.getElementById('p2pHeld');
    req('/admin/p2p/held-commissions?status=pending').then(function (d) {
      var I = d.items || [];
      out.innerHTML = I.length ? '<table><thead><tr><th>#</th><th>الطالب</th><th>الكورس / الباقة</th><th>المبلغ</th><th>المُحيل</th><th>إجراء</th></tr></thead><tbody>' + I.map(function (h) {
        return '<tr><td>' + Number(h.id) + '</td><td>' + esc(h.buyer_email) + '</td><td>' + esc(h.item || h.course) + '</td><td>' + usd(h.amount_paid_cents) + '</td><td>' + (h.referrer_id ? '#' + Number(h.referrer_id) : '—') + '</td><td><button class="act-btn" data-hc="' + Number(h.id) + '" data-d="release">صرف</button> <button class="act-btn" data-hc="' + Number(h.id) + '" data-d="reject">رفض</button></td></tr>';
      }).join('') + '</tbody></table>' : '<p style="color:#617086">ماكو عمولات تنتظر.</p>';
      [].forEach.call(out.querySelectorAll('[data-hc]'), function (b) {
        b.addEventListener('click', function () {
          var note = prompt(b.dataset.d === 'release' ? 'ملاحظة الصرف (اختياري)' : 'سبب الرفض'); if (note === null) return;
          req('/admin/p2p/held-commissions/' + b.dataset.hc + '/' + b.dataset.d, { method: 'POST', body: { note: note } }).then(function () { loadHeld(); loadRec(); }).catch(function (e) { alert(e.message); });
        });
      });
    }).catch(function (e) { out.textContent = e.message; });
  }
  function watch() { var s = document.getElementById('p2pAdmin'); if (!s) return; new MutationObserver(box).observe(s, { childList: true, subtree: true }); box(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
