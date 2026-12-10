(function () {
  'use strict';

  if (
    location.pathname !== '/membership-v2.html' &&
    location.pathname !== '/membership.html'
  ) return;

  if (window.__ORBIT_MEMBERSHIP_V9) return;
  window.__ORBIT_MEMBERSHIP_V9 = true;

  let tiers = [];
  let selectedTier = null;

  let cycle = (() => {
    try {
      return localStorage.getItem('orbit_membership_cycle') === 'annual'
        ? 'annual'
        : 'monthly';
    } catch (_) {
      return 'monthly';
    }
  })();

  const params = new URLSearchParams(location.search);

  function money(cents) {
    return '$' + (Number(cents || 0) / 100).toFixed(2);
  }

  function lang() {
    try {
      return window.OrbitI18n?.getLocale?.() === 'en' ? 'en' : 'ar';
    } catch (_) {
      return 'ar';
    }
  }

  function setActiveButtons() {
    const monthly = document.getElementById('monthlyBtn');
    const annual = document.getElementById('annualBtn');

    if (monthly) {
      monthly.classList.toggle('active', cycle === 'monthly');
      monthly.setAttribute(
        'aria-pressed',
        cycle === 'monthly' ? 'true' : 'false'
      );
    }

    if (annual) {
      annual.classList.toggle('active', cycle === 'annual');
      annual.setAttribute(
        'aria-pressed',
        cycle === 'annual' ? 'true' : 'false'
      );
    }

    document.documentElement.setAttribute(
      'data-membership-cycle',
      cycle
    );
  }

  function setCycle(next) {
    cycle = next === 'annual' ? 'annual' : 'monthly';

    try {
      localStorage.setItem('orbit_membership_cycle', cycle);
    } catch (_) {}

    setActiveButtons();
    renderTiers();

    console.log('[ORBIT MEMBERSHIP V9] cycle =', cycle);
  }

  function tierName(t) {
    if (lang() === 'en') {
      return t.name_en || t.name_ar || t.code;
    }

    const names = {
      bronze: '🥉 البرونزية',
      gold: '🥇 الذهبية',
      diamond: '💎 الماسية'
    };

    return names[t.code] || t.name_ar || t.name_en || t.code;
  }

  function renderTiers() {
    const box = document.getElementById('tiersBox');

    if (!box || !tiers.length) return;

    if (!selectedTier || !tiers.some(t => String(t.code) === String(selectedTier))) {
      selectedTier = String(tiers[0].code);
    }

    box.innerHTML = tiers.map(t => {
      const selected = String(t.code) === String(selectedTier);

      const cents =
        cycle === 'annual'
          ? Number(t.annual_price_cents || 0)
          : Number(t.monthly_price_cents || 0);

      const period =
        lang() === 'en'
          ? (cycle === 'annual' ? 'year' : 'month')
          : (cycle === 'annual' ? 'سنويًا' : 'شهريًا');

      return `
        <label class="tier-row ${selected ? 'selected' : ''}" data-tier="${t.code}">
          <span>
            <input
              type="radio"
              name="tier"
              value="${t.code}"
              ${selected ? 'checked' : ''}
            >
            ${tierName(t)}
          </span>

          <b>${money(cents)} / ${period}</b>
        </label>
      `;
    }).join('');

    box.querySelectorAll('input[name="tier"]').forEach(input => {
      input.addEventListener('change', function () {
        selectedTier = this.value;
        renderTiers();
      });
    });
  }

  async function loadTiers() {
    if (!window.OrbitAPI || typeof OrbitAPI.listTiers !== 'function') {
      throw new Error('Membership API unavailable');
    }

    const result = await OrbitAPI.listTiers();

    tiers = Array.isArray(result?.tiers) ? result.tiers : [];

    if (!tiers.length) {
      throw new Error('No membership tiers returned');
    }

    const requested = params.get('tier');

    selectedTier =
      requested && tiers.some(t => String(t.code) === String(requested))
        ? requested
        : String(tiers[0].code);

    renderTiers();
  }

  async function submitMembership() {
    const err = document.getElementById('errMsg');
    const ok = document.getElementById('okMsg');
    const proof = document.getElementById('proofFile');
    const method = document.getElementById('payMethod');
    const button = document.getElementById('submitBtn');

    if (err) err.style.display = 'none';
    if (ok) ok.style.display = 'none';

    if (!selectedTier) {
      if (err) {
        err.textContent = 'يرجى اختيار الباقة.';
        err.style.display = 'block';
      }
      return;
    }

    if (!proof?.files?.[0]) {
      if (err) {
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

    const oldText = button?.textContent || '';

    try {
      if (button) {
        button.disabled = true;
        button.textContent = 'جاري إرسال الطلب...';
      }

      await OrbitAPI.requestMembership(fd);

      if (ok) {
        ok.textContent =
          'تم إرسال طلبك بنجاح، وسيتم تفعيله بعد مراجعة الإدارة.';
        ok.style.display = 'block';
      }

    } catch (e) {
      if (err) {
        err.textContent = e?.message || 'تعذر إرسال الطلب.';
        err.style.display = 'block';
      }

    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = oldText || 'إرسال طلب الاشتراك';
      }
    }
  }

  async function boot() {
    const monthly = document.getElementById('monthlyBtn');
    const annual = document.getElementById('annualBtn');
    const submit = document.getElementById('submitBtn');

    if (!monthly || !annual) {
      console.error('[ORBIT MEMBERSHIP V9] billing buttons missing');
      return;
    }

    /*
      العميل وحده يغير الاختيار.
    */
    monthly.addEventListener('click', function (e) {
      e.preventDefault();
      setCycle('monthly');
    });

    annual.addEventListener('click', function (e) {
      e.preventDefault();
      setCycle('annual');
    });

    if (submit) {
      submit.type = 'button';
      submit.addEventListener('click', submitMembership);
    }

    /*
      لا نفرض Monthly ولا Annual.
      نعرض آخر اختيار محفوظ للعميل فقط.
    */
    setActiveButtons();

    try {
      await loadTiers();
    } catch (e) {
      console.error('[ORBIT MEMBERSHIP V9]', e);
    }

    console.log('[ORBIT MEMBERSHIP V9] READY');
  }

  window.OrbitMembership = {
    setCycle,
    getCycle: () => cycle,
    getState: () => ({
      cycle,
      selectedTier,
      tiers
    })
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window.addEventListener('orbit:languagechange', function () {
    renderTiers();
  });

})();
