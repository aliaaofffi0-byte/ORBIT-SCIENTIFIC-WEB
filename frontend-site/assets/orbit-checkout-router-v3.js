(() => {
  'use strict';

  const CHECKOUT =
    '/checkout-v3.html';


  function go(url) {
    window.location.href = url;
  }


  function currentCourseSlug() {

    try {

      if (
        window.currentCourse &&
        window.currentCourse.course &&
        window.currentCourse.course.slug
      ) {
        return String(
          window.currentCourse.course.slug
        );
      }

    } catch (_) {}

    const q =
      new URLSearchParams(
        location.search
      );

    return (
      q.get('slug') ||
      ''
    );
  }


  function courseCheckout() {

    const slug =
      currentCourseSlug();

    if (!slug) {
      console.warn(
        '[Orbit Checkout V3] Course slug missing'
      );

      return;
    }

    go(
      CHECKOUT +
      '?purpose=course&slug=' +
      encodeURIComponent(slug)
    );
  }


  function membershipCheckout(
    tier,
    cycle
  ) {

    if (!tier) {
      console.warn(
        '[Orbit Checkout V3] Membership tier missing'
      );

      return;
    }

    go(
      CHECKOUT +
      '?purpose=membership&tier=' +
      encodeURIComponent(tier) +
      '&cycle=' +
      encodeURIComponent(
        cycle || 'monthly'
      )
    );
  }


  /*
   * --------------------------------------------------
   * COURSE
   * --------------------------------------------------
   *
   * Override checkout OPEN action only.
   *
   * Video player, selectLecture, Bunny,
   * exams, lectures and API loading are untouched.
   */

  if (
    location.pathname.endsWith(
      '/course.html'
    )
  ) {

    const installCourseCheckout =
      () => {

        window.openCheckout =
          courseCheckout;
      };

    installCourseCheckout();

    setTimeout(
      installCourseCheckout,
      0
    );

    setTimeout(
      installCourseCheckout,
      300
    );

    setTimeout(
      installCourseCheckout,
      1200
    );
  }


  /*
   * --------------------------------------------------
   * MEMBERSHIP
   * --------------------------------------------------
   */

  if (
    location.pathname.endsWith(
      '/membership.html'
    )
  ) {

    document.addEventListener(
      'click',
      event => {

        const button =
          event.target.closest(
            [
              '[data-tier]',
              '[data-tier-code]',
              '[data-plan]',
              '[data-membership-tier]',
              '[data-subscribe-tier]',
              '.membership-subscribe',
              '.subscribe-btn',
              '.plan-subscribe'
            ].join(',')
          );

        if (!button) return;

        const tier =
          button.dataset.tier ||
          button.dataset.tierCode ||
          button.dataset.plan ||
          button.dataset.membershipTier ||
          button.dataset.subscribeTier ||
          '';

        if (!tier) {
          return;
        }

        const cycle =
          (document.querySelector('#annualBtn.active') ? 'annual' : '') ||
          button.dataset.cycle ||
          button.dataset.billingCycle ||
          document.querySelector(
            '[name="billingCycle"]:checked'
          )?.value ||
          document.querySelector(
            '#billingCycle'
          )?.value ||
          'monthly';

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();

        membershipCheckout(
          tier,
          cycle
        );

      },
      true
    );
  }


  /*
   * Public API for future payment buttons.
   */

  window.OrbitCheckoutV3 = {

    course:
      courseCheckout,

    membership:
      membershipCheckout,

    open({
      purpose,
      slug,
      tier,
      cycle
    } = {}) {

      if (purpose === 'course') {

        go(
          CHECKOUT +
          '?purpose=course&slug=' +
          encodeURIComponent(
            slug || currentCourseSlug()
          )
        );

        return;
      }

      if (
        purpose ===
        'membership'
      ) {

        membershipCheckout(
          tier,
          cycle
        );
      }
    }
  };

})();
