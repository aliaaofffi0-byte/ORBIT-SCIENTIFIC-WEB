(() => {
  const form = document.getElementById('expertApplicationForm');
  const steps = [...document.querySelectorAll('.form-step')];
  const indicators = [...document.querySelectorAll('.step-item')];
  const previousButton = document.getElementById('previousButton');
  const nextButton = document.getElementById('nextButton');
  const submitButton = document.getElementById('submitButton');
  const title = document.getElementById('stepTitle');
  const description = document.getElementById('stepDescription');
  const statusBox = document.getElementById('statusMessage');
  const servicesContainer = document.getElementById('servicesContainer');

  let currentStep = 1;
  let services = [];

  const stepMeta = {
    1: [
      'المعلومات الأساسية',
      'أدخل معلوماتك الشخصية والمهنية بدقة.'
    ],
    2: [
      'المؤهلات العلمية',
      'أضف مؤهلاتك وروابط حساباتك العلمية.'
    ],
    3: [
      'الخدمات والخبرة',
      'اختر الخدمات التي تستطيع تقديمها وأضف تفاصيل خبرتك.'
    ],
    4: [
      'الملفات ونماذج الأعمال',
      'ارفع السيرة الذاتية والشهادة وثلاثة نماذج عمل على الأقل.'
    ],
    5: [
      'الإقرار والإرسال',
      'راجع الشروط ثم أرسل طلب الانضمام.'
    ]
  };

  function showStatus(message, type = 'error') {
    statusBox.className = `status-message ${type}`;
    statusBox.textContent = message;
  }

  function clearStatus() {
    statusBox.className = 'status-message';
    statusBox.textContent = '';
  }

  function renderStep() {
    steps.forEach(step => {
      step.classList.toggle(
        'active',
        Number(step.dataset.step) === currentStep
      );
    });

    indicators.forEach(item => {
      item.classList.toggle(
        'active',
        Number(item.dataset.step) === currentStep
      );
    });

    title.textContent = stepMeta[currentStep][0];
    description.textContent = stepMeta[currentStep][1];

    previousButton.style.visibility =
      currentStep === 1 ? 'hidden' : 'visible';

    nextButton.style.display =
      currentStep === steps.length ? 'none' : 'inline-block';

    submitButton.style.display =
      currentStep === steps.length ? 'inline-block' : 'none';

    clearStatus();
  }

  function validateCurrentStep() {
    const section = document.querySelector(
      `.form-step[data-step="${currentStep}"]`
    );

    const requiredFields = [
      ...section.querySelectorAll('[required]')
    ];

    for (const input of requiredFields) {
      if (!input.checkValidity()) {
        input.reportValidity();
        return false;
      }
    }

    if (currentStep === 3) {
      const selectedServices = document.querySelectorAll(
        'input[name="selected_service"]:checked'
      );

      if (!selectedServices.length) {
        alert('يجب اختيار خدمة بحثية واحدة على الأقل.');
        return false;
      }
    }

    if (currentStep === 4) {
      const requiredSamples = [
        form.elements.work_sample_1?.files?.[0],
        form.elements.work_sample_2?.files?.[0],
        form.elements.work_sample_3?.files?.[0]
      ].filter(Boolean);

      if (requiredSamples.length < 3) {
        alert('يجب رفع ثلاثة نماذج عمل على الأقل.');
        return false;
      }
    }

    return true;
  }

  function serviceCard(service) {
    return `
      <div class="research-service-wrap">
        <label class="checkbox-row">
          <input
            type="checkbox"
            name="selected_service"
            value="${service.id}"
          >
          <span>
            <strong>${service.name_ar}</strong><br>
            <small>${service.description_ar || ''}</small>
          </span>
        </label>

        <div
          class="service-card"
          data-service-id="${service.id}"
          style="
            display:none;
            border:1px solid #e5e7eb;
            border-radius:14px;
            padding:16px;
            margin:10px 0 18px;
            background:#fafafa;
          "
        >
          <div class="grid">
            <div class="field">
              <label>سنوات الخبرة بهذه الخدمة</label>
              <input
                type="number"
                min="0"
                data-field="years_experience"
              >
            </div>

            <div class="field">
              <label>البرامج والأدوات المستخدمة</label>
              <input
                type="text"
                data-field="tools_used"
                placeholder="مثال: SPSS، R، GraphPad"
              >
            </div>

            <div class="field full">
              <label>أنواع المشاريع التي نفذتها</label>
              <textarea
                data-field="completed_project_types"
                placeholder="اذكر أمثلة مختصرة عن الأعمال السابقة."
              ></textarea>
            </div>

            <div class="field">
              <label>المدة المتوقعة للإنجاز</label>
              <input
                type="text"
                data-field="estimated_delivery"
                placeholder="مثال: 3–5 أيام"
              >
            </div>

            <div class="field">
              <label>السعر الابتدائي بالدينار العراقي</label>
              <input
                type="number"
                min="0"
                data-field="starting_price_iqd"
              >
            </div>

            <div class="field full">
              <label class="checkbox-row">
                <input
                  type="checkbox"
                  data-field="price_after_review"
                >
                <span>
                  يُحدد السعر بعد مراجعة تفاصيل الطلب.
                </span>
              </label>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function loadServices() {
    try {
      const response = await fetch(
        '/api/research-experts/services',
        {
          credentials: 'include'
        }
      );

      if (!response.ok) {
        throw new Error('تعذر تحميل الخدمات.');
      }

      const data = await response.json();
      services = Array.isArray(data.services)
        ? data.services
        : [];

      servicesContainer.innerHTML = services
        .map(serviceCard)
        .join('');

      servicesContainer
        .querySelectorAll('input[name="selected_service"]')
        .forEach(input => {
          input.addEventListener('change', () => {
            const card = servicesContainer.querySelector(
              `.service-card[data-service-id="${input.value}"]`
            );

            if (card) {
              card.style.display = input.checked
                ? 'block'
                : 'none';
            }
          });
        });
    } catch (error) {
      servicesContainer.textContent =
        'تعذر تحميل الخدمات حاليًا. يرجى المحاولة لاحقًا.';
    }
  }

  function collectSelectedServices() {
    return [
      ...document.querySelectorAll(
        'input[name="selected_service"]:checked'
      )
    ].map(input => {
      const card = document.querySelector(
        `.service-card[data-service-id="${input.value}"]`
      );

      return {
        service_id: Number(input.value),
        years_experience: Number(
          card.querySelector(
            '[data-field="years_experience"]'
          ).value || 0
        ),
        tools_used: card.querySelector(
          '[data-field="tools_used"]'
        ).value.trim(),
        completed_project_types: card.querySelector(
          '[data-field="completed_project_types"]'
        ).value.trim(),
        estimated_delivery: card.querySelector(
          '[data-field="estimated_delivery"]'
        ).value.trim(),
        starting_price_iqd: card.querySelector(
          '[data-field="starting_price_iqd"]'
        ).value
          ? Number(
              card.querySelector(
                '[data-field="starting_price_iqd"]'
              ).value
            )
          : null,
        price_after_review: card.querySelector(
          '[data-field="price_after_review"]'
        ).checked
      };
    });
  }

  previousButton.addEventListener('click', () => {
    if (currentStep > 1) {
      currentStep -= 1;
      renderStep();
      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
  });

  nextButton.addEventListener('click', () => {
    if (!validateCurrentStep()) return;

    if (currentStep < steps.length) {
      currentStep += 1;
      renderStep();
      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    clearStatus();

    if (!validateCurrentStep()) return;

    submitButton.disabled = true;
    submitButton.textContent = 'جاري إرسال الطلب...';

    try {
      const formData = new FormData(form);

      formData.set(
        'services',
        JSON.stringify(collectSelectedServices())
      );

      formData.set(
        'portfolio_titles',
        JSON.stringify([
          'نموذج العمل الأول',
          'نموذج العمل الثاني',
          'نموذج العمل الثالث',
          'نموذج العمل الرابع',
          'نموذج العمل الخامس'
        ])
      );

      formData.set(
        'portfolio_descriptions',
        JSON.stringify([
          'نموذج عمل مقدم لغرض تقييم الخبرة.',
          'نموذج عمل مقدم لغرض تقييم الخبرة.',
          'نموذج عمل مقدم لغرض تقييم الخبرة.',
          'نموذج عمل مقدم لغرض تقييم الخبرة.',
          'نموذج عمل مقدم لغرض تقييم الخبرة.'
        ])
      );

      formData.set(
        'portfolio_service_ids',
        JSON.stringify([
          null,
          null,
          null,
          null,
          null
        ])
      );

      const response = await fetch(
        '/api/research-experts/apply',
        {
          method: 'POST',
          credentials: 'include',
          body: formData
        }
      );

      const contentType = response.headers.get('content-type') || '';
      const result = contentType.includes('application/json')
        ? await response.json().catch(() => ({}))
        : {};

      if (response.status === 413) {
        throw new Error(
          'حجم الملفات المرفوعة كبير جدًا. يجب ألا يتجاوز حجم الملف الواحد 8MB.'
        );
      }

      if (response.status === 401) {
        window.location.href = '/login.html';
        return;
      }

      if (!response.ok) {
        throw new Error(
          result.message || 'تعذر إرسال الطلب.'
        );
      }

      showStatus(
        'تم إرسال طلبك بنجاح. سيقوم فريق Orbit بمراجعته، وعند الموافقة الأولية ستظهر لك تعليمات دفع رسم الاعتماد.',
        'success'
      );

      form.reset();
      window.scrollTo({
        top: document.body.scrollHeight,
        behavior: 'smooth'
      });
    } catch (error) {
      showStatus(
        error.message ||
          'حدث خطأ أثناء إرسال الطلب.'
      );
    } finally {
      submitButton.disabled = false;
      submitButton.textContent =
        'إرسال طلب الانضمام';
    }
  });

  loadServices();
  renderStep();
})();
