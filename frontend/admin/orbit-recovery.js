
'use strict';
(() => {
  const el = id => document.getElementById(id);
  const button = el('orbitGenerateRecovery');
  const output = el('orbitRecoveryOutput');
  const password = el('orbitRecoveryPassword');
  const totp = el('orbitRecoveryTotp');

  window.addEventListener('pagehide', () => {
    output.textContent = '';
    password.value = '';
    totp.value = '';
  });

  button.addEventListener('click', async () => {
    output.textContent = '';

    if (!password.value || !/^\d{6}$/.test(totp.value)) {
      output.textContent = 'أدخل كلمة المرور ورمز التحقق الصحيح';
      return;
    }

    if (!window.confirm('هل تريد إلغاء الرموز السابقة وتوليد رموز جديدة؟'))
      return;

    button.disabled = true;

    try {
      const response = await fetch('/api/auth/2fa/recovery-codes', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          currentPassword: password.value,
          code: totp.value,
          totpCode: totp.value
        })
      });

      const data = await response.json();

      if (!response.ok || !Array.isArray(data.recoveryCodes))
        throw new Error('recovery_failed');

      output.textContent =
        'احفظ الرموز في مكان آمن. كل رمز صالح لمرة واحدة.\n' +
        data.recoveryCodes.join('\n');

    } catch (_) {
      output.textContent = 'تعذر توليد الرموز. تحقق من بيانات المصادقة.';
    } finally {
      password.value = '';
      totp.value = '';
      button.disabled = false;
    }
  });
})();
