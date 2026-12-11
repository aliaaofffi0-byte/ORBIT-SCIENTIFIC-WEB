/* Orbit P2P — Binance-style feedback. After a completed order the buyer rates the agent
 * (👍 or 👎 with a short comment). External file: no inline script. Needs p2p-common.js (window.OP). */
(function () {
  'use strict';
  if (!window.OP) return;
  var id = Number(new URLSearchParams(location.search).get('id'));
  if (!id) return;
  var box = null, choice = null, shown = '';
  function ensureBox() {
    if (box) return box;
    var root = document.getElementById('root'); if (!root) return null;
    box = document.createElement('div'); box.id = 'p2pFeedback'; box.className = 'op-card'; box.style.margin = '16px 0'; box.hidden = true;
    root.parentNode.insertBefore(box, root.nextSibling);
    return box;
  }
  function draw(o) {
    var b = ensureBox(); if (!b) return;
    if (!o.can_rate) { b.hidden = true; return; }
    var key = JSON.stringify(o.feedback); if (key === shown && !b.hidden) return; shown = key;
    var f = o.feedback; choice = f ? f.positive : null;
    b.hidden = false;
    b.innerHTML = '<h3 style="margin:0 0 10px">قيّم الوكيل ' + OP.esc(o.agent_name) + '</h3>' +
      '<div style="display:flex;gap:10px;margin-bottom:10px"><button type="button" class="op-btn op-ghost" data-v="1">👍 إيجابي</button><button type="button" class="op-btn op-ghost" data-v="0">👎 سلبي</button></div>' +
      '<input id="fbTxt" class="op-in" maxlength="200" placeholder="تعليق قصير (اختياري)" style="width:100%;margin-bottom:10px">' +
      '<button type="button" class="op-btn op-yellow" id="fbGo">' + (f ? 'تعديل التقييم' : 'إرسال التقييم') + '</button> <span id="fbMsg" style="margin-inline-start:8px;color:#707a8a"></span>';
    b.querySelector('#fbTxt').value = f ? f.comment : '';
    function mark() { [].forEach.call(b.querySelectorAll('[data-v]'), function (x) { var on = choice !== null && String(Number(choice)) === x.dataset.v; x.className = 'op-btn ' + (on ? (x.dataset.v === '1' ? 'op-buy' : 'op-red') : 'op-ghost'); }); }
    [].forEach.call(b.querySelectorAll('[data-v]'), function (x) { x.addEventListener('click', function () { choice = x.dataset.v === '1'; mark(); }); });
    mark();
    if (f) b.querySelector('#fbMsg').textContent = 'قيّمت هذا الطلب ' + (f.positive ? '👍' : '👎');
    b.querySelector('#fbGo').addEventListener('click', function () {
      if (choice === null) { OP.toast('اختار 👍 أو 👎', true); return; }
      OP.req('/p2p/orders/' + id + '/feedback', { method: 'POST', body: { positive: choice, comment: b.querySelector('#fbTxt').value } })
        .then(function () { OP.toast('شكرًا، انحفظ تقييمك'); load(); }).catch(function (e) { OP.toast(e.message, true); });
    });
  }
  function load() { OP.req('/p2p/orders/' + id).then(function (d) { if (d && d.order) draw(d.order); }).catch(function () {}); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
  setInterval(load, 15000);
})();
