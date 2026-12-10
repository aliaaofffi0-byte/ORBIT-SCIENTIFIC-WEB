(function () {
  'use strict';

  const KEY = 'orbit_admin_lang';

  const AR_TO_EN = {
    'لوحة القيادة': 'Dashboard',
    'طلبات الكورسات': 'Course Requests',
    'طلبات العضويات': 'Membership Requests',
    'الاختبارات والشهادات': 'Exams & Certificates',
    'المسارات المهنية': 'Career Paths',
    'الوظائف': 'Jobs',
    'الشركاء': 'Partners',
    'السحوبات': 'Withdrawals',
    'المستخدمون': 'Users',
    'سجل الإدارة': 'Admin Log',
    'تسجيل الخروج': 'Logout',

    'الكورسات النشطة': 'Active Courses',
    'طلبات قيد المراجعة': 'Pending Requests',
    'مشتركون نشطون': 'Active Subscribers',

    'قيد المراجعة': 'Pending',
    'مفعّل': 'Active',
    'مرفوض': 'Rejected',
    'منتهي': 'Expired',

    'لا توجد طلبات قيد المراجعة': 'No pending requests',
    'لا توجد بيانات': 'No data',

    'إحصائيات': 'Statistics',
    'الاشتراكات': 'Subscriptions',
    'العضويات': 'Memberships',
    'الشهادات': 'Certificates',
    'الاختبارات': 'Exams',
    'الكورسات': 'Courses',

    'الاسم': 'Name',
    'البريد الإلكتروني': 'Email',
    'الحالة': 'Status',
    'الإجراء': 'Action',
    'التاريخ': 'Date',
    'المبلغ': 'Amount',
    'الكورس': 'Course',

    'قبول': 'Approve',
    'رفض': 'Reject',
    'حذف': 'Delete',
    'تعديل': 'Edit',
    'حفظ': 'Save',
    'إلغاء': 'Cancel',
    'إضافة': 'Add',
    'نشر': 'Publish',
    'إخفاء': 'Hide'
  };

  const originalText = new WeakMap();
  const originalPlaceholder = new WeakMap();
  const originalTitle = new WeakMap();

  function currentLang() {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'ar';
  }

  function remember(root) {
    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT
    );

    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;

      if (!parent) continue;
      if (/^(SCRIPT|STYLE|NOSCRIPT)$/i.test(parent.tagName)) continue;

      if (!originalText.has(node)) {
        originalText.set(node, node.nodeValue);
      }
    }

    root.querySelectorAll('[placeholder]').forEach(el => {
      if (!originalPlaceholder.has(el)) {
        originalPlaceholder.set(el, el.getAttribute('placeholder'));
      }
    });

    root.querySelectorAll('[title]').forEach(el => {
      if (!originalTitle.has(el)) {
        originalTitle.set(el, el.getAttribute('title'));
      }
    });
  }

  function translateString(value, lang) {
    if (!value) return value;

    if (lang === 'ar') return value;

    const trimmed = value.trim();
    const translated = AR_TO_EN[trimmed];

    if (!translated) return value;

    const start = value.indexOf(trimmed);

    return (
      value.slice(0, start) +
      translated +
      value.slice(start + trimmed.length)
    );
  }

  function apply() {
    if (!document.body) return;

    remember(document.body);

    const lang = currentLang();

    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';

    originalText.forEach?.(() => {});

    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT
    );

    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;

      if (!parent) continue;
      if (/^(SCRIPT|STYLE|NOSCRIPT)$/i.test(parent.tagName)) continue;

      const original = originalText.get(node);

      if (original !== undefined) {
        node.nodeValue =
          lang === 'en'
            ? translateString(original, 'en')
            : original;
      }
    }

    document.querySelectorAll('[placeholder]').forEach(el => {
      const original = originalPlaceholder.get(el);
      if (original == null) return;

      el.setAttribute(
        'placeholder',
        lang === 'en'
          ? translateString(original, 'en')
          : original
      );
    });

    document.querySelectorAll('[title]').forEach(el => {
      const original = originalTitle.get(el);
      if (original == null) return;

      el.setAttribute(
        'title',
        lang === 'en'
          ? translateString(original, 'en')
          : original
      );
    });

    const button = document.getElementById('orbit-admin-language');

    if (button) {
      button.textContent = lang === 'ar' ? 'EN' : 'عربي';
    }
  }

  function mountButton() {
    if (document.getElementById('orbit-admin-language')) return;

    const button = document.createElement('button');

    button.id = 'orbit-admin-language';
    button.type = 'button';

    button.style.cssText =
      'position:fixed;' +
      'top:14px;' +
      'left:14px;' +
      'z-index:2147483000;' +
      'border:1px solid rgba(77,124,255,.35);' +
      'background:#fff;' +
      'color:#10233f;' +
      'padding:8px 14px;' +
      'border-radius:999px;' +
      'font:700 14px Arial,sans-serif;' +
      'box-shadow:0 5px 18px rgba(0,0,0,.12);' +
      'cursor:pointer;';

    button.onclick = function () {
      localStorage.setItem(
        KEY,
        currentLang() === 'ar' ? 'en' : 'ar'
      );

      apply();
    };

    document.body.appendChild(button);
  }

  document.addEventListener('DOMContentLoaded', function () {
    remember(document.body);
    mountButton();
    apply();

    /*
      IMPORTANT:
      No translation API.
      No MutationObserver.
      No automatic page reload.
    */
  });

  window.OrbitAdminI18n = {
    apply: apply,
    getLocale: currentLang
  };
})();
