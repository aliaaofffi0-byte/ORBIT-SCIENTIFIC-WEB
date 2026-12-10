(() => {
  'use strict';

  const QR_URL =
    '/assets/payment-zaincash-qr.png';

  async function loadMethods() {
    try {
      const response =
        await fetch(
          '/api/payment-methods',
          {
            credentials: 'include',
            cache: 'no-store'
          }
        );

      if (!response.ok) {
        return [];
      }

      const data =
        await response.json();

      return Array.isArray(data.methods)
        ? data.methods
        : [];

    } catch (_) {
      return [];
    }
  }


  function english() {
    return String(
      document.documentElement.lang ||
      'ar'
    )
      .toLowerCase()
      .startsWith('en');
  }


  function label(method) {
    return english()
      ? (
          method.name_en ||
          method.name_ar ||
          method.code
        )
      : (
          method.name_ar ||
          method.name_en ||
          method.code
        );
  }


  function escapeHTML(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }


  function copyText(value) {
    if (!value) return;

    navigator.clipboard
      ?.writeText(value)
      .catch(() => {});
  }


  function paymentSelects() {
    return [
      ...document.querySelectorAll(
        [
          'select#payMethod',
          'select#paymentMethod',
          'select[name="paymentMethod"]'
        ].join(',')
      )
    ];
  }


  function proofInputs() {
    return [
      ...document.querySelectorAll(
        [
          '#proofFile',
          'input[name="proof"]',
          'input[type="file"][id*="proof"]'
        ].join(',')
      )
    ];
  }


  function ensureProofRequired() {
    proofInputs().forEach(input => {

      input.required = true;

      input.setAttribute(
        'aria-required',
        'true'
      );

      const label =
        document.querySelector(
          `label[for="${input.id}"]`
        );

      if (
        label &&
        !label.dataset.orbitRequired
      ) {
        label.dataset.orbitRequired =
          '1';

        const mark =
          document.createElement(
            'span'
          );

        mark.textContent =
          english()
            ? ' * Required'
            : ' * مطلوب';

        mark.style.color =
          '#c62828';

        mark.style.fontWeight =
          '800';

        label.appendChild(mark);
      }
    });
  }


  function createPanel(select) {

    let panel =
      select.parentElement
        ?.querySelector(
          '.orbit-payment-details'
        );

    if (panel) {
      return panel;
    }

    panel =
      document.createElement(
        'div'
      );

    panel.className =
      'orbit-payment-details';

    panel.style.cssText = `
      margin-top:14px;
      padding:16px;
      border:1px solid rgba(15,23,42,.12);
      border-radius:16px;
      background:#f8fafc;
      line-height:1.75;
      overflow:hidden;
    `;

    select.insertAdjacentElement(
      'afterend',
      panel
    );

    return panel;
  }


  function copyButton(value) {

    if (!value) return '';

    return `
      <button
        type="button"
        class="orbit-copy-payment"
        data-copy="${escapeHTML(value)}"
        style="
          border:0;
          border-radius:10px;
          padding:7px 11px;
          margin-inline-start:8px;
          cursor:pointer;
          font-weight:700;
        "
      >
        ${english() ? 'Copy' : 'نسخ'}
      </button>
    `;
  }


  function renderMethod(
    select,
    methods
  ) {

    const method =
      methods.find(
        m => m.code === select.value
      );

    const panel =
      createPanel(select);

    if (!method) {

      panel.innerHTML = '';

      panel.style.display =
        'none';

      return;
    }

    panel.style.display =
      'block';

    const instructions =
      english()
        ? (
            method.instructions_en ||
            method.instructions_ar ||
            ''
          )
        : (
            method.instructions_ar ||
            method.instructions_en ||
            ''
          );

    const accountName =
      method.account_name || '';

    const accountNumber =
      method.account_number || '';

    const isZainCash =
      method.code === 'zaincash';

    const isMastercard =
      method.code === 'mastercard';

    const qr =
      isZainCash
        ? `
          <div
            style="
              text-align:center;
              margin:14px 0;
            "
          >
            <img
              src="${QR_URL}"
              alt="ZainCash QR"
              style="
                width:min(280px,85%);
                height:auto;
                display:inline-block;
                border-radius:14px;
                background:white;
                padding:8px;
                border:1px solid #e2e8f0;
              "
            >
          </div>
        `
        : '';

    const nameRow =
      accountName
        ? `
          <div style="margin-top:10px;">
            <strong>
              ${english()
                ? 'Account name:'
                : 'اسم الحساب:'}
            </strong>

            <span>
              ${escapeHTML(accountName)}
            </span>
          </div>
        `
        : '';

    const numberRow =
      accountNumber
        ? `
          <div style="margin-top:10px;">
            <strong>
              ${isMastercard
                ? (
                    english()
                      ? 'Mastercard transfer number:'
                      : 'رقم تحويل ماستركارد:'
                  )
                : (
                    english()
                      ? 'ZainCash number:'
                      : 'رقم زين كاش:'
                  )}
            </strong>

            <span
              dir="ltr"
              style="
                font-family:monospace;
                font-weight:800;
              "
            >
              ${escapeHTML(accountNumber)}
            </span>

            ${copyButton(accountNumber)}
          </div>
        `
        : '';

    panel.innerHTML = `
      <div
        style="
          font-weight:900;
          font-size:17px;
          margin-bottom:5px;
        "
      >
        ${escapeHTML(label(method))}
      </div>

      ${
        instructions
          ? `
            <div>
              ${escapeHTML(instructions)}
            </div>
          `
          : ''
      }

      ${qr}
      ${nameRow}
      ${numberRow}

      <div
        style="
          margin-top:15px;
          padding:11px 13px;
          border-radius:12px;
          background:#fff7ed;
          font-weight:800;
        "
      >
        ${
          english()
            ? 'After completing the transfer, uploading the payment proof below is mandatory.'
            : 'بعد إتمام التحويل، رفع إثبات الدفع أدناه إجباري لإرسال الطلب.'
        }
      </div>
    `;

    panel
      .querySelectorAll(
        '.orbit-copy-payment'
      )
      .forEach(button => {

        button.onclick =
          () => {

            copyText(
              button.dataset.copy
            );

            const old =
              button.textContent;

            button.textContent =
              english()
                ? 'Copied'
                : 'تم النسخ';

            setTimeout(
              () => {
                button.textContent =
                  old;
              },
              1200
            );
          };
      });
  }


  async function apply() {

    const methods =
      await loadMethods();

    if (!methods.length) {
      return;
    }

    const valid =
      new Set(
        methods.map(
          m => m.code
        )
      );

    paymentSelects()
      .forEach(select => {

        const old =
          select.value;

        select.innerHTML =
          methods
            .map(
              method => `
                <option
                  value="${escapeHTML(method.code)}"
                >
                  ${escapeHTML(label(method))}
                </option>
              `
            )
            .join('');

        if (valid.has(old)) {
          select.value = old;
        }

        renderMethod(
          select,
          methods
        );

        select.addEventListener(
          'change',
          () => {
            renderMethod(
              select,
              methods
            );
          }
        );
      });

    document
      .querySelectorAll(
        'input[type="radio"][name="paymentMethod"]'
      )
      .forEach(input => {

        const holder =
          input.closest('label') ||
          input.parentElement;

        if (
          !valid.has(
            input.value
          )
        ) {
          input.disabled = true;

          if (holder) {
            holder.style.display =
              'none';
          }
        }
      });

    ensureProofRequired();
  }


  if (
    document.readyState ===
    'loading'
  ) {

    document.addEventListener(
      'DOMContentLoaded',
      apply,
      {
        once: true
      }
    );

  } else {

    apply();
  }

})();
