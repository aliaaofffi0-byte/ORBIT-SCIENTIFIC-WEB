/* fix85: inside "إدارة المدربين" — every instructor's payout account (filled by the admin) and
 * their earnings: 25% of every paid course goes to the instructor's Orbit balance automatically.
 * Shares earned before the instructor had a linked account wait ("معلّقة") and are paid when an
 * account is linked, or with the button here. External file: no new inline script. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function usd(c) { return '$' + ((Number(c) || 0) / 100).toFixed(2); }
  function req(p, o) {
    o = o || {};
    return fetch('/api/admin' + p, { method: o.method || 'GET', credentials: 'include', headers: o.body ? { 'Content-Type': 'application/json' } : {}, body: o.body ? JSON.stringify(o.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.message || d.error || 'خطأ'); return d; }); });
  }
  var M = { zaincash: 'زين كاش', asiahawala: 'آسيا حوالة', qicard: 'كي كارد', fastpay: 'FastPay', superqi: 'سوبر كي', bank: 'تحويل بنكي' };
  function card() {
    var sec = document.getElementById('instructorManager'); if (!sec) return null;
    var c = document.getElementById('orbitInstructorPayouts');
    if (!c) {
      c = document.createElement('div'); c.id = 'orbitInstructorPayouts';
      c.style.cssText = 'margin-top:26px;background:#fff;border:1px solid #e3eaf2;border-radius:16px;padding:18px';
      sec.appendChild(c);
    }
    return c;
  }
  function load() {
    var c = card(); if (!c) return;
    c.innerHTML = '<h3 style="margin:0 0 6px">أرباح المدربين وأرقام حساباتهم</h3><div class="cms-muted">جاري التحميل...</div>';
    req('/instructor-payouts').then(function (d) {
      var L = d.instructors || [], methods = d.methods || Object.keys(M);
      var opts = function (v) { return '<option value="">— اختاري —</option>' + methods.map(function (k) { return '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(M[k] || k) + '</option>'; }).join(''); };
      c.innerHTML = '<h3 style="margin:0 0 6px">أرباح المدربين وأرقام حساباتهم</h3>' +
        '<p class="cms-muted" style="margin:0 0 12px;line-height:1.8">كل عملية شراء لكورس، يتحول <b>' + Number(d.share_percent || 25) + '%</b> من سعره تلقائيًا لرصيد أوربت مال المدرب (لازم المدرب مربوط بحساب من فوك). المدرب يسحب رصيده عن طريق وكلاء أوربت، أو تحوّليله يدويًا على رقم حسابه المكتوب هنا.</p>' +
        (L.length ? '<div style="overflow:auto"><table><thead><tr><th>المدرب</th><th>الحساب المربوط</th><th>وسيلة الاستلام</th><th>رقم الحساب</th><th>الاسم على الحساب</th><th>الأرباح</th><th>رصيده الآن</th><th>إجراء</th></tr></thead><tbody>' + L.map(function (i) {
          var e = i.earnings || {};
          return '<tr><td><b>' + esc(i.name) + '</b><br><small>' + Number(i.courses || 0) + ' كورس</small></td>' +
            '<td>' + (i.email ? esc(i.email) + (i.link_status !== 'active' ? '<br><small style="color:#a32020">موقوف</small>' : '') : '<small style="color:#a32020">غير مربوط — الحصص تنتظر</small>') + '</td>' +
            '<td><select data-pm="' + i.id + '" style="padding:6px;border-radius:8px;border:1px solid #cdd8e5">' + opts(i.payout_method || '') + '</select></td>' +
            '<td><input data-pa="' + i.id + '" value="' + esc(i.payout_account || '') + '" maxlength="80" autocomplete="off" style="padding:6px;border-radius:8px;border:1px solid #cdd8e5;width:150px"></td>' +
            '<td><input data-ph="' + i.id + '" value="' + esc(i.payout_holder || '') + '" maxlength="80" autocomplete="off" style="padding:6px;border-radius:8px;border:1px solid #cdd8e5;width:140px"></td>' +
            '<td><b>' + usd(e.total_cents) + '</b><br><small>' + Number(e.sales || 0) + ' عملية' + (e.unlinked_cents ? ' — معلّق ' + usd(e.unlinked_cents) : '') + '</small></td>' +
            '<td>' + (i.user_id ? usd(i.orbit_balance_cents) : '—') + '</td>' +
            '<td style="white-space:nowrap"><button class="act-btn approve-btn" data-save="' + i.id + '">حفظ</button> <button class="act-btn" data-log="' + i.id + '">السجل</button>' +
            (e.unlinked_cents && i.user_id && i.link_status === 'active' ? ' <button class="act-btn" data-pay="' + i.id + '">تحويل المعلّق</button>' : '') + '</td></tr>' +
            '<tr id="oipLog' + i.id + '" style="display:none"><td colspan="8"></td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="cms-muted">ماكو مدربين بعد.</p>');
      [].forEach.call(c.querySelectorAll('[data-save]'), function (b) { b.onclick = function () {
        var id = b.dataset.save;
        b.disabled = true;
        req('/instructors/' + id + '/payout', { method: 'PUT', body: { payout_method: c.querySelector('[data-pm="' + id + '"]').value, payout_account: c.querySelector('[data-pa="' + id + '"]').value, payout_holder: c.querySelector('[data-ph="' + id + '"]').value } })
          .then(function () { b.textContent = 'انحفظ ✓'; setTimeout(function () { b.textContent = 'حفظ'; b.disabled = false; }, 1500); })
          .catch(function (e) { alert(e.message); b.disabled = false; });
      }; });
      [].forEach.call(c.querySelectorAll('[data-pay]'), function (b) { b.onclick = function () {
        if (!confirm('تحويل كل الحصص المعلّقة لرصيد هذا المدرب؟')) return;
        req('/instructors/' + b.dataset.pay + '/earnings/credit-pending', { method: 'POST', body: {} }).then(function (r) { alert('انضاف ' + usd(r.paid_cents) + ' لرصيده'); load(); }).catch(function (e) { alert(e.message); });
      }; });
      [].forEach.call(c.querySelectorAll('[data-log]'), function (b) { b.onclick = function () {
        var row = document.getElementById('oipLog' + b.dataset.log); if (row.style.display === '') { row.style.display = 'none'; return; }
        req('/instructors/' + b.dataset.log + '/earnings').then(function (r) {
          var I = r.items || [];
          row.firstChild.innerHTML = I.length ? I.map(function (x) { return '<div>' + esc(x.created_at) + ' — ' + esc(x.course) + ' — دفع ' + usd(x.amount_paid_cents) + ' ← حصة ' + usd(x.share_cents) + ' (' + Number(x.share_percent) + '%) — ' + (x.status === 'credited' ? 'انضافت لرصيده' : 'معلّقة') + ' — ' + esc(x.buyer_email) + '</div>'; }).join('') : 'ماكو مبيعات بعد';
          row.style.display = '';
        }).catch(function (e) { alert(e.message); });
      }; });
    }).catch(function (e) { c.innerHTML = '<h3 style="margin:0 0 6px">أرباح المدربين وأرقام حساباتهم</h3><p style="color:#a32020">' + esc(e.message) + '</p>'; });
  }
  function hook() {
    var link = document.querySelector('[data-section="instructorManager"]');
    if (link) link.addEventListener('click', function () { setTimeout(load, 80); });
    var sec = document.getElementById('instructorManager');
    if (sec && sec.offsetParent) load();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook); else hook();
})();
