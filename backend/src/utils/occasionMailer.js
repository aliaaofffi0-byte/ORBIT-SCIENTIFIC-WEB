// fix118: greeting e-mails.
//  - On the morning (09:00 Baghdad) of each occasion that has email: true, every verified user gets a greeting.
//  - While the new-year offer runs, everyone who signs up (and confirms the e-mail) gets a welcome
//    greeting with the 10% offer.
// One row per campaign and person (occasion_mail_log), so a restart or a second tick never sends twice.
// It runs only in the live backend (/root/backend with its own database): never in tests or staging.
const path = require('path');
const crypto = require('crypto');
const db = require('../db/connection');
const occasions = require('./occasions');
const promo = require('./promo');

const SITE = 'https://orbitiraq.com';
const PER_TICK = Math.max(1, Number(process.env.ORBIT_OCCASION_MAIL_PER_TICK || 40)); // a tick every 5 minutes: 480 an hour at most
const GAP_MS = Math.max(200, Number(process.env.ORBIT_OCCASION_MAIL_GAP_MS || 2500));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function secret() { return String(process.env.JWT_SECRET || process.env.SESSION_SECRET || 'orbit-occasions'); }
function optoutToken(userId) { return crypto.createHmac('sha256', secret()).update('optout:' + Number(userId)).digest('hex').slice(0, 32); }
function optoutLink(userId) { return SITE + '/api/content/occasions/unsubscribe?u=' + Number(userId) + '&t=' + optoutToken(userId); }
function checkOptout(userId, token) {
  const a = Buffer.from(String(token || '')), b = Buffer.from(optoutToken(userId));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function layout({ emoji, title, body, userId }) {
  return `<div dir="rtl" style="background:#06172b;padding:28px 12px;font-family:Tahoma,Arial,sans-serif">
  <div style="max-width:560px;margin:auto;border-radius:22px;overflow:hidden;border:1px solid rgba(252,213,53,.25);background:linear-gradient(135deg,#071a2f 0%,#0b2545 55%,#0f3a52 100%)">
    <div style="padding:34px 28px 10px;text-align:center">
      <div style="font-size:54px;line-height:1">${emoji}</div>
      <div style="margin-top:10px;font-weight:800;letter-spacing:3px;color:#fcd535;font-size:13px">ORBIT</div>
      <h1 style="margin:10px 0 0;color:#ffffff;font-size:26px;line-height:1.5">${esc(title)}</h1>
    </div>
    <div style="padding:8px 30px 30px;color:#e3eef8;font-size:16px;line-height:2">${body}</div>
  </div>
  <p style="max-width:560px;margin:14px auto 0;text-align:center;color:#7f97ad;font-size:12px;line-height:1.8">منصة أوربت العلمية الطبية · <a href="${SITE}" style="color:#9fd8ee">orbitiraq.com</a><br>
  ما تريد رسائل المناسبات؟ <a href="${optoutLink(userId)}" style="color:#9fd8ee">إيقافها</a></p>
</div>`;
}
const button = (href, text) => `<div style="text-align:center;margin:22px 0 4px"><a href="${href}" style="display:inline-block;background:#fcd535;color:#10233f;text-decoration:none;font-weight:800;padding:13px 30px;border-radius:999px">${text}</a></div>`;

function occasionMail(o, u) {
  const name = esc(u.first_name || '');
  return {
    subject: o.emoji + ' ' + o.title + ' من أوربت',
    html: layout({ emoji: o.emoji, title: o.title, userId: u.id, body:
      `<p style="margin:0 0 10px">${name ? 'عزيزنا ' + name + '،' : 'عزيزنا،'}</p>
       <p style="margin:0 0 10px">بمناسبة <b style="color:#fcd535">${esc(o.name)}</b>، أسرة أوربت تتمنى لك ولعائلتك أجمل الأيام.</p>
       <p style="margin:0">${esc(o.line)}</p>` + button(SITE + '/', 'زور أوربت') }),
  };
}

function welcomeOfferMail(u) {
  const name = esc(u.first_name || '');
  const end = '15 يناير 2027';
  return {
    subject: '🎉 أهلًا بك في أوربت — هديتك: خصم 10% لحد ' + end,
    html: layout({ emoji: '🎄🎉', title: 'سنة جديدة سعيدة، وأهلًا بك في أوربت', userId: u.id, body:
      `<p style="margin:0 0 10px">${name ? 'عزيزنا ' + name + '،' : 'عزيزنا،'}</p>
       <p style="margin:0 0 10px">نهنّيك بعيد الميلاد المجيد ورأس السنة الجديدة، ويسعدنا انضمامك لأوربت.</p>
       <div style="margin:16px 0;padding:16px;border-radius:16px;background:rgba(252,213,53,.10);border:1px solid rgba(252,213,53,.35);text-align:center">
         <div style="font-size:34px;font-weight:900;color:#fcd535">10%</div>
         <div style="color:#ffffff;font-weight:800">خصم على كل الخدمات بالموقع</div>
         <div style="color:#c9dbea;font-size:14px">الكورسات، الباقات، وخدمات النشر العلمي — لحد ${end}</div>
       </div>
       <p style="margin:0">الخصم ينحسب تلقائيًا عند الدفع من حسابك، ما تحتاج أي كود.</p>` + button(SITE + '/courses.html', 'تصفّح الكورسات') }),
  };
}

const recipients = {
  occasion: (campaign, n) => db.prepare(`SELECT u.id, u.email, u.first_name FROM users u
      WHERE u.email_verified = 1 AND COALESCE(u.status, 'active') = 'active' AND u.email LIKE '%@%'
        AND NOT EXISTS (SELECT 1 FROM mail_optout o WHERE o.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM occasion_mail_log l WHERE l.campaign = ? AND l.user_id = u.id AND (l.status = 'sent' OR l.attempts >= 3 OR datetime(l.sent_at) > datetime('now','-30 minutes')))
      ORDER BY u.id LIMIT ?`).all(campaign, n),
  welcome: (campaign, n) => db.prepare(`SELECT u.id, u.email, u.first_name FROM users u
      WHERE u.email_verified = 1 AND COALESCE(u.status, 'active') = 'active' AND u.email LIKE '%@%'
        AND datetime(u.created_at) >= datetime(?) AND datetime(u.created_at) <= datetime(?)
        AND NOT EXISTS (SELECT 1 FROM occasion_mail_log l WHERE l.campaign = ? AND l.user_id = u.id AND (l.status = 'sent' OR l.attempts >= 3 OR datetime(l.sent_at) > datetime('now','-30 minutes')))
      ORDER BY u.id LIMIT ?`).all(promo.OFFER.startsAt.replace('T', ' ').replace('Z', ''), promo.OFFER.endsAt.replace('T', ' ').replace('Z', ''), campaign, n),
};

function record(campaign, userId, ok, err) {
  db.prepare(`INSERT INTO occasion_mail_log (campaign, user_id, status, error, attempts) VALUES (?, ?, ?, ?, 1)
    ON CONFLICT(campaign, user_id) DO UPDATE SET status = excluded.status, error = excluded.error, attempts = occasion_mail_log.attempts + 1, sent_at = datetime('now')`)
    .run(campaign, userId, ok ? 'sent' : 'failed', ok ? null : String(err || '').slice(0, 200));
}

// one round: the welcome offer first (it is personal and expected), then today's occasion
async function tick({ now = Date.now(), send = require('./mailer').sendMail, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const jobs = [];
  if (promo.active(now)) jobs.push({ campaign: 'welcome-' + promo.OFFER.key, list: recipients.welcome, make: (u) => welcomeOfferMail(u) });
  const o = occasions.mailDue(now);
  if (o) jobs.push({ campaign: o.campaign, list: recipients.occasion, make: (u) => occasionMail(o, u) });
  let left = PER_TICK, sent = 0;
  for (const j of jobs) {
    if (left <= 0) break;
    const us = j.list(j.campaign, left);
    for (const u of us) {
      const m = j.make(u);
      try { await send({ to: u.email, subject: m.subject, html: m.html }); record(j.campaign, u.id, true); sent++; }
      catch (e) { record(j.campaign, u.id, false, e.code || e.message); }
      left--;
      if (left > 0) await sleep(GAP_MS);
    }
  }
  return { sent, jobs: jobs.map((j) => j.campaign) };
}

function isLiveBackend() {
  const root = path.resolve(__dirname, '..', '..');
  const dbPath = path.resolve(process.env.DB_PATH || path.join(root, 'data', 'orbit.db'));
  return root === '/root/backend' && dbPath === '/root/backend/data/orbit.db' && process.env.ORBIT_OCCASION_MAIL !== '0' && process.env.NODE_ENV !== 'test';
}

let timer = null, busy = false;
function start() {
  if (timer || !isLiveBackend()) return false;
  const run = () => { if (busy) return; busy = true; tick().then((r) => { if (r.sent) console.log('[occasions] sent', r.sent, r.jobs.join(',')); }).catch((e) => console.error('[occasions]', e.message)).finally(() => { busy = false; }); };
  setTimeout(run, 60000);
  timer = setInterval(run, 5 * 60000);
  if (timer.unref) timer.unref();
  return true;
}

module.exports = { start, tick, occasionMail, welcomeOfferMail, optoutToken, checkOptout, isLiveBackend };
