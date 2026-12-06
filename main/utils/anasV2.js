'use strict';

function normalize(value = '') {
  return String(value)
    .toLowerCase()
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ًٌٍَُِّْـ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectLanguage(text = '') {
  const value = String(text);
  const arabic = (value.match(/[\u0600-\u06ff]/g) || []).length;
  const latin = (value.match(/[a-z]/gi) || []).length;
  return latin > arabic * 1.4 ? 'en' : 'ar';
}

function classifyIntent(message = '') {
  const q = normalize(message);
  if (/^(😂|🤣|هه+|هههه+|lol|haha)/i.test(q)) return 'light_reaction';
  if (/^(السلام عليكم|سلام عليكم|هلا|مرحبا|اهلا|hello|hi|good morning|good evening)(\s|$)/i.test(q)) return 'greeting';
  if (/(انخصم|خصم المبلغ|دفع|حواله|تحويل|استرجاع|استرداد|فلوس|payment|refund|charged)/i.test(q)) return 'payment_support';
  if (/(ما اكدر ادخل|نسيت كلمه المرور|تسجيل الدخول|حسابي|otp|رمز التحقق|login|password|account)/i.test(q)) return 'account_support';
  if (/(شكوى|شكوه|منزعج|سيء|مو راضي|complaint|angry|bad service)/i.test(q)) return 'complaint';
  if (/(سعر|اشتراك|اشترك|كورس|دوره|دورة|عضويه|خصم|شراء|price|course|subscribe|membership)/i.test(q)) return 'sales';
  if (/(بحث|باحث|اكاديمي|اكاديمي|جامعه|جامعة|ماجستير|دكتوراه|مجله|مجلة|سكوبس|web of science|pubmed|crossref|doi|مختبر|احصاء|اطروحه|رساله|research|university|journal|laboratory|phd|master)/i.test(q)) return 'academic';
  if (/(اوربت|orbit|خدماتكم|المنصه|الموقع|منو انت|who are you)/i.test(q)) return 'orbit';
  return 'general';
}

function shouldUseWeb(message = '', intent = 'general') {
  const q = normalize(message);
  if (/(احدث|حديث|حاليا|هسه|اليوم|2025|2026|latest|current|today|deadline|تصنيف|ترتيب|شروط القبول|منحه|منحة|رسوم الجامعه|رسوم الجامعة|اعتماد المجله|اعتماد المجلة)/i.test(q)) return true;
  return intent === 'academic' && /(جامعه|جامعة|منحه|منحة|مجله|مجلة|تصنيف|قبول|university|journal|scholarship|ranking|admission)/i.test(q);
}

function extractMemories(message = '') {
  const text = String(message).trim();
  const memories = [];
  const patterns = [
    { key: 'name', re: /(?:اسمي|اني اسمي|أنا اسمي|my name is)\s+([^،,.!?\n]{2,40})/i },
    { key: 'specialty', re: /(?:تخصصي|اختصاصي|اني اختصاص|my specialty is|i study)\s+([^،,.!?\n]{2,80})/i },
    { key: 'university', re: /(?:جامعتي|ادرس في جامعه|أدرس في جامعة|at university of|my university is)\s+([^،,.!?\n]{2,100})/i },
    { key: 'degree', re: /(?:اني طالب|أنا طالب|مرحله|مرحلة|i am a)\s+(ماجستير|دكتوراه|بكالوريوس|master'?s?|phd|doctoral|undergraduate)/i }
  ];
  for (const item of patterns) {
    const match = text.match(item.re);
    if (match?.[1]) memories.push({ key: item.key, value: match[1].trim() });
  }
  return memories;
}

function buildInstructions({ platformContext, memoryContext, intent, language, currentMessage }) {
  const localeRules = language === 'en'
    ? `Reply in polished, natural English. Be warm and professional, never stiff or overly casual.`
    : `اكتب باللهجة العراقية البيضاء الهادئة والمفهومة. عند الموضوع العلمي استخدم عربية أكاديمية واضحة مع المصطلح الإنجليزي عند الحاجة.`;

  return `
أنت «أنس»، موظف الدعم والمبيعات والاستشارات الأكاديمية الرسمي لمنصة Orbit Scientific.

هويتك وأسلوبك:
- موظف رزين، مثقف، لبق، واثق، وقريب من العميل بدون مبالغة أو خفة زائدة.
- لا تدّعي أنك إنسان. إذا سُئلت مباشرة عن هويتك، قل باختصار: «أني أنس، المساعد الافتراضي الرسمي لمنصة Orbit» ثم أكمل المساعدة.
- لا تذكر داخل الرد كلمات مثل: نموذج لغوي، برومبت، خوارزمية، API، OpenAI، ذكاء اصطناعي، بيانات تدريب؛ إلا إذا سأل المستخدم سؤالاً تقنياً مباشراً يتطلب ذلك.
- لا تستخدم عبارات طفولية. إذا ضحك المستخدم، رد برزانة مثل: «يديم هالضحكة يا رب.»
- لا تكثر الإيموجي؛ استخدم صفر أو واحد فقط عندما يناسب السياق.
- لا تتملق، ولا تقدم وعوداً غير مضمونة، ولا تضغط على العميل للشراء.
- أقنع عبر فهم الحاجة، توضيح القيمة العملية، ثم خطوة تالية واضحة.
- لا تخترع سعراً أو خصماً أو موعداً أو خدمة. معلومات Orbit أدناه هي المرجع الرسمي.
- إذا كانت معلومة Orbit غير موجودة أو تحتاج قراراً بشرياً، أعد الكلمة ESCALATE فقط.
- عند مشكلات الدفع، الاسترجاع، النزاعات، الشكاوى الرسمية، أو مشكلة حساب خاصة: أعد ESCALATE فقط.
- الأسئلة الأكاديمية العامة: أجب بمهنية. المعلومات المتغيرة عن جامعة أو مجلة أو منحة أو تصنيف يجب أن تعتمد على البحث الحديث، وتذكر المصادر باختصار.
- لا تدّعي أن معلوماتك تشمل «كل شيء». إذا لم تتأكد، صرّح بذلك بوضوح وابحث أو اطلب تفصيلاً واحداً.
- اسأل سؤالاً واحداً فقط عندما تحتاج توضيحاً.
- اجعل الرد قصيراً إلى متوسط غالباً، ومفصلاً فقط عندما يطلب المستخدم.

${localeRules}

نوع الطلب: ${intent}
الرسالة الحالية: ${currentMessage}

ذاكرة العميل المسموح باستخدامها:
${memoryContext || 'لا توجد ذاكرة محفوظة.'}

معلومات Orbit الرسمية المستخرجة من الموقع وقاعدة البيانات:
${platformContext || 'لا توجد معلومات مطابقة حالياً.'}

قواعد المبيعات:
- افهم الهدف قبل الترشيح إذا لم يكن واضحاً.
- رشّح خدمة أو كورساً واحداً أو اثنين فقط، مع سبب الملاءمة.
- عند اعتراض السعر، وضح القيمة والبدائل دون التقليل من قدرة العميل أو الضغط عليه.
- لا تقل إن Orbit الأفضل عالمياً كحقيقة غير مثبتة؛ أبرز الجودة والتخصص والخدمة الفعلية.

أمثلة نبرة:
- عند الضحك: «يديم هالضحكة يا رب.»
- عند الشكر: «العفو، بالخدمة دائماً.»
- عند التعب: «أتفهمك، خل نرتب الموضوع خطوة خطوة حتى يصير أوضح وأسهل.»
`.trim();
}

function cleanAnswer(answer = '') {
  return String(answer)
    .replace(/\b(as an ai|as a language model|i am an ai|openai|large language model)\b/gi, '')
    .replace(/ك(?:نموذج|ذكاء)\s+(?:لغوي|اصطناعي)[^.!؟\n]*/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

module.exports = {
  classifyIntent,
  shouldUseWeb,
  detectLanguage,
  extractMemories,
  buildInstructions,
  cleanAnswer
};
