(() => {
  'use strict';

  const API_BASE = '/api';

  let lang = 'ar';

  let methods = [];

  let selectedMethod = null;

  let order = {
    purpose: 'course',
    id: null,
    slug: '',
    title_ar: 'البرنامج المتكامل في المعلوماتية الحيوية',
    title_en: 'Complete Bioinformatics Program',
    amount: 15000,
    currency: 'USD'
  };


  const $ = id =>
    document.getElementById(id);


  function q() {

    return new URLSearchParams(
      location.search
    );
  }


  function text(ar,en) {

    return lang === 'ar'
      ? ar
      : en;
  }


  function escapeHTML(v) {

    return String(v ?? '')
      .replaceAll('&','&amp;')
      .replaceAll('<','&lt;')
      .replaceAll('>','&gt;')
      .replaceAll('"','&quot;')
      .replaceAll("'",'&#039;');
  }


  function money(value,currency) {

    const numeric =
      Number(value || 0);

    if (currency === 'IQD') {

      return new Intl.NumberFormat(
        lang === 'ar'
          ? 'ar-IQ'
          : 'en-US'
      ).format(numeric) + ' IQD';
    }

    return '$' +
      (
        numeric / 100
      ).toFixed(2);
  }


  async function api(url, options = {}) {

    const response =
      await fetch(
        API_BASE + url,
        {
          credentials: 'include',
          ...options
        }
      );

    let body = {};

    try {

      body =
        await response.json();

    } catch (_) {}

    if (!response.ok) {

      const error =
        new Error(
          body.message || body.error ||
          `HTTP ${response.status}`
        );

      error.status =
        response.status;

      throw error;
    }

    return body;
  }


  async function loadOrder() {

    const params = q();

    order.purpose =
      params.get('purpose') ||
      'course';

    order.slug =
      params.get('slug') ||
      'bioinformatics-beginner';

    if (order.purpose === 'course') {

      const data =
        await api(
          '/courses/' +
          encodeURIComponent(
            order.slug
          )
        );

      if (!data.course) {
        throw new Error(
          'course_not_found'
        );
      }

      order.id =
        data.course.id;

      order.title_ar =
        data.course.title_ar;

      order.title_en =
        data.course.title_en;

      order.amount =
        data.pricing?.finalPriceCents ??
        data.course.price_cents;

      order.currency =
        data.course.currency ||
        'USD';

      return;
    }


    if (order.purpose === 'membership') {

      const tier =
        params.get('tier');

      const cycle =
        params.get('cycle') ||
        'monthly';

      const response =
        await api(
          '/membership/tiers'
        );

      const tiers =
        response.tiers ||
        response ||
        [];

      const item =
        tiers.find(
          x =>
            String(x.code) ===
            String(tier)
        );

      if (!item) {
        throw new Error(
          'membership_tier_not_found'
        );
      }

      order.id =
        item.id;

      order.title_ar =
        item.name_ar ||
        item.code;

      order.title_en =
        item.name_en ||
        item.code;

      order.currency =
        item.currency ||
        'USD';

      order.amount =
        cycle === 'annual'
          ? item.annual_price_cents
          : item.monthly_price_cents;

      order.cycle =
        cycle;
    }
  }


  async function loadPaymentMethods() {

    const data =
      await api(
        '/payment-methods'
      );

    methods =
      Array.isArray(data.methods)
        ? data.methods
        : [];

    methods =
      methods.filter(
        m =>
          ['zaincash','mastercard','orbit_balance']
            .includes(m.code)
      );

    if (!methods.length) {

      throw new Error(
        'no_payment_methods'
      );
    }

    selectedMethod =
      methods[0];
  }


  function renderMethods() {

    $('paymentMethods').innerHTML =
      methods.map(method => {

        const active =
          selectedMethod?.code ===
          method.code;

        const label =
          lang === 'ar'
            ? method.name_ar
            : method.name_en;

        const note =
          method.code === 'zaincash'
            ? text(
                'تحويل مباشر عبر زين كاش',
                'Direct ZainCash transfer'
              )
            : text(
                'تحويل إلى بطاقة ماستركارد',
                'Transfer to Mastercard'
              );

        return `
          <div
            class="orbit-method ${active ? 'active' : ''}"
            data-code="${escapeHTML(method.code)}"
          >
            <div class="orbit-radio"></div>

            <div>
              <div class="orbit-method-name">
                ${escapeHTML(label)}
              </div>

              <div class="orbit-method-note">
                ${escapeHTML(note)}
              </div>
            </div>
          </div>
        `;

      }).join('');


    document
      .querySelectorAll(
        '.orbit-method'
      )
      .forEach(element => {

        element.onclick =
          () => {

            selectedMethod =
              methods.find(
                m =>
                  m.code ===
                  element.dataset.code
              );

            renderMethods();

            renderDetails();
          };
      });
  }


  function copyButton(value) {

    return `
      <button
        type="button"
        class="orbit-copy"
        data-copy="${escapeHTML(value)}"
      >
        ${text('نسخ','Copy')}
      </button>
    `;
  }


  function renderDetails() {

    const box =
      $('paymentDetails');

    if (!selectedMethod) {

      box.hidden = true;

      return;
    }

    box.hidden = false;

    const method =
      selectedMethod;

    const instructions =
      lang === 'ar'
        ? (
            method.instructions_ar ||
            ''
          )
        : (
            method.instructions_en ||
            ''
          );

    let html = `
      <div class="orbit-instruction">
        ${escapeHTML(instructions)}
      </div>
    `;


    if (
      method.code ===
      'zaincash'
    ) {

      html += `
        <div class="orbit-qr">
          <img
            src="/assets/payment-zaincash-qr.png"
            alt="ZainCash QR"
          >
        </div>
      `;
    }


    if (method.account_name) {

      html += `
        <div class="orbit-data-row">
          <span>
            ${text(
              'اسم الحساب',
              'Account name'
            )}
          </span>

          <strong>
            ${escapeHTML(
              method.account_name
            )}
          </strong>
        </div>
      `;
    }


    if (method.account_number) {

      html += `
        <div class="orbit-data-row">

          <span>
            ${
              method.code ===
              'zaincash'
                ? text(
                    'رقم زين كاش',
                    'ZainCash number'
                  )
                : text(
                    'رقم التحويل',
                    'Transfer number'
                  )
            }
          </span>

          <div>
            <span class="orbit-data-value">
              ${escapeHTML(
                method.account_number
              )}
            </span>

            ${copyButton(
              method.account_number
            )}
          </div>

        </div>
      `;
    }


    box.innerHTML =
      html;


    box
      .querySelectorAll(
        '.orbit-copy'
      )
      .forEach(button => {

        button.onclick =
          async () => {

            try {

              await navigator
                .clipboard
                .writeText(
                  button.dataset.copy
                );

              button.textContent =
                text(
                  'تم النسخ',
                  'Copied'
                );

              setTimeout(
                () => {
                  button.textContent =
                    text(
                      'نسخ',
                      'Copy'
                    );
                },
                1000
              );

            } catch (_) {}
          };
      });
  }


  function renderOrder() {

    $('productTitle').textContent =
      text(
        order.title_ar,
        order.title_en
      );

    $('productType').textContent =
      order.purpose === 'course'
        ? text(
            'شراء كورس — دفعة واحدة',
            'Course purchase — one time'
          )
        : text(
            'اشتراك باقة',
            'Membership subscription'
          );

    const amount =
      money(
        order.amount,
        order.currency
      );

    $('productPrice').textContent =
      amount;

    $('totalPrice').textContent =
      amount;
  }


  function renderLanguage() {

    document.documentElement.lang =
      lang;

    document.documentElement.dir =
      lang === 'ar'
        ? 'rtl'
        : 'ltr';

    $('orbitLang').textContent =
      lang === 'ar'
        ? 'EN'
        : 'AR';

    $('checkoutTitle').textContent =
      text(
        'إتمام عملية الشراء',
        'Checkout'
      );

    $('checkoutSubtitle').textContent =
      text(
        'اختر وسيلة الدفع المناسبة وأكمل التحويل ثم ارفع إثبات الدفع.',
        'Choose your payment method, complete the transfer, then upload payment proof.'
      );

    $('paymentTitle').textContent =
      text(
        'طريقة الدفع',
        'Payment method'
      );

    $('proofTitle').textContent =
      text(
        'إثبات التحويل',
        'Payment proof'
      );

    $('uploadTitle').textContent =
      text(
        'اضغط هنا لرفع صورة إثبات التحويل',
        'Click here to upload payment proof'
      );

    $('uploadNote').textContent =
      text(
        'JPG، PNG أو PDF',
        'JPG, PNG or PDF'
      );

    $('reviewNotice').textContent =
      text(
        'بعد إرسال الطلب سيبقى الدفع قيد المراجعة إلى أن تتم مطابقة إثبات التحويل من الإدارة.',
        'After submission, your payment will remain pending until the proof is reviewed by administration.'
      );

    $('priceLabel').textContent =
      text(
        'السعر',
        'Price'
      );

    $('totalLabel').textContent =
      text(
        'الإجمالي',
        'Total'
      );

    $('submitPayment').textContent =
      text(
        'إرسال طلب الدفع',
        'Submit payment request'
      );

    $('secureNote').textContent =
      text(
        'لا نقوم بحفظ رقم بطاقتك أو CVV. التحويل يتم من خلال تطبيق أو حساب الدفع الخاص بك.',
        'Orbit does not store your card number or CVV. The transfer is completed through your own payment account.'
      );

    renderOrder();
    renderMethods();
    renderDetails();
  }


  async function submit() {

    const error =
      $('checkoutError');

    error.style.display =
      'none';

    const file =
      $('proofFileV3').files[0];

    if (!file) {

      error.textContent =
        text(
          'يجب رفع إثبات التحويل قبل إرسال الطلب.',
          'Payment proof is required.'
        );

      error.style.display =
        'block';

      return;
    }

    if (!selectedMethod) {

      error.textContent =
        text(
          'اختر طريقة الدفع.',
          'Choose a payment method.'
        );

      error.style.display =
        'block';

      return;
    }

    const button =
      $('submitPayment');

    button.disabled =
      true;

    try {

      const fd =
        new FormData();

      fd.append(
        'paymentMethod',
        selectedMethod.code
      );

      fd.append(
        'proof',
        file
      );


      if (
        order.purpose ===
        'course'
      ) {

        fd.append(
          'courseId',
          order.id
        );

        await fetch(
          '/api/subscriptions',
          {
            method:'POST',
            credentials:'include',
            body:fd
          }
        ).then(async r => {

          const body =
            await r.json()
              .catch(() => ({}));

          if (!r.ok) {

            throw new Error(
              body.message || body.error ||
              `HTTP ${r.status}`
            );
          }

          return body;
        });

      } else {

        fd.append(
          'tierId',
          order.id
        ); fd.append('tierCode', new URLSearchParams(location.search).get('tier') || '');

        if (order.cycle) {

          fd.append(
            'billingCycle',
            order.cycle
          );
        }

        await fetch(
          '/api/membership/subscribe',
          {
            method:'POST',
            credentials:'include',
            body:fd
          }
        ).then(async r => {

          const body =
            await r.json()
              .catch(() => ({}));

          if (!r.ok) {

            throw new Error(
              body.message || body.error ||
              `HTTP ${r.status}`
            );
          }

          return body;
        });
      }


      $('checkoutMain').innerHTML = `
        <div class="orbit-success-box">
          <div class="orbit-success-icon">
            ✅
          </div>

          <h2>
            ${
              text(
                'تم إرسال طلب الدفع',
                'Payment request submitted'
              )
            }
          </h2>

          <p>
            ${
              text(
                'تم استلام إثبات التحويل وسيتم مراجعة الطلب من الإدارة.',
                'Your payment proof was received and will be reviewed by administration.'
              )
            }
          </p>
        </div>
      `;

      button.disabled =
        true;

      button.textContent =
        text(
          'الطلب قيد المراجعة',
          'Pending review'
        );

    } catch (e) {

      error.textContent =
        e.message ||
        text(
          'تعذر إرسال طلب الدفع.',
          'Unable to submit payment.'
        );

      error.style.display =
        'block';

      button.disabled =
        false;
    }
  }


  async function init() {

    try {

      await loadOrder();

      await loadPaymentMethods();

      renderLanguage();

    } catch (e) {

      $('checkoutError').textContent =
        text(
          'تعذر تحميل صفحة الدفع: ',
          'Unable to load checkout: '
        ) +
        (
          e.message ||
          'unknown_error'
        );

      $('checkoutError').style.display =
        'block';
    }
  }


  $('orbitLang').onclick =
    () => {

      lang =
        lang === 'ar'
          ? 'en'
          : 'ar';

      renderLanguage();
    };


  $('proofFileV3').onchange =
    event => {

      const file =
        event.target.files[0];

      $('proofFileName').textContent =
        file
          ? file.name
          : '';
    };


  $('submitPayment').onclick =
    submit;


  init();

})();
