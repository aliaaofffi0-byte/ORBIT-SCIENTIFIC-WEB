/* fix86: sign-up and login forms — the same rules as the server (backend/src/utils/signupRules.js),
 * shown while typing, a message under the field that is wrong, the picture code (CAPTCHA), and a
 * calmer verification step (only the code box). External file: no new inline script. */
(function (global) {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };

  var R = {
    email: function (v) {
      v = String(v || '').trim().toLowerCase();
      if (!v) return 'اكتب بريدك الإلكتروني';
      if (v.length > 254) return 'البريد الإلكتروني طويل جدًا';
      if (!/^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9_+-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(v) || v.indexOf('..') >= 0) return 'البريد الإلكتروني غير صحيح. اكتبه بالأحرف الإنجليزية مثل name@gmail.com';
      return null;
    },
    pwChecks: function (pw) {
      return { len: pw.length >= 8 && pw.length <= 64, letter: /[A-Za-z]/.test(pw), digit: /[0-9]/.test(pw), plain: !!pw && /^[\x21-\x7E]+$/.test(pw) };
    },
    password: function (pw) {
      pw = String(pw || '');
      if (!pw) return 'اكتب كلمة المرور';
      if (pw.length < 8) return 'كلمة المرور لازم تكون 8 أحرف على الأقل';
      if (pw.length > 64) return 'كلمة المرور لازم ما تتجاوز 64 حرفًا';
      if (/\s/.test(pw)) return 'كلمة المرور لا يجوز أن تحتوي على مسافات';
      if (!/^[\x21-\x7E]+$/.test(pw)) return 'كلمة المرور بالأحرف الإنجليزية والأرقام والرموز فقط (بدون أحرف عربية)';
      if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'كلمة المرور لازم تحتوي على حرف إنجليزي ورقم على الأقل';
      return null;
    },
    name: function (v, label) {
      v = String(v || '').trim().replace(/\s+/g, ' ');
      if (!v) return 'اكتب ' + label;
      if (v.length < 2) return label + ' قصير جدًا';
      if (v.length > 40) return label + ' لازم ما يتجاوز 40 حرفًا';
      try { if (!new RegExp("^[\\p{L}\\p{M}]+(?:[ '\\-ـ][\\p{L}\\p{M}]+)*$", 'u').test(v)) return label + ' بالأحرف فقط (بدون أرقام أو رموز)'; } catch (e) {}
      return null;
    },
    phone: function (v) {
      v = String(v || '').trim(); if (!v) return null;
      var bad = 'رقم الواتساب غير صحيح. اكتبه مع رمز الدولة مثل +966501234567، أو رقمًا عراقيًا مثل 07701234567 (أو اتركه فارغًا)';
      if (!/^[+\d\s\-().]+$/.test(v)) return bad;
      var d = v.replace(/[\s\-().]/g, '');
      if (d.indexOf('+') > 0) return bad;
      d = d.replace(/^\+/, '').replace(/^00/, '');
      if (/^0?7\d{9}$/.test(d)) return null;
      if (/^0/.test(d) || !/^[1-9]\d{7,15}$/.test(d)) return bad;
      if (/^964/.test(d) && !/^9640?7\d{9}$/.test(d)) return bad;
      return null;
    },
    referral: function (v) {
      v = String(v || '').trim(); if (!v) return null;
      return /^[A-Za-z0-9]{6,12}$/.test(v) ? null : 'كود الإحالة غير صحيح. هو من 6 إلى 12 حرف إنجليزي ورقم، مثل A1B2C3D4';
    }
  };

  // ---- message under a field ----
  var FIELD_INPUT = { firstName: 'regFirst', lastName: 'regLast', email: 'regEmail', phone: 'regPhone', password: 'regPassword', passwordConfirm: 'regPassword2', referralCode: 'regReferral', captcha: 'regCaptchaInput', code: 'verifyCode' };
  function fieldError(inputId, msg) {
    var input = $(FIELD_INPUT[inputId] || inputId); if (!input) return false;
    var field = input.closest('.field'); if (!field) return false;
    if (msg && field.classList.contains('orbit-opt')) { var fm = field.closest('form'); if (fm) fm.classList.add('show-opt'); } // fix90
    var box = field.querySelector('.field-error');
    if (!box) { box = document.createElement('div'); box.className = 'field-error'; field.appendChild(box); }
    box.textContent = msg || ''; box.style.display = msg ? 'block' : 'none';
    input.classList.toggle('is-bad', !!msg); input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    return true;
  }
  function clearErrors(form) { [].forEach.call(form.querySelectorAll('.field-error'), function (b) { b.style.display = 'none'; }); [].forEach.call(form.querySelectorAll('.is-bad'), function (i) { i.classList.remove('is-bad'); }); }

  // ---- picture code ----
  function Captcha(boxId, inputId) {
    var box = $(boxId); if (!box) return null;
    box.innerHTML = '<label for="' + inputId + '">اكتب الأرقام الظاهرة بالصورة</label>' +
      '<div class="cap-row"><img class="cap-img" alt="صورة رمز التحقق" width="190" height="64"><button type="button" class="cap-new">صورة ثانية ↻</button></div>' +
      '<div class="input-wrap"><input id="' + inputId + '" class="cap-input" inputmode="numeric" autocomplete="off" maxlength="5" dir="ltr" placeholder="اكتب الأرقام هنا"></div>' +
      '<div class="hint">هذا يحمي الموقع من الحسابات الوهمية والبرامج الآلية.</div>';
    var img = box.querySelector('.cap-img'), input = $(inputId), id = null;
    function load() {
      input.value = ''; img.style.opacity = '.4';
      return fetch('/api/auth/captcha', { credentials: 'include', cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        id = d.id; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.svg); img.style.opacity = '1';
      }).catch(function () { img.alt = 'تعذر تحميل الصورة، اضغط صورة ثانية'; img.style.opacity = '1'; });
    }
    box.querySelector('.cap-new').onclick = function () { load(); input.focus(); };
    input.addEventListener('input', function () { this.value = this.value.replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/\D/g, '').slice(0, 5); fieldError(inputId, ''); });
    return {
      load: load, input: input,
      show: function () { if (box.classList.contains('hidden')) { box.classList.remove('hidden'); load(); } },
      visible: function () { return !box.classList.contains('hidden'); },
      values: function () { return { captchaId: id, captchaAnswer: input.value.trim() }; }
    };
  }

  // ---- sign-up ----
  var regCaptcha = null;
  function enhanceRegister() {
    var pw = $('regPassword'), pw2 = $('regPassword2'), list = $('pwRules');
    function paint() {
      var c = R.pwChecks(pw.value || '');
      if (list) ['len', 'letter', 'digit', 'plain'].forEach(function (k) { var li = list.querySelector('[data-r="' + k + '"]'); if (li) li.className = pw.value ? (c[k] ? 'ok' : 'bad') : ''; });
      if (pw2.value) fieldError('passwordConfirm', pw2.value === pw.value ? '' : 'تأكيد كلمة المرور لا يطابق كلمة المرور');
    }
    pw.addEventListener('input', paint); pw2.addEventListener('input', paint);
    var checks = { regFirst: function (v) { return R.name(v, 'الاسم الأول'); }, regLast: function (v) { return R.name(v, 'الاسم الأخير'); }, regEmail: R.email, regPhone: R.phone, regPassword: R.password, regReferral: R.referral };
    Object.keys(checks).forEach(function (id) {
      var el = $(id); if (!el) return;
      el.addEventListener('blur', function () { if (el.value) fieldError(id, checks[id](el.value) || ''); });
      el.addEventListener('input', function () { if (el.classList.contains('is-bad')) fieldError(id, checks[id](el.value) || ''); });
    });
    [].forEach.call(document.querySelectorAll('[data-toggle]'), function (b) { b.onclick = function () { var i = $(b.dataset.toggle), j = $(b.dataset.toggle + '2'); var t = i.type === 'password' ? 'text' : 'password'; i.type = t; if (j) j.type = t; b.textContent = t === 'password' ? 'إظهار' : 'إخفاء'; }; });
    regCaptcha = Captcha('regCaptchaBox', 'regCaptchaInput');
    var form = $('registerForm');
    var shown = function () { if (!form.classList.contains('hidden') && regCaptcha && !regCaptcha._loaded) { regCaptcha._loaded = true; regCaptcha.load(); } };
    new MutationObserver(shown).observe(form, { attributes: true, attributeFilter: ['class'] }); shown();
  }
  // Returns the payload, or throws after marking the wrong fields (first one focused).
  function collectRegister() {
    var form = $('registerForm'); clearErrors(form);
    var v = function (id) { return ($(id) && $(id).value) || ''; };
    var errs = [
      ['regFirst', R.name(v('regFirst'), 'الاسم الأول')], ['regLast', R.name(v('regLast'), 'الاسم الأخير')], ['regEmail', R.email(v('regEmail'))],
      ['regPhone', R.phone(v('regPhone'))], ['regPassword', R.password(v('regPassword'))],
      ['regPassword2', v('regPassword2') === v('regPassword') ? null : 'تأكيد كلمة المرور لا يطابق كلمة المرور'], ['regReferral', R.referral(v('regReferral'))],
      ['regCaptchaInput', regCaptcha && regCaptcha.values().captchaAnswer.length === 5 ? null : 'اكتب الأرقام الخمسة الظاهرة بالصورة']
    ].filter(function (e) { return e[1]; });
    errs.forEach(function (e) { fieldError(e[0], e[1]); });
    if (errs.length) { var first = $(errs[0][0]); if (first) first.focus(); var er = new Error(errs[0][1]); er.local = true; throw er; }
    var cap = regCaptcha ? regCaptcha.values() : {};
    return {
      firstName: v('regFirst').trim().replace(/\s+/g, ' '), lastName: v('regLast').trim().replace(/\s+/g, ' '), email: v('regEmail').trim().toLowerCase(),
      phone: v('regPhone').trim() || undefined, password: v('regPassword'), passwordConfirm: v('regPassword2'),
      referralCode: v('regReferral').trim().toUpperCase() || undefined, website: v('regWebsite') || undefined,
      captchaId: cap.captchaId, captchaAnswer: cap.captchaAnswer
    };
  }
  function registerFailed(err) {
    if (regCaptcha) regCaptcha.load(); // a picture code works once, right or wrong
    if (err && err.field) fieldError(err.field, err.message);
  }

  // ---- login ----
  var loginCaptcha = null;
  function enhanceLogin() { loginCaptcha = Captcha('loginCaptchaBox', 'loginCaptchaInput'); }
  function loginExtras() { return loginCaptcha && loginCaptcha.visible() ? loginCaptcha.values() : {}; }
  function loginFailed(err) {
    if (!loginCaptcha) return;
    if (err && err.captchaRequired) { if (loginCaptcha.visible()) loginCaptcha.load(); else loginCaptcha.show(); }
    else if (loginCaptcha.visible()) loginCaptcha.load();
  }

  // ---- verification step: only the code; e-mail and password stay in the background ----
  function enhanceVerify() {
    var code = $('verifyCode');
    if (code) code.addEventListener('input', function () { this.value = this.value.replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/\D/g, '').slice(0, 6); fieldError('code', ''); });
    var form = $('verifyForm');
    var sync = function () {
      if (form.classList.contains('hidden')) return;
      var known = !!($('verifyPassword').value);
      $('verifyEmailField').classList.add('hidden');
      $('verifyPasswordField').classList.toggle('hidden', known);
      var em = $('verifyEmailShown'); if (em) em.textContent = $('verifyEmail').value || '';
      if (code) setTimeout(function () { code.focus(); }, 50);
    };
    new MutationObserver(sync).observe(form, { attributes: true, attributeFilter: ['class'] }); sync();
  }
  function verifyBusy(on) { var c = $('verifyCode'); if (c) c.readOnly = !!on; }
  function verifyFailed(err) {
    verifyBusy(false);
    if (err && (err.code === 'invalid_code' || err.code === 'expired_code')) { fieldError('code', err.message); var c = $('verifyCode'); c.value = ''; c.focus(); }
    if (err && err.code === 'verify_password_mismatch') $('verifyPasswordField').classList.remove('hidden');
  }

  function init() {
    var ot = $('regOptToggle'); if (ot) ot.onclick = function () { var f = $('registerForm'); f.classList.add('show-opt'); ot.setAttribute('aria-expanded', 'true'); var ph = $('regPhone'); if (ph) ph.focus(); }; // fix90
    if ($('registerForm') && $('regPassword2')) enhanceRegister();
    if ($('loginCaptchaBox')) enhanceLogin();
    if ($('verifyForm') && $('verifyEmailField')) enhanceVerify();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  global.OrbitAuthForms = { rules: R, fieldError: fieldError, collectRegister: collectRegister, registerFailed: registerFailed, loginExtras: loginExtras, loginFailed: loginFailed, verifyBusy: verifyBusy, verifyFailed: verifyFailed };
})(window);
