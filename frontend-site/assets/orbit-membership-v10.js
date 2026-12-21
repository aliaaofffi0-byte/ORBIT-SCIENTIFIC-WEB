(function(){
'use strict';

if(location.pathname !== '/membership.html' && location.pathname !== '/membership-v2.html') return;
if(window.__ORBIT_MEMBERSHIP_V10) return;
window.__ORBIT_MEMBERSHIP_V10 = true;

let tiers = [];
let selectedTier = null;
let cycle = 'monthly';

try{
  cycle = localStorage.getItem('orbit_membership_cycle') === 'annual'
    ? 'annual'
    : 'monthly';
}catch(_){}

const params = new URLSearchParams(location.search);

function $(id){
  return document.getElementById(id);
}

function money(cents){
  return '$' + (Number(cents || 0) / 100).toFixed(2);
}

function saveCycle(){
  try{
    localStorage.setItem('orbit_membership_cycle', cycle);
  }catch(_){}
}

function updateCycleButtons(){

  const monthly = $('monthlyBtn');
  const annual = $('annualBtn');

  if(monthly){
    monthly.classList.toggle('active', cycle === 'monthly');
    monthly.setAttribute(
      'aria-pressed',
      cycle === 'monthly' ? 'true' : 'false'
    );
  }

  if(annual){
    annual.classList.toggle('active', cycle === 'annual');
    annual.setAttribute(
      'aria-pressed',
      cycle === 'annual' ? 'true' : 'false'
    );
  }
}

function render(){

  const box = $('tiersBox');

  if(!box) return;

  updateCycleButtons();

  if(!tiers.length){
    box.innerHTML = '<div style="padding:16px">جاري تحميل الباقات...</div>';
    return;
  }

  if(
    !selectedTier ||
    !tiers.some(t => String(t.code) === String(selectedTier))
  ){
    selectedTier = String(tiers[0].code);
  }

  box.innerHTML = tiers.map(t => {

    const selected =
      String(t.code) === String(selectedTier);

    const cents =
      cycle === 'annual'
        ? t.annual_price_cents
        : t.monthly_price_cents;

    const labelMap = {
      bronze:'🥉 البرونزية',
      gold:'🥇 الذهبية',
      diamond:'💎 الماسية'
    };

    const label =
      labelMap[t.code] ||
      t.name_ar ||
      t.name_en ||
      t.code;

    return `
      <label
        class="tier-row ${selected ? 'selected' : ''}"
        data-tier="${t.code}"
        style="cursor:pointer"
      >
        <span>
          <input
            type="radio"
            name="tier"
            value="${t.code}"
            ${selected ? 'checked' : ''}
          >
          ${label}
        </span>

        <b>
          ${money(cents)}
          /
          ${(window.OrbitI18n&&window.OrbitI18n.getLocale&&window.OrbitI18n.getLocale()==='en') ? (cycle === 'annual' ? 'per year' : 'per month') : (cycle === 'annual' ? 'سنويًا' : 'شهريًا')}
        </b>
      </label>
    `;
  }).join('');

  box.querySelectorAll('.tier-row').forEach(row => {

    row.onclick = function(){

      selectedTier =
        this.getAttribute('data-tier');

      render();
    };
  });
}

function setCycle(next){

  cycle =
    next === 'annual'
      ? 'annual'
      : 'monthly';

  saveCycle();
  render();
}

async function loadTiers(){

  if(
    !window.OrbitAPI ||
    typeof OrbitAPI.listTiers !== 'function'
  ){
    throw new Error('Membership API unavailable');
  }

  const res =
    await OrbitAPI.listTiers();

  tiers =
    Array.isArray(res?.tiers)
      ? res.tiers
      : [];

  if(!tiers.length){
    throw new Error('No membership tiers');
  }

  const requested =
    params.get('tier');

  selectedTier =
    requested &&
    tiers.some(t => String(t.code) === String(requested))
      ? requested
      : String(tiers[0].code);

  render();
}

async function submit(){

  const proof = $('proofFile');
  const method = $('payMethod');
  const err = $('errMsg');
  const ok = $('okMsg');
  const btn = $('submitBtn');

  if(err) err.style.display = 'none';
  if(ok) ok.style.display = 'none';

  if(!selectedTier){
    if(err){
      err.textContent = 'يرجى اختيار الباقة.';
      err.style.display = 'block';
    }
    return;
  }

  if(!proof?.files?.[0]){
    if(err){
      err.textContent = 'يجب رفع صورة إثبات التحويل.';
      err.style.display = 'block';
    }
    return;
  }

  const fd = new FormData();

  fd.append('tierCode', selectedTier);
  fd.append('billingCycle', cycle);
  fd.append('paymentMethod', method?.value || '');
  fd.append('proof', proof.files[0]);

  const old =
    btn?.textContent || '';

  try{

    if(btn){
      btn.disabled = true;
      btn.textContent = 'جاري إرسال الطلب...';
    }

    await OrbitAPI.requestMembership(fd);

    if(ok){
      ok.textContent =
        'تم إرسال طلب العضوية بنجاح وسيتم مراجعته من الإدارة.';
      ok.style.display = 'block';
    }

  }catch(e){

    if(err){
      err.textContent =
        e?.message || 'تعذر إرسال الطلب.';
      err.style.display = 'block';
    }

  }finally{

    if(btn){
      btn.disabled = false;
      btn.textContent =
        old || 'إرسال طلب الاشتراك';
    }
  }
}

function hardBind(){

  const monthly = $('monthlyBtn');
  const annual = $('annualBtn');
  const submitBtn = $('submitBtn');

  if(monthly){
    monthly.onclick = function(e){
      e.preventDefault();
      e.stopPropagation();
      setCycle('monthly');
      return false;
    };
  }

  if(annual){
    annual.onclick = function(e){
      e.preventDefault();
      e.stopPropagation();
      setCycle('annual');
      return false;
    };
  }

  if(submitBtn){
    submitBtn.onclick = function(e){
      e.preventDefault();
      submit();
      return false;
    };
  }
}

/*
  Capture fallback:
  even if another script touches onclick later,
  these controls are forced here.
*/
document.addEventListener(
  'click',
  function(e){

    const target =
      e.target.closest &&
      e.target.closest('#monthlyBtn,#annualBtn,#submitBtn');

    if(!target) return;

    if(target.id === 'monthlyBtn'){
      e.preventDefault();
      e.stopImmediatePropagation();
      setCycle('monthly');
    }

    if(target.id === 'annualBtn'){
      e.preventDefault();
      e.stopImmediatePropagation();
      setCycle('annual');
    }
  },
  true
);

async function boot(){

  hardBind();
  render();

  try{
    await loadTiers();
  }catch(e){
    console.error('[MEMBERSHIP V10]', e);
  }

  hardBind();

  console.log('[MEMBERSHIP V10] READY');
}

window.OrbitMembership = {
  setCycle,
  getCycle:()=>cycle,
  getSelectedTier:()=>selectedTier
};

if(document.readyState === 'loading'){
  document.addEventListener(
    'DOMContentLoaded',
    boot,
    {once:true}
  );
}else{
  boot();
}

})();
