'use strict';

const MAX_BUBBLE_CHARS = 26;

function normalize(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ');
}

function honorific(profile = {}) {
  const title = normalize(profile.title || '');
  const gender = normalize(profile.gender || '');

  if (/دكتور|د\.؟|doctor|dr/.test(title)) {
    return gender === 'female' ? 'دكتورة' : gender === 'male' ? 'دكتور' : 'دكتور';
  }

  if (gender === 'female') return 'ستنا العزيزة';
  if (gender === 'male') return 'أستاذنا العزيز';
  return 'حضرتكم';
}

function socialReply(message, profile = {}) {
  const q = normalize(message);
  const knownGender = ['male', 'female'].includes(normalize(profile.gender));
  const address = honorific(profile);

  if (/^(السلام عليكم|سلام عليكم|السلام|سلام)$/.test(q)) {
    if (!knownGender) return ['وعليكم السلام', 'أهلًا بحضرتكم'];
    return [`أهلًا ${address}`, 'شلونكم اليوم؟'];
  }

  if (/^(هلا|هلو|مرحبا|مرحبا بيك|اهلا|هاي|hello|hi)$/.test(q)) {
    if (!knownGender) return ['أهلًا بحضرتكم', 'شلونكم اليوم؟'];
    return [`أهلًا ${address}`, 'شلونكم اليوم؟'];
  }

  if (/^(شلونك|شخبارك|كيفك|كيف حالك|اخبارك)$/.test(q)) {
    return ['بخير إذا حضرتكم بخير', 'شلونكم أنتم؟'];
  }

  if (/^(صباح الخير|صباح النور)$/.test(q)) {
    return ['صباح النور', 'يومكم سعيد'];
  }

  if (/^(مساء الخير|مساء النور)$/.test(q)) {
    return ['مساء النور', 'مساؤكم هادئ'];
  }

  if (/^(شكرا|شكراً|ممنون|تسلم|تسلمين|اشكرك|أشكرك)$/.test(q)) {
    return ['العفو منكم', 'هذا واجبنا'];
  }

  if (/^(الله يسلمك|الله يسلمج|يسلمك|يسلمج)$/.test(q)) {
    return ['الله يسلمكم'];
  }

  const compact = q.replace(/\s/g, '');
  if (compact.includes('😂') || compact.includes('🤣') || /^ه{2,}$/.test(compact)) {
    return ['يديم الضحكة يا رب'];
  }

  return null;
}

function splitLongToken(token, maxChars) {
  if (token.length <= maxChars) return [token];
  const chunks = [];
  for (let i = 0; i < token.length; i += maxChars) {
    chunks.push(token.slice(i, i + maxChars));
  }
  return chunks;
}

function splitIntoBubbles(text, maxChars = MAX_BUBBLE_CHARS) {
  const clean = String(text || '')
    .replace(/\r/g, '')
    .replace(/\|\|\|/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();

  if (!clean) return [];

  const sentences = clean
    .split(/(?<=[.!؟])\s+|\n+/u)
    .map(x => x.trim())
    .filter(Boolean);

  const result = [];

  for (const sentence of sentences) {
    const words = sentence.split(/\s+/).filter(Boolean);
    let current = '';

    for (const originalWord of words) {
      const wordParts = splitLongToken(originalWord, maxChars);
      for (const word of wordParts) {
        const candidate = current ? `${current} ${word}` : word;
        if (candidate.length <= maxChars) {
          current = candidate;
        } else {
          if (current) result.push(current);
          current = word;
        }
      }
    }

    if (current) result.push(current);
  }

  return result.filter(Boolean);
}

function clarificationReply(locale = 'ar') {
  if (locale === 'en') {
    return ['Could you clarify?', 'What do you need exactly?'];
  }
  return ['ممكن توضحون أكثر؟', 'شنو المطلوب بالضبط؟'];
}

module.exports = {
  MAX_BUBBLE_CHARS,
  socialReply,
  splitIntoBubbles,
  clarificationReply,
};
