(() => {
  const $ = (id) => document.getElementById(id);
  let me = null;
  let publishStatus = null;

  async function api(path, options = {}) {
    const init = {
      credentials: 'include',
      headers: { ...(options.headers || {}) },
      ...options
    };
    if (init.body && !(init.body instanceof FormData) && !init.headers['Content-Type']) {
      init.headers['Content-Type'] = 'application/json';
    }
    const res = await fetch('/api/publish' + path, init);
    let data = {};
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const err = new Error(data.message || data.error || `HTTP ${res.status}`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function money(cents) {
    return '$' + (Number(cents || 0) / 100).toFixed(0);
  }
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function show(id, yes) { $(id)?.classList.toggle('hidden', !yes); }
  function statusLabel(s) {
    const map = {
      payment_pending:'بانتظار الدفع',preparing:'قيد التجهيز',journal_selection:'اختيار مجلة',
      ready_to_submit:'جاهز للإرسال',submitted:'Submitted',with_editor:'With Editor',
      under_review:'Under Review',minor_revision:'Minor Revision',major_revision:'Major Revision',
      resubmitted:'Resubmitted',accepted:'Accepted',rejected:'Rejected',
      production:'Production',published:'Published',closed:'Closed',
      pending:'قيد المراجعة',approved:'مقبول'
    };
    return map[s] || s || '-';
  }

  async function loadPaymentMethods() {
    const selects = [$('accessPayment'), $('publicationPayment')].filter(Boolean);
    try {
      const res = await fetch('/api/payment-methods', { credentials:'include' });
      const data = await res.json();
      const methods = Array.isArray(data.methods) ? data.methods : [];
      const html = methods.map(m => `<option value="${esc(m.code)}">${esc(m.name_ar || m.name_en || m.code)}</option>`).join('');
      selects.forEach(s => s.innerHTML = html || '<option value="">لا توجد وسيلة دفع مفعلة</option>');
      if (data.manual === false) {   // fix73: P2P only — pay from Orbit balance, no receipt upload
        document.querySelectorAll('#accessForm input[name=proof], #publicationForm input[name=proof]').forEach(i => {
          i.required = false; const f = i.closest('.field'); if (f) f.style.display = 'none';
        });
        selects.forEach(s => {
          if (s.dataset.p2pNote) return; s.dataset.p2pNote = '1';
          const n = document.createElement('div'); n.className = 'muted'; n.style.marginTop = '6px';
          n.innerHTML = 'ينخصم من رصيد أوربت ويتفعّل فوراً. رصيدك ما يكفي؟ <a href="/p2p.html">اشحنه من وكلاء أوربت (P2P)</a>';
          s.parentNode.appendChild(n);
        });
      }
    } catch (_) {
      selects.forEach(s => s.innerHTML = '<option value="">تعذر تحميل وسائل الدفع</option>');
    }
  }

  async function detectUser() {
    try {
      const res = await fetch('/api/auth/me', { credentials:'include' });
      if (!res.ok) throw new Error();
      const data = await res.json();
      me = data.user;
      $('accountBtn').textContent = me.firstName ? `حساب ${me.firstName}` : 'حسابي';
      $('accountBtn').href = me.role === 'admin' ? '/admin.html' : '/student.html';
      return true;
    } catch (_) {
      me = null;
      return false;
    }
  }

  async function loadStatus() {
    if (!me) {
      $('gateBadge').textContent = 'غير مسجل';
      show('guestBox', true);
      show('payBox', false); show('pendingBox', false); show('activeBox', false); show('explorer', false);
      return;
    }
    try {
      publishStatus = await api('/status');
      const active = !!publishStatus.access?.active;
      const latest = publishStatus.latestAccessRequest;
      if (active) {
        $('gateBadge').textContent = 'مفعّل';
        $('gateBadge').className = 'status-pill active';
        $('accessExpiry').textContent = 'صالح حتى ' + new Date(publishStatus.access.expiresAt).toLocaleDateString('ar-IQ');
        show('activeBox', true); show('payBox', false); show('pendingBox', false); show('guestBox', false); show('explorer', true);
      } else if (latest?.status === 'pending') {
        $('gateBadge').textContent = 'قيد المراجعة';
        $('gateBadge').className = 'status-pill pending';
        show('pendingBox', true); show('payBox', false); show('activeBox', false); show('guestBox', false); show('explorer', false);
      } else {
        $('gateBadge').textContent = 'مقفل';
        $('gateBadge').className = 'status-pill';
        show('payBox', true); show('pendingBox', false); show('activeBox', false); show('guestBox', false); show('explorer', false);
        if (latest?.status === 'rejected' && latest.rejection_reason) {
          $('accessMsg').innerHTML = `<div class="notice danger">سبب رفض الطلب السابق: ${esc(latest.rejection_reason)}</div>`;
        }
      }
      renderCases(publishStatus.cases || []);
    } catch (e) {
      if (e.status === 401) location.href = '/login.html?next=/publish.html';
    }
  }

  function renderCases(cases) {
    const box = $('caseList');
    if (!box) return;
    if (!cases.length) {
      box.innerHTML = '<div class="panel muted">ما عندك Publication Case بعد.</div>';
      return;
    }
    box.innerHTML = cases.map(c => `
      <article class="case-card">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:start">
          <div>
            <b>${esc(c.manuscript_title)}</b>
            <div class="muted">${esc(c.case_code)} ${c.target_journal_name ? '· ' + esc(c.target_journal_name) : ''}</div>
          </div>
          <span class="status-pill ${esc(c.status)}">${esc(statusLabel(c.status))}</span>
        </div>
        <div class="muted" style="margin-top:8px">Payment: ${esc(statusLabel(c.payment_status))} · Updated ${new Date(c.updated_at).toLocaleDateString('ar-IQ')}</div>
      </article>`).join('');
  }

  $('startBtn').onclick = () => $('gate').scrollIntoView({behavior:'smooth'});
  $('closeModal').onclick = () => show('journalModal', false);
  $('journalModal').onclick = (e) => { if (e.target === $('journalModal')) show('journalModal', false); };

  // fix74 (third review, point 2): one Idempotency-Key per payment attempt, renewed after a success.
  const newKey = () => ('op-' + ((window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)))).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
  let accessKey = newKey(), caseKey = newKey();

  $('accessForm').onsubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const btn = e.submitter; btn.disabled = true; btn.textContent = 'جاري الإرسال...';
    try {
      const fd = new FormData(form);
      await api('/access/request', { method:'POST', body:fd, headers:{ 'Idempotency-Key': accessKey } });
      accessKey = newKey();
      const fromBal = fd.get('paymentMethod') === 'orbit_balance';
      $('accessMsg').innerHTML = fromBal ? '<div class="notice success">تم الدفع من رصيدك وتفعّل Journal Explorer.</div>' : '<div class="notice success">تم إرسال الطلب. بانتظار موافقة الإدارة.</div>';
      await loadStatus();
    } catch (err) {
      $('accessMsg').innerHTML = `<div class="notice danger">${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'إرسال طلب التفعيل';
    }
  };

  $('publicationForm').onsubmit = async (e) => {
    e.preventDefault();
    if (!me) { location.href = '/login.html?next=/publish.html'; return; }
    const form = e.currentTarget;
    const btn = e.submitter; btn.disabled = true; btn.textContent = 'جاري إنشاء الملف...';
    try {
      const fd = new FormData(form);
      const out = await api('/publication/request', { method:'POST', body:fd, headers:{ 'Idempotency-Key': caseKey } });
      caseKey = newKey();
      $('publicationMsg').innerHTML = `<div class="notice success">تم إنشاء الملف ${esc(out.caseCode)}. ${out.status === 'preparing' ? 'تم الدفع من رصيدك.' : 'الدفع قيد المراجعة.'}</div>`;
      form.reset();
      await loadPaymentMethods();
      await loadStatus();
    } catch (err) {
      $('publicationMsg').innerHTML = `<div class="notice danger">${esc(err.message)}</div>`;
    } finally {
      btn.disabled = false; btn.textContent = 'إنشاء Publication Case';
    }
  };

  // ORBIT_PUBLISH_COMPARE_SAVE_UI_2_5

  const savedJournalIds = new Set();
  const compareJournalIds = new Set();
  let savedJournalCache = [];

  function journalIdNumber(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  function syncSavedCount() {
    if ($('savedCount')) $('savedCount').textContent = String(savedJournalIds.size);
  }

  async function refreshSavedJournalIds() {
    try {
      const out = await api('/journals/saved');
      savedJournalCache = Array.isArray(out.journals) ? out.journals : [];
      savedJournalIds.clear();
      savedJournalCache.forEach(j => {
        const id = journalIdNumber(j.id);
        if (id) savedJournalIds.add(id);
      });
      syncSavedCount();
      return savedJournalCache;
    } catch (err) {
      return savedJournalCache;
    }
  }

  function updateSaveButton(btn, id) {
    if (!btn) return;
    const saved = savedJournalIds.has(Number(id));
    btn.textContent = saved ? '★ Saved' : '☆ Save';
    btn.classList.toggle('is-saved', saved);
  }

  function updateAllSaveButtons(id) {
    document.querySelectorAll(`[data-save-journal="${id}"]`).forEach(btn => updateSaveButton(btn, id));
  }

  async function toggleSaveJournal(id, btn) {
    id = journalIdNumber(id);
    if (!id) return;

    const wasSaved = savedJournalIds.has(id);
    if (btn) btn.disabled = true;

    try {
      await api(`/journals/${id}/save`, { method: wasSaved ? 'DELETE' : 'POST' });

      if (wasSaved) savedJournalIds.delete(id);
      else savedJournalIds.add(id);

      syncSavedCount();
      updateAllSaveButtons(id);

      if ($('savedJournalsPanel') && !$('savedJournalsPanel').classList.contains('hidden')) {
        await openSavedJournalsPanel(true);
      }
    } catch (err) {
      alert(err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function updateCompareUi() {
    const n = compareJournalIds.size;
    if ($('compareCount')) $('compareCount').textContent = String(n);
    if ($('compareSelectedBtn')) $('compareSelectedBtn').disabled = n < 2;
    if ($('clearCompareBtn')) $('clearCompareBtn').classList.toggle('hidden', n === 0);
    if ($('compareTray')) $('compareTray').classList.toggle('hidden', n === 0);
    if ($('compareTrayText')) $('compareTrayText').textContent = `${n} journal${n === 1 ? '' : 's'}`;

    document.querySelectorAll('[data-compare-journal]').forEach(btn => {
      const id = journalIdNumber(btn.dataset.compareJournal);
      const selected = id && compareJournalIds.has(id);
      btn.textContent = selected ? '✓ Compare' : '+ Compare';
      btn.classList.toggle('is-selected', !!selected);
    });
  }

  function toggleCompareJournal(id) {
    id = journalIdNumber(id);
    if (!id) return;

    if (compareJournalIds.has(id)) {
      compareJournalIds.delete(id);
    } else {
      if (compareJournalIds.size >= 4) {
        alert('يمكن مقارنة 4 مجلات كحد أقصى.');
        return;
      }
      compareJournalIds.add(id);
    }

    updateCompareUi();
  }

  function bindJournalCardActions(root=document) {
    root.querySelectorAll('[data-journal]').forEach(b => {
      b.onclick = () => openJournal(b.dataset.journal);
    });

    root.querySelectorAll('[data-save-journal]').forEach(b => {
      const id = journalIdNumber(b.dataset.saveJournal);
      updateSaveButton(b, id);
      b.onclick = () => toggleSaveJournal(id, b);
    });

    root.querySelectorAll('[data-compare-journal]').forEach(b => {
      b.onclick = () => toggleCompareJournal(b.dataset.compareJournal);
    });

    updateCompareUi();
  }

  function renderSavedJournalCard(j) {
    const id = journalIdNumber(j.id);
    const q = j.scimago?.bestQuartile || j.latest_quartile || '';
    const qClass = quartileClass(q);

    return `
      <article class="saved-journal-card">
        <div>
          <b>${esc(j.title)}</b>
          <div class="muted tiny">${esc(j.publisher || '')}${j.country ? ' · ' + esc(j.country) : ''}</div>
          <div class="tags">
            ${q ? `<span class="tag ${qClass}">${esc(q)}${j.scimago?.year ? ' · SCImago SJR ' + esc(j.scimago.year) : ''}</span>` : ''}
            ${j.scopus_active ? '<span class="tag">Scopus active</span>' : ''}
            ${j.open_access ? '<span class="tag">Open Access</span>' : ''}
          </div>
        </div>
        <div class="journal-card-actions">
          <button class="btn btn-outline" data-save-journal="${id}" type="button">★ Saved</button>
          <button class="btn btn-outline" data-compare-journal="${id}" type="button">+ Compare</button>
          <button class="btn btn-outline" data-journal="${id}" type="button">Journal Intelligence</button>
        </div>
      </article>
    `;
  }

  async function openSavedJournalsPanel(forceOpen=false) {
    const panel = $('savedJournalsPanel');
    if (!panel) return;

    if (!forceOpen && !panel.classList.contains('hidden')) {
      panel.classList.add('hidden');
      return;
    }

    panel.classList.remove('hidden');
    panel.innerHTML = '<div class="notice">Loading saved journals...</div>';

    try {
      const rows = await refreshSavedJournalIds();

      if (!rows.length) {
        panel.innerHTML = '<div class="notice">ما عندك مجلات محفوظة لحد الآن.</div>';
        return;
      }

      panel.innerHTML = `
        <div class="saved-panel-head">
          <div>
            <b>Saved Journals</b>
            <div class="muted tiny">${rows.length} saved journal${rows.length === 1 ? '' : 's'}</div>
          </div>
        </div>
        <div class="saved-journal-list">
          ${rows.map(renderSavedJournalCard).join('')}
        </div>
      `;

      bindJournalCardActions(panel);
    } catch (err) {
      panel.innerHTML = `<div class="notice danger">${esc(err.message)}</div>`;
    }
  }

  function compareValue(j, field) {
    switch (field) {
      case 'quartile': return j.scimago?.bestQuartile || j.latest_quartile || 'N/A';
      case 'sjr': return j.scimago?.sjr ?? 'N/A';
      case 'hindex': return j.scimago?.hIndex ?? 'N/A';
      case 'scopus': return j.scopus_status || (j.scopus_active ? 'Active' : 'Not verified as active');
      case 'coverage': return j.scopus_coverage || j.scimago?.coverage || 'N/A';
      case 'oa': return j.open_access ? 'Yes' : 'No / not marked';
      case 'apc': return j.apc_usd == null ? 'Not stored' : (j.apc_usd === 0 ? 'No APC' : '$' + j.apc_usd);
      case 'issn': return j.issn || j.scopus_issn || 'N/A';
      case 'country': return j.country || 'N/A';
      case 'publisher': return j.publisher || 'N/A';
      default: return 'N/A';
    }
  }

  async function compareSelectedJournals() {
    const ids = Array.from(compareJournalIds);
    if (ids.length < 2) {
      alert('اختاري مجلتين على الأقل للمقارنة.');
      return;
    }

    try {
      const out = await api('/journals/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });

      const journals = Array.isArray(out.journals) ? out.journals : [];
      if (journals.length < 2) throw new Error('compare_failed');

      const byId = new Map(journals.map(j => [Number(j.id), j]));
      const ordered = ids.map(id => byId.get(Number(id))).filter(Boolean);

      const rows = [
        ['Publisher', 'publisher'],
        ['Country', 'country'],
        ['SCImago Best Quartile', 'quartile'],
        ['SJR', 'sjr'],
        ['H-index', 'hindex'],
        ['Scopus status', 'scopus'],
        ['Coverage', 'coverage'],
        ['Open Access', 'oa'],
        ['APC', 'apc'],
        ['ISSN', 'issn']
      ];

      $('modalTitle').textContent = 'Compare Journals';
      $('modalMeta').textContent = `${ordered.length} journals · maximum 4`;
      $('modalBody').innerHTML = `
        <div class="compare-note">
          SCImago quartiles are displayed as SCImago SJR data and are not official Scopus CiteScore quartiles.
        </div>
        <div class="compare-table-wrap">
          <table class="compare-table">
            <thead>
              <tr>
                <th>Metric</th>
                ${ordered.map(j => `<th>${esc(j.title)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${rows.map(([label, field]) => `
                <tr>
                  <th>${esc(label)}</th>
                  ${ordered.map(j => `<td>${esc(compareValue(j, field))}</td>`).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;

      show('journalModal', true);
    } catch (err) {
      alert(err.message);
    }
  }

  const journalSearchPageSize = 30;
  let journalSearchPage = 1;

  async function searchJournals(page = 1) {
    journalSearchPage = Math.max(1, Number(page) || 1);

    const p = new URLSearchParams();
    const q = $('journalQuery').value.trim();

    if (q) p.set('q', q);
    if ($('quartileFilter').value) p.set('quartile', $('quartileFilter').value);
    if ($('indexFilter').value) p.set('indexing', $('indexFilter').value);
    if ($('countryFilter').value.trim()) p.set('country', $('countryFilter').value.trim());

    p.set('no_apc', $('noApcFilter').value);
    p.set('open_access', $('oaFilter').value);

    p.set('limit', String(journalSearchPageSize));
    p.set('offset', String((journalSearchPage - 1) * journalSearchPageSize));

    $('searchBtn').disabled = true;
    $('searchMeta').textContent = 'جاري البحث...';

    const pagination = $('journalPagination');
    const prevBtn = $('journalPrevPage');
    const nextBtn = $('journalNextPage');
    const pageInfo = $('journalPageInfo');

    try {
      const out = await api('/journals/search?' + p.toString());
      const box = $('journalResults');

      const total = Number(out.count || 0);
      const limit = Number(out.limit || journalSearchPageSize);
      const offset = Number(out.offset || 0);
      const totalPages = Math.max(1, Math.ceil(total / limit));

      // fix95: say what Orbit understood from the sentence
      const und = out.understood;
      const undHtml = und ? ('<div class="orbit-understood" style="margin:0 0 10px;padding:10px 14px;border-radius:12px;background:#f2f6ff;border:1px solid rgba(77,124,255,.25);color:#1f3a7a;line-height:1.9">' +
        (und.labels && und.labels.length ? '🧠 فهمت طلبك: ' + und.labels.map(x => '<b style="display:inline-block;margin:0 3px;padding:1px 9px;border-radius:999px;background:#fff;border:1px solid rgba(77,124,255,.3)"><bdi>' + esc(x) + '</bdi></b>').join(' ') : '🧠 لم أفهم المجال المطلوب من الجملة.') +
        (und.unknown && und.unknown.length ? '<div style="font-size:13px;color:#617086">كلمات لم أفهمها: ' + und.unknown.map(escapeHtml).join('، ') + ' — جرّب كتابة المجال بكلمة أخرى أو بالإنكليزي.</div>' : '') + '</div>') : '';
      const setMeta = (txt) => { $('searchMeta').innerHTML = undHtml + esc(txt); };
      if (!out.results.length) {
        box.innerHTML = '<div class="notice">لا توجد نتائج مطابقة داخل قاعدة Orbit الحالية.' + (und ? ' جرّب حذف أحد الشروط (مثل الربع أو البلد) أو كتابة المجال بكلمة أخرى.' : '') + '</div>';
        setMeta(`${total} نتيجة`);

        if (pagination) {
          pagination.classList.add('hidden');
        }

        return;
      }

      const firstResult = offset + 1;
      const lastResult = Math.min(offset + out.results.length, total);

      setMeta(`${total} نتيجة · عرض ${firstResult}-${lastResult} · صفحة ${journalSearchPage} من ${totalPages}`);

      box.innerHTML = out.results.map(j => {
        const qClass = (j.scimago?.bestQuartile || j.latest_quartile || '').toLowerCase();
        const indexTags = (j.indexing || [])
          .slice(0, 4)
          .map(x => `<span class="tag">${esc(x)}</span>`)
          .join('');

        return `<article class="journal-card">
          <div>
            <b style="font-size:18px">${esc(j.title)}</b>
            <div class="muted">${esc(j.publisher || '')}${j.country ? ' · ' + esc(j.country) : ''}${(j.issn || j.scopus_issn) ? ' · ISSN ' + esc(j.issn || j.scopus_issn) : ''}</div>
            <div class="tags">
              ${j.scimago?.bestQuartile ? `<span class="tag ${qClass}">${esc(j.scimago.bestQuartile)} · SCImago SJR ${esc(j.scimago.year)}</span>` : ''}
              ${j.scopus_active ? '<span class="tag">Scopus active</span>' : ''}
              ${j.open_access ? '<span class="tag">Open Access</span>' : ''}
              ${j.apc_usd === 0 ? '<span class="tag">No APC</span>' : (j.apc_usd ? `<span class="tag">APC $${esc(j.apc_usd)}</span>` : '')}
              ${indexTags}
            </div>
          </div>

          <div class="journal-card-actions">
            <button class="btn btn-outline" data-save-journal="${j.id}" type="button">${savedJournalIds.has(Number(j.id)) ? '★ Saved' : '☆ Save'}</button>
            <button class="btn btn-outline" data-compare-journal="${j.id}" type="button">${compareJournalIds.has(Number(j.id)) ? '✓ Compare' : '+ Compare'}</button>
            <button class="btn btn-outline" data-journal="${j.id}" type="button">Journal Intelligence</button>
          </div>
        </article>`;
      }).join('');

      await refreshSavedJournalIds();
      bindJournalCardActions(box);

      if (pagination && prevBtn && nextBtn && pageInfo) {
        pagination.classList.toggle('hidden', totalPages <= 1);

        prevBtn.disabled = journalSearchPage <= 1;
        nextBtn.disabled = journalSearchPage >= totalPages;

        pageInfo.textContent = `صفحة ${journalSearchPage} من ${totalPages}`;

        prevBtn.onclick = () => {
          if (journalSearchPage > 1) {
            searchJournals(journalSearchPage - 1);
          }
        };

        nextBtn.onclick = () => {
          if (journalSearchPage < totalPages) {
            searchJournals(journalSearchPage + 1);
          }
        };
      }

    } catch (err) {
      $('searchMeta').textContent = '';
      $('journalResults').innerHTML = `<div class="notice danger">${esc(err.message)}</div>`;

      if (pagination) {
        pagination.classList.add('hidden');
      }

    } finally {
      $('searchBtn').disabled = false;
    }
  }

  // ORBIT_PUBLISH_JOURNAL_INTELLIGENCE_UI_2_4

  function quartileClass(q) {
    const v = String(q || '').toUpperCase();
    return ['Q1','Q2','Q3','Q4'].includes(v) ? v.toLowerCase() : '';
  }

  function renderCategoryQuartiles(map) {
    const entries = Object.entries(map || {});

    if (!entries.length) {
      return '<div class="muted">No category quartile data available.</div>';
    }

    return `
      <div class="quartile-list">
        ${entries.map(([category, quartile]) => `
          <div class="quartile-row">
            <div class="quartile-name">${esc(category)}</div>
            <span class="tag ${quartileClass(quartile)}">${esc(quartile || '-')}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderAreaQuartiles(scimago) {
    const entries = Object.entries(scimago?.areaQuartiles || {});
    const names = Array.isArray(scimago?.areas) ? scimago.areas : [];

    if (!entries.length && !names.length) {
      return '<div class="muted">No subject-area data available.</div>';
    }

    if (!entries.length) {
      return `
        <div class="area-tags">
          ${names.map(name => `<span class="tag">${esc(name)}</span>`).join('')}
        </div>
      `;
    }

    return `
      <div class="quartile-list">
        ${entries.map(([code, quartile], index) => {
          const name = names[index] || `SCImago Area ${code}`;

          return `
            <div class="quartile-row">
              <div>
                <div class="quartile-name">${esc(name)}</div>
                <div class="muted tiny">Area code ${esc(code)}</div>
              </div>
              <span class="tag ${quartileClass(quartile)}">${esc(quartile || '-')}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  async function openJournal(id) {
    try {
      const out = await api('/journals/' + encodeURIComponent(id));
      const j = out.journal;
      const sm = j.scimago || null;

      $('modalTitle').textContent = j.title;

      $('modalMeta').textContent = [
        j.publisher,
        j.country,
        (j.issn || j.scopus_issn)
          ? 'ISSN ' + (j.issn || j.scopus_issn)
          : '',
        (j.eissn || j.scopus_eissn)
          ? 'eISSN ' + (j.eissn || j.scopus_eissn)
          : ''
      ].filter(Boolean).join(' · ');

      const history = out.history.length ? `
        <section class="pub-detail-section">
          <div class="pub-section-head">
            <div>
              <h3>Journal Classification History</h3>
              <p class="muted">Category-level historical records stored by Orbit Publish.</p>
            </div>
          </div>

          <div class="history-wrap">
            <table class="history">
              <thead>
                <tr>
                  <th>Year</th>
                  <th>Category</th>
                  <th>Quartile</th>
                  <th>CiteScore</th>
                  <th>Percentile</th>
                  <th>Source</th>
                </tr>
              </thead>

              <tbody>
                ${out.history.map(h => `
                  <tr>
                    <td>${esc(h.year)}</td>
                    <td>${esc(h.category || '-')}</td>
                    <td>
                      ${h.quartile
                        ? `<span class="tag ${quartileClass(h.quartile)}">${esc(h.quartile)}</span>`
                        : '-'}
                    </td>
                    <td>${esc(h.citescore ?? '-')}</td>
                    <td>${esc(h.percentile ?? '-')}</td>
                    <td>${esc(h.source_label || '-')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      ` : `
        <section class="pub-detail-section">
          <h3>Journal Classification History</h3>
          <div class="notice">No classification history is currently stored for this journal.</div>
        </section>
      `;

      const scimagoSection = sm ? `
        <section class="pub-detail-section scimago-section">

          <div class="pub-section-head">
            <div>
              <div class="source-eyebrow">SCImago Journal & Country Rank</div>
              <h3>SCImago SJR Intelligence</h3>
              <p class="muted">
                Ranking information derived from the SCImago SJR dataset for ${esc(sm.year)}.
              </p>
            </div>

            <span class="source-badge">Data year ${esc(sm.year)}</span>
          </div>

          <div class="publish-metric-grid">

            <div class="publish-metric featured">
              <span class="metric-label">Best Quartile</span>
              <strong class="metric-value ${quartileClass(sm.bestQuartile)}">
                ${esc(sm.bestQuartile || 'N/A')}
              </strong>
              <span class="metric-help">SCImago SJR Best Quartile</span>
            </div>

            <div class="publish-metric">
              <span class="metric-label">SJR</span>
              <strong class="metric-value">
                ${sm.sjr == null ? 'N/A' : esc(sm.sjr)}
              </strong>
              <span class="metric-help">SCImago Journal Rank</span>
            </div>

            <div class="publish-metric">
              <span class="metric-label">H-index</span>
              <strong class="metric-value">
                ${sm.hIndex == null ? 'N/A' : esc(sm.hIndex)}
              </strong>
              <span class="metric-help">SCImago H-index</span>
            </div>

            <div class="publish-metric">
              <span class="metric-label">Coverage</span>
              <strong class="metric-value metric-small">
                ${esc(sm.coverage || 'N/A')}
              </strong>
              <span class="metric-help">SCImago coverage record</span>
            </div>

          </div>

          <div class="pub-intelligence-grid">

            <div class="intel-card">
              <div class="intel-title">
                <h4>Category Quartiles</h4>
                <span>${Object.keys(sm.categoryQuartiles || {}).length}</span>
              </div>

              ${renderCategoryQuartiles(sm.categoryQuartiles)}
            </div>

            <div class="intel-card">
              <div class="intel-title">
                <h4>Subject Area Quartiles</h4>
                <span>${Object.keys(sm.areaQuartiles || {}).length}</span>
              </div>

              ${renderAreaQuartiles(sm)}
            </div>

          </div>

          <div class="source-note">
            <strong>Quartile source:</strong>
            ${esc(sm.sourceLabel || 'SCImago SJR')}
            · Data year ${esc(sm.year)}

            ${sm.updatedAt
              ? ` · imported ${esc(sm.updatedAt)}`
              : ''}

            <br>

            SCImago SJR is based on Scopus data.
            It is <strong>not</strong> an official Scopus CiteScore quartile.
          </div>

        </section>
      ` : `
        <section class="pub-detail-section">
          <h3>SCImago SJR Intelligence</h3>
          <div class="notice">
            No matched SCImago SJR record is currently stored for this journal.
          </div>
        </section>
      `;

      const crossrefMatched = j.crossref_status === 'success';

      const crossrefSection = `
        <section class="pub-detail-section">

          <div class="pub-section-head">
            <div>
              <div class="source-eyebrow">Crossref registry metadata</div>
              <h3>Crossref Metadata Match</h3>
              <p class="muted">
                Registry metadata matched against the journal record stored in Orbit Publish.
              </p>
            </div>

            ${crossrefMatched
              ? '<span class="source-badge success">Matched</span>'
              : '<span class="source-badge">No stored match</span>'}
          </div>

          <div class="grid2">

            <div class="panel">
              <b>Registered title</b>
              <div>${esc(j.crossref_title || 'Not available')}</div>
            </div>

            <div class="panel">
              <b>Registered publisher</b>
              <div>${esc(j.crossref_publisher || 'Not available')}</div>
            </div>

            <div class="panel">
              <b>Crossref ISSN</b>
              <div>${esc(j.crossref_issn || 'Not available')}</div>
            </div>

            <div class="panel">
              <b>Crossref status</b>
              <div>${esc(
                j.crossref_status === 'success'
                  ? 'Matched'
                  : j.crossref_status === 'not_found'
                    ? 'No registry match found'
                    : (j.crossref_status || 'Not available')
              )}</div>

              <div class="muted tiny">
                ${j.crossref_checked_at
                  ? 'Checked: ' + esc(j.crossref_checked_at)
                  : ''}
              </div>
            </div>

          </div>

          <div class="source-note">
            <strong>Crossref note:</strong>
            Bibliographic metadata registry match only.
            This does not by itself confirm Scopus indexing,
            quartile, peer-review quality, or endorsement.
          </div>

        </section>
      `;

      $('modalBody').innerHTML = `

        <section class="pub-detail-section">

          <div class="pub-section-head">
            <div>
              <div class="source-eyebrow">Orbit Publish Journal Intelligence</div>
              <h3>Journal Overview</h3>
            </div>
          </div>

          <div class="grid2">

            <div class="panel">
              <b>Publisher</b>
              <div>${esc(j.publisher || 'Not available')}</div>
            </div>

            <div class="panel">
              <b>Country</b>
              <div>${esc(j.country || 'Not available')}</div>
            </div>

            <div class="panel">
              <b>Scope</b>
              <div class="muted">${esc(j.scope || 'Not available')}</div>
            </div>

            <div class="panel">
              <b>Subjects</b>
              <div class="muted">${esc(j.subjects || 'Not available')}</div>
            </div>

            <div class="panel">
              <b>Open Access</b>
              <div>${j.open_access ? 'Yes' : 'Not marked as open access'}</div>
            </div>

            <div class="panel">
              <b>APC</b>
              <div>
                ${j.apc_usd == null
                  ? 'Not publicly stored'
                  : (j.apc_usd === 0
                    ? 'No APC'
                    : '$' + esc(j.apc_usd))}
              </div>
            </div>

          </div>

        </section>

        ${crossrefSection}

        ${scimagoSection}

        <section class="pub-detail-section">

          <div class="pub-section-head">
            <div>
              <div class="source-eyebrow">Official Scopus source-list data</div>
              <h3>Scopus Indexing Record</h3>
              <p class="muted">
                Stored separately from SCImago ranking information.
              </p>
            </div>

            ${j.scopus_active
              ? '<span class="source-badge success">Active</span>'
              : '<span class="source-badge">Not active / not verified active</span>'}
          </div>

          <div class="grid2">

            <div class="panel">
              <b>Scopus status</b>
              <div>
                ${esc(
                  j.scopus_status ||
                  (j.scopus_active
                    ? 'Active'
                    : 'Not verified as active')
                )}
              </div>

              <div class="muted tiny">
                ${j.scopus_snapshot_date
                  ? 'Snapshot: ' + esc(j.scopus_snapshot_date)
                  : ''}
              </div>
            </div>

            <div class="panel">
              <b>Scopus coverage</b>
              <div>${esc(j.scopus_coverage || 'Not available')}</div>

              ${j.scopus_discontinued
                ? '<div class="muted tiny">Discontinued marker present</div>'
                : ''}
            </div>

            <div class="panel">
              <b>Scopus Source ID</b>
              <div>${esc(j.scopus_source_id || 'Not available')}</div>
            </div>

            <div class="panel">
              <b>ASJC Codes</b>
              <div class="muted">
                ${esc(j.scopus_asjc_codes || 'Not available')}
              </div>
            </div>

          </div>

        </section>

        ${history}

        ${j.website ? `
          <div class="journal-actions">
            <a
              class="btn btn-outline"
              target="_blank"
              rel="noopener"
              href="${esc(j.website)}"
            >
              Official journal website
            </a>
          </div>
        ` : ''}

        <div class="journal-provenance">
          <strong>Journal record:</strong>
          ${esc(j.source_label || 'Orbit curated database')}
          ${j.source_updated_at
            ? ' · updated ' + esc(j.source_updated_at)
            : ''}
        </div>

      `;

      show('journalModal', true);

    } catch (err) {
      alert(err.message);
    }
  }

  if ($('savedJournalsBtn')) $('savedJournalsBtn').onclick = () => openSavedJournalsPanel(false);
  if ($('compareSelectedBtn')) $('compareSelectedBtn').onclick = compareSelectedJournals;
  if ($('clearCompareBtn')) $('clearCompareBtn').onclick = () => {
    compareJournalIds.clear();
    updateCompareUi();
  };
  updateCompareUi();

  $('searchBtn').onclick = () => searchJournals(1);
  $('journalQuery').addEventListener('keydown', e => {
    if (e.key === 'Enter') searchJournals(1);
  });

  (async function boot() {
    await loadPaymentMethods();
    await detectUser();
    await loadStatus();
  })();
})();

/* ORBIT_PUBLISH_SCOPUS_ISSN_FALLBACK_2_2_1 */
