'use strict';
// fix86 (sign-up review, 2026-12-22): one place for what the sign-up and password forms accept.
// The browser checks the same rules (assets/orbit-auth-forms.js) so the user sees a clear message
// before sending, but these server checks are the ones that count.
const dns = require('dns').promises;

const EMAIL_MAX = 254;
const NAME_MIN = 2, NAME_MAX = 40;
const PASSWORD_MIN = 8, PASSWORD_MAX = 64; // bcrypt only reads 72 bytes

function normalizeEmail(email) { return String(email || '').trim().toLowerCase(); }

// Latin letters, digits and . _ % + - before the @, a real-looking domain with a 2+ letter ending.
function emailProblem(email) {
  const e = normalizeEmail(email);
  if (!e) return 'اكتب بريدك الإلكتروني';
  if (e.length > EMAIL_MAX) return 'البريد الإلكتروني طويل جدًا';
  if (!/^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9_+-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(e) || e.includes('..')) {
    return 'البريد الإلكتروني غير صحيح. اكتبه بالأحرف الإنجليزية مثل name@gmail.com';
  }
  return null;
}

// The domain after @ must exist and accept mail (MX record, or at least an address). A slow or
// failing DNS server never blocks a sign-up: only a clear "this domain does not exist" does.
async function emailDomainProblem(email) {
  if (process.env.ORBIT_EMAIL_DNS_CHECK === '0') return null; // tests / offline machines only
  const domain = normalizeEmail(email).split('@')[1];
  if (!domain) return 'البريد الإلكتروني غير صحيح';
  const withTimeout = (p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), 3000))]);
  try {
    const mx = await withTimeout(dns.resolveMx(domain));
    if (mx && mx.length) return null;
  } catch (e) {
    if (!['ENOTFOUND', 'ENODATA', 'ESERVFAIL', 'NXDOMAIN'].includes(e.code)) return null; // DNS trouble: let it through
  }
  try {
    const a = await withTimeout(dns.resolve4(domain));
    if (a && a.length) return null;
  } catch (e) {
    if (!['ENOTFOUND', 'ENODATA', 'NXDOMAIN'].includes(e.code)) return null;
  }
  return 'نطاق البريد "' + domain + '" غير موجود أو لا يستقبل رسائل. تأكد من كتابة البريد بشكل صحيح.';
}

// English letters, digits and symbols only (no Arabic, no spaces), 8-64 characters, at least one
// letter and one digit.
function passwordProblem(pw) {
  if (typeof pw !== 'string' || !pw) return 'اكتب كلمة المرور';
  if (pw.length < PASSWORD_MIN) return 'كلمة المرور لازم تكون ' + PASSWORD_MIN + ' أحرف على الأقل';
  if (pw.length > PASSWORD_MAX) return 'كلمة المرور لازم ما تتجاوز ' + PASSWORD_MAX + ' حرفًا';
  if (/\s/.test(pw)) return 'كلمة المرور لا يجوز أن تحتوي على مسافات';
  if (!/^[\x21-\x7E]+$/.test(pw)) return 'كلمة المرور بالأحرف الإنجليزية والأرقام والرموز فقط (بدون أحرف عربية)';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'كلمة المرور لازم تحتوي على حرف إنجليزي ورقم على الأقل';
  return null;
}

// Letters of any language (Arabic or English), with spaces, hyphen or apostrophe between words.
function cleanName(s) { return String(s || '').normalize('NFC').trim().replace(/\s+/g, ' '); }
function nameProblem(s, label) {
  const n = cleanName(s);
  if (!n) return 'اكتب ' + label;
  if (n.length < NAME_MIN) return label + ' قصير جدًا';
  if (n.length > NAME_MAX) return label + ' لازم ما يتجاوز ' + NAME_MAX + ' حرفًا';
  if (!/^[\p{L}\p{M}]+(?:[ '\-ـ][\p{L}\p{M}]+)*$/u.test(n)) return label + ' بالأحرف فقط (بدون أرقام أو رموز)';
  return null;
}

// Optional WhatsApp number (fix88b: any country, for the whole Middle East). Stored in international form +<code><number>.
// Accepted: an Iraqi mobile 07XXXXXXXXX (or 7XXXXXXXXX), or any number with its country code: +966..., 00966..., 966...
function normalizePhone(p) {
  const raw = String(p || '').trim();
  if (!raw) return { phone: null };
  const bad = { error: 'رقم الواتساب غير صحيح. اكتبه مع رمز الدولة مثل +966501234567، أو رقمًا عراقيًا مثل 07701234567 (أو اتركه فارغًا)' };
  if (!/^[+\d\s\-().]+$/.test(raw)) return bad;
  let d = raw.replace(/[\s\-().]/g, '');
  if (/^\+.*\+/.test(d) || d.indexOf('+') > 0) return bad;
  d = d.replace(/^\+/, '').replace(/^00/, '');
  let m = d.match(/^07(\d{9})$/) || d.match(/^7(\d{9})$/);
  if (m) return { phone: '+9647' + m[1] };
  if (/^0/.test(d)) return bad;                       // other local numbers need the country code
  d = d.replace(/^(\d{1,3}?)0(\d{6,})$/, (all, cc, rest) => (/^(964|966|971|965|974|973|968|962|963|961|970|20|212|213|216|218|249|967|90|98)$/.test(cc) ? cc + rest : all));
  if (!/^[1-9]\d{7,14}$/.test(d)) return bad;          // international form: 8 to 15 digits
  if (/^964/.test(d) && !/^9647\d{9}$/.test(d)) return bad;
  return { phone: '+' + d };
}

function referralProblem(code) {
  if (code == null || code === '') return null;
  if (!/^[A-Z0-9]{6,12}$/.test(String(code).trim().toUpperCase())) return 'كود الإحالة غير صحيح. هو من 6 إلى 12 حرف إنجليزي ورقم، مثل A1B2C3D4';
  return null;
}

module.exports = { normalizeEmail, emailProblem, emailDomainProblem, passwordProblem, cleanName, nameProblem, normalizePhone, referralProblem, PASSWORD_MIN, PASSWORD_MAX, NAME_MAX, EMAIL_MAX };
