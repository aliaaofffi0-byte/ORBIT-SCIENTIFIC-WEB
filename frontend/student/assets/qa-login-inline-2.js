
/* ORBIT_VERIFY_BUTTON_UX_V1 */

(function () {
  function installVerifyFeedback() {
    const form = document.getElementById('verifyForm');
    const btn = document.getElementById('verifySubmitBtn');

    if (!form || !btn) return;

    if (btn.dataset.orbitVerifyUx === '1') return;
    btn.dataset.orbitVerifyUx = '1';

    const originalText =
      btn.textContent.trim() || 'تأكيد الحساب';

    form.addEventListener('submit', function () {
      /*
       * Run before the existing async verification handler.
       * This is UI feedback only and does not alter the request.
       */
      requestAnimationFrame(function () {
        btn.disabled = true;
        btn.classList.add('orbit-verifying');
        btn.textContent = 'جاري تأكيد الحساب...';
        btn.setAttribute('aria-busy', 'true');

        /*
         * Safety fallback:
         * Existing login logic can re-enable the button normally.
         * If an unexpected frontend error occurs, never leave it
         * permanently disabled.
         */
        setTimeout(function () {
          if (!btn.classList.contains('orbit-verifying')) return;

          btn.disabled = false;
          btn.classList.remove('orbit-verifying');
          btn.removeAttribute('aria-busy');
          btn.textContent = originalText;
        }, 20000);
      });
    }, true);

    /*
     * Observe the existing handler.
     * When it re-enables the button after an error,
     * restore the normal visual state automatically.
     */
    const observer = new MutationObserver(function () {
      if (!btn.disabled && btn.classList.contains('orbit-verifying')) {
        btn.classList.remove('orbit-verifying');
        btn.removeAttribute('aria-busy');
        btn.textContent = originalText;
      }
    });

    observer.observe(btn, {
      attributes:true,
      attributeFilter:['disabled']
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installVerifyFeedback);
  } else {
    installVerifyFeedback();
  }
})();
