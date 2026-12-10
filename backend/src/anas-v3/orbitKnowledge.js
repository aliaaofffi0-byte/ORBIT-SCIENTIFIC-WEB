'use strict';

const fs = require('fs');
const path = require('path');
const db = require('../db/connection');

const SAFE_TABLES = [
  'courses', 'instructors', 'membership_tiers', 'anas_knowledge', 'articles',
  'scientific_trips', 'competitions', 'research_experts', 'research_services',
  'settings'
];
const SECRET = /(password|secret|token|api[_-]?key|smtp|private|hash|cookie|session)/i;
let cache = { at: 0, records: [] };

function tableExists(name) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
}

function normalize(value) {
  return String(value || '').toLowerCase()
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function tokens(value) {
  const stop = new Set(['من','في','على','الى','إلى','عن','شنو','هذا','هذه','هاي','اريد','أريد','ممكن','the','and','for','what','how']);
  return [...new Set(normalize(value).split(' ').filter(x => x.length > 1 && !stop.has(x)))];
}

function safeObject(table, row) {
  const out = {};
  for (const [key, value] of Object.entries(row || {})) {
    if (SECRET.test(key) || (table !== 'settings' && /(phone|whatsapp|email|mobile|iban|account_number|national_id|address)/i.test(key)) || value === null || value === undefined || value === '') continue;
    if (table === 'settings' && SECRET.test(String(row.key || ''))) continue;
    out[key] = typeof value === 'string' ? value.slice(0, 1800) : value;
  }
  return out;
}

function databaseRecords() {
  const records = [];
  for (const table of SAFE_TABLES) {
    if (!tableExists(table)) continue;
    try {
      const rows = db.prepare(`SELECT * FROM "${table}" LIMIT 250`).all().filter(r => !(table === 'courses' && r.status && r.status !== 'active'));
      rows.forEach((row, i) => {
        const clean = safeObject(table, row);
        const text = Object.entries(clean).map(([k,v]) => `${k}: ${v}`).join(' | ');
        if (text) records.push({ source: `Orbit:${table}`, id: clean.id || clean.code || i, type: table, text, norm: normalize(text) });
      });
    } catch (error) {
      console.error(`[anas-v3 knowledge:${table}]`, error.message);
    }
  }
  return records;
}

function stripHtml(html) {
  return String(html || '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ')
    .replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&')
    .replace(/\s+/g,' ').trim();
}

function pageRecords() {
  const roots = [path.resolve(__dirname, '../../../frontend'), '/var/www/html'];
  const root = roots.find(p => fs.existsSync(p));
  if (!root) return [];
  try {
    return fs.readdirSync(root).filter(n => n.endsWith('.html')).slice(0, 80).map(name => {
      const p = path.join(root, name); const stat = fs.statSync(p);
      if (!stat.isFile() || stat.size > 2_000_000) return null;
      const text = stripHtml(fs.readFileSync(p, 'utf8')).slice(0, 15000);
      return text ? { source:`OrbitPage:${name}`, id:name, type:'page', text, norm:normalize(text) } : null;
    }).filter(Boolean);
  } catch (error) { console.error('[anas-v3 pages]', error.message); return []; }
}

function allRecords() {
  if (Date.now() - cache.at < 60_000 && cache.records.length) return cache.records;
  cache = { at: Date.now(), records: [...databaseRecords(), ...pageRecords()] };
  return cache.records;
}

function buildOrbitContext(query) {
  const qTokens = tokens(query);
  const records = allRecords().map(r => {
    let score = qTokens.reduce((s,t) => s + (r.norm.includes(t) ? (t.length > 4 ? 6 : 3) : 0), 0);
    const q = normalize(query);
    if (/(كورس|دوره|دورة|تدريب|course)/i.test(q) && r.type === 'courses') score += 15;
    if (/(مدرب|استاذ|دكتور|trainer|instructor)/i.test(q) && r.type === 'instructors') score += 15;
    if (/(عضويه|باقة|اشتراك|membership)/i.test(q) && r.type === 'membership_tiers') score += 15;
    if (/(بحث|نشر|مختبر|باحث|research|lab)/i.test(q) && /research|anas_knowledge|page/.test(r.type)) score += 12;
    return { ...r, score };
  }).filter(r => r.score > 0).sort((a,b) => b.score - a.score).slice(0, 25);

  return records.map((r,i) => `[${i+1}] ${r.source}\n${r.text}`).join('\n\n').slice(0, 30000);
}

module.exports = { buildOrbitContext };
