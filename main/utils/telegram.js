const https = require('https');

function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const req = https.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      timeout: 10000,
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error(`Telegram HTTP ${res.statusCode}: ${data.slice(0,300)}`));
        try { const parsed = JSON.parse(data); if (!parsed.ok) return reject(new Error(parsed.description || 'Telegram error')); resolve(parsed); }
        catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Telegram timeout')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function esc(v='') { return String(v).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }

async function sendTelegramNotification({ conversationId, trackingCode, name, phone, email, pageUrl, latestMessage }) {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return { skipped: true };
  const base = String(process.env.FRONTEND_URL || 'https://orbitiraq.com').replace(/\/$/, '');
  // ORBIT_ANAS_TELEGRAM_DEEP_LINK_V1
  const numericConversationId = Number(conversationId);

  const adminUrl =
    Number.isInteger(numericConversationId) &&
    numericConversationId > 0
      ? `${base}/support.html?conversation=${encodeURIComponent(numericConversationId)}`
      : `${base}/support.html`;
  const text = [
    '🔔 <b>Orbit — عميل يحتاج موظف</b>',
    '',
    `🎫 <b>رقم التذكرة:</b> ${esc(trackingCode)}`,
    `👤 <b>الاسم:</b> ${esc(name || 'زائر')}`,
    phone ? `📱 <b>الهاتف:</b> ${esc(phone)}` : null,
    email ? `📧 <b>البريد:</b> ${esc(email)}` : null,
    latestMessage ? `💬 <b>آخر رسالة:</b> ${esc(latestMessage).slice(0,1200)}` : null,
    pageUrl ? `🌐 <b>الصفحة:</b> ${esc(pageUrl)}` : null,
  ].filter(Boolean).join('\n');
  return postJson(`https://api.telegram.org/bot${token}/sendMessage`, {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: [[{ text: 'فتح الحالة مباشرة', url: adminUrl }]] },
  });
}

module.exports = { sendTelegramNotification };
