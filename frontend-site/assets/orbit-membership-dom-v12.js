(function(){
'use strict';

if(location.pathname !== '/membership.html') return;

let cycle = 'monthly';
let tiers = [];
let selectedTier = null;
let submitting = false;

const $ = id => document.getElementById(id);

try{
  if(localStorage.getItem('orbit_membership_cycle') === 'annual'){
    cycle = 'annual';
  }
}catch(e){}

const requestedTier =
  new URLSearchParams(location.search).get('tier');

function clear(el){
  while(el && el.firstChild){
    el.removeChild(el.firstChild);
  }
}

function text(tag, value, className){
  const el = document.createElement(tag);
  if(className) el.className = className;
  el.textContent = value;
  return el;
}

function money(cents){
  return '$' + (Number(cents || 0) / 100).toFixed(2);
}

function paintBilling(){
  const monthly = $('monthlyBtn');
  const annual = $('annualBtn');

  if(!monthly || !annual) return;

  monthly.disabled = false;
  annual.disabled = false;

  monthly.classList.toggle('active', cycle === 'monthly');
  annual.classList.toggle('active', cycle === 'annual');

  monthly.setAttribute(
    'aria-pressed',
    cycle === 'monthly' ? 'true' : 'false'
  );

  annual.setAttribute(
    'aria-pressed',
    cycle === 'annual' ? 'true' : 'false'
  );
}

function renderTiers(){
  const box = $('tiersBox');
  if(!box) return;

  clear(box);

  tiers.forEach(function(t){
    const code = String(t.code);
    const selected = code === selectedTier;

    const card = document.createElement('div');
    card.className = 'tier' + (selected ? ' selected' : '');
    card.setAttribute('data-tier-code', code);

    card.style.cursor = 'pointer';
    card.style.pointerEvents = 'auto';

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'tier';
    radio.value = code;
    radio.checked = selected;

    const title = text(
      'strong',
      t.name_ar || t.name_en || code
    );

    const price =
      cycle === 'annual'
        ? Number(t.annual_price_cents || 0)
        : Number(t.monthly_price_cents || 0);

    const priceEl = text(
      'div',
      money(price) + (cycle === 'annual' ? ' / سنويًا' : ' / شهريًا')
    );

    card.appendChild(radio);
    card.appendChild(title);
    card.appendChild(priceEl);

    card.addEventListener('click', function(){
      selectedTier = code;
      renderTiers();
    });

    radio.addEventListener('change', function(){
      selectedTier = code;
      renderTiers();
    });

    box.appendChild(card);
  });
}

function setCycle(next){
  cycle = next === 'annual' ? 'annual' : 'monthly';

  try{
    localStorage.setItem(
      'orbit_membership_cycle',
      cycle
    );
  }catch(e){}

  paintBilling();
  renderTiers();

  console.log('[MEMBERSHIP V12] cycle=', cycle);
}

async function submitMembership(){
  if(submitting) return;

  const err = $('errMsg');
  const ok = $('okMsg');
  const proof = $('proofFile');
  const method = $('payMethod');
  const button = $('submitBtn');

  if(err){
    err.style.display = 'none';
    err.textContent = '';
  }

  if(ok){
    ok.style.display = 'none';
    ok.textContent = '';
  }

  if(!selectedTier){
    if(err){
      err.textContent = 'يرجى اختيار الباقة.';
      err.style.display = 'block';
    }
    return;
  }

  if(!proof || !proof.files || !proof.files[0]){
    if(err){
      err.textContent = 'يجب رفع صورة إثبات التحويل.';
      err.style.display = 'block';
    }
    return;
  }

  if(
    !window.OrbitAPI ||
    typeof window.OrbitAPI.requestMembership !== 'function'
  ){
    if(err){
      err.textContent = 'تعذر الاتصال بخدمة العضويات.';
      err.style.display = 'block';
    }
    return;
  }

  const fd = new FormData();

  fd.append('tierCode', selectedTier);
  fd.append('billingCycle', cycle);
  fd.append(
    'paymentMethod',
    method ? method.value : ''
  );
  fd.append('proof', proof.files[0]);

  const oldText = button ? button.textContent : '';

  try{
    submitting = true;

    if(button){
      button.disabled = true;
      button.textContent = 'جاري إرسال الطلب...';
    }

    await window.OrbitAPI.requestMembership(fd);

    if(ok){
      ok.textContent =
        'تم إرسال طلب الاشتراك بنجاح وسيتم مراجعته من الإدارة.';
      ok.style.display = 'block';
    }

  }catch(e){

    if(err){
      err.textContent =
        (e && e.message) || 'تعذر إرسال الطلب.';
      err.style.display = 'block';
    }

  }finally{

    submitting = false;

    if(button){
      button.disabled = false;
      button.textContent =
        oldText || 'إرسال طلب الاشتراك';
    }
  }
}

async function boot(){

  const monthly = $('monthlyBtn');
  const annual = $('annualBtn');
  const submit = $('submitBtn');

  if(!monthly || !annual || !$('tiersBox')){
    throw new Error('MEMBERSHIP DOM ELEMENTS MISSING');
  }

  monthly.disabled = false;
  annual.disabled = false;

  monthly.style.pointerEvents = 'auto';
  annual.style.pointerEvents = 'auto';

  monthly.onclick = function(e){
    e.preventDefault();
    setCycle('monthly');
    return false;
  };

  annual.onclick = function(e){
    e.preventDefault();
    setCycle('annual');
    return false;
  };

  if(submit){
    submit.type = 'button';
    submit.disabled = false;
    submit.style.pointerEvents = 'auto';

    submit.onclick = function(e){
      e.preventDefault();
      submitMembership();
      return false;
    };
  }

  paintBilling();

  if(
    !window.OrbitAPI ||
    typeof window.OrbitAPI.listTiers !== 'function'
  ){
    throw new Error('OrbitAPI.listTiers unavailable');
  }

  const result = await window.OrbitAPI.listTiers();

  tiers =
    Array.isArray(result && result.tiers)
      ? result.tiers
      : [];

  if(!tiers.length){
    throw new Error('NO MEMBERSHIP TIERS');
  }

  if(
    requestedTier &&
    tiers.some(t => String(t.code) === String(requestedTier))
  ){
    selectedTier = String(requestedTier);
  }else{
    selectedTier = String(tiers[0].code);
  }

  renderTiers();
  paintBilling();

  document.documentElement.setAttribute(
    'data-membership-engine',
    'v12-ready'
  );

  console.log('[MEMBERSHIP V12] READY');
}

window.OrbitMembershipV12 = {
  setCycle:setCycle,
  render:renderTiers
};

if(document.readyState === 'loading'){
  document.addEventListener(
    'DOMContentLoaded',
    function(){
      boot().catch(console.error);
    },
    {once:true}
  );
}else{
  boot().catch(console.error);
}

})();
