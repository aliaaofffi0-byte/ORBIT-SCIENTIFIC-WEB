'use strict';
/* fix95: understand a journal request written in any Arabic dialect (or English), e.g.
 *   "اريد مجلة Q1 بالطب البيطري بدون رسوم"   "ابي مجله سكوبس عن تلوث المياه بالعراق"
 *   "بدي مجلة مفتوحة بالصيدلة الربع الثاني"   "free open access journal in fisheries"
 * into filters (quartile, no APC, open access, Scopus/DOAJ, country) and English subject words.
 * Pure rules, no outside service: fast, private, and the same answer every time. */

function norm(s) {
  return String(s || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')         // tashkeel, tatweel
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .toLowerCase()
    .replace(/[،,؛;:!?؟.()"'«»\-_/\\]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

// Arabic subject words (normalised) -> English words found in journal titles / subjects / scope.
const SUBJECTS = [
  [['طب بيطري', 'الطب البيطري', 'بيطري', 'بيطريه', 'بيطره', 'البيطره', 'البيطري', 'حيوانات', 'الحيوان', 'حيوان'], ['veterinary', 'animal']],
  [['معلوماتيه حيويه', 'المعلوماتيه الحيويه', 'بايوانفورماتكس', 'بايو انفورماتكس', 'بايوانفورماتيك'], ['bioinformatics', 'computational biology']],
  [['معادن ثقيله', 'المعادن الثقيله', 'عناصر ثقيله'], ['heavy metal']],
  [['اسماك', 'الاسماك', 'سمك', 'سماك', 'الثروه السمكيه'], ['fish', 'fisheries', 'aquaculture']],
  [['مصايد', 'مصائد'], ['fisheries']],
  [['استزراع مائي', 'الاستزراع المائي'], ['aquaculture']],
  [['مياه', 'المياه', 'مائي', 'مائيه', 'الماء', 'ماء'], ['water', 'aquatic', 'hydro']],
  [['انهار', 'الانهار', 'نهر'], ['river', 'freshwater']],
  [['بحار', 'البحار', 'بحري', 'بحريه'], ['marine', 'ocean']],
  [['بيئه', 'البيئه', 'بيئي', 'بيئيه'], ['environment', 'ecology']],
  [['تلوث', 'التلوث'], ['pollution', 'contamination']],
  [['سموم', 'السموم', 'سميه'], ['toxicology', 'toxic']],
  [['طب الاسنان', 'اسنان', 'الاسنان'], ['dental', 'dentistry', 'oral']],
  [['صيدله', 'الصيدله', 'ادويه', 'الادويه', 'دواء'], ['pharmacy', 'pharmaceutical', 'pharmacology', 'drug']],
  [['تمريض', 'التمريض'], ['nursing']],
  [['صحه عامه', 'الصحه العامه'], ['public health']],
  [['اوبيه', 'الاوبيه', 'وبائيات'], ['epidemiology']],
  [['احياء مجهريه', 'الاحياء المجهريه', 'مايكروبايولوجي', 'ميكروبيولوجي', 'بكتريا', 'البكتريا', 'بكتيريا', 'جراثيم'], ['microbiology', 'bacteria', 'microbial']],
  [['فيروسات', 'الفيروسات', 'فايروسات'], ['virology', 'virus']],
  [['طفيليات', 'الطفيليات'], ['parasitology', 'parasite']],
  [['مناعه', 'المناعه'], ['immunology']],
  [['مقاومه', 'المقاومه', 'مقاومه المضادات'], ['resistance', 'antimicrobial']],
  [['وراثه', 'الوراثه', 'جينات', 'الجينات', 'جيني', 'جينوم'], ['genetics', 'genomics', 'gene']],
  [['امراض', 'الامراض', 'علم الامراض', 'باثولوجي'], ['pathology', 'disease']],
  [['انسجه', 'الانسجه', 'نسيجي'], ['histology', 'tissue']],
  [['تشريح', 'التشريح'], ['anatomy']],
  [['فسلجه', 'الفسلجه', 'فيزيولوجيا', 'فسيولوجيا'], ['physiology']],
  [['كيمياء حياتيه', 'الكيمياء الحياتيه', 'كيمياء حيويه', 'بايوكيمستري'], ['biochemistry']],
  [['كيمياء', 'الكيمياء', 'كيميائي'], ['chemistry']],
  [['احياء', 'الاحياء', 'بايولوجي', 'علوم الحياه'], ['biology', 'biological', 'life sciences']],
  [['نبات', 'النبات', 'نباتات'], ['plant', 'botany']],
  [['زراعه', 'الزراعه', 'زراعي'], ['agriculture', 'agricultural', 'crop']],
  [['غذاء', 'الغذاء', 'اغذيه', 'تغذيه', 'التغذيه'], ['food', 'nutrition']],
  [['سرطان', 'السرطان', 'اورام', 'الاورام'], ['cancer', 'oncology', 'tumor']],
  [['قلب', 'القلب'], ['cardiology', 'cardiac', 'heart']],
  [['اعصاب', 'الاعصاب', 'دماغ'], ['neuro', 'neuroscience']],
  [['جراحه', 'الجراحه'], ['surgery', 'surgical']],
  [['اطفال', 'الاطفال'], ['pediatric', 'paediatric', 'child']],
  [['نسائيه', 'توليد', 'نساء'], ['obstetrics', 'gynecology', 'women']],
  [['جلديه', 'جلد'], ['dermatology', 'skin']],
  [['عيون', 'العيون'], ['ophthalmology', 'eye', 'vision']],
  [['اشعه', 'الاشعه', 'تصوير طبي'], ['radiology', 'imaging']],
  [['تخدير', 'التخدير'], ['anesthesia', 'anaesthesia']],
  [['مختبر', 'المختبر', 'تحليلات', 'التحليلات المرضيه'], ['laboratory', 'clinical']],
  [['طب', 'الطب', 'طبي', 'طبيه', 'الطبيه', 'صحه', 'الصحه', 'صحي'], ['medicine', 'medical', 'health']],
  [['ذكاء اصطناعي', 'الذكاء الاصطناعي'], ['artificial intelligence', 'machine learning']],
  [['حاسوب', 'الحاسوب', 'حاسبات', 'كمبيوتر', 'برمجه', 'معلوماتيه'], ['computer', 'computing', 'informatics', 'software']],
  [['هندسه', 'الهندسه'], ['engineering']],
  [['فيزياء', 'الفيزياء'], ['physics']],
  [['رياضيات', 'الرياضيات'], ['mathematics', 'mathematical']],
  [['احصاء', 'الاحصاء'], ['statistics']],
  [['اقتصاد', 'الاقتصاد'], ['economics', 'economy']],
  [['اداره', 'الاداره', 'اداره اعمال'], ['management', 'business']],
  [['تسويق', 'التسويق'], ['marketing']],
  [['تربيه', 'التربيه', 'تعليم', 'التعليم'], ['education', 'teaching']],
  [['علم النفس', 'نفسي', 'نفسيه'], ['psychology', 'mental']],
  [['قانون', 'القانون'], ['law', 'legal']],
  [['لغه', 'اللغه', 'لسانيات'], ['language', 'linguistics']],
];

const COUNTRIES = [
  [['العراق', 'عراق', 'عراقيه', 'عراقي'], 'Iraq'], [['مصر', 'مصريه'], 'Egypt'], [['السعوديه', 'سعوديه'], 'Saudi Arabia'],
  [['الامارات', 'اماراتيه'], 'United Arab Emirates'], [['الاردن', 'اردنيه'], 'Jordan'], [['الكويت'], 'Kuwait'], [['قطر'], 'Qatar'],
  [['البحرين'], 'Bahrain'], [['عمان', 'سلطنه عمان'], 'Oman'], [['لبنان'], 'Lebanon'], [['سوريا', 'سوريه'], 'Syria'],
  [['فلسطين'], 'Palestine'], [['ليبيا'], 'Libya'], [['تونس'], 'Tunisia'], [['الجزاير', 'الجزائر'], 'Algeria'], [['المغرب'], 'Morocco'],
  [['السودان'], 'Sudan'], [['اليمن'], 'Yemen'], [['تركيا', 'تركيه'], 'Turkey'], [['ايران', 'ايرانيه'], 'Iran'],
  [['باكستان'], 'Pakistan'], [['الهند', 'هنديه'], 'India'], [['ماليزيا'], 'Malaysia'], [['اندونيسيا'], 'Indonesia'],
  [['الصين', 'صينيه'], 'China'], [['اليابان'], 'Japan'], [['كوريا'], 'Korea'], [['بريطانيا', 'انكلترا', 'انجلترا', 'المملكه المتحده'], 'United Kingdom'],
  [['امريكا', 'اميركا', 'الولايات المتحده', 'امريكيه'], 'United States'], [['كندا'], 'Canada'], [['المانيا', 'الالمانيه'], 'Germany'],
  [['فرنسا'], 'France'], [['ايطاليا'], 'Italy'], [['اسبانيا'], 'Spain'], [['هولندا'], 'Netherlands'], [['سويسرا'], 'Switzerland'],
  [['روسيا'], 'Russia'], [['استراليا'], 'Australia'], [['البرازيل'], 'Brazil'], [['بولندا'], 'Poland'], [['رومانيا'], 'Romania'],
];

// words that carry no meaning for the search, in many dialects
const STOP = new Set(('اريد اريده ابي ابغي ابغا بدي بدّي عايز عاوز احتاج محتاج نريد نبي ممكن لو سمحت رجاء رجاءا ارجو دورلي دوري لي ابحث ابحثلي ' +
  'وين فين شلون كيف شنو شو ايش وش شي اي اي اشي اكو هل في فيه بيه بيها عن حول تخص يخص بمجال مجال المجال اختصاص بتخصص تخصص التخصص مختصه مختص ' +
  'مجله مجلات المجله المجلات جورنال journal journals انشر انشرها اقدر اكدر يقبل تقبل للنشر نشر النشر بحث بحثي البحث ابحاث اوراق ورقه مقال مقالات ' +
  'من على علي الى الي مع او و ب ال يا بس فقط عدها عندها يكون تكون تكون كون زين حلو جيده جيد قويه قوي مو مش ما غير بدون ' +
  'in on of for the a an and or with about to at by please find me want need i').split(' '));

const VARS = (w) => [w, 'ب' + w, 'و' + w, 'ل' + w, 'وب' + w];
const hasAny = (t, w) => VARS(w).find((v) => has(t, v));
// the word lists are written plainly; normalise them the same way as the query
SUBJECTS.forEach((row) => { row[0] = row[0].map(norm); });
COUNTRIES.forEach((row) => { row[0] = row[0].map(norm); });
const has = (t, w) => new RegExp('(^|\\s)' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\s|$)').test(t);
const cut = (t, w) => t.replace(new RegExp('(^|\\s)' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\s|$)', 'g'), ' ');

function parse(raw) {
  let t = ' ' + norm(raw) + ' ';
  const out = { terms: [], labels: [], unknown: [] };
  // prefixes stuck to words: "بالطب" "بالعراق" "والبيئه" -> "الطب" "العراق" "البيئه"
  t = t.replace(/(\s)(?:وب|ب|و|ل|ف)(ال[\u0621-\u064a]{2,})/g, '$1$2');

  // quartile
  const qm = t.match(/\bq\s?([1-4])\b/) || t.match(/(?:^|\s)(?:كيو|كو)\s?([1-4]|ون|وان|تو|ثري|فور)(?=\s|$)/);
  let quart = qm ? ({ 'ون': 1, 'وان': 1, 'تو': 2, 'ثري': 3, 'فور': 4 }[qm[1]] || Number(qm[1])) : 0;
  const ord = [[1, ['الاول', 'اول', 'الاولي', 'واحد']], [2, ['الثاني', 'ثاني', 'اثنين']], [3, ['الثالث', 'ثالث', 'ثلاثه']], [4, ['الرابع', 'رابع', 'اربعه']]];
  if (!quart && /(ربع|الربع|رتبه|تصنيف|كوارتايل|quartile)/.test(t)) for (const [n, ws] of ord) if (ws.some((w) => has(t, w))) { quart = n; break; }
  if (!quart && /(افضل|اقوى|اعلى|قويه جدا|عاليه|مرموقه|top)/.test(t) && /(مجل|journal)/.test(t)) quart = 1;
  if (quart) { out.quartile = 'Q' + quart; out.labels.push('Q' + quart); }
  t = t.replace(/\bq\s?[1-4]\b/g, ' ').replace(/(?:^|\s)(?:كيو|كو)\s?([1-4]|ون|وان|تو|ثري|فور)(?=\s|$)/g, ' ');
  ['الربع', 'ربع', 'كوارتايل', 'quartile', 'رتبه', 'تصنيف', 'افضل', 'اقوى', 'اعلى', 'عاليه', 'مرموقه', 'top', 'الاول', 'اول', 'الاولي', 'الثاني', 'ثاني', 'الثالث', 'ثالث', 'الرابع', 'رابع'].forEach((w) => { t = cut(t, w); });

  // no fees
  if (/(بدون|بلا|بلاش|ببلاش|من غير|مو|ما بيها|ما يحتاج)\s*(رسوم|فلوس|مبلغ|دفع|اجور|apc)|مجانيه|مجاني|ببلاش|بلاش|free|no apc|without apc|no fee/.test(t)) {
    out.noApc = true; out.labels.push('بدون رسوم نشر');
    t = t.replace(/(بدون|بلا|من غير|ما بيها|ما يحتاج)\s*(رسوم|فلوس|مبلغ|دفع|اجور|apc)|مجانيه|مجاني|ببلاش|بلاش|\bfree\b|no apc|without apc|no fee|\bapc\b|رسوم/g, ' ');
  }
  // open access
  if (/(وصول مفتوح|الوصول المفتوح|مفتوحه|مفتوح|اوبن اكسس|open access|\boa\b)/.test(t)) {
    out.openAccess = true; out.labels.push('وصول مفتوح');
    t = t.replace(/(وصول مفتوح|الوصول المفتوح|مفتوحه|مفتوح|اوبن اكسس|open access|\boa\b)/g, ' ');
  }
  // indexing
  if (/(سكوبس|سكوبص|سكوب|scopus)/.test(t)) { out.indexing = 'scopus'; out.labels.push('Scopus'); t = t.replace(/(سكوبس|سكوبص|سكوب|scopus|مفهرسه|فهرسه|مصنفه)/g, ' '); }
  else if (/(دواج|doaj)/.test(t)) { out.indexing = 'doaj'; out.labels.push('DOAJ'); t = t.replace(/(دواج|doaj)/g, ' '); }

  // country (longest names first)
  outer: for (const [names, en] of COUNTRIES) for (const n of names.slice().sort((a, b) => b.length - a.length)) { const v = hasAny(t, n); if (v) { out.country = en; out.labels.push(en); t = cut(t, v); break outer; } }
  if (!out.country) { const m = t.match(/\b(iraq|egypt|jordan|turkey|iran|india|malaysia|germany|france|italy|spain|china|japan|uk|usa)\b/); if (m) { out.country = { uk: 'United Kingdom', usa: 'United States' }[m[1]] || m[1][0].toUpperCase() + m[1].slice(1); out.labels.push(out.country); t = cut(t, m[1]); } }

  // subjects: longest phrase first so "طب بيطري" wins over "طب"
  const phrases = [];
  SUBJECTS.forEach(([ar, en], i) => ar.forEach((p) => phrases.push([p, i])));
  phrases.sort((a, b) => b[0].length - a[0].length);
  const used = new Set();
  for (const [p, i] of phrases) {
    const v = hasAny(t, p);
    if (v) { t = cut(t, v); if (!used.has(i)) { used.add(i); out.terms.push(SUBJECTS[i][1]); out.labels.push(SUBJECTS[i][1][0]); } }
  }
  // what is left: English words become subject words, unknown Arabic words are reported back
  t.split(' ').filter(Boolean).forEach((w) => {
    if (STOP.has(w)) return;
    if (/^[a-z][a-z0-9+-]{2,}$/.test(w)) { out.terms.push([w]); out.labels.push(w); return; }
    if (/^[\u0621-\u064a]{2,}$/.test(w)) out.unknown.push(w);
  });
  out.understood = !!(out.terms.length || out.quartile || out.noApc || out.openAccess || out.indexing || out.country);
  return out;
}

// A query that is clearly one journal name or an ISSN is searched as before.
function looksNatural(q) {
  const s = String(q || '').trim();
  if (!s) return false;
  if (/^\d{4}-?\d{3}[\dxX]$/.test(s)) return false;
  if (/[\u0600-\u06ff]/.test(s)) return true;           // any Arabic: understand it
  return /\b(q[1-4]|free|open access|no apc|scopus|doaj|journals?\s+(in|on|about|for))\b/i.test(s);
}

module.exports = { parse, looksNatural, norm };
