/* ORBIT_PUBLISH_ADMIN_CONTROL_CENTER_V1 */

(function(){

  const BASE = '/api/publish/admin';

  let loaded = false;
  let currentTab = 'overview';
  let journalOffset = 0;
  const journalLimit = 50;

  function esc(v){
    return String(v ?? '')
      .replaceAll('&','&amp;')
      .replaceAll('<','&lt;')
      .replaceAll('>','&gt;')
      .replaceAll('"','&quot;')
      .replaceAll("'",'&#039;');
  }

  function fmt(v){
    const n = Number(v || 0);
    return Number.isFinite(n) ? n.toLocaleString('en-US') : '0';
  }

  function date(v){
    if(!v) return '-';
    try{
      return new Date(v).toLocaleString('ar-IQ');
    }catch(_){
      return String(v);
    }
  }

  function badge(text,type=''){
    return `<span class="opa-badge ${type}">${esc(text)}</span>`;
  }

  async function req(path,options={}){
    const opts = {
      credentials:'include',
      ...options,
      headers:{
        ...(options.body ? {'Content-Type':'application/json'} : {}),
        ...(options.headers || {})
      }
    };

    const r = await fetch(BASE + path, opts);

    let data = {};
    try{
      data = await r.json();
    }catch(_){}

    if(!r.ok){
      const e = new Error(
        data.message ||
        data.error ||
        'تعذر إكمال العملية'
      );
      e.status = r.status;
      throw e;
    }

    return data;
  }

  function showError(target,e){
    const el = document.getElementById(target);
    if(el){
      el.innerHTML =
        `<div class="opa-error">${esc(e.message || e)}</div>`;
    }
  }

  function stat(label,value){
    return `
      <div class="opa-stat">
        <small>${esc(label)}</small>
        <strong>${fmt(value)}</strong>
      </div>
    `;
  }

  async function loadOverview(){
    const box = document.getElementById('opaOverview');
    box.innerHTML='<div class="opa-loading">جاري تحميل المؤشرات...</div>';

    try{
      const d = await req('/dashboard');

      const j = d.journals || {};
      const a = d.access || {};
      const c = d.cases || {};
      const u = d.usage || {};

      const total = Number(j.total || 0);
      const cross = Number(j.crossref_success || 0);
      const crossPct = total
        ? Math.round((cross / total) * 1000) / 10
        : 0;

      box.innerHTML = `
        <div class="opa-stats">
          ${stat('إجمالي المجلات',j.total)}
          ${stat('Scopus Active',j.scopus_active)}
          ${stat('Open Access',j.open_access)}
          ${stat('No APC',j.no_apc)}

          ${stat('طلبات وصول معلقة',a.pending_requests)}
          ${stat('وصول فعال',a.active_access)}
          ${stat('ملفات النشر',c.total)}
          ${stat('دفعات بانتظار المراجعة',c.pending_payment)}

          ${stat('تحت المراجعة',c.under_review)}
          ${stat('Accepted',c.accepted)}
          ${stat('Published',c.published)}
          ${stat('قرارات تحتاج مراجعة',u.decisions_needing_review)}
        </div>

        <div class="opa-card">
          <h3>صحة قاعدة بيانات المجلات</h3>

          <div class="opa-detail-grid">
            <div class="opa-kv">
              <small>Crossref matched</small>
              <b>${fmt(j.crossref_success)} / ${fmt(j.total)}</b>
              <div class="opa-progress">
                <span style="width:${Math.min(100,crossPct)}%"></span>
              </div>
              <div class="opa-muted" style="margin-top:6px">
                ${crossPct}% تغطية
              </div>
            </div>

            <div class="opa-kv">
              <small>Crossref not found</small>
              <b>${fmt(j.crossref_not_found)}</b>
            </div>

            <div class="opa-kv">
              <small>APC غير مخزن</small>
              <b>${fmt(j.apc_unknown)}</b>
            </div>

            <div class="opa-kv">
              <small>آخر فحص Crossref</small>
              <b>${esc(date(j.last_crossref_checked))}</b>
            </div>

            <div class="opa-kv">
              <small>Q1</small>
              <b>${fmt(j.q1)}</b>
            </div>

            <div class="opa-kv">
              <small>Q2</small>
              <b>${fmt(j.q2)}</b>
            </div>

            <div class="opa-kv">
              <small>Q3</small>
              <b>${fmt(j.q3)}</b>
            </div>

            <div class="opa-kv">
              <small>Q4</small>
              <b>${fmt(j.q4)}</b>
            </div>
          </div>
        </div>

        <div class="opa-card">
          <h3>استخدام الباحثين للنظام</h3>

          <div class="opa-stats">
            ${stat('المجلات المحفوظة',u.saved_journals)}
            ${stat('باحثون استخدموا الحفظ',u.saving_users)}
            ${stat('إجمالي القرارات',u.decisions)}
            ${stat('سجل الأحداث',u.events)}
          </div>

          <div class="opa-muted">
            آخر تحديث: ${esc(date(d.generatedAt))}
          </div>
        </div>
      `;
    }catch(e){
      showError('opaOverview',e);
    }
  }


  async function loadAccess(){
    const requestStatus =
      document.getElementById('opaRequestStatus')?.value || 'pending';

    const accessState =
      document.getElementById('opaAccessState')?.value || 'active';

    const requestsBox =
      document.getElementById('opaAccessRequestsBody');

    const activeBox =
      document.getElementById('opaActiveAccessBody');

    requestsBox.innerHTML =
      '<tr><td colspan="7">جاري التحميل...</td></tr>';

    activeBox.innerHTML =
      '<tr><td colspan="7">جاري التحميل...</td></tr>';

    try{
      const [rq,ac] = await Promise.all([
        req('/access-requests?status=' + encodeURIComponent(requestStatus)),
        req('/access?state=' + encodeURIComponent(accessState))
      ]);

      const requests = rq.requests || [];

      requestsBox.innerHTML = requests.length
        ? requests.map(x => `
          <tr>
            <td>${esc(x.id)}</td>
            <td>
              <b>${esc((x.first_name||'')+' '+(x.last_name||''))}</b>
              <div>${esc(x.email||'')}</div>
            </td>
            <td>${esc(x.phone||'-')}</td>
            <td>${esc(x.payment_method||'-')}</td>
            <td>$${((Number(x.price_usd_cents)||0)/100).toFixed(2)}</td>
            <td>${badge(x.status,
              x.status==='approved'?'good':
              x.status==='rejected'?'bad':'warn')}</td>
            <td>
              ${x.status==='pending' ? `
                <button class="opa-btn good"
                  onclick="opaApproveAccess(${Number(x.id)})">
                  تفعيل
                </button>

                <button class="opa-btn bad"
                  onclick="opaRejectAccess(${Number(x.id)})">
                  رفض
                </button>
              ` : esc(x.rejection_reason || '-')}
            </td>
          </tr>
        `).join('')
        : '<tr><td colspan="7">لا توجد طلبات.</td></tr>';

      const access = ac.access || [];

      activeBox.innerHTML = access.length
        ? access.map(x => `
          <tr>
            <td>${esc(x.user_id)}</td>
            <td>
              <b>${esc((x.first_name||'')+' '+(x.last_name||''))}</b>
              <div>${esc(x.email||'')}</div>
            </td>
            <td>${badge(x.status,
              x.status==='active'?'good':'bad')}</td>
            <td>${esc(date(x.starts_at))}</td>
            <td>${esc(date(x.expires_at))}</td>
            <td>
              <button class="opa-btn warn"
                onclick="opaExtendAccess(${Number(x.user_id)})">
                تمديد
              </button>

              <button class="opa-btn bad"
                onclick="opaRevokeAccess(${Number(x.user_id)})">
                إلغاء
              </button>
            </td>
          </tr>
        `).join('')
        : '<tr><td colspan="6">لا توجد سجلات.</td></tr>';

    }catch(e){
      requestsBox.innerHTML =
        `<tr><td colspan="7">${esc(e.message)}</td></tr>`;
      activeBox.innerHTML =
        `<tr><td colspan="6">${esc(e.message)}</td></tr>`;
    }
  }


  window.opaApproveAccess = async function(id){
    if(!confirm('تأكيد تفعيل وصول Orbit Publish لهذا المستخدم؟')) return;

    try{
      await req(`/access-requests/${id}/approve`,{
        method:'POST'
      });
      await loadAccess();
      await loadOverview();
    }catch(e){
      alert(e.message);
    }
  };


  window.opaRejectAccess = async function(id){
    const reason = prompt('سبب الرفض:');
    if(reason === null) return;

    try{
      await req(`/access-requests/${id}/reject`,{
        method:'POST',
        body:JSON.stringify({reason})
      });
      await loadAccess();
      await loadOverview();
    }catch(e){
      alert(e.message);
    }
  };


  window.opaExtendAccess = async function(userId){
    const value = prompt('عدد أيام التمديد:', '30');

    if(value === null) return;

    const days = Number(value);

    if(!Number.isInteger(days) || days < 1){
      alert('أدخل عدد أيام صحيح.');
      return;
    }

    try{
      const out = await req(`/access/${userId}/extend`,{
        method:'POST',
        body:JSON.stringify({days})
      });

      alert(
        'تم التمديد حتى: ' +
        date(out.expiresAt)
      );

      await loadAccess();
      await loadOverview();

    }catch(e){
      alert(e.message);
    }
  };


  window.opaRevokeAccess = async function(userId){
    if(!confirm('إلغاء وصول هذا المستخدم إلى Orbit Publish؟')) return;

    try{
      await req(`/access/${userId}/revoke`,{
        method:'POST'
      });

      await loadAccess();
      await loadOverview();

    }catch(e){
      alert(e.message);
    }
  };


  const caseStatusLabels = {
    preparing:'Preparing',
    submitted:'Submitted',
    with_editor:'With Editor',
    under_review:'Under Review',
    minor_revision:'Minor Revision',
    major_revision:'Major Revision',
    resubmitted:'Resubmitted',
    accepted:'Accepted',
    rejected:'Rejected',
    production:'Production',
    published:'Published'
  };


  async function loadCases(){
    const payment =
      document.getElementById('opaCasePayment')?.value || '';

    const box =
      document.getElementById('opaCasesBody');

    box.innerHTML =
      '<tr><td colspan="9">جاري التحميل...</td></tr>';

    try{
      const path = payment
        ? '/cases?payment_status=' + encodeURIComponent(payment)
        : '/cases';

      const out = await req(path);
      const rows = out.cases || [];

      box.innerHTML = rows.length
        ? rows.map(x => `
          <tr>
            <td>${esc(x.case_code || x.id)}</td>

            <td style="max-width:220px">
              <b>${esc(x.manuscript_title || '-')}</b>
              <div>${esc(x.target_journal_name || '')}</div>
            </td>

            <td>
              ${esc((x.first_name||'')+' '+(x.last_name||''))}
              <div>${esc(x.account_email||'')}</div>
            </td>

            <td>
              ${badge(x.payment_status,
                x.payment_status==='approved'?'good':
                x.payment_status==='rejected'?'bad':'warn')}
            </td>

            <td>${badge(
              caseStatusLabels[x.status] || x.status || '-',
              x.status==='published'?'good':
              x.status==='rejected'?'bad':''
            )}</td>

            <td>${esc(date(x.created_at))}</td>

            <td>
              ${x.payment_status==='pending' ? `
                <button class="opa-btn good"
                  onclick="opaApproveCase(${Number(x.id)})">
                  اعتماد الدفع
                </button>

                <button class="opa-btn bad"
                  onclick="opaRejectCase(${Number(x.id)})">
                  رفض الدفع
                </button>
              ` : ''}
            </td>

            <td>
              <select class="opa-select"
                id="opaCaseStatus${Number(x.id)}">
                ${Object.entries(caseStatusLabels).map(([k,v]) =>
                  `<option value="${k}" ${k===x.status?'selected':''}>
                    ${v}
                  </option>`
                ).join('')}
              </select>

              <button class="opa-btn"
                onclick="opaSetCaseStatus(${Number(x.id)})">
                حفظ الحالة
              </button>
            </td>

            <td>
              <button class="opa-btn primary"
                onclick="opaOpenCase(${Number(x.id)})">
                التفاصيل
              </button>
            </td>
          </tr>
        `).join('')
        : '<tr><td colspan="9">لا توجد ملفات.</td></tr>';

    }catch(e){
      box.innerHTML =
        `<tr><td colspan="9">${esc(e.message)}</td></tr>`;
    }
  }


  window.opaApproveCase = async function(id){
    if(!confirm('تأكيد اعتماد دفع خدمة النشر؟')) return;

    try{
      await req(`/cases/${id}/approve`,{
        method:'POST'
      });
      await loadCases();
      await loadOverview();
    }catch(e){
      alert(e.message);
    }
  };


  window.opaRejectCase = async function(id){
    const reason = prompt('سبب رفض الدفع:');
    if(reason === null) return;

    try{
      await req(`/cases/${id}/reject`,{
        method:'POST',
        body:JSON.stringify({reason})
      });
      await loadCases();
      await loadOverview();
    }catch(e){
      alert(e.message);
    }
  };


  window.opaSetCaseStatus = async function(id){
    const status =
      document.getElementById('opaCaseStatus'+id)?.value;

    if(!status) return;

    const note = prompt('ملاحظة إدارية اختيارية:','');
    if(note === null) return;

    try{
      await req(`/cases/${id}/status`,{
        method:'POST',
        body:JSON.stringify({
          status,
          note
        })
      });

      await loadCases();
      await loadOverview();

    }catch(e){
      alert(e.message);
    }
  };


  window.opaOpenCase = async function(id){
    const box = document.getElementById('opaCaseDetail');

    box.innerHTML =
      '<div class="opa-loading">جاري تحميل تفاصيل الملف...</div>';

    try{
      const out = await req(`/cases/${id}`);

      const c = out.case || {};
      const decisions = out.decisions || [];
      const events = out.events || [];

      box.innerHTML = `
        <div class="opa-card">
          <div class="opa-head">
            <div>
              <h3>
                ${esc(c.case_code || id)} —
                ${esc(c.manuscript_title || '')}
              </h3>
              <div class="opa-muted">
                ${esc(c.account_email || '')}
              </div>
            </div>

            <button class="opa-btn"
              onclick="document.getElementById('opaCaseDetail').innerHTML=''">
              إغلاق
            </button>
          </div>

          <div class="opa-detail-grid">
            <div class="opa-kv">
              <small>الحالة</small>
              <b>${esc(caseStatusLabels[c.status] || c.status || '-')}</b>
            </div>

            <div class="opa-kv">
              <small>الدفع</small>
              <b>${esc(c.payment_status || '-')}</b>
            </div>

            <div class="opa-kv">
              <small>المجلة المستهدفة</small>
              <b>${esc(c.target_journal_name || '-')}</b>
            </div>

            <div class="opa-kv">
              <small>تاريخ آخر تحديث</small>
              <b>${esc(date(c.updated_at))}</b>
            </div>
          </div>
        </div>

        <div class="opa-card">
          <h3>قرارات المجلة</h3>

          <div class="opa-table-wrap">
            <table class="opa-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>القرار</th>
                  <th>التاريخ</th>
                  <th>سبب Orbit</th>
                  <th>المراجعة</th>
                </tr>
              </thead>
              <tbody>
                ${decisions.length ? decisions.map(d => `
                  <tr>
                    <td>${esc(d.id)}</td>
                    <td>${esc(d.decision || '-')}</td>
                    <td>${esc(d.decision_date || '-')}</td>
                    <td>${esc(d.primary_reason || '-')}</td>
                    <td>
                      <button class="opa-btn"
                        onclick="opaReviewDecision(${Number(d.id)})">
                        مراجعة القرار
                      </button>
                    </td>
                  </tr>
                `).join('') :
                '<tr><td colspan="5">لا توجد قرارات بعد.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="opa-card">
          <h3>Timeline / سجل الأحداث</h3>

          <div class="opa-table-wrap">
            <table class="opa-table">
              <thead>
                <tr>
                  <th>الوقت</th>
                  <th>الحدث</th>
                  <th>من</th>
                  <th>إلى</th>
                  <th>الملاحظة</th>
                </tr>
              </thead>
              <tbody>
                ${events.length ? events.map(e => `
                  <tr>
                    <td>${esc(date(e.created_at))}</td>
                    <td>${esc(e.event_type||'-')}</td>
                    <td>${esc(e.status_from||'-')}</td>
                    <td>${esc(e.status_to||'-')}</td>
                    <td>${esc(e.note||'-')}</td>
                  </tr>
                `).join('') :
                '<tr><td colspan="5">لا توجد أحداث.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;

    }catch(e){
      box.innerHTML =
        `<div class="opa-error">${esc(e.message)}</div>`;
    }
  };


  window.opaReviewDecision = async function(id){
    const primaryReason = prompt('السبب الرئيسي / ملاحظة Orbit:');
    if(primaryReason === null) return;

    const second = prompt(
      'أسباب إضافية مفصولة بفواصل:',
      ''
    );

    if(second === null) return;

    const note = prompt(
      'مراجعة Orbit الداخلية:',
      ''
    );

    if(note === null) return;

    try{
      await req(`/decisions/${id}/review`,{
        method:'POST',
        body:JSON.stringify({
          primaryReason,
          secondaryReasons:
            second.split(',')
              .map(x=>x.trim())
              .filter(Boolean),
          orbitReview:{
            note
          }
        })
      });

      alert('تم حفظ مراجعة القرار.');

    }catch(e){
      alert(e.message);
    }
  };


  async function loadJournals(reset=false){
    if(reset) journalOffset = 0;

    const q =
      document.getElementById('opaJournalQuery')?.value.trim() || '';

    const quartile =
      document.getElementById('opaJournalQuartile')?.value || '';

    const scopus =
      document.getElementById('opaJournalScopus')?.value || '';

    const crossref =
      document.getElementById('opaJournalCrossref')?.value || '';

    const box =
      document.getElementById('opaJournalsBody');

    box.innerHTML =
      '<tr><td colspan="10">جاري البحث...</td></tr>';

    const p = new URLSearchParams();

    if(q) p.set('q',q);
    if(quartile) p.set('quartile',quartile);
    if(scopus) p.set('scopus',scopus);
    if(crossref) p.set('crossref',crossref);

    p.set('limit',String(journalLimit));
    p.set('offset',String(journalOffset));

    try{
      const out = await req('/journals?' + p.toString());

      const rows = out.journals || [];

      document.getElementById('opaJournalCount').textContent =
        `${fmt(out.count)} مجلة`;

      document.getElementById('opaJournalPage').textContent =
        `${fmt(journalOffset + 1)} – ${fmt(
          Math.min(journalOffset + journalLimit, out.count || 0)
        )}`;

      document.getElementById('opaJournalPrev').disabled =
        journalOffset <= 0;

      document.getElementById('opaJournalNext').disabled =
        journalOffset + journalLimit >= Number(out.count || 0);

      box.innerHTML = rows.length
        ? rows.map(j => `
          <tr>
            <td>${esc(j.id)}</td>

            <td style="max-width:260px">
              <b>${esc(j.title)}</b>
              <div>${esc(j.publisher||'')}</div>
            </td>

            <td>
              ${esc(j.issn||'-')}
              <div>${esc(j.eissn||'')}</div>
            </td>

            <td>${esc(j.country||'-')}</td>

            <td>${badge(
              j.latest_quartile || '—',
              j.latest_quartile==='Q1'?'good':''
            )}</td>

            <td>${j.scopus_active
              ? badge('Active','good')
              : badge('Not Active','')}</td>

            <td>${j.open_access
              ? badge('OA','good')
              : '-'}</td>

            <td>${j.apc_usd == null
              ? 'Unknown'
              : Number(j.apc_usd)===0
                ? badge('No APC','good')
                : '$'+esc(j.apc_usd)}</td>

            <td>${badge(
              j.crossref_status || '—',
              j.crossref_status==='success'
                ? 'good'
                : j.crossref_status==='not_found'
                  ? 'warn'
                  : ''
            )}</td>

            <td>
              <button class="opa-btn primary"
                onclick="opaJournalDetail(${Number(j.id)})">
                تفاصيل
              </button>

              <button class="opa-btn"
                onclick="opaAddJournalHistory(${Number(j.id)})">
                + History
              </button>
            </td>
          </tr>
        `).join('')
        : '<tr><td colspan="10">لا توجد نتائج.</td></tr>';

    }catch(e){
      box.innerHTML =
        `<tr><td colspan="10">${esc(e.message)}</td></tr>`;
    }
  }


  window.opaJournalDetail = async function(id){
    const box = document.getElementById('opaJournalDetail');

    box.innerHTML =
      '<div class="opa-loading">جاري تحميل المجلة...</div>';

    try{
      const out = await req(`/journals/${id}`);

      const j = out.journal || {};
      const h = out.history || [];
      const s = out.saveStats || {};

      box.innerHTML = `
        <div class="opa-card">
          <div class="opa-head">
            <div>
              <h3>${esc(j.title||'')}</h3>
              <div class="opa-muted">
                ID ${esc(j.id)} · ${esc(j.issn||'-')}
              </div>
            </div>

            <button class="opa-btn"
              onclick="document.getElementById('opaJournalDetail').innerHTML=''">
              إغلاق
            </button>
          </div>

          <div class="opa-detail-grid">
            <div class="opa-kv">
              <small>Publisher</small>
              <b>${esc(j.publisher||'-')}</b>
            </div>

            <div class="opa-kv">
              <small>Country</small>
              <b>${esc(j.country||'-')}</b>
            </div>

            <div class="opa-kv">
              <small>Scopus</small>
              <b>${j.scopus_active?'Active':'Not Active'}</b>
            </div>

            <div class="opa-kv">
              <small>SCImago Quartile</small>
              <b>${esc(j.latest_quartile||'-')}</b>
            </div>

            <div class="opa-kv">
              <small>Crossref</small>
              <b>${esc(j.crossref_status||'-')}</b>
            </div>

            <div class="opa-kv">
              <small>Saved by users</small>
              <b>${fmt(s.users)} users / ${fmt(s.saves)} saves</b>
            </div>
          </div>
        </div>

        <div class="opa-card">
          <h3>Journal History</h3>

          <div class="opa-table-wrap">
            <table class="opa-table">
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
                ${h.length ? h.map(x => `
                  <tr>
                    <td>${esc(x.year)}</td>
                    <td>${esc(x.category||'-')}</td>
                    <td>${esc(x.quartile||'-')}</td>
                    <td>${esc(x.citescore??'-')}</td>
                    <td>${esc(x.percentile??'-')}</td>
                    <td>${esc(x.source_label||'-')}</td>
                  </tr>
                `).join('') :
                '<tr><td colspan="6">لا يوجد History.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;

    }catch(e){
      box.innerHTML =
        `<div class="opa-error">${esc(e.message)}</div>`;
    }
  };


  window.opaAddJournalHistory = async function(id){
    const year = prompt('السنة:','2025');
    if(year === null) return;

    const category = prompt('Category:','');
    if(category === null) return;

    const quartile = prompt('Quartile: Q1 / Q2 / Q3 / Q4','');
    if(quartile === null) return;

    const citescore = prompt('CiteScore (اختياري):','');
    if(citescore === null) return;

    const percentile = prompt('Percentile (اختياري):','');
    if(percentile === null) return;

    const sourceLabel = prompt('اسم المصدر:','');
    if(sourceLabel === null) return;

    const sourceUrl = prompt('رابط المصدر:','');
    if(sourceUrl === null) return;

    try{
      await req(`/journals/${id}/history`,{
        method:'POST',
        body:JSON.stringify({
          year:Number(year),
          category,
          quartile,
          citescore,
          percentile,
          sourceLabel,
          sourceUrl
        })
      });

      alert('تم حفظ Journal History.');

    }catch(e){
      alert(e.message);
    }
  };


  async function importJournals(){
    const raw =
      document.getElementById('opaImportJson').value.trim();

    if(!raw){
      alert('ألصقي JSON أولاً.');
      return;
    }

    let parsed;

    try{
      parsed = JSON.parse(raw);
    }catch(_){
      alert('JSON غير صالح.');
      return;
    }

    const journals = Array.isArray(parsed)
      ? parsed
      : parsed.journals;

    if(!Array.isArray(journals) || !journals.length){
      alert('يجب أن يحتوي JSON على journals.');
      return;
    }

    if(!confirm(`استيراد/تحديث ${journals.length} مجلة؟`)){
      return;
    }

    try{
      const out = await req('/journals/import-json',{
        method:'POST',
        body:JSON.stringify({journals})
      });

      alert(
        'تمت المعالجة: ' +
        fmt(out.processed)
      );

      document.getElementById('opaImportJson').value='';

      await loadJournals(true);
      await loadOverview();

    }catch(e){
      alert(e.message);
    }
  }


  async function openTab(name){
    currentTab = name;

    document.querySelectorAll('#publishAdmin .opa-tab')
      .forEach(x => x.classList.toggle(
        'active',
        x.dataset.opaTab === name
      ));

    document.querySelectorAll('#publishAdmin .opa-pane')
      .forEach(x => x.classList.toggle(
        'active',
        x.dataset.opaPane === name
      ));

    if(name === 'overview') await loadOverview();
    if(name === 'access') await loadAccess();
    if(name === 'cases') await loadCases();
    if(name === 'journals') await loadJournals(false);
  }


  async function refreshCurrent(){
    await openTab(currentTab);
  }


  function bind(){
    const sectionLink =
      document.querySelector('[data-section="publishAdmin"]');

    if(sectionLink){
      sectionLink.addEventListener('click',function(){
        if(!loaded){
          loaded = true;
          setTimeout(()=>openTab('overview'),0);
        }
      });
    }

    document.querySelectorAll('#publishAdmin .opa-tab')
      .forEach(btn => {
        btn.addEventListener('click',()=>{
          openTab(btn.dataset.opaTab);
        });
      });

    document.getElementById('opaRefreshAll')
      ?.addEventListener('click',refreshCurrent);

    document.getElementById('opaReloadAccess')
      ?.addEventListener('click',loadAccess);

    document.getElementById('opaReloadCases')
      ?.addEventListener('click',loadCases);

    document.getElementById('opaJournalSearchBtn')
      ?.addEventListener('click',()=>loadJournals(true));

    document.getElementById('opaJournalQuery')
      ?.addEventListener('keydown',e=>{
        if(e.key === 'Enter'){
          loadJournals(true);
        }
      });

    document.getElementById('opaJournalPrev')
      ?.addEventListener('click',()=>{
        journalOffset =
          Math.max(0,journalOffset-journalLimit);
        loadJournals(false);
      });

    document.getElementById('opaJournalNext')
      ?.addEventListener('click',()=>{
        journalOffset += journalLimit;
        loadJournals(false);
      });

    document.getElementById('opaImportBtn')
      ?.addEventListener('click',importJournals);
  }


  if(document.readyState === 'loading'){
    document.addEventListener(
      'DOMContentLoaded',
      bind,
      {once:true}
    );
  }else{
    bind();
  }

})();
