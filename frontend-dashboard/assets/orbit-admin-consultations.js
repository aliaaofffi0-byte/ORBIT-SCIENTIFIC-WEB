/* fix100: the free scientific consultations that subscribed students ask for from their plan card.
 * Shown in the memberships section: pending first; the admin sets a date, a note, or closes it. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api(u, o) { return fetch('/api/content' + u, Object.assign({ credentials: 'include', headers: { 'Content-Type': 'application/json' } }, o || {})).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.message || 'خطأ'); return d; }); }); }
  var ST = { pending: ['بانتظار الرد', '#fff3d6', '#8a5a00'], scheduled: ['تم تحديد موعد', '#e3ecff', '#2f5fe0'], completed: ['مكتملة', '#dcf6ee', '#0f7a4a'], cancelled: ['ملغاة', '#eee', '#777'] };
  var busy = false;
  function draw() {
    var sec = document.getElementById('memberships'); if (!sec || !sec.offsetParent || busy) return;
    var box = document.getElementById('opConsults');
    if (!box) { box = document.createElement('div'); box.id = 'opConsults'; box.style.cssText = 'margin-top:22px'; box.setAttribute('data-no-translate', ''); sec.appendChild(box); }
    busy = true;
    api('/admin/consultations').then(function (d) {
      var rows = d.consultations || [];
      box.innerHTML = '<h3 style="margin:0 0 8px">طلبات الاستشارات العلمية' + (d.pending ? ' <span style="background:#c9283e;color:#fff;border-radius:999px;padding:2px 9px;font-size:13px">' + d.pending + ' جديدة</span>' : '') + '</h3>' +
        (rows.length ? rows.map(function (c) {
          var s = ST[c.status] || [c.status, '#eee', '#555'];
          return '<div style="border:1px solid #e6e9f0;border-radius:12px;padding:12px;margin-bottom:8px">' +
            '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>' + esc(c.topic) + '</b><span style="background:' + s[1] + ';color:' + s[2] + ';border-radius:999px;padding:3px 10px;font-size:12px;font-weight:800">' + esc(s[0]) + '</span></div>' +
            '<div style="color:#617086;font-size:13px;margin-top:4px">' + esc([((c.first_name || '') + ' ' + (c.last_name || '')).trim(), c.email, c.tier_name ? 'باقة ' + c.tier_name : '', String(c.created_at || '').slice(0, 16)].filter(Boolean).join(' · ')) + '</div>' +
            (c.message ? '<div style="margin-top:6px;white-space:pre-wrap">' + esc(c.message) + '</div>' : '') +
            (c.scheduled_at ? '<div style="margin-top:4px;font-size:13px">📅 الموعد: ' + esc(c.scheduled_at) + '</div>' : '') +
            (c.notes ? '<div style="margin-top:4px;font-size:13px">📝 ' + esc(c.notes) + '</div>' : '') +
            '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">' +
              '<input type="datetime-local" data-at="' + c.id + '" style="border:1px solid #d7dce6;border-radius:8px;padding:5px">' +
              '<input data-note="' + c.id + '" placeholder="ملاحظة للطالب (اختياري)" style="flex:1;min-width:140px;border:1px solid #d7dce6;border-radius:8px;padding:5px">' +
              '<button type="button" data-id="' + c.id + '" data-st="scheduled" style="border:0;background:#2f5fe0;color:#fff;border-radius:8px;padding:6px 12px;cursor:pointer">حدّد الموعد</button>' +
              '<button type="button" data-id="' + c.id + '" data-st="completed" style="border:0;background:#1a8f62;color:#fff;border-radius:8px;padding:6px 12px;cursor:pointer">مكتملة</button>' +
              '<button type="button" data-id="' + c.id + '" data-st="cancelled" style="border:1px solid #d33;background:#fff;color:#c9283e;border-radius:8px;padding:6px 12px;cursor:pointer">إلغاء</button>' +
            '</div></div>';
        }).join('') : '<p>ماكو طلبات استشارة لحد الآن.</p>');
      [].forEach.call(box.querySelectorAll('button[data-st]'), function (b) {
        b.onclick = function () {
          var id = b.getAttribute('data-id'), st = b.getAttribute('data-st');
          var at = box.querySelector('[data-at="' + id + '"]').value, note = box.querySelector('[data-note="' + id + '"]').value.trim();
          if (st === 'scheduled' && !at) { alert('اختاري تاريخ ووقت الموعد أولاً.'); return; }
          b.disabled = true;
          api('/admin/consultations/' + id, { method: 'POST', body: JSON.stringify({ status: st, scheduledAt: at ? at.replace('T', ' ') : undefined, notes: note || undefined }) })
            .then(function () { busy = false; draw(); }).catch(function (e) { alert(e.message); b.disabled = false; });
        };
      });
    }).catch(function (e) { box.innerHTML = '<p style="color:#c9283e">' + esc(e.message) + '</p>'; }).then(function () { busy = false; });
  }
  setInterval(function () { var sec = document.getElementById('memberships'); if (sec && sec.offsetParent && !document.getElementById('opConsults')) draw(); }, 1200);
})();
