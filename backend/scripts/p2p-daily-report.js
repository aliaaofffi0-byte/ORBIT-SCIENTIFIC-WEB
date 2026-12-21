#!/usr/bin/env node
// Second review, P2P instant activation: e-mails the admins yesterday's P2P check every morning.
// Cron (as user orbit): node scripts/p2p-daily-report.js  [YYYY-MM-DD]
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const db = require('../src/db/connection');
const { reconcile } = require('../src/utils/p2pReconcile');
const { sendMail } = require('../src/utils/mailer');

const r = reconcile(process.argv[2]);
const usd = (c) => (Number(c || 0) / 100).toFixed(2) + '$';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const to = (process.env.ORBIT_ADMIN_REPORT_EMAIL || db.prepare("SELECT GROUP_CONCAT(email) e FROM users WHERE role = 'admin' AND status = 'active'").get().e || '').trim();
const rows = r.instant_activations.map((a) => `<tr><td>${a.subscription_id}</td><td>${esc(a.email)}</td><td>${esc(a.course)}</td><td>${usd(a.price_paid_cents)}</td></tr>`).join('');
const html = `<div dir="rtl" style="font-family:Tahoma,Arial;line-height:1.9">
<h3>تقرير P2P ليوم ${esc(r.day)} — ${r.balanced ? '✅ متطابق' : '⚠️ يحتاج مراجعة'}</h3>
<p>تمويل الوكلاء (شحن − سحب): ${usd(r.totals.funded_in_cents)}<br>أرصدة الوكلاء: ${usd(r.totals.agents_balance_cents)} | أرصدة الطلاب: ${usd(r.totals.buyers_balance_cents)} | صُرف على كورسات: ${usd(r.totals.spent_on_courses_cents)}<br>دفعتها المنصة للأرصدة (إحالة + حصص المدربين): ${usd(r.totals.platform_paid_cents)} | محجوز بطلبات سحب مفتوحة: ${usd(r.totals.cashout_held_cents)}<br>
الفرق: ${usd(r.totals.difference_cents)} | عمولات إحالة تنتظر موافقتك: ${r.held_commissions_pending} (${usd(r.held_commissions_amount_cents)}) | اعتراضات مفتوحة: ${r.open_appeals}</p>
<p>صُرف من الرصيد بهذا اليوم: ${usd(r.spent_today_cents)} — مطابق لطلبات مفعّلة: ${usd(r.matched_amount_cents)}<br>
خصم بدون طلب مفعّل: ${(r.unmatched_spends || []).length} | مبلغ مختلف عن سعر الطلب: ${(r.amount_mismatches || []).length}</p>
<p>كورسات تفعّلت من الرصيد بهذا اليوم: ${r.instant_activations.length} | باقات ووصول ونشر من الرصيد: ${r.other_balance_activations}</p>
${rows ? `<table border="1" cellpadding="4" style="border-collapse:collapse"><tr><th>#</th><th>الطالب</th><th>الكورس</th><th>المبلغ</th></tr>${rows}</table>` : ''}</div>`;
console.log(JSON.stringify({ day: r.day, balanced: r.balanced, activations: r.instant_activations.length, other_activations: r.other_balance_activations, spent_cents: r.spent_today_cents, matched_cents: r.matched_amount_cents, unmatched: (r.unmatched_spends || []).length, mismatches: (r.amount_mismatches || []).length, difference_cents: r.totals.difference_cents, to: to ? 'set' : 'none' }));
if (!to) process.exit(0);
sendMail({ to, subject: `Orbit P2P | تقرير ${r.day} ${r.balanced ? '✅' : '⚠️'}`, html })
  .then(() => process.exit(0)).catch((e) => { console.error('[p2p report] mail failed:', e.message); process.exit(1); });
