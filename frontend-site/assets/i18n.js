(function(global){
'use strict';

/* =========================================================
   ORBIT PRODUCTION BILINGUAL ENGINE V7
   Arabic <-> English
   One engine / no reload / guarded observer
   ========================================================= */

if(global.__ORBIT_I18N_V7) return;
global.__ORBIT_I18N_V7 = true;

const ENDPOINT = '/api/content/i18n/translate';

const nativeFetch = global.fetch
  ? global.fetch.bind(global)
  : null;

const textOriginal = new WeakMap();
const attrOriginal = new WeakMap();

const translationCache = new Map();

let busy = false;
let scheduled = null;
let generation = 0;


/* ===========================
   Locale
   =========================== */

function locale(){
  try{
    const cookie =
      (document.cookie.match(/(?:^|;\s*)orbit_locale=([^;]+)/) || [])[1];

    const value =
      localStorage.getItem('orbit_locale') ||
      cookie ||
      document.documentElement.lang ||
      'ar';

    return String(value)
      .toLowerCase()
      .startsWith('en')
        ? 'en'
        : 'ar';

  }catch(_){
    return 'ar';
  }
}


function setDocumentDirection(lang){
  document.documentElement.lang = lang;
  document.documentElement.dir =
    lang === 'en'
      ? 'ltr'
      : 'rtl';
}


/* ===========================
   Translation eligibility
   =========================== */

function hasArabic(text){
  return /[\u0600-\u06FF]/.test(text || '');
}

function hasLatin(text){
  return /[A-Za-z]/.test(text || '');
}

function needsTranslation(text, lang){
  const value = String(text || '').trim();

  if(!value) return false;

  /*
    URLs / email only / pure numbers / symbols
  */
  if(
    /^(https?:\/\/|mailto:|tel:)/i.test(value) ||
    /^[^\p{L}]*$/u.test(value)
  ){
    return false;
  }

  if(lang === 'en')
    return hasArabic(value);

  return !hasArabic(value) && hasLatin(value);
}


function excludedElement(el){
  if(!el) return true;

  if(
    /^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE|SVG|PATH|IFRAME)$/i
      .test(el.tagName || '')
  ){
    return true;
  }

  return !!el.closest(
    '[data-no-translate],.notranslate,[data-orbit-technical]'
  );
}


/* ===========================
   Runtime API translator
   =========================== */

async function translateBatch(values, lang){
  const unique = [];

  for(const raw of values){
    const text = String(raw || '').trim();

    if(!text) continue;

    const key = lang + '\u0000' + text;

    if(translationCache.has(key))
      continue;

    if(!unique.includes(text))
      unique.push(text);
  }

  /*
    Build safe batches:
    backend = max 50 strings / max 18000 chars.
  */

  let current = [];
  let chars = 0;
  const batches = [];

  for(const text of unique){

    /*
      Very large visible paragraphs still go alone.
    */
    const len = text.length;

    if(
      current.length >= 40 ||
      (current.length && chars + len > 15000)
    ){
      batches.push(current);
      current = [];
      chars = 0;
    }

    current.push(text);
    chars += len;
  }

  if(current.length)
    batches.push(current);


  for(const texts of batches){

    try{

      if(!nativeFetch)
        break;

      const response =
        await nativeFetch(
          ENDPOINT,
          {
            method:'POST',
            credentials:'include',
            headers:{
              'Content-Type':'application/json',
              'Accept-Language':lang,
              'X-Orbit-Locale':lang
            },
            body:JSON.stringify({
              target_lang:lang,
              texts
            })
          }
        );

      if(!response.ok){
        console.warn(
          '[Orbit i18n] translation HTTP',
          response.status
        );
        continue;
      }

      const data = await response.json();

      for(const item of data.translations || []){

        if(
          !item ||
          typeof item.source !== 'string' ||
          typeof item.translation !== 'string'
        ){
          continue;
        }

        const source = item.source.trim();
        const translated = item.translation.trim();

        if(!source || !translated)
          continue;

        translationCache.set(
          lang + '\u0000' + source,
          translated
        );
      }

    }catch(err){

      /*
        Translation failure MUST NOT break website.
      */
      console.warn(
        '[Orbit i18n] batch skipped:',
        err && err.message
          ? err.message
          : err
      );
    }
  }
}


function cachedTranslation(text, lang){
  return translationCache.get(
    lang + '\u0000' + String(text || '').trim()
  );
}



/* =========================================================
   ORBIT I18N V7.2
   Whole-text element support.

   Multi-line paragraphs in HTML are several text nodes.
   Translate safe leaf text containers as ONE sentence/block.
   ========================================================= */

const wholeElementOriginal = new WeakMap();

const WHOLE_TEXT_SELECTOR =
  'p,h1,h2,h3,h4,h5,h6,button,label,option,textarea';

function isWholeTextElementSafe(el){

  if(!el || excludedElement(el))
    return false;

  /*
    Never replace elements containing meaningful child markup.
    This protects icons, STRONG, links, spans, inputs, etc.
  */
  if(el.children && el.children.length)
    return false;

  return true;
}

function collectWholeElementJobs(root, lang){

  const jobs = [];

  const elements = [];

  if(
    root &&
    root.nodeType === 1 &&
    root.matches &&
    root.matches(WHOLE_TEXT_SELECTOR)
  ){
    elements.push(root);
  }

  if(root && root.querySelectorAll){
    elements.push(
      ...root.querySelectorAll(WHOLE_TEXT_SELECTOR)
    );
  }

  for(const el of elements){

    if(!isWholeTextElementSafe(el))
      continue;

    let original =
      wholeElementOriginal.get(el);

    if(original === undefined){

      original =
        String(el.textContent || '');

      wholeElementOriginal.set(
        el,
        original
      );
    }

    const source =
      String(original || '')
        .replace(/\s+/g,' ')
        .trim();

    if(!source)
      continue;

    /*
      Restore original Arabic source exactly when switching back.
    */
    if(lang === 'ar' && hasArabic(original)){

      if(el.textContent !== original)
        el.textContent = original;

      continue;
    }

    /*
      Original English content needs no EN translation.
    */
    if(
      lang === 'en' &&
      !hasArabic(original) &&
      hasLatin(original)
    ){

      if(el.textContent !== original)
        el.textContent = original;

      continue;
    }

    if(!needsTranslation(source, lang))
      continue;

    jobs.push({
      el,
      original,
      source
    });
  }

  return jobs;
}


/* ===========================
   Text nodes
   =========================== */

function collectTextJobs(root, lang){

  const jobs = [];

  const walker =
    document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT
    );

  while(walker.nextNode()){

    const node = walker.currentNode;
    const parent = node.parentElement;

    if(excludedElement(parent))
      continue;

    let original =
      textOriginal.get(node);

    if(original === undefined){

      original = node.nodeValue;

      textOriginal.set(
        node,
        original
      );
    }

    const current =
      String(node.nodeValue || '');

    /*
      If original page text already matches selected language,
      restore it exactly.
    */

    if(lang === 'ar' && hasArabic(original)){

      if(node.nodeValue !== original)
        node.nodeValue = original;

      continue;
    }

    if(
      lang === 'en' &&
      !hasArabic(original) &&
      hasLatin(original)
    ){

      if(node.nodeValue !== original)
        node.nodeValue = original;

      continue;
    }

    const source =
      original.trim()
        ? original
        : current;

    if(!needsTranslation(source, lang))
      continue;

    jobs.push({
      node,
      original,
      source:source.trim()
    });
  }

  return jobs;
}


/* ===========================
   Attributes
   =========================== */

const ATTRIBUTES = [
  'placeholder',
  'title',
  'aria-label',
  'alt'
];


function collectAttributeJobs(root, lang){

  const jobs = [];

  const elements =
    root.querySelectorAll
      ? root.querySelectorAll('*')
      : [];

  for(const el of elements){

    if(excludedElement(el))
      continue;

    let originals =
      attrOriginal.get(el);

    if(!originals){
      originals = {};
      attrOriginal.set(el, originals);
    }

    for(const attr of ATTRIBUTES){

      if(!el.hasAttribute(attr))
        continue;

      if(!(attr in originals))
        originals[attr] =
          el.getAttribute(attr);

      const original =
        originals[attr];

      if(!original)
        continue;


      if(lang === 'ar' && hasArabic(original)){

        if(el.getAttribute(attr) !== original)
          el.setAttribute(attr, original);

        continue;
      }


      if(
        lang === 'en' &&
        !hasArabic(original) &&
        hasLatin(original)
      ){

        if(el.getAttribute(attr) !== original)
          el.setAttribute(attr, original);

        continue;
      }


      if(needsTranslation(original, lang)){
        jobs.push({
          el,
          attr,
          source:original.trim()
        });
      }
    }
  }

  return jobs;
}


/* ===========================
   Main DOM application
   =========================== */

async function apply(root){

  if(busy)
    return;

  if(!document.body)
    return;

  busy = true;

  const myGeneration =
    ++generation;

  try{

    const lang = locale();

    setDocumentDirection(lang);
    updateButton();


    const targetRoot =
      root || document.body;

    /*
      V7.2:
      First collect safe complete paragraphs/headings.
    */
    const wholeJobs =
      collectWholeElementJobs(
        targetRoot,
        lang
      );

    /*
      Do not separately translate text nodes whose parent
      is already being translated as one complete element.
    */
    const wholeElements =
      new Set(
        wholeJobs.map(job => job.el)
      );

    const textJobs =
      collectTextJobs(
        targetRoot,
        lang
      ).filter(job =>
        !job.node.parentElement ||
        !wholeElements.has(job.node.parentElement)
      );


    const attributeJobs =
      collectAttributeJobs(
        targetRoot,
        lang
      );


    const sources = [
      ...wholeJobs.map(x => x.source),
      ...textJobs.map(x => x.source),
      ...attributeJobs.map(x => x.source)
    ];


    await translateBatch(
      sources,
      lang
    );


    /*
      Locale changed while translation API was running:
      discard this render.
    */
    if(myGeneration !== generation)
      return;


    /*
      Render complete paragraphs first.
    */
    for(const job of wholeJobs){

      if(!job.el.isConnected)
        continue;

      const translated =
        cachedTranslation(
          job.source,
          lang
        );

      if(!translated)
        continue;

      job.el.textContent = translated;

      job.el.setAttribute(
        'dir',
        lang === 'en' ? 'ltr' : 'rtl'
      );
    }


    for(const job of textJobs){

      if(!job.node.isConnected)
        continue;

      const translated =
        cachedTranslation(
          job.source,
          lang
        );

      if(!translated)
        continue;

      const raw =
        job.original;

      const trimmed =
        raw.trim();

      const index =
        raw.indexOf(trimmed);

      if(index >= 0){

        job.node.nodeValue =
          raw.slice(0,index) +
          translated +
          raw.slice(index + trimmed.length);

      }else{

        job.node.nodeValue =
          translated;
      }

      /*
        Keep punctuation/order correct in translated blocks.
        We change only the nearest textual element, not layout.
      */
      const parent = job.node.parentElement;

      if(parent && !excludedElement(parent)){
        parent.setAttribute(
          'dir',
          lang === 'en' ? 'ltr' : 'rtl'
        );
      }
    }


    for(const job of attributeJobs){

      if(!job.el.isConnected)
        continue;

      const translated =
        cachedTranslation(
          job.source,
          lang
        );

      if(translated)
        job.el.setAttribute(
          job.attr,
          translated
        );
    }


    updateButton();

  }catch(err){

    console.error(
      '[Orbit Production i18n V7]',
      err
    );

  }finally{

    busy = false;
  }
}


/* ===========================
   API object localization
   _ar / _en fields
   =========================== */

function localizeApiObject(input, lang){

  if(input == null)
    return input;

  if(Array.isArray(input))
    return input.map(
      item =>
        localizeApiObject(item, lang)
    );

  if(typeof input !== 'object')
    return input;

  const result = {};

  for(const [key,value] of Object.entries(input))
    result[key] =
      localizeApiObject(value,lang);


  for(const key of Object.keys(result)){

    if(
      lang === 'en' &&
      key.endsWith('_ar')
    ){

      const en =
        key.slice(0,-3) + '_en';

      if(
        result[en] != null &&
        String(result[en]).trim()
      ){
        result[key] =
          result[en];
      }
    }


    if(
      lang === 'ar' &&
      key.endsWith('_en')
    ){

      const ar =
        key.slice(0,-3) + '_ar';

      if(
        result[ar] != null &&
        String(result[ar]).trim()
      ){
        result[key] =
          result[ar];
      }
    }
  }

  return result;
}


/* ===========================
   Safe fetch wrapper
   =========================== */

if(
  nativeFetch &&
  !global.__ORBIT_I18N_FETCH_V7
){

  global.__ORBIT_I18N_FETCH_V7 = true;

  global.fetch =
    async function(input, init={}){

      const url =
        typeof input === 'string'
          ? input
          : (
              input &&
              input.url
                ? input.url
                : ''
            );

      const headers =
        new Headers(
          init.headers || {}
        );

      const lang =
        locale();

      headers.set(
        'Accept-Language',
        lang
      );

      headers.set(
        'X-Orbit-Locale',
        lang
      );


      const response =
        await nativeFetch(
          input,
          {
            ...init,
            headers
          }
        );


      /*
        Translation endpoint response itself
        must remain untouched.
      */
      if(
        String(url).includes(
          ENDPOINT
        )
      ){
        return response;
      }


      const type =
        response.headers.get(
          'content-type'
        ) || '';


      if(
        !type.includes(
          'application/json'
        )
      ){
        return response;
      }


      const originalJson =
        response.json.bind(
          response
        );


      response.json =
        async function(){

          const data =
            await originalJson();

          return localizeApiObject(
            data,
            locale()
          );
        };


      return response;
    };
}


/* ===========================
   Language button
   =========================== */

function updateButton(){

  const button =
    document.getElementById(
      'orbit-language-toggle'
    );

  if(!button)
    return;

  const lang =
    locale();

  button.textContent =
    lang === 'ar'
      ? 'EN'
      : 'AR';

  button.setAttribute(
    'data-no-translate',
    '1'
  );

  button.setAttribute(
    'aria-label',
    lang === 'ar'
      ? 'Switch to English'
      : 'التبديل إلى العربية'
  );
}


function ensureButton(){

  let button =
    document.getElementById(
      'orbit-language-toggle'
    );

  if(!button){

    button =
      document.createElement(
        'button'
      );

    button.id =
      'orbit-language-toggle';

    button.type =
      'button';

    button.setAttribute(
      'data-no-translate',
      '1'
    );

    document.body.appendChild(
      button
    );
  }


  if(
    button.dataset.orbitI18nV7Bound
  ){
    updateButton();
    return;
  }


  button.dataset.orbitI18nV7Bound =
    '1';


  button.addEventListener(
    'click',
    function(event){

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      const next =
        locale() === 'ar'
          ? 'en'
          : 'ar';

      setLocale(next);

    },
    true
  );


  updateButton();
}


/* ===========================
   Locale change
   =========================== */

function setLocale(lang){

  if(
    lang !== 'ar' &&
    lang !== 'en'
  ){
    return;
  }

  try{

    localStorage.setItem(
      'orbit_locale',
      lang
    );

    document.cookie =
      'orbit_locale=' +
      lang +
      '; Path=/; Max-Age=31536000; SameSite=Lax';

  }catch(_){}


  setDocumentDirection(lang);

  /*
    Invalidate in-flight render.
  */
  generation++;


  /*
    Save account locale silently.
    401 for guests is harmless.
  */
  if(nativeFetch){

    nativeFetch(
      '/api/auth/locale',
      {
        method:'POST',
        credentials:'include',
        headers:{
          'Content-Type':'application/json',
          'Accept-Language':lang,
          'X-Orbit-Locale':lang
        },
        body:JSON.stringify({
          locale:lang
        })
      }
    ).catch(()=>{});
  }


  global.dispatchEvent(
    new CustomEvent(
      'orbit:languagechange',
      {
        detail:{
          locale:lang
        }
      }
    )
  );


  updateButton();

  /*
    NO location.reload()
  */
  apply(document.body);
}


/* ===========================
   Safe dynamic DOM observer
   =========================== */

function scheduleApply(){

  clearTimeout(
    scheduled
  );

  scheduled =
    setTimeout(
      function(){

        if(!busy)
          apply(document.body);

      },
      250
    );
}


function startObserver(){

  if(global.__ORBIT_I18N_OBSERVER_V7)
    return;

  global.__ORBIT_I18N_OBSERVER_V7 =
    true;


  const observer =
    new MutationObserver(
      function(records){

        if(busy)
          return;

        const hasAddedContent =
          records.some(
            record =>
              record.type === 'childList' &&
              record.addedNodes &&
              record.addedNodes.length
          );

        /*
          We intentionally DO NOT observe
          characterData, which prevents
          translation feedback loops.
        */

        if(hasAddedContent)
          scheduleApply();
      }
    );


  observer.observe(
    document.body,
    {
      subtree:true,
      childList:true,
      characterData:false,
      attributes:false
    }
  );
}


/* ===========================
   Boot
   =========================== */

async function boot(){

  setDocumentDirection(
    locale()
  );

  ensureButton();

  await apply(
    document.body
  );

  /*
    ORBIT I18N V7.1 COMPLETENESS PASSES

    بعض الصفحات الكبيرة تحتوي مئات النصوص،
    وبعض النصوص قد تظهر بعد أول render أو بعد
    اكتمال أول دفعة ترجمة.

    لذلك ننفذ عددًا محدودًا فقط من re-passes.
    لا يوجد loop دائم ولا reload.
  */

  const finitePasses = [700, 1800, 3500];

  finitePasses.forEach(function(delay){

    setTimeout(function(){

      if(!busy){
        apply(document.body);
      }

    }, delay);

  });

  startObserver();
}


if(
  document.readyState === 'loading'
){

  document.addEventListener(
    'DOMContentLoaded',
    boot,
    {
      once:true
    }
  );

}else{

  boot();
}


global.addEventListener(
  'pageshow',
  function(){
    scheduleApply();
  }
);


global.addEventListener(
  'storage',
  function(event){

    if(event.key === 'orbit_locale'){

      setDocumentDirection(
        locale()
      );

      scheduleApply();
    }
  }
);


global.OrbitI18n = {
  getLocale:locale,
  setLocale,
  apply:()=>apply(document.body),
  reapply:()=>apply(document.body),
  localizeApiObject
};

})(window);
