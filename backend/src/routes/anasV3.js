'use strict';
const express = require('express');
const crypto = require('crypto');
const OpenAI = require('openai');
const db = require('../db/connection');
const { buildPersonality } = require('../anas-v3/personality');
const { buildOrbitContext } = require('../anas-v3/orbitKnowledge');
const { loadMemory, learnMemory } = require('../anas-v3/memory');
const { needsWebSearch, titleFrom } = require('../anas-v3/router');

const router = express.Router();
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'not-configured' }); // review P3: the server starts without an OpenAI key; AI answers fail until it is set
const MODEL = process.env.ANAS_V3_MODEL || 'gpt-5-mini';
const DAILY_LIMIT = Number(process.env.ANAS_V3_DAILY_LIMIT || 80);

function uuid() { return crypto.randomUUID(); }
function guestToken() { return crypto.randomBytes(32).toString('hex'); }
function hash(v) { return crypto.createHash('sha256').update(String(v || '')).digest('hex'); }
function safeEqual(a,b) { try { return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)); } catch { return false; } }
function tokenFrom(req) { return req.get('X-Anas-V3-Token') || req.body?.guestToken || req.query?.guestToken || ''; }
function owns(req, conv) {
  if (!conv) return false;
  if (req.user?.role === 'admin') return true;
  if (req.user?.id && conv.user_id === req.user.id) return true;
  const supplied = tokenFrom(req);
  return Boolean(supplied && conv.guest_token_hash && safeEqual(hash(supplied), conv.guest_token_hash));
}
function getConv(req, publicId) {
  const conv = db.prepare('SELECT * FROM anas_v3_conversations WHERE public_id=?').get(publicId);
  return owns(req, conv) ? conv : null;
}
function usageAllowed(req) {
  const identity = req.user?.id ? ['user_id = ?', req.user.id] : ['conversation_id IS NULL', null];
  if (!req.user?.id) return true;
  const row = db.prepare(`SELECT COUNT(*) count FROM anas_v3_messages m
    JOIN anas_v3_conversations c ON c.id=m.conversation_id
    WHERE c.user_id=? AND m.role='user' AND m.created_at >= datetime('now','-1 day')`).get(req.user.id);
  return Number(row?.count || 0) < DAILY_LIMIT;
}
function history(convId) {
  return db.prepare(`SELECT role,content FROM anas_v3_messages WHERE conversation_id=? ORDER BY id DESC LIMIT 30`).all(convId).reverse()
    .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
}
function sse(res, event, data) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }

router.get('/status', (req,res) => res.json({ ok:true, version:'3.0.0', modelConfigured:Boolean(process.env.OPENAI_API_KEY) }));

router.post('/conversations', (req,res) => {
  const locale = req.body?.locale === 'en' ? 'en' : 'ar';
  const publicId = uuid(); const plain = guestToken();
  db.prepare(`INSERT INTO anas_v3_conversations(public_id,user_id,guest_token_hash,locale) VALUES(?,?,?,?)`)
    .run(publicId, req.user?.id || null, req.user?.id ? null : hash(plain), locale);
  res.status(201).json({ conversationId: publicId, guestToken: req.user?.id ? null : plain, title: locale==='en'?'New conversation':'محادثة جديدة' });
});

router.get('/conversations', (req,res) => {
  if (!req.user?.id) return res.json({ conversations: [] });
  const rows = db.prepare(`SELECT public_id AS id,title,locale,updated_at FROM anas_v3_conversations
    WHERE user_id=? AND status='active' ORDER BY updated_at DESC LIMIT 100`).all(req.user.id);
  res.json({ conversations: rows });
});

router.get('/conversations/:id/messages', (req,res) => {
  const conv = getConv(req, req.params.id);
  if (!conv) return res.status(403).json({ error:'forbidden' });
  const rows = db.prepare(`SELECT id,role,content,sources_json,created_at FROM anas_v3_messages WHERE conversation_id=? ORDER BY id`).all(conv.id)
    .map(r => ({...r, sources: r.sources_json ? JSON.parse(r.sources_json) : []}));
  res.json({ conversation:{ id:conv.public_id,title:conv.title,locale:conv.locale }, messages:rows });
});

router.delete('/conversations/:id', (req,res) => {
  const conv = getConv(req, req.params.id);
  if (!conv) return res.status(403).json({ error:'forbidden' });
  db.prepare("UPDATE anas_v3_conversations SET status='archived',updated_at=datetime('now') WHERE id=?").run(conv.id);
  res.json({ ok:true });
});

router.post('/feedback', (req,res) => {
  const { messageId, rating, note } = req.body || {};
  if (![1,-1].includes(Number(rating))) return res.status(400).json({ error:'invalid_rating' });
  const msg = db.prepare(`SELECT m.id,c.* FROM anas_v3_messages m JOIN anas_v3_conversations c ON c.id=m.conversation_id WHERE m.id=?`).get(messageId);
  if (!msg || !owns(req,msg)) return res.status(403).json({ error:'forbidden' });
  db.prepare(`INSERT INTO anas_v3_feedback(message_id,user_id,rating,note) VALUES(?,?,?,?)
    ON CONFLICT(message_id,user_id) DO UPDATE SET rating=excluded.rating,note=excluded.note`).run(messageId,req.user?.id||null,Number(rating),note||null);
  res.json({ok:true});
});

router.post('/chat/stream', async (req,res) => {
  const message = String(req.body?.message || '').trim();
  const locale = req.body?.locale === 'en' ? 'en' : 'ar';
  if (!message) return res.status(400).json({ error:'missing_message' });
  if (message.length > 12000) return res.status(400).json({ error:'message_too_long' });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error:'not_configured', message:'خدمة أنس غير مهيأة بعد.' });
  if (!usageAllowed(req)) return res.status(429).json({ error:'daily_limit', message:'وصلت للحد اليومي المتاح. حاول لاحقًا.' });

  let conv = req.body?.conversationId ? getConv(req, req.body.conversationId) : null;
  let plainToken = tokenFrom(req) || null;
  if (!conv) {
    const publicId = uuid(); plainToken = req.user?.id ? null : guestToken();
    const info = db.prepare(`INSERT INTO anas_v3_conversations(public_id,user_id,guest_token_hash,locale,title) VALUES(?,?,?,?,?)`)
      .run(publicId, req.user?.id||null, plainToken ? hash(plainToken) : null, locale, titleFrom(message,locale));
    conv = db.prepare('SELECT * FROM anas_v3_conversations WHERE id=?').get(info.lastInsertRowid);
  }

  learnMemory(req.user?.id, message);
  db.prepare(`INSERT INTO anas_v3_messages(conversation_id,role,content) VALUES(?,?,?)`).run(conv.id,'user',message);
  if (conv.title === 'محادثة جديدة' || conv.title === 'New conversation') {
    db.prepare("UPDATE anas_v3_conversations SET title=?,updated_at=datetime('now') WHERE id=?").run(titleFrom(message,locale),conv.id);
  } else db.prepare("UPDATE anas_v3_conversations SET updated_at=datetime('now') WHERE id=?").run(conv.id);

  res.status(200);
  res.setHeader('Content-Type','text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control','no-cache, no-transform');
  res.setHeader('Connection','keep-alive');
  res.setHeader('X-Accel-Buffering','no');
  if (res.flushHeaders) res.flushHeaders();
  sse(res,'meta',{ conversationId:conv.public_id, guestToken:plainToken, title:titleFrom(message,locale) });

  const orbitContext = buildOrbitContext(message);
  const memoryContext = loadMemory(req.user?.id);
  const useWeb = needsWebSearch(message);
  const instructions = buildPersonality({ locale, orbitContext, memoryContext, currentPage:req.body?.pageUrl || '' });
  const input = history(conv.id);
  let full = ''; let responseId = null; let usage = null;

  try {
    const stream = await client.responses.create({
      model: MODEL,
      instructions,
      input,
      tools: useWeb ? [{ type:'web_search' }] : undefined,
      reasoning: { effort:'minimal' },
      max_output_tokens: 1400,
      stream: true
    });
    for await (const event of stream) {
      if (event.type === 'response.output_text.delta' && event.delta) {
        full += event.delta; sse(res,'delta',{ text:event.delta });
      } else if (event.type === 'response.completed') {
        responseId = event.response?.id || null; usage = event.response?.usage || null;
      } else if (event.type === 'response.failed') {
        throw new Error(event.response?.error?.message || 'response_failed');
      }
    }
    full = full.trim() || (locale === 'en' ? 'I could not complete the answer. Please try again.' : 'ما اكتمل الجواب، حاول مرة ثانية لو سمحت.');
    const saved = db.prepare(`INSERT INTO anas_v3_messages(conversation_id,role,content) VALUES(?,?,?)`).run(conv.id,'assistant',full);
    db.prepare(`INSERT INTO anas_v3_usage(user_id,conversation_id,model,input_tokens,output_tokens,used_web) VALUES(?,?,?,?,?,?)`)
      .run(req.user?.id||null,conv.id,MODEL,Number(usage?.input_tokens||0),Number(usage?.output_tokens||0),useWeb?1:0);
    sse(res,'done',{ messageId:saved.lastInsertRowid, responseId, usedWeb:useWeb });
  } catch (error) {
    console.error('[anas-v3 stream]', error);
    const fallback = locale === 'en' ? 'I ran into a temporary issue while preparing the answer. Please try again.' : 'صار خلل مؤقت وأنا أجهز الجواب. جرّب مرة ثانية لو سمحت.';
    if (!full) sse(res,'delta',{text:fallback});
    const saved = db.prepare(`INSERT INTO anas_v3_messages(conversation_id,role,content) VALUES(?,?,?)`).run(conv.id,'assistant',full || fallback);
    sse(res,'error',{ message:fallback, messageId:saved.lastInsertRowid });
  } finally { res.end(); }
});

module.exports = router;
