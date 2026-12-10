(function () {
  'use strict';

  if (location.pathname !== '/student.html') return;
  if (window.__ORBIT_STUDENT_LANGUAGE_V1) return;
  window.__ORBIT_STUDENT_LANGUAGE_V1 = true;

  const translations = new Map([
    ['الرئيسية','Home'],
    ['كورساتي','My Courses'],
    ['طلباتي والمدفوعات','Requests & Payments'],
    ['المحفظة والإحالة','Wallet & Referrals'],
    ['المسابقات','Competitions'],
    ['شهاداتي','My Certificates'],
    ['الفرص الوظيفية','Career Opportunities'],
    ['باقات العضوية','Membership Plans'],
    ['إعدادات الحساب','Account Settings'],
    ['تسجيل الخروج','Log Out'],
    ['أكمل رحلتك في مدار المعرفة','Continue Your Learning Journey'],
    ['الكورسات النشطة','Active Courses'],
    ['الباقة الحالية','Current Plan'],
    ['رصيد المحفظة','Wallet Balance'],
    ['طلبات قيد المراجعة','Pending Requests'],
    ['تصفّح كل الكورسات','Browse All Courses'],
    ['طلباتي الأخيرة','Recent Requests'],
    ['كود الإحالة:','Referral Code:'],
    ['نسخ الرابط','Copy Link'],
    ['برنامج الإحالة الماسي ← عرض البرنامج','Diamond Referral Program ← View Program'],
    ['لا توجد طلبات بعد.','No requests yet.'],
    ['لا توجد حركات بعد.','No transactions yet.'],
    ['إعدادات الأمان','Security Settings'],
    ['تغيير كلمة المرور','Change Password'],
    ['تسجيل خروج الكل','Log Out All Devices'],
    ['عرض الشهادة','View Certificate'],
    ['متابعة المشاهدة','Continue Watching'],
    ['عرض الكورس','View Course']
  ]);

  const original = new WeakMap();

  function locale() {
    const v =
      localStorage.getItem('orbit_locale') ||
      document.documentElement.lang ||
      'ar';

    return String(v).toLowerCase().startsWith('en') ? 'en' : 'ar';
  }

  function translateTextNode(node, lang) {
    if (!node || node.nodeType !== Node.TEXT_NODE) return;

    let source = original.get(node);

    if (source === undefined) {
      source = node.nodeValue;
      original.set(node, source);
    }

    if (lang === 'ar') {
      if (node.nodeValue !== source) node.nodeValue = source;
      return;
    }

    const trimmed = source.trim();
    if (!trimmed) return;

    const translated = translations.get(trimmed);
    if (!translated) return;

    const leading = source.match(/^\s*/)?.[0] || '';
    const trailing = source.match(/\s*$/)?.[0] || '';

    node.nodeValue = leading + translated + trailing;
  }

  function apply() {
    const lang = locale();

    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';

    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;

          if (
            parent.closest(
              'script,style,noscript,textarea,input,select,option,[data-no-translate]'
            )
          ) {
            return NodeFilter.FILTER_REJECT;
          }

          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);

    nodes.forEach(node => translateTextNode(node, lang));
  }

  window.OrbitStudentApplyLanguage = apply;

  document.addEventListener('DOMContentLoaded', apply, { once: true });

  window.addEventListener('orbit:languagechange', function () {
    requestAnimationFrame(apply);
  });

  window.addEventListener('storage', function (e) {
    if (e.key === 'orbit_locale') apply();
  });

  setTimeout(apply, 500);
  setTimeout(apply, 1500);

})();
