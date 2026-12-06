/**
 * Optional WhatsApp Business Cloud API sender.
 * Automatic outbound WhatsApp messages require a Meta WhatsApp Business account,
 * a permanent access token, a phone-number ID and an approved message template.
 * When those values are absent, the function safely skips sending.
 */
function normalizePhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  // Iraqi local mobile numbers commonly start with 07; convert to country code 964.
  if (digits.startsWith('0')) return `964${digits.slice(1)}`;
  return digits.startsWith('964') ? digits : digits;
}

function isConfigured() {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN &&
    process.env.WHATSAPP_PHONE_NUMBER_ID &&
    process.env.WHATSAPP_TEMPLATE_NAME
  );
}

async function sendWelcomeWhatsApp({ phone, firstName }) {
  const to = normalizePhone(phone);
  if (!to || !isConfigured()) return { skipped: true };

  const apiVersion = process.env.WHATSAPP_API_VERSION || 'v23.0';
  const languageCode = process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'ar';
  const response = await fetch(
    `https://graph.facebook.com/${apiVersion}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'template',
        template: {
          name: process.env.WHATSAPP_TEMPLATE_NAME,
          language: { code: languageCode },
          components: firstName ? [{
            type: 'body',
            parameters: [{ type: 'text', text: firstName }],
          }] : undefined,
        },
      }),
    }
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.error?.message || 'WhatsApp API request failed');
    error.details = data;
    throw error;
  }
  return data;
}


function isOtpConfigured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_OTP_TEMPLATE_NAME);
}

async function sendPasswordResetOtpWhatsApp({ phone, code }) {
  const to = normalizePhone(phone);
  if (!to || !isOtpConfigured()) return { skipped: true };
  const apiVersion = process.env.WHATSAPP_API_VERSION || 'v23.0';
  const languageCode = process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE || process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'ar';
  const response = await fetch(`https://graph.facebook.com/${apiVersion}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method:'POST', headers:{Authorization:`Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,'Content-Type':'application/json'},
    body:JSON.stringify({messaging_product:'whatsapp',to,type:'template',template:{name:process.env.WHATSAPP_OTP_TEMPLATE_NAME,language:{code:languageCode},components:[{type:'body',parameters:[{type:'text',text:String(code)}]}]}})
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){const error=new Error(data?.error?.message||'WhatsApp OTP API request failed');error.details=data;throw error;}
  return data;
}

module.exports = { sendWelcomeWhatsApp, sendPasswordResetOtpWhatsApp, isOtpConfigured, normalizePhone };
