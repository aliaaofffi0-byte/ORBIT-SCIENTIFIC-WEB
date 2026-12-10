(function(){
  'use strict';

  if(location.pathname !== '/membership.html') return;
  if(window.__ORBIT_MEMBERSHIP_UI_V1) return;
  window.__ORBIT_MEMBERSHIP_UI_V1 = true;

  function getLocale(){
    try {
      return localStorage.getItem('orbit_locale') === 'en' ? 'en' : 'ar';
    } catch(e){
      return 'ar';
    }
  }

  function text(ar,en){
    return getLocale() === 'en' ? en : ar;
  }

  function money(cents){
    return '$' + (Number(cents || 0) / 100).toLocaleString('en-US', {
      maximumFractionDigits: 2
    });
  }

  function selectedCycle(){
    const active = document.querySelector('.billing-toggle button.active');
    return active && active.dataset.cycle === 'annual'
      ? 'annual'
      : 'monthly';
  }

  function getTierData(code){
    if(!Array.isArray(window.tiers) && typeof tiers === 'undefined') return null;

    const list =
      typeof tiers !== 'undefined'
        ? tiers
        : window.tiers;

    return list.find(t => String(t.code) === String(code)) || null;
  }

  function enhance(){

    const toggle = document.querySelector('.billing-toggle');
    const box = document.getElementById('tiersBox');
    const submit = document.getElementById('submitBtn');

    if(!toggle || !box || !submit) return;

    /*
      Make billing buttons explicit real controls.
    */
    toggle.querySelectorAll('button[data-cycle]').forEach(btn => {

      btn.type = 'button';

      btn.setAttribute(
        'aria-pressed',
        btn.classList.contains('active') ? 'true' : 'false'
      );

      if(btn.dataset.orbitMembershipBound === '1') return;
      btn.dataset.orbitMembershipBound = '1';

      btn.addEventListener('click', function(){

        const mode =
          btn.dataset.cycle === 'annual'
            ? 'annual'
            : 'monthly';

        toggle.querySelectorAll('button[data-cycle]').forEach(b => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', active ? 'true' : 'false');
        });

        /*
          Keep the original page state in sync.
        */
        try {
          cycle = mode;
        } catch(e){
          window.cycle = mode;
        }

        if(typeof renderTiers === 'function'){
          renderTiers();
        }

        setTimeout(enhanceTierRows, 0);
      });
    });

    enhanceTierRows();

    /*
      Improve submit button without replacing the existing
      backend submission handler.
    */
    submit.setAttribute('type','button');

    if(!document.getElementById('orbit-membership-summary')){
      const summary = document.createElement('div');
      summary.id = 'orbit-membership-summary';
      summary.style.cssText =
        'margin:16px 0;padding:14px 16px;border:1px solid var(--border);' +
        'border-radius:14px;background:var(--surface);line-height:1.8;font-weight:700;';

      submit.parentNode.insertBefore(summary, submit);
    }

    updateSummary();
  }

  function enhanceTierRows(){

    document.querySelectorAll('#tiersBox .tier-row').forEach(row => {

      const radio = row.querySelector('input[name="tier"]');
      if(!radio) return;

      row.setAttribute('role','button');
      row.setAttribute('tabindex','0');

      const activate = function(){

        radio.checked = true;

        try {
          selectedTier = radio.value;
        } catch(e){
          window.selectedTier = radio.value;
        }

        document.querySelectorAll('#tiersBox .tier-row')
          .forEach(r => r.classList.remove('selected'));

        row.classList.add('selected');

        updateSummary();
      };

      if(row.dataset.orbitTierBound !== '1'){

        row.dataset.orbitTierBound = '1';

        row.addEventListener('click', function(e){
          if(e.target !== radio) activate();
          else updateSummary();
        });

        row.addEventListener('keydown', function(e){
          if(e.key === 'Enter' || e.key === ' '){
            e.preventDefault();
            activate();
          }
        });

        radio.addEventListener('change', updateSummary);
      }
    });

    updateSummary();
  }

  function updateSummary(){

    const summary =
      document.getElementById('orbit-membership-summary');

    if(!summary) return;

    let code = null;

    const checked =
      document.querySelector(
        '#tiersBox input[name="tier"]:checked'
      );

    if(checked) code = checked.value;

    if(!code){
      try {
        code = selectedTier;
      } catch(e){}
    }

    const tier = getTierData(code);
    const mode = selectedCycle();

    if(!tier){
      summary.textContent =
        text(
          'اختر الباقة المناسبة للمتابعة.',
          'Choose a membership plan to continue.'
        );
      return;
    }

    const name =
      getLocale() === 'en'
        ? (tier.name_en || tier.name_ar || tier.code)
        : (tier.name_ar || tier.name_en || tier.code);

    const cents =
      mode === 'annual'
        ? tier.annual_price_cents
        : tier.monthly_price_cents;

    summary.innerHTML =
      '<div>' +
      text('الباقة المختارة: ','Selected plan: ') +
      '<strong>' + name + '</strong></div>' +
      '<div>' +
      text('الفترة: ','Billing: ') +
      '<strong>' +
      (mode === 'annual'
        ? text('سنوي','Annual')
        : text('شهري','Monthly')) +
      '</strong></div>' +
      '<div>' +
      text('المبلغ: ','Amount: ') +
      '<strong>' + money(cents) + '</strong></div>';
  }

  /*
    tiersBox is rendered from API after page boot.
    Watch ONLY that small container, not the whole page.
  */
  function watch(){

    const box = document.getElementById('tiersBox');

    if(!box) return;

    const observer = new MutationObserver(function(){
      enhanceTierRows();
    });

    observer.observe(box,{
      childList:true
    });
  }

  function start(){
    enhance();
    watch();

    window.addEventListener('orbit:languagechange', function(){
      setTimeout(function(){
        enhance();
        updateSummary();
      },0);
    });
  }

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded',start,{once:true});
  }else{
    start();
  }

})();
