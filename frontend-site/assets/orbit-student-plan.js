/* fix100: the student's plan in the student panel.
 * - One card in the plan's own colours: days left, end date, and the plan's benefits as buttons
 *   that open them here (free consultation, the resources library, scientific trips, referral).
 * - A subscribed student sees only their own plan. Other plans are not named anywhere on the page,
 *   except in the last days before the end (the renewal window): then a renewal notice, and an
 *   offer for the next plan built from the student's own numbers (what they would have saved,
 *   what it opens for them, the price difference).
 * - A student without a plan sees one short card that leads to the plans. */
(function () {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(id) { return document.getElementById(id); }
  function usd(c) { var v = (Number(c) || 0) / 100; return '$' + (v % 1 ? v.toFixed(2) : String(v)); }
  function cnt(n, one, two, many) { n = Number(n) || 0; return n === 1 ? one : n === 2 ? two : n + ' ' + many; }
  function bdi(s) { return '<bdi>' + esc(s) + '</bdi>'; }
  function getJSON(u) { return fetch(u, { credentials: 'include', cache: 'no-store' }).then(function (r) { return r.json().then(function (d) { if (!r.ok) { var e = new Error(d.message || 'error'); e.data = d; throw e; } return d; }); }); }
  function fmtDate(iso) {
    var t = String(iso || ''); var d = new Date(/^\d{4}-\d\d-\d\d \d/.test(t) ? t.replace(' ', 'T') + 'Z' : t);
    if (isNaN(d)) return '';
    try { return d.toLocaleDateString('ar-IQ-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' }); } catch (e) { return d.toISOString().slice(0, 10); }
  }

  var THEME = {
    bronze: { icon: '🥉', name: 'البرونزية', bg: 'linear-gradient(135deg,#3b2414 0%,#7a4a26 45%,#c98a52 100%)', glow: 'rgba(214,150,90,.45)', accent: '#f3c08e', ink: '#fff6ec' },
    gold: { icon: '🥇', name: 'الذهبية', bg: 'linear-gradient(135deg,#3a2a00 0%,#8a6400 45%,#f0c24b 100%)', glow: 'rgba(240,194,75,.5)', accent: '#ffe08a', ink: '#fffaf0' },
    diamond: { icon: '💎', name: 'الماسية', bg: 'linear-gradient(135deg,#0b1240 0%,#2a3fae 45%,#5fd0ff 100%)', glow: 'rgba(95,208,255,.5)', accent: '#bdf0ff', ink: '#f2fbff' }
  };

  function css() {
    if ($('orbitPlanCss')) return;
    var st = document.createElement('style'); st.id = 'orbitPlanCss';
    st.textContent =
      '#orbitPlan{margin:20px 0 6px}' +
      '.op-card{position:relative;overflow:hidden;border-radius:28px;padding:26px;color:var(--op-ink);background:var(--op-bg);box-shadow:0 24px 60px -18px var(--op-glow)}' +
      '.op-card:before{content:"";position:absolute;inset:-40% -20% auto auto;width:380px;height:380px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.22),transparent 65%);pointer-events:none}' +
      '.op-card:after{content:"";position:absolute;left:-80px;bottom:-120px;width:300px;height:300px;border-radius:50%;border:1px solid rgba(255,255,255,.18);box-shadow:0 0 0 40px rgba(255,255,255,.04),0 0 0 80px rgba(255,255,255,.03);pointer-events:none}' +
      '.op-top{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap}' +
      '.op-id{display:flex;align-items:center;gap:14px}.op-medal{font-size:44px;line-height:1;filter:drop-shadow(0 6px 14px rgba(0,0,0,.3))}' +
      '.op-id small{display:block;opacity:.75;font-size:13px;letter-spacing:.3px}.op-id h2{margin:2px 0 0;font-size:clamp(24px,3.4vw,34px);color:var(--op-ink)}' +
      '.op-chip{display:inline-flex;align-items:center;gap:6px;margin-top:8px;padding:5px 11px;border-radius:999px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.22);font-size:12.5px;font-weight:800}' +
      '.op-chip i{width:8px;height:8px;border-radius:50%;background:#4ef0a6;box-shadow:0 0 0 3px rgba(78,240,166,.25);font-style:normal}' +
      '.op-ring{display:flex;align-items:center;gap:14px;background:rgba(0,0,0,.16);border:1px solid rgba(255,255,255,.16);border-radius:22px;padding:12px 16px}' +
      '.op-ring svg{width:84px;height:84px;transform:rotate(-90deg)}.op-ring .t{font-size:13px;opacity:.85;line-height:1.7}.op-ring .t b{display:block;font-size:15px;opacity:1}' +
      '.op-ring .n{position:absolute;inset:0;display:grid;place-items:center;font-weight:900;font-size:22px;line-height:1}.op-ring .n small{display:block;font-size:10.5px;font-weight:700;opacity:.8;margin-top:2px}' +
      '.op-stats{position:relative;z-index:1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:20px}' +
      '.op-stat{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:12px 14px}.op-stat b{display:block;font-size:22px}.op-stat span{font-size:12.5px;opacity:.8}' +
      '.op-head{display:flex;align-items:center;justify-content:space-between;margin:26px 0 12px}.op-head h3{margin:0;font-size:22px}' +
      '.op-perks{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}' +
      '.op-perk{position:relative;display:flex;flex-direction:column;gap:8px;text-align:right;padding:18px;border-radius:20px;background:#fff;border:1px solid var(--border,rgba(16,35,63,.1));box-shadow:0 10px 28px rgba(7,26,47,.06);cursor:pointer;font-family:inherit;color:var(--text,#10233f);text-decoration:none;transition:transform .15s,box-shadow .15s}' +
      '.op-perk:hover{transform:translateY(-3px);box-shadow:0 16px 34px rgba(7,26,47,.12)}' +
      '.op-perk i{font-style:normal;font-size:24px;width:46px;height:46px;display:grid;place-items:center;border-radius:14px;background:var(--op-soft)}' +
      '.op-perk b{font-size:16px}.op-perk small{color:var(--muted,#617086);font-size:12.5px;line-height:1.6}.op-perk em{font-style:normal;font-size:12px;font-weight:900;color:var(--op-deep);margin-top:auto}' +
      '.op-renew{position:relative;z-index:1;margin-top:18px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 16px;border-radius:18px;background:#fff;color:#2a1a00;box-shadow:0 10px 26px rgba(0,0,0,.18)}' +
      '.op-renew b{font-size:16px}.op-renew .a{display:flex;gap:8px;flex-wrap:wrap}' +
      '.op-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:11px 18px;border-radius:13px;font-weight:900;text-decoration:none;border:0;cursor:pointer;font-family:inherit;white-space:nowrap}' +
      '.op-btn.main{background:#10233f;color:#fff}.op-btn.soft{background:#f1f4fa;color:#10233f}' +
      '.op-up{margin-top:14px;border-radius:24px;padding:22px;position:relative;overflow:hidden;color:var(--up-ink);background:var(--up-bg);box-shadow:0 18px 44px -16px var(--up-glow)}' +
      '.op-up .tag{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.18);font-size:12px;font-weight:900}' +
      '.op-up h4{margin:10px 0 6px;font-size:21px;line-height:1.5;color:var(--up-ink)}.op-up p{margin:0 0 4px;opacity:.9;line-height:1.8}' +
      '.op-up ul{list-style:none;margin:10px 0 14px;padding:0;display:grid;gap:6px}.op-up li{display:flex;gap:8px;align-items:flex-start;line-height:1.7}' +
      '.op-up .row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}' +
      '.op-up .price{font-size:14px;opacity:.9}.op-up .price b{font-size:22px}.op-up .op-btn{background:#fff;color:#10233f}' +
      '.op-pays{display:inline-block;margin-inline-start:6px;padding:3px 9px;border-radius:999px;background:#4ef0a6;color:#06331f;font-size:11.5px;font-weight:900}' +
      '.op-free{border-radius:24px;padding:22px;background:linear-gradient(135deg,#0b2545,#164b7a);color:#fff;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}' +
      '.op-free b{font-size:19px}.op-free p{margin:4px 0 0;opacity:.8}.op-free .op-btn{background:linear-gradient(135deg,#15c5d8,#4d7cff);color:#fff}' +
      '.op-modal{position:fixed;inset:0;z-index:9999;background:rgba(4,17,31,.6);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.op-box{width:min(560px,100%);max-height:86vh;overflow:auto;background:#fff;border-radius:24px;padding:22px;color:#10233f;box-shadow:0 30px 80px rgba(0,0,0,.35)}' +
      '.op-box h3{margin:0 0 6px;font-size:21px}.op-box .x{float:left;border:0;background:#f1f4fa;border-radius:10px;width:36px;height:36px;font-size:18px;cursor:pointer}' +
      '.op-box label{display:block;font-weight:800;margin:14px 0 6px}.op-box input,.op-box textarea{width:100%;border:1px solid rgba(16,35,63,.18);border-radius:12px;padding:11px 12px;font:inherit}' +
      '.op-box textarea{min-height:110px;resize:vertical}.op-item{padding:12px 0;border-bottom:1px solid rgba(16,35,63,.08)}.op-item:last-child{border:0}.op-item b{display:block}.op-item small{color:#617086}' +
      '.op-item a{color:#2f5fe0;font-weight:800}.op-msg{margin-top:10px;font-weight:800}' +
      '@media(max-width:560px){.op-card{padding:20px;border-radius:24px}.op-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.op-stat{padding:10px}.op-stat b{font-size:18px}.op-stat span{font-size:11px}.op-ring{width:100%}.op-perks{grid-template-columns:1fr 1fr;gap:10px}.op-perk{padding:14px}.op-medal{font-size:38px}}' +
      /* nothing about another plan's referral program for a member whose plan has none */
      /* fix102: the wallet card shows only the current balance (the hub keeps "رصيدي وطلباتي" for the rest) */
      '#wallet #walletPendingAvailable,#wallet a[href="p2p-orders.html"],#wallet #walletTxList,#wallet .referral-box,#wallet a[href="partner.html"]{display:none!important}' +
      '#wallet .op-bal-label{color:var(--muted,#617086);font-size:14px;margin:0 0 4px}' +
      'html.orbit-noref #wallet .referral-box,html.orbit-noref #wallet a[href="partner.html"],html.orbit-noref #orbitHub a[href="/partner.html"],html.orbit-noref .orbit-ac-section:has(#orbitReferralCode){display:none!important}';
    document.head.appendChild(st);
  }

  // ---- small window for the benefits that work right here ----
  function modal(title, bodyHtml) {
    var m = document.createElement('div'); m.className = 'op-modal'; m.setAttribute('data-no-translate', '');
    m.innerHTML = '<div class="op-box" role="dialog" aria-modal="true"><button class="x" type="button" aria-label="إغلاق">✕</button><h3>' + esc(title) + '</h3><div class="b">' + bodyHtml + '</div></div>';
    function close() { m.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    m.addEventListener('click', function (e) { if (e.target === m || e.target.closest('.x')) close(); });
    document.addEventListener('keydown', onKey); document.body.appendChild(m);
    return m.querySelector('.b');
  }
  var STATUS = { pending: 'بانتظار الفريق', scheduled: 'تم تحديد موعد', completed: 'مكتملة', cancelled: 'ملغاة' };
  function openConsult() {
    var b = modal('🧑‍🔬 استشارة علمية مجانية', '<p style="margin:0;color:#617086">اكتب سؤالك أو موضوع بحثك، وسيتواصل معك الفريق الأكاديمي.</p>' +
      '<label for="opTopic">الموضوع</label><input id="opTopic" maxlength="150" placeholder="مثال: اختيار طريقة التحليل الإحصائي">' +
      '<label for="opMsg">التفاصيل (اختياري)</label><textarea id="opMsg" maxlength="2000"></textarea>' +
      '<button class="op-btn main" id="opSend" type="button" style="margin-top:14px;width:100%">أرسل طلب الاستشارة</button><div class="op-msg" id="opOut"></div><div id="opMine" style="margin-top:14px"></div>');
    function mine() {
      getJSON('/api/content/consultations/mine').then(function (d) {
        var l = (d.consultations || []).slice(0, 5); if (!l.length) return;
        b.querySelector('#opMine').innerHTML = '<b>طلباتك السابقة</b>' + l.map(function (c) { return '<div class="op-item"><b>' + esc(c.topic) + '</b><small>' + esc(STATUS[c.status] || c.status) + (c.scheduled_at ? ' · الموعد: ' + bdi(c.scheduled_at) : '') + (c.notes ? ' · ' + esc(c.notes) : '') + '</small></div>'; }).join('');
      }).catch(function () {});
    }
    mine();
    b.querySelector('#opSend').onclick = function () {
      var t = b.querySelector('#opTopic').value.trim(), out = b.querySelector('#opOut'), btn = this;
      if (!t) { out.style.color = '#c9283e'; out.textContent = 'اكتب موضوع الاستشارة أولاً.'; return; }
      btn.disabled = true;
      fetch('/api/content/consultations', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: t, message: b.querySelector('#opMsg').value.trim() }) })
        .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.message || 'تعذر الإرسال'); return d; }); })
        .then(function () { out.style.color = '#1a8f62'; out.textContent = '✅ وصل طلبك، وسيتواصل معك الفريق قريبًا.'; b.querySelector('#opTopic').value = ''; b.querySelector('#opMsg').value = ''; mine(); })
        .catch(function (e) { out.style.color = '#c9283e'; out.textContent = e.message; })
        .then(function () { btn.disabled = false; });
    };
  }
  function safeLink(u) { u = String(u || ''); return /^https?:\/\//i.test(u) || /^\/[^/]/.test(u) ? u : ''; }
  function openLibrary() {
    var b = modal('📚 مكتبة المصادر العلمية', '<div class="op-item">جاري التحميل...</div>');
    getJSON('/api/content/open-access').then(function (d) {
      var l = d.resources || [];
      b.innerHTML = l.length ? l.map(function (r) {
        var link = safeLink(r.external_link || r.file_url);
        return '<div class="op-item"><b>' + esc(r.title_ar || r.title_en) + '</b>' + (r.description_ar ? '<small>' + esc(r.description_ar) + '</small><br>' : '') + (link ? '<a href="' + esc(link) + '" target="_blank" rel="noopener">افتح المصدر ←</a>' : '') + '</div>';
      }).join('') : '<div class="op-item">ستُضاف المصادر هنا قريبًا، وستصلك فور توفرها.</div>';
    }).catch(function (e) { b.innerHTML = '<div class="op-item">' + esc(e.message) + '</div>'; });
  }
  function openTrips() {
    var b = modal('✈️ السفرات العلمية', '<div class="op-item">جاري التحميل...</div>');
    getJSON('/api/content/trips').then(function (d) {
      var l = d.trips || [];
      b.innerHTML = l.length ? l.map(function (t) {
        return '<div class="op-item"><b>' + esc(t.title_ar || t.title_en) + '</b><small>' + esc([t.destination, fmtDate(t.trip_date), t.seats_available ? 'المقاعد: ' + t.seats_available : ''].filter(Boolean).join(' · ')) + '</small>' + (t.description_ar ? '<div style="margin-top:4px">' + esc(t.description_ar) + '</div>' : '') + '</div>';
      }).join('') + '<p style="color:#617086;margin:12px 0 0">للحجز تواصل مع الدعم الفني من لوحتك.</p>' : '<div class="op-item">لا توجد سفرات معلنة حاليًا، وسنعلمك فور الإعلان عن السفرة القادمة.</div>';
    }).catch(function (e) { b.innerHTML = '<div class="op-item">' + esc(e.message) + '</div>'; });
  }

  function checkout(code, cycle) { return '/checkout-v3.html?purpose=membership&tier=' + encodeURIComponent(code) + '&cycle=' + (cycle === 'annual' ? 'annual' : 'monthly') + '&renew=1'; }

  function ring(left, total) {
    var r = 34, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, total ? left / total : 0));
    return '<div style="position:relative;width:84px;height:84px;flex:none"><svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="' + r + '" fill="none" stroke="rgba(255,255,255,.2)" stroke-width="8"/>' +
      '<circle cx="42" cy="42" r="' + r + '" fill="none" stroke="var(--op-accent)" stroke-width="8" stroke-linecap="round" stroke-dasharray="' + (c * f).toFixed(1) + ' ' + c.toFixed(1) + '"/></svg>' +
      '<div class="n"><div>' + left + '<small>يوم</small></div></div></div>';
  }

  function upsellHtml(up, act) {
    var nx = up.tier, th = THEME[nx.code] || THEME.gold, cyc = act.billing_cycle === 'annual' ? 'سنويًا' : 'شهريًا';
    var reasons = [], head;
    if (up.unlock_courses > 0) {
      head = 'مع الباقة ' + th.name + ' تُفتح لك ' + cnt(up.unlock_courses, 'دورة', 'دورتان', 'دورات') + ' قيمتها ' + usd(up.unlock_value_cents) + ' دون أي دفع إضافي.';
    } else if (up.would_have_saved_cents > 0) {
      head = 'لو كنت على الباقة ' + th.name + ' في هذه الفترة، لوفّرت ' + usd(up.would_have_saved_cents) + ' إضافية على دوراتك.';
    } else {
      head = 'الخطوة التالية في رحلتك: الباقة ' + th.name + '.';
    }
    if (up.would_have_saved_cents > 0 && up.unlock_courses > 0) reasons.push('وكنت ستوفّر ' + usd(up.would_have_saved_cents) + ' على الدورات التي اشتريتها في هذه الفترة.');
    if (!nx.all_courses_open && nx.discount_percent > act.tier.discount_percent) reasons.push('خصم ' + nx.discount_percent + '% على كل دورة بدل ' + act.tier.discount_percent + '%.');
    if (nx.all_courses_open && !act.tier.all_courses_open) reasons.push('كل الدورات الحالية والجديدة مفتوحة لك طوال الاشتراك.');
    if (up.trips > 0) reasons.push(cnt(up.trips, 'سفرة علمية قادمة', 'سفرتان علميتان قادمتان', 'سفرات علمية قادمة') + ' بانتظارك.');
    else if (nx.includes_trips && !act.tier.includes_trips) reasons.push('السفرات العلمية المنظّمة للمؤتمرات.');
    if (up.extra_library_items > 0) reasons.push(cnt(up.extra_library_items, 'مصدر علمي إضافي', 'مصدران علميان إضافيان', 'مصادر علمية إضافية') + ' في المكتبة.');
    if (nx.referral_enabled && !act.tier.referral_enabled) reasons.push('برنامج الإحالة: تربح عمولة من كل صديق يشترك عن طريقك.');
    reasons.push('تبدأ مزاياها فورًا، والأيام المتبقية من باقتك لا تضيع.');
    var pays = up.would_have_saved_cents >= up.price_diff_cents && up.price_diff_cents > 0;
    return '<div class="op-up" style="--up-bg:' + th.bg + ';--up-glow:' + th.glow + ';--up-ink:' + th.ink + '"><span class="tag">' + th.icon + ' عرض خاص بك قبل التجديد</span>' +
      '<h4>' + esc(head) + '</h4><ul>' + reasons.map(function (r) { return '<li><span>✦</span><span>' + esc(r) + '</span></li>'; }).join('') + '</ul>' +
      '<div class="row"><div class="price">الفرق فقط <b>' + bdi(usd(up.price_diff_cents)) + '</b> ' + cyc + (pays ? '<span class="op-pays">الترقية تسدّد ثمنها</span>' : '') + '</div>' +
      '<a class="op-btn" href="' + checkout(nx.code, act.billing_cycle) + '">انتقل إلى ' + esc(th.name) + ' ←</a></div></div>';
  }

  function renderMember(d) {
    var act = d.active, t = act.tier, th = THEME[t.code] || THEME.bronze, u = d.usage || {};
    document.documentElement.classList.toggle('orbit-noref', !t.referral_enabled);
    var perks = [];
    if (t.all_courses_open) perks.push(['🎓', 'كل الدورات مفتوحة لك', cnt(u.courses_open, 'دورة واحدة متاحة', 'دورتان متاحتان', 'دورات متاحة') + ' الآن، ادخل أيّها مباشرة', 'ابدأ التعلم ←', '#orbitCatalogHead']);
    else if (t.discount_percent > 0) perks.push(['🏷️', 'خصم ' + t.discount_percent + '% على كل دورة', u.saved_cents > 0 ? 'وفّرت حتى الآن ' + usd(u.saved_cents) : 'يُطبّق تلقائيًا عند الشراء', 'تصفّح الدورات ←', '#orbitCatalogHead']);
    if (t.includes_consultations) perks.push(['🧑‍🔬', 'استشارة علمية مجانية', u.consultations ? 'أرسلت ' + cnt(u.consultations, 'طلبًا واحدًا', 'طلبين', 'طلبات') + ' حتى الآن' : 'اسأل الفريق الأكاديمي عن بحثك', 'اطلب استشارة ←', 'consult']);
    if (t.open_access_level && t.open_access_level !== 'none') perks.push(['📚', 'مكتبة المصادر العلمية', u.library_items ? cnt(u.library_items, 'مصدر واحد', 'مصدران', 'مصادر') + ' متاحة لك' : 'مراجع ومصادر مختارة', 'افتح المكتبة ←', 'library']);
    if (t.includes_trips) perks.push(['✈️', 'السفرات العلمية', u.trips ? cnt(u.trips, 'سفرة قادمة', 'سفرتان قادمتان', 'سفرات قادمة') : 'سفرات منظّمة لمؤتمرات علمية', 'عرض السفرات ←', 'trips']);
    if (t.referral_enabled) perks.push(['🔗', 'برنامج الإحالة', 'عمولتك تبدأ من ' + (t.referral_percent || 1) + '% على كل اشتراك عن طريقك', 'كود الإحالة ←', '/partner.html']);
    perks.push(['💬', 'دعم فني لمشتركي الباقة', 'نجيبك بسرعة على أي سؤال', 'تواصل معنا ←', 'support']);

    var renew = '';
    if (act.renewal_window && d.renew) {
      var dl = act.days_left;
      var when = dl <= 0 ? 'تنتهي باقتك اليوم' : dl === 1 ? 'تنتهي باقتك غدًا' : 'تنتهي باقتك بعد ' + dl + ' أيام';
      renew = '<div class="op-renew"><div><b>⏰ ' + esc(when) + '</b><div style="font-size:13px;margin-top:3px">جدّد الآن وتُضاف المدة الجديدة بعد نهاية الحالية، فلا يضيع أي يوم.</div></div><div class="a">' +
        '<a class="op-btn main" href="' + checkout(t.code, act.billing_cycle) + '">جدّد ' + bdi(usd(d.renew.price_cents)) + '</a>' +
        (act.billing_cycle !== 'annual' && d.renew.annual_saves_cents > 0 ? '<a class="op-btn soft" href="' + checkout(t.code, 'annual') + '">سنوي ووفّر ' + bdi(usd(d.renew.annual_saves_cents)) + '</a>' : '') + '</div></div>';
    }

    var sec = $('orbitPlan');
    sec.style.setProperty('--op-soft', 'color-mix(in srgb,' + th.accent + ' 35%, #fff)');
    sec.style.setProperty('--op-deep', t.code === 'diamond' ? '#2a3fae' : t.code === 'gold' ? '#8a6400' : '#7a4a26');
    sec.innerHTML =
      '<div class="op-card" style="--op-bg:' + th.bg + ';--op-glow:' + th.glow + ';--op-accent:' + th.accent + ';--op-ink:' + th.ink + '">' +
        '<div class="op-top"><div class="op-id"><span class="op-medal">' + th.icon + '</span><div><small>عضويتك في أوربت</small><h2>الباقة ' + th.name + '</h2>' +
          '<span class="op-chip"><i></i>فعّالة · ' + (act.billing_cycle === 'annual' ? 'اشتراك سنوي' : 'اشتراك شهري') + '</span></div></div>' +
          (act.days_left != null ? '<div class="op-ring">' + ring(act.days_left, act.total_days) + '<div class="t"><b>متبقٍ من اشتراكك</b>ينتهي في ' + esc(fmtDate(act.expires_at)) + '</div></div>' : '') +
        '</div>' +
        '<div class="op-stats">' +
          '<div class="op-stat"><b>' + (t.all_courses_open ? (u.courses_open || 0) : bdi(usd(u.saved_cents))) + '</b><span>' + (t.all_courses_open ? 'دورات مفتوحة لك' : 'وفّرتها بباقتك') + '</span></div>' +
          '<div class="op-stat"><b>' + (u.courses_bought || 0) + '</b><span>دورات اشتريتها بباقتك</span></div>' +
          '<div class="op-stat"><b>' + (u.library_items || 0) + '</b><span>مصدر في مكتبتك</span></div>' +
        '</div>' + renew +
      '</div>' +
      (act.renewal_window && d.upsell ? upsellHtml(d.upsell, act) : '') +
      '<div class="op-head"><h3>مزايا باقتك</h3></div>' +
      '<div class="op-perks">' + perks.map(function (p) {
        var inner = '<i>' + p[0] + '</i><b>' + esc(p[1]) + '</b><small>' + esc(p[2]) + '</small><em>' + esc(p[3]) + '</em>';
        return /^[/#]/.test(p[4]) ? '<a class="op-perk" href="' + p[4] + '">' + inner + '</a>' : '<button class="op-perk" type="button" data-op="' + p[4] + '">' + inner + '</button>';
      }).join('') + '</div>';
    sec.onclick = function (e) {
      var b = e.target.closest('[data-op]'); if (b) { var k = b.getAttribute('data-op'); if (k === 'consult') openConsult(); else if (k === 'library') openLibrary(); else if (k === 'trips') openTrips(); else if (k === 'support') { var s = document.querySelector('[data-ac-open="orbitSupportCenter"]'); if (s) s.click(); else location.href = '/support.html'; } return; }
      var a = e.target.closest('a[href^="#"]'); if (a) { var el = document.querySelector(a.getAttribute('href')); if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
    };
    hideOtherPlans(); tidy(t);
  }

  // fix101: with no referral program the wallet is just the wallet; the welcome line says the plan.
  function tidy(t) {
    var w = document.querySelector('#wallet h3');
    if (w) { w.setAttribute('data-no-translate', ''); w.setAttribute('data-ar', 'المحفظة'); w.textContent = 'المحفظة'; if (!document.querySelector('#wallet .op-bal-label')) { var lb = document.createElement('p'); lb.className = 'op-bal-label'; lb.textContent = 'رصيدك الحالي'; w.parentNode.insertBefore(lb, w.nextSibling); } }
    var noref = !t || !t.referral_enabled;
    var run = function () {
      if (noref) {
        var h = document.querySelector('#wallet h3'); if (h && /الإحالة/.test(h.textContent)) { h.setAttribute('data-no-translate', ''); h.setAttribute('data-ar', 'المحفظة'); h.textContent = 'المحفظة'; }
        document.querySelectorAll('small').forEach(function (e) { if (e.children.length === 0 && /^كود الإحالة وروابط المشاركة$/.test(e.textContent.trim())) { e.setAttribute('data-no-translate', ''); e.setAttribute('data-ar', 'روابط مشاركة حسابك'); e.textContent = 'روابط مشاركة حسابك'; } });
        document.querySelectorAll('#studentNav a[data-target="wallet"]').forEach(function (a) { [].forEach.call(a.childNodes, function (n) { if (n.nodeType === 3 && /الإحالة/.test(n.textContent)) n.textContent = n.textContent.replace(/\s*والإحالة/, ''); }); });
      }
      var ml = $('membershipLine'); if (ml && /جاري تحميل/.test(ml.textContent)) ml.textContent = t ? 'باقتك الحالية: ' + (THEME[t.code] ? 'الباقة ' + THEME[t.code].name : t.name_ar) : 'ابدأ بالدورات المتاحة لك من هنا.';
    };
    run(); setTimeout(run, 1500); setTimeout(run, 4000);
  }

  // A member's page names no other plan: the "plans" links lead to their own plan card.
  function hideOtherPlans() {
    var fix = function () {
      document.querySelectorAll('#studentNav a[href="/#plans"], #orbitHub a[href="/membership.html"]').forEach(function (a) {
        a.setAttribute('href', '#orbitPlan'); a.removeAttribute('data-target');
        var b = a.querySelector('b'); if (b) { b.textContent = 'باقتي'; var s = a.querySelector('small'); if (s) s.textContent = 'مزاياك ومدة اشتراكك'; }
        else { var ic = a.querySelector('.icon'); a.textContent = ''; if (ic) a.appendChild(ic); a.appendChild(document.createTextNode('باقتي')); }
        a.addEventListener('click', function (e) { var el = $('orbitPlan'); if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); var sb = $('sidebar'); if (sb) sb.classList.remove('open'); var ov = $('overlay'); if (ov) ov.classList.remove('show'); } });
      });
    };
    fix(); setTimeout(fix, 1500);
  }

  function renderFree() {
    document.documentElement.classList.add('orbit-noref'); tidy(null);
    $('orbitPlan').innerHTML = '<div class="op-free"><div><b>⭐ ارتقِ بتجربتك في أوربت</b><p>مع الباقات تحصل على خصومات على الدورات، واستشارات علمية مجانية، ومكتبة مصادر.</p></div><a class="op-btn" href="/#plans">اكتشف الباقات ←</a></div>';
  }

  function start() {
    var w = document.querySelector('.welcome'); if (!w || $('orbitPlan')) return;
    css();
    var sec = document.createElement('section'); sec.id = 'orbitPlan'; sec.setAttribute('data-no-translate', '');
    w.parentNode.insertBefore(sec, w.nextSibling);
    getJSON('/api/membership/insights').then(function (d) { if (d && d.active) renderMember(d); else renderFree(); })
      .catch(function (e) { if (e && e.data && e.data.error === 'unauthorized') sec.remove(); else sec.remove(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
