(function () {
  'use strict';

  if (location.pathname !== '/membership.html') return;
  if (window.__ORBIT_MEMBERSHIP_FORCE_V11) return;
  window.__ORBIT_MEMBERSHIP_FORCE_V11 = true;

  let cycle = 'monthly';
  let tiers = [];
  let selectedTier = null;
  let submitting = false;

  const $ = id => document.getElementById(id);

  try {
    cycle =
      localStorage.getItem('orbit_membership_cycle') === 'annual'
        ? 'annual'
        : 'monthly';
  } catch (_) {}

  const requestedTier =
    new URLSearchParams(location.search).get('tier');

  function money(cents) {
    return '$' + (Number(cents || 0) / 100).toFixed(2);
  }

  function paintButtons() {
    const monthly = $('monthlyBtn');
    const annual = $('annualBtn');

    if (!monthly || !annual) return;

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

  function renderTiers() {
    const box = $('tiersBox');
    if (!box) return;

    paintButtons();

    if (!tiers.length) {
      box.innerHTML =
        '<div style="padding:18px;text-align:center">جاري تحميل الباقات...</div>';
      return;
    }

    if (
      !selectedTier ||
      !tiers.some(t => String(t.code) === String(selectedTier))
    ) {
      selectedTier = String(tiers[0].code);
    }

    box.innerHTML = tiers.map(t => {
      const code = String(t.code);

      const selected =
        code === String(selectedTier);

      const cents =
        cycle === 'annual'
          ? t.annual_price_cents
          : t.monthly_price_cents;

      const names = {
        bronze: '🥉 البرونزية',
        gold: '🥇 الذهبية',
        diamond: '💎 الماسية'
      };

      const name =
        names[code] ||
        t.name_ar ||
        t.name_en ||
        code;

      return `
        <div
          class="tier-row ${selected ? 'selected' : ''}"
          data-orbit-tier="${code}"
          role="button"
          tabindex="0"
          style="cursor:pointer;pointer-events:auto!important"
        >
          <span>
            <input
              type="radio"
              name="tier"
              value="${code}"
              ${selected ? 'checked' : ''}
              tabindex="-1"
            >
            ${name}
          </span>

          <b>
            ${money(cents)}
            /
            ${cycle === 'annual' ? 'سنويًا' : 'شهريًا'}
          </b>
        </div>
      `;
    }).join('');
  }

  function chooseCycle(value) {
    cycle =
      value === 'annual'
        ? 'annual'
        : 'monthly';

    try {
      localStorage.setItem(
        'orbit_membership_cycle',
        cycle
      );
    } catch (_) {}

    renderTiers();

    console.log(
      '[ORBIT MEMBERSHIP V11] cycle:',
      cycle
    );
  }

  function chooseTier(code) {
    if (!tiers.some(t => String(t.code) === String(code))) return;

    selectedTier = String(code);
    renderTiers();

    console.log(
      '[ORBIT MEMBERSHIP V11] tier:',
      selectedTier
    );
  }

  async function sendRequest() {
    if (submitting) return;

    const err = $('errMsg');
    const ok = $('okMsg');
    const proof = $('proofFile');
    const method = $('payMethod');
    const button = $('submitBtn');

    if (err) err.style.display = 'none';
    if (ok) ok.style.display = 'none';

    if (!selectedTier) {
      if (err) {
        err.textContent = 'يرجى اختيار الباقة.';
        err.style.display = 'block';
      }
      return;
    }

    if (!proof || !proof.files || !proof.files[0]) {
      if (err) {
        err.textContent = 'يجب رفع صورة إثبات التحويل.';
        err.style.display = 'block';
      }
      return;
    }

    if (
      !window.OrbitAPI ||
      typeof OrbitAPI.requestMembership !== 'function'
    ) {
      if (err) {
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

    const oldText =
      button ? button.textContent : '';

    try {
      submitting = true;

      if (button) {
        button.disabled = true;
        button.textContent = 'جاري إرسال الطلب...';
      }

      await OrbitAPI.requestMembership(fd);

      if (ok) {
        ok.textContent =
          'تم إرسال طلب الاشتراك بنجاح وسيتم مراجعته من الإدارة.';
        ok.style.display = 'block';
      }

    } catch (e) {
      if (err) {
        err.textContent =
          (e && e.message) ||
          'تعذر إرسال الطلب.';
        err.style.display = 'block';
      }

    } finally {
      submitting = false;

      if (button) {
        button.disabled = false;
        button.textContent =
          oldText || 'إرسال طلب الاشتراك';
      }
    }
  }

  /*
   * CAPTURE PHASE:
   * V11 receives the click before normal bubbling handlers.
   */
  window.addEventListener(
    'click',
    function (e) {
      const target =
        e.target &&
        e.target.closest
          ? e.target.closest(
              '#monthlyBtn,#annualBtn,#submitBtn,[data-orbit-tier]'
            )
          : null;

      if (!target) return;

      if (target.id === 'monthlyBtn') {
        e.preventDefault();
        e.stopImmediatePropagation();
        chooseCycle('monthly');
        return;
      }

      if (target.id === 'annualBtn') {
        e.preventDefault();
        e.stopImmediatePropagation();
        chooseCycle('annual');
        return;
      }

      if (target.hasAttribute('data-orbit-tier')) {
        e.preventDefault();
        e.stopImmediatePropagation();

        chooseTier(
          target.getAttribute('data-orbit-tier')
        );
        return;
      }

      if (target.id === 'submitBtn') {
        e.preventDefault();
        e.stopImmediatePropagation();
        sendRequest();
      }
    },
    true
  );

  async function boot() {
    const monthly = $('monthlyBtn');
    const annual = $('annualBtn');
    const submit = $('submitBtn');

    if (!monthly || !annual) {
      throw new Error(
        'MEMBERSHIP BUTTONS NOT FOUND'
      );
    }

    monthly.type = 'button';
    annual.type = 'button';

    monthly.disabled = false;
    annual.disabled = false;

    monthly.style.pointerEvents = 'auto';
    annual.style.pointerEvents = 'auto';

    if (submit) {
      submit.type = 'button';
      submit.disabled = false;
      submit.style.pointerEvents = 'auto';
    }

    paintButtons();

    if (
      !window.OrbitAPI ||
      typeof OrbitAPI.listTiers !== 'function'
    ) {
      throw new Error(
        'OrbitAPI.listTiers unavailable'
      );
    }

    const result =
      await OrbitAPI.listTiers();

    tiers =
      Array.isArray(result && result.tiers)
        ? result.tiers
        : [];

    if (!tiers.length) {
      throw new Error(
        'NO MEMBERSHIP TIERS RETURNED'
      );
    }

    if (
      requestedTier &&
      tiers.some(
        t => String(t.code) === String(requestedTier)
      )
    ) {
      selectedTier = String(requestedTier);
    } else {
      selectedTier = String(tiers[0].code);
    }

    renderTiers();

    document.documentElement.setAttribute(
      'data-membership-v11',
      'ready'
    );

    console.log(
      '[ORBIT MEMBERSHIP V11] READY'
    );
  }

  window.OrbitMembershipV11 = {
    setCycle: chooseCycle,
    selectTier: chooseTier,
    getCycle: () => cycle,
    getTier: () => selectedTier
  };

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      function () {
        boot().catch(console.error);
      },
      { once: true }
    );
  } else {
    boot().catch(console.error);
  }

})();
