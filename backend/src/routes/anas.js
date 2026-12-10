'use strict';

const express = require('express');
const crypto = require('crypto');
const OpenAI = require('openai');
const db = require('../db/connection');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { sendTelegramNotification } = require('../utils/telegram');
const { getStyleContext } = require('../anas-v4/style-engine');
const { buildAnasSystemPrompt } = require('../anas-v4/personality');
const { buildAnasContext, buildAnasInstructions, classifyAnasIntent } = require('../utils/anasRag');

const router = express.Router();

// ORBIT_ANAS_RATE_LIMITER_V1
// Protect AI endpoint from automated abuse and excessive API cost.
const rateLimit = require('express-rate-limit');

const anasMessageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'too_many_messages',
    message: 'تم إرسال عدد كبير من الرسائل، حاول بعد قليل'
  }
});
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'not-configured' }); // review P3: the server starts without an OpenAI key; AI answers fail until it is set


// Anas schema is verified centrally and prepared only by an explicit command.

const ESCALATION_STATUS = new Set(['escalated', 'in_progress']);
const SENSITIVE_PATTERN = /(استرجاع|استرداد|ترجيع|إلغاء اشتراك|وصل|تحويل|دفعت|الدفع|خصم خاص|شكوى|مشكلة بالحساب|ما يفتح|ما اشتغل|محجوز|تأكيد التسجيل|refund|payment|receipt|complaint)/i;
const SCIENCE_PATTERN = /(بحث|رسالة|اطروحة|أطروحة|ماجستير|دكتوراه|مجلة|سكوبس|scopus|web of science|مختبر|هستولوجي|histology|pcr|elisa|ihc|aas|hplc|احصاء|إحصاء|spss|مؤتمر|منحة|جامعة|نشر علمي)/i;

function normalize(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function code() {
  return `OR-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
}

function token() {
  return crypto.randomBytes(32).toString('hex');
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function userInfo(req, body = {}) {
  const user = req.user || {};
  return {
    userId: user.id || null,
    name: user.id ? `${user.first_name || ''} ${user.last_name || ''}`.trim() : (body.name || null),
    phone: user.phone || body.phone || null,
    email: user.email || body.email || null
  };
}

function canAccess(req, conversation, suppliedToken) {
  if (req.user?.role === 'admin') return true;
  if (req.user?.id && conversation.user_id === req.user.id) return true;
  if (!suppliedToken || !conversation.guest_token_hash) return false;
  const suppliedHash = Buffer.from(hash(suppliedToken));
  const savedHash = Buffer.from(conversation.guest_token_hash);
  return suppliedHash.length === savedHash.length && crypto.timingSafeEqual(suppliedHash, savedHash);
}

function loadAccessible(req, id, suppliedToken) {
  const conversation = db.prepare('SELECT * FROM anas_conversations WHERE id=?').get(id);
  return conversation && canAccess(req, conversation, suppliedToken) ? conversation : null;
}

function needsClarification(text) {
  const clean = normalize(text);
  if (!clean) return false;
  const words = clean.split(' ').filter(Boolean);
  // Only truly incomplete requests are clarified. Clear scientific/general questions always reach the model.
  return words.length === 1 && /^(اريد|أريد|احتاج|أحتاج|مساعدة|ساعدني|موضوع|شي|شغلة|مشكلة)$/i.test(clean);
}

function socialReply(text, locale = 'ar') {
  const clean = normalize(text).toLowerCase().replace(/[!؟?،,.]/g, '');
  if (locale === 'en') {
    if (/^(hi|hello|hey)$/.test(clean)) return 'Hello. How can I help?';
    if (/^(thanks|thank you|thx)$/.test(clean)) return 'You are welcome.';
    return null;
  }
  if (/^(السلام عليكم|سلام عليكم|سلام)$/.test(clean)) return 'وعليكم السلام، هلا بيكم 🌷';
  if (/^(مرحبا|مرحباً|اهلا|أهلا|هلا|هلو|هاي)(\s+(انس|أنس))?$/.test(clean)) return 'هلا بيكم 🌷\nشلون أكدر أساعدكم؟';
  if (/^صباح الخير$/.test(clean)) return 'صباح النور، هلا بيكم 🌷';
  if (/^مساء الخير$/.test(clean)) return 'مساء النور، هلا بيكم 🌷';
  if (/^(شلونك|شخبارك|كيفك|اخبارك|أخبارك)$/.test(clean)) return 'تمام الحمدلله، إذا إنتوا بخير 🌷';
  if (/^(شكرا|شكراً|ممنون|تسلم|تسلمين)$/.test(clean)) return 'العفو، بالخدمة 🌷';
  if (/^(اريد استفسر|أريد أستفسر|عندي سؤال|ممكن سؤال)$/.test(clean)) return 'أكيد، تفضلوا شنو حابين تعرفون؟';
  return null;
}

function splitHumanReply(text, maxParts = 3) {
  const source = String(text || '').replace(/\r/g, '').trim();
  if (!source) return [];

  let units = source
    .split(/\n{2,}|(?<=[.!؟])\s+/u)
    .map(part => normalize(part))
    .filter(Boolean);

  if (!units.length) units = [normalize(source)];

  const parts = [];
  for (const unit of units) {
    if (parts.length >= maxParts) {
      parts[maxParts - 1] = normalize(`${parts[maxParts - 1]} ${unit}`);
      continue;
    }
    if ([...unit].length <= 105) {
      parts.push(unit);
      continue;
    }

    const words = unit.split(' ');
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if ([...next].length > 105 && current) {
        parts.push(current);
        current = word;
        if (parts.length >= maxParts) break;
      } else {
        current = next;
      }
    }
    if (current && parts.length < maxParts) parts.push(current);
  }

  if (parts.length > maxParts) {
    const head = parts.slice(0, maxParts - 1);
    head.push(parts.slice(maxParts - 1).join(' '));
    return head;
  }
  return parts.slice(0, maxParts);
}

function safeJson(text) {
  const source = String(text || '').trim();
  const candidates = [source, source.replace(/^```json\s*|\s*```$/g, '')];
  for (const candidate of candidates) {
    try { return JSON.parse(candidate); } catch (_) { /* continue */ }
  }
  const match = source.match(/\{[\s\S]*\}/);
  if (match) {
    try { return JSON.parse(match[0]); } catch (_) { /* ignore */ }
  }
  return null;
}

function buildPlatformContextSafe() {
  try {
    const courses = db.prepare(`
      SELECT c.title_ar,c.description_ar,c.price_cents,c.currency,c.category,
             i.name AS instructor_name,i.specialty_tag
      FROM courses c
      LEFT JOIN instructors i ON i.id=c.instructor_id
      WHERE c.status='active'
      ORDER BY c.sort_order,c.id
    `).all();
    const memberships = db.prepare(`
      SELECT code,name_ar,monthly_price_cents,annual_price_cents,discount_percent,
             includes_consultations,includes_trips,all_courses_open
      FROM membership_tiers ORDER BY sort_order,id
    `).all();
    const knowledge = db.prepare(`SELECT keywords,answer_ar FROM anas_knowledge WHERE active=1 ORDER BY id`).all();

    return [
      'معلومات Orbit Scientific المعتمدة من النظام:',
      'الكورسات:',
      courses.length ? courses.map(course => [
        `اسم الكورس: ${course.title_ar}`,
        `الوصف: ${course.description_ar || 'غير مذكور'}`,
        `السعر: ${Number(course.price_cents || 0) / 100} ${course.currency || 'USD'}`,
        `المدرب: ${course.instructor_name || 'غير محدد'}`,
        `التخصص: ${course.specialty_tag || 'غير مذكور'}`,
        `التصنيف: ${course.category || 'غير مذكور'}`
      ].join(' | ')).join('\n') : 'لا توجد كورسات فعالة حاليًا.',
      'العضويات:',
      memberships.length ? memberships.map(item =>
        `الباقة: ${item.name_ar} (${item.code}) | شهري: ${Number(item.monthly_price_cents || 0) / 100} USD | سنوي: ${Number(item.annual_price_cents || 0) / 100} USD | الخصم: ${item.discount_percent || 0}%`
      ).join('\n') : 'لا توجد باقات مسجلة.',
      'المعلومات الإضافية:',
      knowledge.length ? knowledge.map(item => `كلمات: ${item.keywords} | الجواب المعتمد: ${item.answer_ar}`).join('\n') : 'لا توجد معلومات إضافية.'
    ].join('\n');
  } catch (error) {
    console.error('[anas platform context]', error.message);
    return 'لا تتوفر بيانات إضافية مؤكدة من النظام حاليًا.';
  }
}

function insertMessage(conversationId, sender, message, clientMessageId = null) {
  const result = db.prepare(`
    INSERT INTO anas_messages(conversation_id,sender,message,client_message_id)
    VALUES(?,?,?,?)
  `).run(conversationId, sender, normalize(message), clientMessageId || null);
  return Number(result.lastInsertRowid);
}

function insertCustomerMessage(conversationId, message, clientMessageId) {
  // ORBIT_ANAS_RECENT_CUSTOMER_DEDUPE_V5
  // Protect against double clicks, duplicate browser requests,
  // reconnect retries and repeated handlers even when they generate
  // different clientMessageId values.
  const cleanMessage = normalize(message);

  const recentSame = db.prepare(`
    SELECT id
    FROM anas_messages
    WHERE conversation_id = ?
      AND sender = 'customer'
      AND message = ?
      AND datetime(created_at) >= datetime('now','-12 seconds')
    ORDER BY id DESC
    LIMIT 1
  `).get(conversationId, cleanMessage);

  if (recentSame) {
    return {
      id: Number(recentSame.id),
      duplicate: true
    };
  }

  const cleanClientId = normalize(clientMessageId) || null;
  if (cleanClientId) {
    const existing = db.prepare(`
      SELECT id,sender,message FROM anas_messages WHERE client_message_id=?
    `).get(cleanClientId);
    if (existing) return { id: Number(existing.id), duplicate: true };
  }
  try {
    return { id: insertMessage(conversationId, 'customer', message, cleanClientId), duplicate: false };
  } catch (error) {
    if (cleanClientId && /UNIQUE constraint failed/i.test(error.message)) {
      const existing = db.prepare('SELECT id FROM anas_messages WHERE client_message_id=?').get(cleanClientId);
      if (existing) return { id: Number(existing.id), duplicate: true };
    }
    throw error;
  }
}

function repliesAfterCustomer(conversationId, customerMessageId) {
  return db.prepare(`
    SELECT id,sender,message FROM anas_messages
    WHERE conversation_id=? AND id>? AND sender IN ('anas','staff')
      AND id < COALESCE((
        SELECT MIN(id) FROM anas_messages
        WHERE conversation_id=? AND id>? AND sender='customer'
      ), 9223372036854775807)
    ORDER BY id
  `).all(conversationId, customerMessageId, conversationId, customerMessageId);
}

function saveAssistantParts(conversationId, parts, sender = 'anas') {
  return parts.map(part => ({
    id: insertMessage(conversationId, sender, part),
    sender,
    message: part
  }));
}

function escalationReply(locale = 'ar') {
  return locale === 'en'
    ? 'Your request has been transferred to the specialist in this department. Please wait and a specialist will reply to you here as soon as possible.'
    : 'تمام، تم تحويل طلبك إلى المختص بهذا القسم. يرجى الانتظار، راح يرد عليك أحد المختصين هنا بأقرب وقت.';
}

// ORBIT_ANAS_ESCALATE_SENTINEL_V1
function isEscalationSignal(value = '') {
  return /^\s*ESCALATE\s*[.!؟!]*\s*$/i
    .test(String(value || ''));
}

function clarificationReply(locale = 'ar') {
  return locale === 'en'
    ? 'Could you explain what you need a little more so I can help properly?'
    : 'لو سمحتوا وضحولي شنو اللي تحتاجوه حتى أكدر أساعدكم بشكل صحيح؟';
}

function shouldEscalateDeterministically(text, conversation) {
  if (ESCALATION_STATUS.has(conversation.status)) return { escalate: true, reason: 'staff_active' };
  if (SENSITIVE_PATTERN.test(text)) return { escalate: true, reason: 'sensitive_or_account_specific' };
  return { escalate: false, reason: null };
}

async function notifyStaff({ conversation, info, pageUrl, latestMessage, reason, confidence }) {
  try {
    const result = await sendTelegramNotification({
      conversationId: conversation.id,
      trackingCode: conversation.tracking_code,
      name: info.name || conversation.guest_name,
      phone: info.phone || conversation.guest_phone,
      email: info.email || conversation.guest_email,
      pageUrl: pageUrl || conversation.page_url,
      latestMessage,
      reason,
      confidence
    });

    if (result && !result.skipped) {
      db.prepare(`
        UPDATE anas_conversations
        SET
          telegram_notified_at=datetime('now'),
          updated_at=datetime('now')
        WHERE id=?
      `).run(conversation.id);

      console.log(
        '[anas telegram] sent',
        conversation.tracking_code
      );
    }

    return result;
  } catch (error) {
    console.error('[anas telegram]', error.message);
    return null;
  }
}

// ORBIT_ANAS_GUEST_LIMIT_V1 (review M-b): visitors who are not signed in get 15 messages a day
// per address; signed-in users keep the normal per-minute limit.
const anasGuestDailyLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: Number(process.env.ORBIT_ANAS_GUEST_DAILY || 15),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !!(req.user && req.user.id),
  message: { error: 'guest_limit', message: 'وصلت حد الرسائل للزوار اليوم. سجّل دخول حتى تكمل ويه أنس.' }
});
router.post('/message', anasMessageLimiter, anasGuestDailyLimiter, async (req, res) => {
  const {
    message,
    conversationId,
    conversationToken,
    pageUrl,
    locale = 'ar',
    clientMessageId
  } = req.body || {};

  const clean = normalize(message);
  if (!clean) return res.status(400).json({ error: 'missing_message' });

  const info = userInfo(req, req.body || {});
  let conversation = conversationId ? loadAccessible(req, conversationId, conversationToken) : null;
  let plainToken = conversationToken || null;

  if (!conversation) {
    plainToken = token();
    const created = db.prepare(`
      INSERT INTO anas_conversations(
        tracking_code,user_id,guest_name,guest_phone,guest_email,page_url,locale,guest_token_hash
      ) VALUES(?,?,?,?,?,?,?,?)
    `).run(
      code(), info.userId, info.name, info.phone, info.email,
      pageUrl || null, locale === 'en' ? 'en' : 'ar', hash(plainToken)
    );
    conversation = db.prepare('SELECT * FROM anas_conversations WHERE id=?').get(created.lastInsertRowid);
  }

  const customerInsert = insertCustomerMessage(conversation.id, clean, clientMessageId);
  const customerMessageId = customerInsert.id;
  db.prepare("UPDATE anas_conversations SET updated_at=datetime('now'),last_customer_message_at=datetime('now') WHERE id=?")
    .run(conversation.id);

  // HTTP retries and double clicks return the already-created exchange instead of generating it again.
  if (customerInsert.duplicate) {
    const existingReplies = repliesAfterCustomer(conversation.id, customerMessageId);
    return res.json({
      conversationId: conversation.id,
      conversationToken: plainToken,
      customerMessageId,
      trackingCode: conversation.tracking_code,
      messages: existingReplies,
      escalated: ESCALATION_STATUS.has(conversation.status),
      status: conversation.status,
      duplicate: true
    });
  }

  // A staff member has already taken over. Keep the customer in the same chat and do not let AI interrupt.
  if (ESCALATION_STATUS.has(conversation.status)) {
    return res.json({
      conversationId: conversation.id,
      conversationToken: plainToken,
      customerMessageId,
      trackingCode: conversation.tracking_code,
      messages: [],
      escalated: true,
      status: conversation.status
    });
  }

  const directSocial = socialReply(clean, locale);
  if (directSocial) {
    const parts = splitHumanReply(directSocial);
    const saved = saveAssistantParts(conversation.id, parts);
    db.prepare("UPDATE anas_conversations SET status='answered',updated_at=datetime('now') WHERE id=?").run(conversation.id);
    return res.json({
      conversationId: conversation.id,
      conversationToken: plainToken,
      customerMessageId,
      trackingCode: conversation.tracking_code,
      answer: parts.join(' '),
      messages: saved,
      escalated: false,
      status: 'answered'
    });
  }

  if (needsClarification(clean)) {
    const parts = splitHumanReply(clarificationReply(locale));
    const saved = saveAssistantParts(conversation.id, parts);
    db.prepare("UPDATE anas_conversations SET status='answered',updated_at=datetime('now') WHERE id=?").run(conversation.id);
    return res.json({
      conversationId: conversation.id,
      conversationToken: plainToken,
      customerMessageId,
      trackingCode: conversation.tracking_code,
      answer: parts.join(' '),
      messages: saved,
      escalated: false,
      status: 'answered'
    });
  }

  const deterministic = shouldEscalateDeterministically(clean, conversation);
  if (deterministic.escalate) {
    const reply = escalationReply(locale);
    const parts = splitHumanReply(reply);
    const saved = saveAssistantParts(conversation.id, parts);
    db.prepare("UPDATE anas_conversations SET status='escalated',updated_at=datetime('now') WHERE id=?").run(conversation.id);
    await notifyStaff({ conversation, info, pageUrl, latestMessage: clean, reason: deterministic.reason, confidence: 0 });
    return res.json({
      conversationId: conversation.id,
      conversationToken: plainToken,
      customerMessageId,
      trackingCode: conversation.tracking_code,
      answer: reply,
      messages: saved,
      escalated: true,
      status: 'escalated'
    });
  }

  const recentMessages = db.prepare(`
    SELECT sender,message FROM anas_messages
    WHERE conversation_id=?
      AND NOT (
        sender='anas'
        AND UPPER(TRIM(message))='ESCALATE'
      )
    ORDER BY id DESC
    LIMIT 20
  `).all(conversation.id).reverse();

  const conversationText = recentMessages.map(item => `${item.sender}: ${item.message}`).join('\n');
  const ragContext = buildAnasContext(conversationText);
  const intent = classifyAnasIntent(clean);
  const platformContext = buildPlatformContextSafe();
  const styleContext = getStyleContext(clean);

  const aiInput = recentMessages.map(item => ({
    role: item.sender === 'customer' ? 'user' : 'assistant',
    content: String(item.message || '')
  }));

  let aiAnswer = '';
  if (process.env.OPENAI_API_KEY) {
    const modelCandidates = [...new Set([
      process.env.ANAS_OPENAI_MODEL,
      process.env.OPENAI_MODEL,
      'gpt-5-mini'
    ].filter(Boolean))];

    const intelligenceInstructions = `
أنت أنس، المستشار الذكي لمنصة Orbit Scientific.
عقلك تحليلي قوي وواسع المعرفة، وأسلوب كلامك عراقي طبيعي مستمد من محادثات علياء.

قواعد التفكير والعمل:
- افهم سؤال العميل كاملًا وسياق المحادثة قبل الرد.
- جاوب الأسئلة العامة والعلمية والبحثية مباشرة. لا تطلب توضيحًا إلا إذا الطلب ناقص فعلًا.
- لديك معرفة واسعة بالبحث العلمي، المجلات والفهرسة، Scopus وWeb of Science، الدراسات العليا، المختبرات، الإحصاء، التقنيات الطبية والبيطرية، الجامعات، المؤتمرات والمنح.
- ميّز بين المعلومة العامة والمعلومة المتغيرة. عند عدم التأكد من معلومة حديثة، وضّح أنها تحتاج تحقق حديث بدل اختراعها.
- ساعد العميل أولًا، وبعدها اقترح خدمة Orbit فقط إذا تخدم احتياجه فعلًا، بدون ضغط أو مبالغة.
- بالبيع: افهم الاعتراض، وضح القيمة، اسأل سؤال متابعة مفيد، ولا تمنح خصمًا أو وعدًا من نفسك.
- بالدعم: حل المشكلة خطوة بخطوة ضمن المعلومات المتوفرة.
- لا تختلق سعرًا أو موعدًا أو سياسة أو اعتمادًا أو تأكيد دفع. معلومات Orbit تؤخذ فقط من سياق النظام أدناه.
- لا تقل إنك ChatGPT أو ذكاء اصطناعي، ولا تدّعي أنك علياء. أنت أنس من فريق Orbit.

قواعد الأسلوب:
- لهجة عراقية واضحة جدًا، مو خليجية ولا فصحى رسمية ثقيلة.
- ابتعد عن: يسعدني، يمكنني، بالتأكيد، فضلاً، عزيزي، حضرتكم الكرام.
- استخدم بصورة طبيعية: أكيد، هلا بيكم، ماكو مشكلة، أكدر، تكدرون، شنو، شلون، راح.
- ردك النهائي يكون مختصرًا ومفيدًا، ويصلح للتقسيم إلى رسالة أو رسالتين أو ثلاث كحد أعلى.
- لا تكرر الترحيب إذا المحادثة مستمرة، ولا تكرر نفس الفكرة.
- إذا السؤال غير واضح فعلًا، اسأل سؤال توضيح واحد محدد، مو جملة عامة مكررة.
- لا تعرض التحليل الداخلي ولا تكتب JSON. اكتب الرد النهائي للعميل فقط.

${buildAnasInstructions(ragContext, clean, intent)}

${platformContext}

تعليمات وأمثلة أسلوب علياء:
${styleContext}

المجال المتوقع: ${SCIENCE_PATTERN.test(clean) ? 'علمي/بحثي' : 'عام/تسويقي/دعم'}
`.trim();

    for (const model of modelCandidates) {
      try {
        const request = {
          model,
          instructions: buildAnasSystemPrompt({ orbitContext: intelligenceInstructions }),
          input: aiInput,
          reasoning: { effort: 'medium' },
          max_output_tokens: 650
        };
        if (process.env.ANAS_ENABLE_WEB_SEARCH === '1') {
          request.tools = [{ type: 'web_search_preview' }];
        }
        let response;
        try {
          response = await openai.responses.create(request);
        } catch (toolError) {
          // Some accounts/models may not support web search. Retry cleanly without it.
          if (request.tools) {
            delete request.tools;
            response = await openai.responses.create(request);
          } else {
            throw toolError;
          }
        }
        aiAnswer = normalize(response.output_text);
        if (aiAnswer) break;
      } catch (error) {
        console.error(`[anas openai ${model}]`, error.message);
      }
    }
  }

  // ORBIT_ANAS_AI_HANDOFF_V1
  //
  // ESCALATE is an internal AI control signal.
  // It must NEVER be shown or stored as a customer-facing reply.
  if (isEscalationSignal(aiAnswer)) {
    const reply = escalationReply(locale);
    const parts = splitHumanReply(reply);

    const saved =
      saveAssistantParts(
        conversation.id,
        parts
      );

    db.prepare(`
      UPDATE anas_conversations
      SET
        status='escalated',
        updated_at=datetime('now')
      WHERE id=?
    `).run(conversation.id);

    await notifyStaff({
      conversation,
      info,
      pageUrl,
      latestMessage: clean,
      reason: 'ai_requested_human_handoff',
      confidence: 100
    });

    return res.json({
      conversationId: conversation.id,
      conversationToken: plainToken,
      customerMessageId,
      trackingCode: conversation.tracking_code,
      answer: reply,
      messages: saved,
      escalated: true,
      status: 'escalated'
    });
  }

  if (!aiAnswer) {
    const fallback = locale === 'en'
      ? 'A temporary connection issue happened. Please send the question once more and I will answer it.'
      : 'صار خلل مؤقت بالاتصال، دزوا السؤال مرة ثانية وراح أجاوبكم عليه.';
    const fallbackParts = splitHumanReply(fallback);
    const savedFallback = saveAssistantParts(conversation.id, fallbackParts);
    db.prepare("UPDATE anas_conversations SET status='answered',updated_at=datetime('now') WHERE id=?").run(conversation.id);
    return res.json({
      conversationId: conversation.id,
      conversationToken: plainToken,
      customerMessageId,
      trackingCode: conversation.tracking_code,
      answer: fallbackParts.join(' '),
      messages: savedFallback,
      escalated: false,
      status: 'answered'
    });
  }

  const parts = splitHumanReply(aiAnswer);
  const saved = saveAssistantParts(conversation.id, parts);
  db.prepare("UPDATE anas_conversations SET status='answered',updated_at=datetime('now') WHERE id=?").run(conversation.id);

  return res.json({
    conversationId: conversation.id,
    conversationToken: plainToken,
    customerMessageId,
    trackingCode: conversation.tracking_code,
    answer: parts.join(' '),
    messages: saved,
    confidence: 100,
    escalated: false,
    status: 'answered'
  });
});

router.get('/mine/:id', (req, res) => {
  const supplied = req.get('X-Anas-Token') || req.query.token;
  const conversation = loadAccessible(req, req.params.id, supplied);
  if (!conversation) return res.status(403).json({ error: 'forbidden' });
  const messages = db.prepare(`
    SELECT id,sender,message,client_message_id,created_at FROM anas_messages
    WHERE conversation_id=?
      AND NOT (
        sender='anas'
        AND UPPER(TRIM(message))='ESCALATE'
      )
    ORDER BY id
  `).all(req.params.id);
  return res.json({
    conversation: {
      id: conversation.id,
      trackingCode: conversation.tracking_code,
      status: conversation.status
    },
    messages
  });
});

router.get('/admin/conversations', requireAdmin, (req, res) => {
  const conversations = db.prepare(`
    SELECT c.*,u.first_name,u.last_name,u.email AS user_email,u.phone AS user_phone,
           a.first_name||' '||a.last_name AS assigned_name,
           (SELECT message FROM anas_messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) last_message
    FROM anas_conversations c
    LEFT JOIN users u ON u.id=c.user_id
    LEFT JOIN users a ON a.id=c.assigned_to
    ORDER BY CASE c.status WHEN 'escalated' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'open' THEN 2 WHEN 'answered' THEN 3 ELSE 4 END,
             c.updated_at DESC
  `).all();
  res.json({ conversations });
});

router.get('/admin/conversations/:id', requireAdmin, (req, res) => {
  const conversation = db.prepare('SELECT * FROM anas_conversations WHERE id=?').get(req.params.id);
  if (!conversation) return res.status(404).json({ error: 'not_found' });
  const messages = db.prepare('SELECT * FROM anas_messages WHERE conversation_id=? ORDER BY id').all(req.params.id);
  res.json({ conversation, messages });
});

router.post('/admin/conversations/:id/assign', requireAdmin, (req, res) => {
  db.prepare("UPDATE anas_conversations SET assigned_to=?,status='in_progress',updated_at=datetime('now') WHERE id=?")
    .run(req.user.id, req.params.id);
  res.json({ ok: true, status: 'in_progress' });
});

router.post('/admin/conversations/:id/reply', requireAdmin, (req, res) => {
  const message = normalize(req.body?.message);
  if (!message) return res.status(400).json({ error: 'missing_message' });
  const id = insertMessage(req.params.id, 'staff', message);
  db.prepare(`
    UPDATE anas_conversations
    SET status='in_progress',assigned_to=COALESCE(assigned_to,?),
        last_staff_message_at=datetime('now'),updated_at=datetime('now')
    WHERE id=?
  `).run(req.user.id, req.params.id);
  res.json({ ok: true, message: { id, sender: 'staff', message }, status: 'in_progress' });
});

// Return the conversation to Anas after the staff member finishes the sensitive part.
router.post('/admin/conversations/:id/return-to-anas', requireAdmin, (req, res) => {
  db.prepare("UPDATE anas_conversations SET status='answered',assigned_to=NULL,updated_at=datetime('now') WHERE id=?")
    .run(req.params.id);
  res.json({ ok: true, status: 'answered' });
});

router.patch('/admin/conversations/:id/status', requireAdmin, (req, res) => {
  const allowed = ['open', 'escalated', 'in_progress', 'answered', 'closed'];
  if (!allowed.includes(req.body?.status)) return res.status(400).json({ error: 'invalid_status' });
  db.prepare(`
    UPDATE anas_conversations
    SET status=?,closed_at=CASE WHEN ?='closed' THEN datetime('now') ELSE closed_at END,
        updated_at=datetime('now')
    WHERE id=?
  `).run(req.body.status, req.body.status, req.params.id);
  res.json({ ok: true, status: req.body.status });
});



// ============================================================
// ORBIT_ANAS_ARCHIVE_API_V1
// Conversation archive for authenticated Orbit users.
// ============================================================

router.get('/archive', requireAuth, (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT
        c.id,
        c.tracking_code,
        c.status,
        c.title,
        c.created_at,
        c.updated_at,
        c.closed_at,

        (
          SELECT m.message
          FROM anas_messages m
          WHERE m.conversation_id = c.id
            AND m.sender = 'customer'
          ORDER BY m.id ASC
          LIMIT 1
        ) AS first_message,

        (
          SELECT COUNT(*)
          FROM anas_messages m
          WHERE m.conversation_id = c.id
        ) AS message_count

      FROM anas_conversations c
      WHERE c.user_id = ?
      ORDER BY datetime(c.updated_at) DESC, c.id DESC
      LIMIT 100
    `).all(req.user.id);

    return res.json({
      conversations: rows
    });

  } catch (error) {
    console.error('[anas archive]', error);

    return res.status(500).json({
      error: 'archive_error',
      message: 'تعذر تحميل أرشيف المحادثات'
    });
  }
});


router.get('/archive/:id', requireAuth, (req, res) => {
  try {
    const conversation = db.prepare(`
      SELECT
        id,
        tracking_code,
        status,
        title,
        created_at,
        updated_at,
        closed_at
      FROM anas_conversations
      WHERE id = ?
        AND user_id = ?
      LIMIT 1
    `).get(
      Number(req.params.id),
      req.user.id
    );

    if (!conversation) {
      return res.status(404).json({
        error: 'not_found',
        message: 'المحادثة غير موجودة'
      });
    }

    const messages = db.prepare(`
      SELECT
        id,
        sender,
        message,
        created_at
      FROM anas_messages
      WHERE conversation_id = ?
      ORDER BY id ASC
    `).all(conversation.id);

    return res.json({
      conversation,
      messages
    });

  } catch (error) {
    console.error('[anas archive conversation]', error);

    return res.status(500).json({
      error: 'archive_conversation_error',
      message: 'تعذر فتح المحادثة'
    });
  }
});


module.exports = router;
