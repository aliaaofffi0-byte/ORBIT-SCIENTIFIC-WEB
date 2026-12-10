(() => {
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function api(path, options={}) {
    const init={credentials:'include',headers:{...(options.headers||{})},...options};
    if(init.body && !(init.body instanceof FormData) && !init.headers['Content-Type']) init.headers['Content-Type']='application/json';
    const r=await fetch('/api/publish'+path,init); let d={}; try{d=await r.json()}catch(_){}
    if(!r.ok){const e=new Error(d.message||d.error||`HTTP ${r.status}`);e.status=r.status;throw e} return d;
  }
  async function load() {
    $('adminNotice').innerHTML='';
    try {
      const [a,c]=await Promise.all([api('/admin/access-requests?status=pending'),api('/admin/cases?payment_status=pending')]);
      $('accessRequests').innerHTML = a.requests.length ? a.requests.map(r=>`
        <div class="case-card">
          <b>${esc(r.first_name)} ${esc(r.last_name)}</b><div class="muted">${esc(r.email)} · ${esc(r.payment_method)} · $${(r.price_usd_cents/100).toFixed(0)}</div>
          <div style="display:flex;gap:8px;margin-top:10px"><button class="btn btn-primary" onclick="window.approveAccess(${Number(r.id)})">موافقة</button><button class="btn btn-outline" onclick="window.rejectAccess(${Number(r.id)})">رفض</button></div>
        </div>`).join('') : '<div class="muted">لا توجد طلبات.</div>';
      $('caseRequests').innerHTML = c.cases.length ? c.cases.map(x=>`
        <div class="case-card">
          <b>${esc(x.manuscript_title)}</b><div class="muted">${esc(x.case_code)} · ${esc(x.researcher_name)} · ${esc(x.payment_method)}</div>
          <div class="muted">${esc(x.university||'')} ${x.country ? '· '+esc(x.country):''}</div>
          <div style="display:flex;gap:8px;margin-top:10px"><button class="btn btn-primary" onclick="window.approveCase(${Number(x.id)})">تفعيل</button><button class="btn btn-outline" onclick="window.rejectCase(${Number(x.id)})">رفض الدفع</button></div>
        </div>`).join('') : '<div class="muted">لا توجد طلبات.</div>';
    } catch(e) {
      if(e.status===401 || e.status===403) location.href='/login.html';
      $('adminNotice').innerHTML=`<div class="notice danger">${esc(e.message)}</div>`;
    }
  }
  window.approveAccess=async id=>{if(!confirm('تفعيل الوصول لهذا المستخدم؟'))return;await api(`/admin/access-requests/${id}/approve`,{method:'POST'});load()};
  window.rejectAccess=async id=>{const reason=prompt('سبب الرفض:')||'';await api(`/admin/access-requests/${id}/reject`,{method:'POST',body:JSON.stringify({reason})});load()};
  window.approveCase=async id=>{if(!confirm('تفعيل Publication Support؟'))return;await api(`/admin/cases/${id}/approve`,{method:'POST'});load()};
  window.rejectCase=async id=>{const reason=prompt('سبب رفض الدفع:')||'';await api(`/admin/cases/${id}/reject`,{method:'POST',body:JSON.stringify({reason})});load()};
  $('refreshBtn').onclick=load; load();
})();
