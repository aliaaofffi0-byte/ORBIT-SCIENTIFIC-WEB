(function(){
  'use strict';

  const path = location.pathname || '/';
  if (path !== '/' && path !== '/index.html') return;

  if (window.__ORBIT_HOME_SAFE_CONTROLS_V1) return;
  window.__ORBIT_HOME_SAFE_CONTROLS_V1 = true;

  function qs(s){ return document.querySelector(s); }
  function qsa(s){ return Array.from(document.querySelectorAll(s)); }

  /* Remove anything that may be blocking clicks */
  document.documentElement.style.pointerEvents = 'auto';
  document.body.style.pointerEvents = 'auto';

  qsa(
    '.loading,.loader,.loading-overlay,.page-loader,' +
    '#loading,#loader,#loadingOverlay,' +
    '[data-loading-overlay]'
  ).forEach(function(el){
    try { el.remove(); } catch(_) {}
  });

  /* Normal anchor navigation */
  qsa('a[href]').forEach(function(a){
    if (a.dataset.orbitSafeBound === '1') return;
    a.dataset.orbitSafeBound = '1';

    const href = a.getAttribute('href');
    if (!href || href === '#') return;

    if (href.startsWith('#')) {
      a.addEventListener('click', function(e){
        const target = document.querySelector(href);
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({
          behavior:'smooth',
          block:'start'
        });
      });
    }
  });

  /* Course buttons/cards */
  qsa('[data-course-slug],[data-orbit-course]').forEach(function(el){
    if (el.dataset.orbitSafeCourse === '1') return;
    el.dataset.orbitSafeCourse = '1';

    el.addEventListener('click', function(){
      const slug =
        el.getAttribute('data-course-slug') ||
        el.getAttribute('data-orbit-course');

      if (slug) {
        location.href =
          '/course.html?slug=' +
          encodeURIComponent(slug);
      }
    });
  });

  /* Membership buttons */
  qsa('.plan-action').forEach(function(btn){
    if (btn.dataset.orbitSafePlan === '1') return;
    btn.dataset.orbitSafePlan = '1';

    const text = (btn.textContent || '').trim();

    btn.addEventListener('click', function(){
      if (/برونز|bronze/i.test(text)) {
        location.href='/membership.html?tier=bronze';
      } else if (/ذهب|gold/i.test(text)) {
        location.href='/membership.html?tier=gold';
      } else if (/ماس|diamond/i.test(text)) {
        location.href='/membership.html?tier=diamond';
      }
    });
  });

  /* Mobile menu */
  qsa('.menu-btn').forEach(function(btn){
    if (btn.dataset.orbitSafeMenu === '1') return;
    btn.dataset.orbitSafeMenu = '1';

    btn.addEventListener('click', function(e){
      e.preventDefault();

      const nav =
        qs('.nav-links') ||
        qs('.mobile-nav');

      if (!nav) return;

      const open =
        nav.classList.toggle('open');

      btn.setAttribute(
        'aria-expanded',
        open ? 'true' : 'false'
      );
    });
  });

  /* Theme toggle */
  qsa('.theme-toggle').forEach(function(btn){
    if (btn.dataset.orbitSafeTheme === '1') return;
    btn.dataset.orbitSafeTheme = '1';

    btn.addEventListener('click', function(){
      const dark =
        document.documentElement.classList.toggle(
          'dark'
        );

      document.body.classList.toggle(
        'dark',
        dark
      );

      try {
        localStorage.setItem(
          'orbit_theme',
          dark ? 'dark' : 'light'
        );
      } catch(_) {}
    });
  });

  /* Restore saved theme */
  try {
    if (localStorage.getItem('orbit_theme') === 'dark') {
      document.documentElement.classList.add('dark');
      document.body.classList.add('dark');
    }
  } catch(_) {}

  /* Auth-aware student/admin button — ONE request only */
  fetch('/api/auth/me',{
    credentials:'include',
    cache:'no-store'
  })
  .then(function(r){
    return r.ok ? r.json() : null;
  })
  .then(function(data){
    if (!data || !data.user) return;

    const user = data.user;
    const dashboard =
      user.role === 'admin'
        ? '/admin.html'
        : '/student.html';

    const actions = qs('#authNavActions');

    if (actions) {
      const login =
        actions.querySelector(
          'a[href*="login.html"]'
        );

      if (login) {
        login.className = 'btn btn-primary'; // fix89: the dashboard button stays visible on phones
        login.href = dashboard;
        login.textContent =
          user.role === 'admin'
            ? 'لوحة الإدارة'
            : 'لوحة الطالب';
      }
    }

      const floating =
        qs('#floatingLoginBtn');

      if (floating) {
        floating.href = '#';
        floating.title = 'تسجيل الخروج';
        floating.setAttribute(
          'aria-label',
          'تسجيل الخروج'
        );

        floating.onclick = async function(e) {
          e.preventDefault();

          try {
            const r = await fetch('/api/auth/logout', {
              method: 'POST',
              credentials: 'include',
              cache: 'no-store',
              headers: {
                'Accept': 'application/json'
              }
            });

            if (!r.ok && r.status !== 401) {
              throw new Error('logout_failed');
            }

            window.location.replace('/login.html');
          } catch (err) {
            console.error(
              '[ORBIT FLOATING LOGOUT]',
              err
            );
          }
        };
      }
    })
    .catch(function(){});

  console.log('[ORBIT HOME SAFE CONTROLS] READY');
})();

/* =========================================================
   ORBIT HOME SAFE THEME + LANGUAGE V2
   NO OBSERVER / NO INTERVAL / NO POLLING
   ========================================================= */
(function(){
  'use strict';

  if (window.__ORBIT_HOME_SAFE_THEME_LANG_V2) return;
  window.__ORBIT_HOME_SAFE_THEME_LANG_V2 = true;

  const root = document.documentElement;
  const body = document.body;

  /* =========================
     THEME
     ========================= */

  let theme = 'light';

  try {
    theme =
      localStorage.getItem('orbit_theme') ||
      localStorage.getItem('theme') ||
      'light';
  } catch (_) {}

  function applyTheme(value) {
    const dark = value === 'dark';

    root.classList.toggle('dark', dark);
    root.classList.toggle('dark-mode', dark);

    if (body) {
      body.classList.toggle('dark', dark);
      body.classList.toggle('dark-mode', dark);
    }

    root.setAttribute(
      'data-theme',
      dark ? 'dark' : 'light'
    );

    if (body) {
      body.setAttribute(
        'data-theme',
        dark ? 'dark' : 'light'
      );
    }

    try {
      localStorage.setItem(
        'orbit_theme',
        dark ? 'dark' : 'light'
      );

      localStorage.setItem(
        'theme',
        dark ? 'dark' : 'light'
      );
    } catch (_) {}
  }

  applyTheme(theme);

  const themeSelectors = [
    '#themeToggle',
    '#theme-toggle',
    '#darkModeToggle',
    '#dark-mode-toggle',
    '.theme-toggle',
    '.dark-mode-toggle',
    '[data-theme-toggle]',
    '[aria-label*="theme" i]',
    '[aria-label*="dark" i]',
    '[title*="dark" i]',
    '[title*="الوضع" i]'
  ].join(',');

  document
    .querySelectorAll(themeSelectors)
    .forEach(function(btn){

      if (
        btn.dataset.orbitSafeThemeV2 === '1'
      ) return;

      btn.dataset.orbitSafeThemeV2 = '1';

      btn.addEventListener(
        'click',
        function(e){

          e.preventDefault();
          e.stopPropagation();

          const current =
            root.getAttribute('data-theme') === 'dark' ||
            root.classList.contains('dark') ||
            root.classList.contains('dark-mode');

          applyTheme(
            current ? 'light' : 'dark'
          );
        },
        true
      );
    });


  /* =========================
     LANGUAGE
     ========================= */

  let lang = 'ar';

  try {
    lang =
      localStorage.getItem('orbit_locale') ||
      'ar';
  } catch (_) {}

  if (lang !== 'ar' && lang !== 'en') {
    lang = 'ar';
  }

  function applyDirection(value) {
    root.lang = value;
    root.dir =
      value === 'ar'
        ? 'rtl'
        : 'ltr';

    if (body) {
      body.dir =
        value === 'ar'
          ? 'rtl'
          : 'ltr';
    }
  }

  applyDirection(lang);

  let languageButton =
    document.getElementById(
      'orbit-language-toggle'
    );

  if (!languageButton) {

    languageButton =
      document.createElement('button');

    languageButton.id =
      'orbit-language-toggle';

    languageButton.type =
      'button';

    languageButton.className =
      'btn btn-outline orbit-safe-language-toggle';

    languageButton.setAttribute(
      'aria-label',
      'Change language'
    );

    const navActions =
      document.querySelector(
        '.nav-actions'
      ) ||
      document.querySelector(
        '#authNavActions'
      ) ||
      document.querySelector(
        'header .container'
      ) ||
      document.querySelector(
        'header'
      );

    if (navActions) {
      navActions.appendChild(
        languageButton
      );
    }
  }

  if (languageButton) {

    languageButton.style.display =
      'inline-flex';

    languageButton.style.visibility =
      'visible';

    languageButton.style.opacity =
      '1';

    languageButton.style.pointerEvents =
      'auto';

    languageButton.textContent =
      lang === 'ar'
        ? 'EN'
        : 'AR';

    languageButton.onclick =
      function(e){

        e.preventDefault();
        e.stopPropagation();

        const next =
          root.lang === 'ar'
            ? 'en'
            : 'ar';

        try {
          localStorage.setItem(
            'orbit_locale',
            next
          );

          document.cookie =
            'orbit_locale=' +
            next +
            '; Path=/; Max-Age=31536000; SameSite=Lax';

        } catch (_) {}

        /*
          We intentionally do NOT restore the old
          translation engine here because it caused
          HOME instability.

          This safe button changes the stored locale
          and direction without observers/loops.
        */

        applyDirection(next);

        languageButton.textContent =
          next === 'ar'
            ? 'EN'
            : 'AR';
      };
  }

  console.log(
    '[ORBIT HOME] SAFE THEME/LANGUAGE V2 READY'
  );

})();

/* =========================================================
   ORBIT HOME SAFE DASHBOARD LINK V1
   ========================================================= */
(function(){
  'use strict';

  if (window.__ORBIT_HOME_SAFE_DASHBOARD_LINK_V1) return;
  window.__ORBIT_HOME_SAFE_DASHBOARD_LINK_V1 = true;

  fetch('/api/auth/me', {
    credentials: 'include',
    cache: 'no-store'
  })
  .then(function(r){
    return r.ok ? r.json() : null;
  })
  .then(function(data){
    if (!data || !data.user) return;

    const user = data.user;

    const dashboardUrl =
      user.role === 'admin'
        ? '/admin.html'
        : '/student.html';

    const dashboardText =
      user.role === 'admin'
        ? 'لوحة الإدارة'
        : 'لوحة الطالب';

    /* ORBIT_DUPLICATE_DASHBOARD_HEADER_REMOVED_V2
   Duplicate header dashboard conversion disabled.
   Primary auth-aware dashboard button remains active.
*/

      /* Floating login/logout button */
      const floating =
        document.getElementById('floatingLoginBtn');

      if (floating) {
        floating.href = '#';
        floating.title = 'تسجيل الخروج';
        floating.setAttribute(
          'aria-label',
          'تسجيل الخروج'
        );

        floating.onclick = async function(e) {
          e.preventDefault();

          try {
            const r = await fetch('/api/auth/logout', {
              method: 'POST',
              credentials: 'include',
              cache: 'no-store',
              headers: {
                'Accept': 'application/json'
              }
            });

            if (!r.ok && r.status !== 401) {
              throw new Error('logout_failed');
            }

            window.location.replace('/login.html');
          } catch (err) {
            console.error(
              '[ORBIT FLOATING LOGOUT]',
              err
            );
          }
        };
      }
    /* Any remaining direct login button in header only */
    document
      .querySelectorAll(
        'header a[href="login.html"],header a[href="/login.html"]'
      )
      .forEach(function(a){
        a.href = dashboardUrl;
        a.textContent = dashboardText;
      });

    console.log(
      '[ORBIT HOME] SAFE DASHBOARD LINK READY:',
      dashboardUrl
    );
  })
  .catch(function(err){
    console.warn(
      '[ORBIT HOME] dashboard link auth check failed',
      err
    );
  });

})();


/* =========================================================
   ORBIT_FINAL_SINGLE_STUDENT_BUTTON_V3
   Keep only one Student Dashboard button in home header.
   Prefer primary / blue / gradient button.
   ========================================================= */

(function(){
  'use strict';

  if (window.__ORBIT_FINAL_SINGLE_STUDENT_BUTTON_V3) {
    return;
  }

  window.__ORBIT_FINAL_SINGLE_STUDENT_BUTTON_V3 = true;


  function isStudentDashboardLink(el){

    if (!el || el.tagName !== 'A') {
      return false;
    }

    const raw =
      (el.getAttribute('href') || '').trim();

    if (!raw) {
      return false;
    }

    try {
      const url =
        new URL(raw, window.location.origin);

      return (
        url.pathname === '/student.html' ||
        url.pathname.endsWith('/student.html')
      );

    } catch (_) {

      return (
        raw === 'student.html' ||
        raw === '/student.html' ||
        raw.endsWith('/student.html')
      );
    }
  }


  function visualScore(el){

    let score = 0;

    const cls =
      String(el.className || '')
        .toLowerCase();

    if (
      /primary|gradient|cta|filled|solid|main|active/
        .test(cls)
    ) {
      score += 500;
    }

    try {

      const cs =
        window.getComputedStyle(el);

      if (
        cs.backgroundImage &&
        cs.backgroundImage !== 'none'
      ) {
        score += 400;
      }

      const bg =
        cs.backgroundColor.match(
          /rgba?\((\d+),\s*(\d+),\s*(\d+)/
        );

      if (bg) {

        const r = Number(bg[1]);
        const g = Number(bg[2]);
        const b = Number(bg[3]);

        const max =
          Math.max(r, g, b);

        const min =
          Math.min(r, g, b);

        /* Saturated blue wins over dark/navy outline */
        score += (max - min) * 2;

        if (
          b > r &&
          b >= g
        ) {
          score += 150;
        }

        if (
          g > r &&
          b > r
        ) {
          score += 80;
        }
      }

    } catch (_) {}

    return score;
  }


  function removeDuplicateStudentButtons(){

    const containers =
      Array.from(
        document.querySelectorAll(
          '#authNavActions, .nav-actions'
        )
      );

    containers.forEach(function(container){

      const links =
        Array.from(
          container.querySelectorAll('a')
        ).filter(
          isStudentDashboardLink
        );

      if (links.length <= 1) {
        return;
      }

      const ranked =
        links
          .map(function(el, index){
            return {
              el,
              index,
              score: visualScore(el)
            };
          })
          .sort(function(a, b){

            if (b.score !== a.score) {
              return b.score - a.score;
            }

            return a.index - b.index;
          });

      const keep =
        ranked[0].el;

      links.forEach(function(el){

        if (el !== keep) {
          el.remove();
        }
      });

      console.log(
        '[ORBIT] Duplicate Student Dashboard button removed'
      );
    });
  }


  /* Run immediately */
  removeDuplicateStudentButtons();


  /* Run after authentication scripts finish */
  [0, 100, 300, 700, 1200, 2200].forEach(
    function(delay){

      setTimeout(
        removeDuplicateStudentButtons,
        delay
      );
    }
  );


  /* Catch any script that recreates the duplicate */
  window.addEventListener(
    'load',
    removeDuplicateStudentButtons
  );


  const observer =
    new MutationObserver(function(){

      removeDuplicateStudentButtons();
    });


  function startObserver(){

    const target =
      document.querySelector(
        '#authNavActions, .nav-actions'
      );

    if (!target) {
      return;
    }

    observer.observe(
      target,
      {
        childList: true,
        subtree: true
      }
    );
  }


  if (
    document.readyState === 'loading'
  ) {

    document.addEventListener(
      'DOMContentLoaded',
      function(){

        removeDuplicateStudentButtons();
        startObserver();
      }
    );

  } else {

    startObserver();
  }

})();



/* ORBIT_SINGLE_NATIVE_LOGOUT_V1 */
(() => {
  'use strict';

  const isNative = (() => {
    try {
      if (!window.Capacitor) return false;

      if (typeof window.Capacitor.isNativePlatform === 'function') {
        return window.Capacitor.isNativePlatform();
      }

      if (typeof window.Capacitor.getPlatform === 'function') {
        return window.Capacitor.getPlatform() !== 'web';
      }

      return true;
    } catch (_) {
      return false;
    }
  })();

  if (!isNative) return;

  const normalizeLogoutUi = () => {

    /*
      Keep only one floatingLoginBtn if duplicate DOM nodes
      somehow exist.
    */
    const floatingButtons =
      [...document.querySelectorAll('[id="floatingLoginBtn"]')];

    const primaryFloating =
      floatingButtons.length ? floatingButtons[0] : null;

    floatingButtons.slice(1).forEach((el) => {
      try { el.remove(); } catch (_) {}
    });

    if (!primaryFloating) return;

    const identity = [
      primaryFloating.title || '',
      primaryFloating.getAttribute('aria-label') || '',
      primaryFloating.textContent || ''
    ].join(' ');

    const isLogoutButton =
      /تسجيل\s*الخروج|logout|log\s*out/i.test(identity) ||
      primaryFloating.getAttribute('href') === '#';

    if (!isLogoutButton) return;

    /*
      The fixed floating logout is the only logout control
      we want visible on the native home screen.
    */
    const headerLogout =
      document.getElementById('navLogoutBtn');

    if (headerLogout && headerLogout !== primaryFloating) {
      headerLogout.style.setProperty(
        'display',
        'none',
        'important'
      );
      headerLogout.setAttribute('aria-hidden', 'true');
    }

    /*
      Remove another floating-login clone, while preserving
      the primary floatingLoginBtn.
    */
    document
      .querySelectorAll('.floating-login')
      .forEach((el) => {
        if (el !== primaryFloating) {
          try { el.remove(); } catch (_) {}
        }
      });
  };

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      normalizeLogoutUi,
      { once: true }
    );
  } else {
    normalizeLogoutUi();
  }

  /*
    One-shot follow-ups for elements rendered just after auth.
    No interval / no permanent polling.
  */
  setTimeout(normalizeLogoutUi, 400);
  setTimeout(normalizeLogoutUi, 1200);
})();
