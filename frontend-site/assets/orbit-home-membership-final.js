(function () {
  'use strict';

  function init() {
    const buttons = Array.from(
      document.querySelectorAll('.billing-option[data-billing]')
    );

    const prices = Array.from(
      document.querySelectorAll('.plan-price strong[data-monthly][data-annual]')
    );

    if (!buttons.length || !prices.length) return;

    let mode = 'monthly';

    function setBilling(nextMode) {
      mode = nextMode === 'annual' ? 'annual' : 'monthly';

      buttons.forEach(function (btn) {
        const active = btn.dataset.billing === mode;

        btn.classList.toggle('active', active);
        btn.setAttribute(
          'aria-pressed',
          active ? 'true' : 'false'
        );

        btn.disabled = false;
        btn.style.pointerEvents = 'auto';
        btn.style.cursor = 'pointer';
      });

      prices.forEach(function (node) {
        const value =
          mode === 'annual'
            ? node.dataset.annual
            : node.dataset.monthly;

        node.textContent = '$' + value;

        const priceBox = node.closest('.plan-price');

        if (priceBox) {
          const period = priceBox.querySelector('span');

          if (period) {
            period.textContent =
              mode === 'annual'
                ? '/ سنويًا'
                : '/ شهريًا';
          }

          const saving = priceBox.querySelector('.price-save');

          if (saving) {
            saving.classList.toggle(
              'visible',
              mode === 'annual'
            );
          }
        }
      });

      document
        .querySelectorAll('.plan-action')
        .forEach(function (btn) {
          const raw =
            btn.getAttribute('onclick') || '';

          let tier = '';

          if (raw.includes('bronze')) tier = 'bronze';
          else if (raw.includes('gold')) tier = 'gold';
          else if (raw.includes('diamond')) tier = 'diamond';

          if (!tier) return;

          btn.disabled = false;
          btn.style.pointerEvents = 'auto';
          btn.style.cursor = 'pointer';

          btn.onclick = function (event) {
            event.preventDefault();

            location.href =
              'membership.html?tier=' +
              encodeURIComponent(tier) +
              '&billing=' +
              encodeURIComponent(mode);
          };
        });

      try {
        localStorage.setItem(
          'orbit_membership_cycle',
          mode
        );
      } catch (_) {}
    }

    /*
     * نستعمل onclick مباشرةً حتى ما نعتمد
     * على السكربت القديم المعطل.
     */
    buttons.forEach(function (btn) {
      btn.disabled = false;
      btn.style.pointerEvents = 'auto';
      btn.style.cursor = 'pointer';

      btn.onclick = function (event) {
        event.preventDefault();
        event.stopPropagation();

        setBilling(
          btn.dataset.billing === 'annual'
            ? 'annual'
            : 'monthly'
        );
      };
    });

    /*
     * Capture fallback:
     * حتى إذا سكربت آخر حاول التدخل،
     * هذا المحرك يلتقط زر العضوية.
     */
    document.addEventListener(
      'click',
      function (event) {
        const btn =
          event.target &&
          event.target.closest
            ? event.target.closest(
                '.billing-option[data-billing]'
              )
            : null;

        if (!btn) return;

        setBilling(
          btn.dataset.billing === 'annual'
            ? 'annual'
            : 'monthly'
        );
      },
      true
    );

    let saved = 'monthly';

    try {
      if (
        localStorage.getItem(
          'orbit_membership_cycle'
        ) === 'annual'
      ) {
        saved = 'annual';
      }
    } catch (_) {}

    setBilling(saved);

    window.OrbitHomeMembership = {
      setBilling: setBilling,
      getBilling: function () {
        return mode;
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      init,
      { once: true }
    );
  } else {
    init();
  }
})();
