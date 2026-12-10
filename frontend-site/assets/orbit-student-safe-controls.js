(function(){
  'use strict';

  if (window.__ORBIT_STUDENT_SAFE_CONTROLS_V1) return;
  window.__ORBIT_STUDENT_SAFE_CONTROLS_V1 = true;

  const qs = s => document.querySelector(s);
  const qsa = s => Array.from(document.querySelectorAll(s));

  /* Mobile menu */
    const sidebar = qs('#sidebar');
    const overlay = qs('#overlay');
    const menu = qs('#menu');

    // ORBIT_STUDENT_MOBILE_SIDEBAR_RESET_V3
    function closeMobileMenu(){
      if (sidebar) {
        sidebar.classList.remove('open');
      }

      if (overlay) {
        overlay.classList.remove('show');
      }

      if (menu) {
        menu.setAttribute('aria-expanded','false');
      }
    }

    function openMobileMenu(){
      if (!sidebar || !overlay) return;

      sidebar.classList.add('open');
      overlay.classList.add('show');

      if (menu) {
        menu.setAttribute('aria-expanded','true');
      }
    }

    // Always start closed on mobile/iPhone.
    closeMobileMenu();

    window.addEventListener('pageshow', function(){
      closeMobileMenu();
    });

    window.addEventListener('pagehide', function(){
      closeMobileMenu();
    });

    window.addEventListener('resize', function(){
      if (window.innerWidth > 820) {
        closeMobileMenu();
      }
    });

    document.addEventListener('keydown', function(e){
      if (e.key === 'Escape') {
        closeMobileMenu();
      }
    });

    if (menu && sidebar && overlay) {
      menu.onclick = function(){
        if (sidebar.classList.contains('open')) {
          closeMobileMenu();
        } else {
          openMobileMenu();
        }
      };

      overlay.onclick = function(){
        closeMobileMenu();
      };
    }

    /* Student navigation */
  qsa('#studentNav a[data-target]').forEach(function(a){
    a.onclick = function(e){
      e.preventDefault();

      const id = a.dataset.target;
      const el = document.getElementById(id);

      if (!el) return;

      qsa('#studentNav a[data-target]')
        .forEach(x => x.classList.remove('active'));

      a.classList.add('active');

      el.scrollIntoView({
        behavior:'auto',
        block:'start'
      });

      closeMobileMenu();
    };
  });

  /* Logout */
  const logout = qs('#logoutBtn');

  if (logout) {
    logout.onclick = async function(){
      try {
        await fetch('/api/auth/logout',{
          method:'POST',
          credentials:'include',
          headers:{'Accept':'application/json'}
        });
      } catch(_) {}

      location.href='/login.html';
    };
  }

  /* ORBIT_DELETE_ACCOUNT_HANDLER_RETIRED_V1 */

  /* One auth request only */
  fetch('/api/auth/me',{
    credentials:'include',
    cache:'no-store'
  })
  .then(r => r.ok ? r.json() : null)
  .then(function(data){
    if (!data || !data.user) {
      location.href='/login.html';
      return;
    }

    const me = data.user;

    if (me.role === 'admin') {
      location.href='/admin.html';
      return;
    }

    const userName = qs('#userName');
    const userEmail = qs('#userEmail');
    const avatarInitial = qs('#avatarInitial');
    const topGreeting = qs('#topGreeting');

    if (userName) {
      userName.textContent =
        (me.firstName || '') + ' ' + (me.lastName || '');
    }

    if (userEmail) {
      userEmail.textContent = me.email || '';
    }

    if (avatarInitial) {
      avatarInitial.textContent =
        me.firstName ? me.firstName[0] : '؟';
    }

    if (topGreeting) {
      topGreeting.textContent =
        'مرحبًا، ' + (me.firstName || '');
    }

    document.documentElement.classList.add(
      'orbit-student-ready'
    );

    console.log('[ORBIT STUDENT SAFE CONTROLS] READY');
  })
  .catch(function(){
    location.href='/login.html';
  });

})();
