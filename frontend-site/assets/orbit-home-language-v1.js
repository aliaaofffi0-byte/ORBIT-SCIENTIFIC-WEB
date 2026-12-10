(function(){
  'use strict';

  const path = location.pathname || '/';
  if (path !== '/' && path !== '/index.html') return;

  if (window.__ORBIT_HOME_LANGUAGE_V1) return;
  window.__ORBIT_HOME_LANGUAGE_V1 = true;

  const translations = new Map([
    ['الرئيسية','Home'],
    ['الكورسات','Courses'],
    ['خدماتنا','Services'],
    ['الباقات','Plans'],
    ['المدربون','Instructors'],
    ['المجلة العلمية','Scientific Journal'],
    ['عن Orbit','About Orbit'],
    ['تسجيل الدخول','Login'],
    ['إنشاء حساب','Create Account'],
    ['إنشاء حساب مجاني','Create Free Account'],
    ['استعرض كورساتنا','Explore Courses'],
    ['الخدمات البحثية','Research Services'],
    ['ابدأ الآن','Get Started'],
    ['عرض الكورس','View Course'],
    ['الأسئلة الشائعة','FAQ'],
    ['تواصل معنا','Contact Us'],
    ['سياسة الاسترداد','Refund Policy'],
    ['الشروط والأحكام','Terms & Conditions'],
    ['سياسة الخصوصية','Privacy Policy'],
    ['التحقق من الشهادة','Verify Certificate'],
    ['لوحة الطالب','Student Dashboard'],
    ['لوحة الإدارة','Admin Dashboard']
  ]);

  const originals = new WeakMap();

  function currentLocale(){
    try {
      const v =
        localStorage.getItem('orbit_locale') ||
        document.documentElement.lang ||
        'ar';

      return String(v).toLowerCase().startsWith('en')
        ? 'en'
        : 'ar';
    } catch(_) {
      return 'ar';
    }
  }

  function translateNode(node, lang){
    if (!node || node.nodeType !== Node.TEXT_NODE) return;

    let source = originals.get(node);

    if (source === undefined) {
      source = node.nodeValue;
      originals.set(node, source);
    }

    if (lang === 'ar') {
      if (node.nodeValue !== source) {
        node.nodeValue = source;
      }
      return;
    }

    const trimmed = source.trim();
    if (!trimmed) return;

    const translated = translations.get(trimmed);
    if (!translated) return;

    const before = source.match(/^\s*/)?.[0] || '';
    const after = source.match(/\s*$/)?.[0] || '';

    node.nodeValue = before + translated + after;
  }

  function apply(){
    const lang = currentLocale();

    document.documentElement.lang = lang;
    document.documentElement.dir =
      lang === 'en' ? 'ltr' : 'rtl';

    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node){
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

    while (walker.nextNode()) {
      nodes.push(walker.currentNode);
    }

    nodes.forEach(function(node){
      translateNode(node, lang);
    });

    const btn =
      document.getElementById('orbit-language-toggle');

    if (btn) {
      btn.textContent = lang === 'ar' ? 'EN' : 'AR';

      btn.onclick = function(e){
        e.preventDefault();
        e.stopPropagation();

        const next =
          currentLocale() === 'ar'
            ? 'en'
            : 'ar';

        try {
          localStorage.setItem('orbit_locale', next);

          document.cookie =
            'orbit_locale=' +
            next +
            '; Path=/; Max-Age=31536000; SameSite=Lax';
        } catch(_) {}

        document.documentElement.lang = next;
        document.documentElement.dir =
          next === 'en' ? 'ltr' : 'rtl';

        apply();
      };
    }
  }

  window.OrbitHomeApplyLanguage = apply;

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      apply,
      {once:true}
    );
  } else {
    apply();
  }

  window.addEventListener(
    'orbit:languagechange',
    apply
  );

  window.addEventListener(
    'storage',
    function(e){
      if (e.key === 'orbit_locale') {
        apply();
      }
    }
  );

  console.log('[ORBIT HOME LANGUAGE V1] READY');
})();
