'use strict';

function needsWebSearch(message) {
  const q = String(message || '').toLowerCase();
  return /(اليوم|حاليا|حالياً|احدث|أحدث|202[5-9]|موعد التقديم|شروط القبول|تصنيف|ranking|deadline|latest|current|now|منحه|منحة|جامعة|journal indexed|scopus|web of science|impact factor|quartile|q1|q2|q3|q4)/i.test(q);
}
function titleFrom(text, locale='ar') {
  const clean = String(text || '').replace(/\s+/g,' ').trim();
  if (!clean) return locale === 'en' ? 'New conversation' : 'محادثة جديدة';
  return clean.slice(0, 60) + (clean.length > 60 ? '…' : '');
}
module.exports = { needsWebSearch, titleFrom };
