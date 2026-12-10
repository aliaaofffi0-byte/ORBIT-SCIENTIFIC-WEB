// Weekly reminder to Orbit admins to update the USD -> IQD exchange rate.
// Run by cron: /etc/cron.d/orbit-exchange-reminder
const path = require('path');
const fs = require('fs');
const BACKEND = '/root/backend';
process.chdir(BACKEND); // DB path in .env is relative to the backend folder
for (const p of [path.join(BACKEND, '.env'), path.join(BACKEND, 'src', '.env')]) {
  if (fs.existsSync(p)) { try { require(path.join(BACKEND, 'node_modules', 'dotenv')).config({ path: p }); } catch (e) {} break; }
}
const db = require(path.join(BACKEND, 'src', 'db', 'connection'));
const { sendMail } = require(path.join(BACKEND, 'src', 'utils', 'mailer'));

(async () => {
  let rate = null;
  try { rate = db.prepare('SELECT iqd_per_usd, created_at FROM orbit_exchange_rates ORDER BY id DESC LIMIT 1').get(); } catch (e) {}
  const admins = db.prepare("SELECT email FROM users WHERE role = 'admin' AND status = 'active'").all().map(r => r.email).filter(Boolean);
  if (!admins.length) { console.log(new Date().toISOString(), 'no active admins'); process.exit(0); }
  const current = rate
    ? `السعر المعتمد حاليًا: <b>${rate.iqd_per_usd} دينار لكل دولار</b> (آخر تحديث: ${rate.created_at} UTC).`
    : 'لم يتم تحديد سعر صرف بعد.';
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9">
    <h2 style="margin:0 0 8px">تذكير: تحديث سعر الصرف الأسبوعي</h2>
    <p>${current}</p>
    <p>هذا السعر يظهر للطلاب بصفحة الدفع حتى يعرفون المبلغ بالدينار عند التحويل بزين كاش.</p>
    <p>لتحديثه: افتحي <a href="https://dashboard.orbitiraq.com/admin.html">لوحة الإدارة</a> ← لوحة القيادة ← "سعر الصرف" واكتبي السعر الجديد.</p>
    <p style="color:#617086;font-size:13px">رسالة تلقائية من منصة Orbit — تصل كل أسبوع.</p></div>`;
  for (const to of admins) {
    try { await sendMail({ to, subject: 'Orbit | تحديث سعر الصرف الأسبوعي', html }); console.log(new Date().toISOString(), 'sent to', to); }
    catch (e) { console.log(new Date().toISOString(), 'FAILED', to, e.code || '', e.message); }
  }
  setTimeout(() => process.exit(0), 1500);
})();
