(function(global){
'use strict';

/*
 * ORBIT_STRICT_GLOBAL_LANGUAGE_V1
 *
 * Final visible-language enforcement layer.
 *
 * AR => no visible English/Latin UI text.
 * EN => no visible Arabic UI text.
 *
 * Does NOT touch:
 * URLs, href/src, Bunny player URLs, code, scripts,
 * technical form values or hidden API identifiers.
 */

const ENDPOINT = '/api/content/i18n/translate';

let busy = false;
let timer = null;

const cache = new Map();

function locale(){
  const cookie =
    (document.cookie.match(/(?:^|;\s*)orbit_locale=([^;]+)/) || [])[1];

  const value =
    localStorage.getItem('orbit_locale') ||
    cookie ||
    document.documentElement.lang ||
    'ar';

  return String(value).toLowerCase().startsWith('en')
    ? 'en'
    : 'ar';
}

function normalize(value){
  return String(value == null ? '' : value)
    .replace(/\u00a0/g,' ')
    .replace(/\s+/g,' ')
    .trim();
}

function hasArabic(value){
  return /[\u0600-\u06FF]/.test(String(value || ''));
}

function hasLatin(value){
  return /[A-Za-z]/.test(String(value || ''));
}


/* ORBIT_BRAND_ALWAYS_ENGLISH_V1 */
function isOrbitBrand(value){
  const s = normalize(value);
  return (
    s === 'Orbit' ||
    s === 'ORBIT' ||
    s === 'Orbit Scientific'
  );
}

function isTechnical(value){
  const s = normalize(value);

  if(!s) return true;

  if(/^https?:\/\//i.test(s)) return true;
  if(/^www\./i.test(s)) return true;

  if(/^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$/i.test(s))
    return true;

  return false;
}

function needsTranslation(value, lang){
  const s = normalize(value);

  if(!s || isTechnical(s) || isOrbitBrand(s))
    return false;

  if(lang === 'en')
    return hasArabic(s);

  return hasLatin(s);
}

function skipElement(el){
  if(!el) return true;

  if([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'CODE',
    'PRE',
    'SVG',
    'PATH',
    'TEXTAREA'
  ].includes(el.tagName)){
    return true;
  }

  if(el.closest?.(
    '[data-no-translate],.notranslate,[data-orbit-technical]'
  )){
    return true;
  }

  return false;
}


/* ==========================================================
   Exact visible terms that must obey strict script purity.
   ========================================================== */

const EXACT = {
  ar: {
    
    
    
    'NCBI':'إن سي بي آي',
    'Bioinformatics':'المعلوماتية الحيوية',
    'Histopathology':'علم الأمراض النسيجي',
    'English':'الإنجليزية',
    'Arabic':'العربية',
    'Login':'تسجيل الدخول',
    'Logout':'تسجيل الخروج',
    'Course':'الكورس',
    'Courses':'الكورسات',
    'Membership':'العضوية',
    'Archive':'الأرشيف',
    'Chat':'المحادثة',
    'New Chat':'محادثة جديدة',
    'Subscribe':'اشترك',
    'Subscribe Now':'اشترك الآن',
    'Sign in to Subscribe':'سجّل الدخول للاشتراك'
  },

  en: {
    'أنس':'Anas',
    'أوربت':'Orbit',
    'أوربت العلمية':'Orbit Scientific',
    'إن سي بي آي':'NCBI',
    'المعلوماتية الحيوية':'Bioinformatics',
    'علم الأمراض النسيجي':'Histopathology',
    'الإنجليزية':'English',
    'العربية':'Arabic',
    'تسجيل الدخول':'Login',
    'تسجيل الخروج':'Logout',
    'الكورس':'Course',
    'الكورسات':'Courses',
    'العضوية':'Membership',
    'الأرشيف':'Archive',
    'المحادثة':'Chat',
    'محادثة جديدة':'New Chat',
    'اشترك':'Subscribe',
    'اشترك الآن':'Subscribe Now',
    'سجّل الدخول للاشتراك':'Sign in to Subscribe'
  }
};

function exact(value, lang){
  const raw = normalize(value);

  return EXACT[lang]?.[raw] || null;
}


async function translateBatch(values, lang){
  const unique =
    [...new Set(
      values
        .map(normalize)
        .filter(Boolean)
    )];

  const result = new Map();
  const missing = [];

  for(const text of unique){

    const direct = exact(text,lang);

    if(direct){
      result.set(text,direct);
      continue;
    }

    const key = lang + '\0' + text;

    if(cache.has(key)){
      result.set(text,cache.get(key));
    }else{
      missing.push(text);
    }
  }

  for(let i=0;i<missing.length;i+=30){

    const batch = missing.slice(i,i+30);

    try{
      const response = await fetch(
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
            texts:batch
          })
        }
      );

      if(!response.ok)
        continue;

      const data = await response.json();

      for(const item of data.translations || []){

        if(
          !item ||
          typeof item.source !== 'string' ||
          typeof item.translation !== 'string'
        ){
          continue;
        }

        const source = normalize(item.source);
        let translated = normalize(item.translation);

        if(!source || !translated)
          continue;

        const forced = exact(source,lang);

        if(forced)
          translated = forced;

        cache.set(
          lang + '\0' + source,
          translated
        );

        result.set(
          source,
          translated
        );
      }

    }catch(_){}
  }

  return result;
}


function textNodes(root){
  const nodes = [];

  const walker =
    document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node){

          const parent = node.parentElement;

          if(
            !parent ||
            skipElement(parent) ||
            !normalize(node.nodeValue)
          ){
            return NodeFilter.FILTER_REJECT;
          }

          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

  let node;

  while((node = walker.nextNode()))
    nodes.push(node);

  return nodes;
}


async function apply(root=document){

  if(
    busy ||
    !document.body
  ){
    return;
  }

  busy = true;

  const lang = locale();

  try{

    document.documentElement.lang = lang;
    document.documentElement.dir =
      lang === 'en' ? 'ltr' : 'rtl';


    /* ------------------------------------------
       Explicit bilingual elements always win.
       ------------------------------------------ */

    root.querySelectorAll?.(
      '[data-ar][data-en]'
    ).forEach(el=>{

      if(skipElement(el))
        return;

      const value =
        lang === 'en'
          ? el.getAttribute('data-en')
          : el.getAttribute('data-ar');

      if(
        value != null &&
        el.textContent !== value
      ){
        el.textContent = value;
      }
    });


    /* ------------------------------------------
       Visible text nodes
       ------------------------------------------ */

    const jobs = [];

    for(const node of textNodes(root)){

      const current = node.nodeValue;

      if(needsTranslation(current,lang)){
        jobs.push({
          node,
          current
        });
      }
    }

    if(jobs.length){

      const map =
        await translateBatch(
          jobs.map(x=>x.current),
          lang
        );

      for(const job of jobs){

        if(job.node.nodeValue !== job.current)
          continue;

        const key = normalize(job.current);

        let translated =
          map.get(key) ||
          exact(key,lang);

        if(!translated)
          continue;

        const leading =
          (job.current.match(/^\s*/) || [''])[0];

        const trailing =
          (job.current.match(/\s*$/) || [''])[0];

        job.node.nodeValue =
          leading +
          translated +
          trailing;
      }
    }


    /* ------------------------------------------
       User-visible attributes
       ------------------------------------------ */

    const attrs = [];
    const attrTexts = [];

    root.querySelectorAll?.(
      '[placeholder],[title],[aria-label],[data-tooltip]'
    ).forEach(el=>{

      if(skipElement(el))
        return;

      for(const attribute of [
        'placeholder',
        'title',
        'aria-label',
        'data-tooltip'
      ]){

        const value =
          el.getAttribute(attribute);

        if(
          value &&
          needsTranslation(value,lang)
        ){
          attrs.push({
            el,
            attribute,
            value
          });

          attrTexts.push(value);
        }
      }
    });

    if(attrs.length){

      const map =
        await translateBatch(
          attrTexts,
          lang
        );

      for(const item of attrs){

        if(
          item.el.getAttribute(item.attribute)
          !== item.value
        ){
          continue;
        }

        const key =
          normalize(item.value);

        const translated =
          map.get(key) ||
          exact(key,lang);

        if(translated){
          item.el.setAttribute(
            item.attribute,
            translated
          );
        }
      }
    }


    /* ------------------------------------------
       Language switch itself must obey purity.
       ------------------------------------------ */

    const languageButton =
      document.getElementById('orbit-language-toggle');

    const homePath =
      ((location.pathname || '/').replace(/\/+$/,'') || '/');

    const isHome =
      homePath === '/' ||
      homePath === '/index.html';

    if(languageButton){

      if(!isHome){
        languageButton.remove();
      }else{
        languageButton.setAttribute(
          'data-no-translate',
          '1'
        );

        languageButton.textContent =
          lang === 'ar' ? 'EN' : 'AR';
      }
    }

  }finally{
    busy = false;
  }
}


function schedule(){

  clearTimeout(timer);

  timer =
    setTimeout(
      ()=>apply(document),
      140
    );
}


/* Initial application */

function start(){

  apply(document);

  // ORBIT_HOME_STRICT_OBSERVER_GUARD_V2
    // Initial apply(document) above remains active.
    // On home page only, do not attach the DOM observer.
    if (
      location.pathname === '/' ||
      location.pathname === '/index.html'
    ) {
      return;
    }

    const observer =
    new MutationObserver(records=>{

      if(busy)
        return;

      const relevant =
        records.some(record =>
          record.type === 'characterData' ||
          (
            record.addedNodes &&
            record.addedNodes.length
          )
        );

      if(relevant)
        schedule();
    });

  observer.observe(
    document.body,
    {
      subtree:true,
      childList:true,
      characterData:true
    }
  );

  global.addEventListener(
    'orbit:languagechange',
    schedule
  );

  global.addEventListener(
    'pageshow',
    schedule
  );
}

if(document.readyState === 'loading'){
  document.addEventListener(
    'DOMContentLoaded',
    start,
    {once:true}
  );
}else{
  start();
}


global.OrbitLanguageStrict = {
  apply:()=>apply(document),
  locale
};

})(window);
