// fix118: the year's occasions (Islamic, Arab, Iraqi and world days). Islamic dates come from the
// Umm al-Qura calendar built into Node (Intl), so every year works without a table to update.
// Iraq may announce an Eid a day apart; the decoration covers several days around it.
// email: true  -> a greeting e-mail goes to every user on the morning of the day (occasionMailer.js)
// email: false -> the site decoration only.
const DAY = 86400000;
const TZ_OFFSET_MS = 3 * 3600000; // Baghdad, UTC+3 (no daylight saving)

// key, name, Islamic month/day (h) or Gregorian month/day (g), decoration days before/after,
// email, priority (higher wins when two fall on the same day), icon and greeting
const LIST = [
  { key: 'ramadan', h: [9, 1], before: 1, after: 3, email: true, pr: 8, icon: 'lantern', name: 'شهر رمضان المبارك', title: 'رمضان كريم', line: 'نسأل الله أن يجعله شهر خير وبركة عليك وعلى أهلك.' },
  { key: 'eid-fitr', h: [10, 1], before: 1, after: 3, email: true, pr: 10, icon: 'crescent', name: 'عيد الفطر المبارك', title: 'عيد فطر مبارك', line: 'كل عام وأنت بخير، وأيامك كلها أفراح ونجاح.' },
  { key: 'eid-adha', h: [12, 10], before: 1, after: 4, email: true, pr: 10, icon: 'crescent', name: 'عيد الأضحى المبارك', title: 'عيد أضحى مبارك', line: 'تقبّل الله طاعتكم، وكل عام وأنتم بألف خير.' },
  { key: 'hijri-new-year', h: [1, 1], before: 0, after: 1, email: true, pr: 7, icon: 'crescent', name: 'رأس السنة الهجرية', title: 'سنة هجرية مباركة', line: 'عام جديد مليء بالخير والعلم والإنجاز.' },
  { key: 'mawlid', h: [3, 12], before: 0, after: 1, email: true, pr: 7, icon: 'star', name: 'المولد النبوي الشريف', title: 'مولد نبوي شريف مبارك', line: 'كل عام وأنتم بخير بهذه المناسبة العطرة.' },
  { key: 'isra-miraj', h: [7, 27], before: 0, after: 0, email: false, pr: 4, icon: 'star', name: 'ذكرى الإسراء والمعراج', title: 'ذكرى الإسراء والمعراج' },
  { key: 'new-year', g: [1, 1], before: 1, after: 1, email: true, pr: 9, icon: 'fireworks', name: 'رأس السنة الميلادية', title: 'سنة سعيدة', line: 'نتمنى لك سنة جديدة مليانة نجاح وعلم وإنجازات.' },
  { key: 'christmas', g: [12, 25], before: 5, after: 5, email: true, pr: 9, icon: 'tree', name: 'عيد الميلاد المجيد ورأس السنة', title: 'ميلاد مجيد وسنة سعيدة', line: 'أطيب التهاني بعيد الميلاد المجيد، وكل عام وأنتم بخير.' },
  { key: 'teachers-day', g: [3, 1], before: 0, after: 0, email: false, pr: 3, icon: 'book', name: 'يوم المعلم', title: 'تحية لكل معلم في يوم المعلم' },
  { key: 'womens-day', g: [3, 8], before: 0, after: 0, email: false, pr: 3, icon: 'flower', name: 'يوم المرأة العالمي', title: 'تحية لكل امرأة في يومها العالمي' },
  { key: 'nowruz-mothers', g: [3, 21], before: 0, after: 1, email: true, pr: 6, icon: 'flower', name: 'عيد نوروز وعيد الأم', title: 'نوروز سعيد وعيد أم مبارك', line: 'كل عام وأمهاتنا بخير، وربيع جميل عليكم.' },
  { key: 'health-day', g: [4, 7], before: 0, after: 0, email: false, pr: 3, icon: 'heart', name: 'يوم الصحة العالمي', title: 'يوم الصحة العالمي' },
  { key: 'labour-day', g: [5, 1], before: 0, after: 0, email: false, pr: 2, icon: 'star', name: 'عيد العمال', title: 'تحية لكل عامل في عيد العمال' },
  { key: 'environment-day', g: [6, 5], before: 0, after: 0, email: false, pr: 2, icon: 'leaf', name: 'يوم البيئة العالمي', title: 'يوم البيئة العالمي' },
  { key: 'iraq-national-day', g: [10, 3], before: 0, after: 0, email: false, pr: 5, icon: 'star', name: 'اليوم الوطني العراقي', title: 'كل عام والعراق بخير' },
  { key: 'science-day', g: [11, 10], before: 0, after: 0, email: false, pr: 2, icon: 'atom', name: 'اليوم العالمي للعلوم', title: 'اليوم العالمي للعلوم' },
  { key: 'arabic-day', g: [12, 18], before: 0, after: 0, email: false, pr: 3, icon: 'book', name: 'اليوم العالمي للغة العربية', title: 'اليوم العالمي للغة العربية' },
];

const ICON = { lantern: '🏮', crescent: '🌙', star: '✨', fireworks: '🎆', tree: '🎄', book: '📚', flower: '🌸', heart: '💙', leaf: '🌿', atom: '🔬' };

// the Baghdad calendar day of a moment, as a UTC-midnight timestamp
function baghdadDay(ms) { const d = new Date(ms + TZ_OFFSET_MS); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }

const hijriFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
function hijriOf(dayMs) {
  const p = {}; for (const x of hijriFmt.formatToParts(new Date(dayMs + 12 * 3600000))) p[x.type] = x.value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

// every occasion whose main day falls in the Gregorian year y
const yearCache = new Map();
function occasionsOfYear(y) {
  if (yearCache.has(y)) return yearCache.get(y);
  const out = [];
  for (const o of LIST) if (o.g) out.push({ ...o, day: Date.UTC(y, o.g[0] - 1, o.g[1]) });
  for (let t = Date.UTC(y, 0, 1); t < Date.UTC(y + 1, 0, 1); t += DAY) {
    const h = hijriOf(t);
    for (const o of LIST) if (o.h && o.h[0] === h.m && o.h[1] === h.d) out.push({ ...o, day: t, hijriYear: h.y });
  }
  out.sort((a, b) => a.day - b.day);
  yearCache.set(y, out);
  return out;
}

const view = (o) => ({
  key: o.key, campaign: o.key + '-' + new Date(o.day).getUTCFullYear(), name: o.name, title: o.title, line: o.line || '',
  icon: o.icon, emoji: ICON[o.icon] || '✨', email: !!o.email, day: new Date(o.day).toISOString().slice(0, 10),
  from: new Date(o.day - o.before * DAY).toISOString().slice(0, 10), to: new Date(o.day + o.after * DAY).toISOString().slice(0, 10),
});

// the occasion the site shows today (the highest priority if two overlap), or null
function current(now = Date.now()) {
  const today = baghdadDay(now), y = new Date(today).getUTCFullYear();
  const all = [...occasionsOfYear(y - 1), ...occasionsOfYear(y), ...occasionsOfYear(y + 1)]
    .filter((o) => today >= o.day - o.before * DAY && today <= o.day + o.after * DAY);
  if (!all.length) return null;
  all.sort((a, b) => b.pr - a.pr || Math.abs(a.day - today) - Math.abs(b.day - today));
  return view(all[0]);
}

// the occasion whose greeting e-mail goes out today (from 09:00 Baghdad on its main day), or null
function mailDue(now = Date.now()) {
  const today = baghdadDay(now), y = new Date(today).getUTCFullYear();
  if (now + TZ_OFFSET_MS - today < 9 * 3600000) return null;
  const o = occasionsOfYear(y).filter((x) => x.email && x.day === today).sort((a, b) => b.pr - a.pr)[0];
  return o ? view(o) : null;
}

function upcoming(fromMs = Date.now(), n = 12) {
  const today = baghdadDay(fromMs), y = new Date(today).getUTCFullYear();
  return [...occasionsOfYear(y), ...occasionsOfYear(y + 1)].filter((o) => o.day >= today).slice(0, n).map(view);
}

module.exports = { current, mailDue, upcoming, occasionsOfYear, baghdadDay, ICON };
