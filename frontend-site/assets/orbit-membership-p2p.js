/* fix78: the membership pages still showed the old "upload transfer proof" form, which the server refuses
   while payments are P2P only. Here the method box and the proof field are hidden, and the button opens
   the balance checkout for the chosen plan and billing cycle. If the admin reopens manual payments
   (/api/payment-methods says manual), the page is left as it was. */
(function(){
  function go(){
    var sel=document.querySelector('[data-tier].selected,[data-tier].active,[data-tier][aria-checked="true"]');
    var inp=document.querySelector('[data-tier] input[type=radio]:checked');
    var tier=(sel&&sel.getAttribute('data-tier'))||(inp&&inp.closest('[data-tier]').getAttribute('data-tier'))||new URLSearchParams(location.search).get('tier')||'';
    if(!tier){var f=document.querySelector('[data-tier]'); tier=f?f.getAttribute('data-tier'):'';}
    if(!tier) return;
    var annual=document.querySelector('#annualBtn.active');
    location.href='/checkout-v3.html?purpose=membership&tier='+encodeURIComponent(tier)+'&cycle='+(annual?'annual':'monthly');
  }
  fetch('/api/payment-methods',{credentials:'include'}).then(function(r){return r.json()}).then(function(pm){
    if(pm&&pm.manual) return;
    var css=document.createElement('style');
    css.textContent='.orbit-payment-details{display:none!important}';
    document.head.appendChild(css);
    ['payMethod','proofFile'].forEach(function(id){var e=document.getElementById(id); var f=e&&e.closest('.field'); if(f) f.style.display='none';});
    var note=document.createElement('div');
    note.style.cssText='margin:14px 0;padding:14px;border-radius:14px;border:2px solid #fcd535;background:#fffbea;line-height:1.9;font-size:14px;color:#5b4a00';
    var isEn=(function(){try{return (window.OrbitI18n&&window.OrbitI18n.getLocale&&window.OrbitI18n.getLocale())==='en'}catch(e){return false}})();
    note.innerHTML=isEn?'<b>💰 Pay from your Orbit balance</b><br>1) Choose a plan &nbsp;2) Top up your balance from an agent on the P2P page &nbsp;3) Pay from your balance and the plan activates instantly.':'<b>💰 الدفع من رصيد أوربت</b><br>١) اختار الباقة &nbsp;٢) اشحن رصيدك من وكيل بصفحة P2P &nbsp;٣) ادفع من رصيدك وتتفعّل الباقة فوراً.';
    var b=document.getElementById('submitBtn'); if(!b) return;
    b.parentNode.insertBefore(note,b);
    function label(){ if(!b.disabled) b.textContent=isEn?'Continue to pay from Orbit balance →':'متابعة للدفع من رصيد أوربت ←'; }
    label(); setTimeout(label,800); setTimeout(label,2500);
    window.addEventListener('click',function(e){ if(!(e.target.closest&&e.target.closest('#submitBtn'))) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); go(); },true);
  }).catch(function(){});
})();
