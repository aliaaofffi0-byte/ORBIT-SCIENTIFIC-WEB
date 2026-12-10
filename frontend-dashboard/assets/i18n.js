(function(global){
"use strict";
/* ORBIT LIVE BILINGUAL FRONTEND v5.0.2 */

const ENDPOINT="/api/content/i18n/translate";
const CACHE=new Map();
let busy=false, timer=null;

function locale(){
  const cookie=(document.cookie.match(/(?:^|; )orbit_locale=([^;]+)/)||[])[1];
  const v=(localStorage.getItem("orbit_locale")||cookie||document.documentElement.lang||"ar").toLowerCase();
  return v.startsWith("en")?"en":"ar";
}
function norm(s){return String(s||"").replace(/\u00a0/g," ").replace(/\s+/g," ").trim()}
function arabic(s){return /[\u0600-\u06ff]/.test(String(s||""))}
function latin(s){return /[A-Za-z]/.test(String(s||""))}
function needs(s,L){
  s=norm(s); if(!s) return false;
  if(L==="en") return arabic(s);
  if(!latin(s)) return false;
  if(/^(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/.test(s)) return false;
  return true;
}
function skip(el){
  return !el||["SCRIPT","STYLE","NOSCRIPT","TEXTAREA","CODE","PRE","SVG","PATH"].includes(el.tagName)||el.closest?.("[data-no-translate],.notranslate");
}
async function translate(texts,L){
  const unique=[...new Set(texts.map(norm).filter(Boolean))], out=new Map(), missing=[];
  for(const t of unique){
    const k=L+"\0"+t;
    if(CACHE.has(k)) out.set(t,CACHE.get(k)); else missing.push(t);
  }
  for(let i=0;i<missing.length;i+=40){
    const batch=missing.slice(i,i+40);
    const r=await fetch(ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({target_lang:L,texts:batch})});
    if(!r.ok) throw new Error("translation HTTP "+r.status);
    const d=await r.json();
    for(const x of d.translations||[]){
      if(!x||typeof x.source!=="string"||typeof x.translation!=="string") continue;
      const s=norm(x.source), tr=x.translation.trim();
      if(!s||!tr) continue;
      CACHE.set(L+"\0"+s,tr); out.set(s,tr);
    }
  }
  return out;
}
function textNodes(root=document){
  const a=[],w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(n){
    return n.parentElement&&!skip(n.parentElement)&&n.nodeValue&&n.nodeValue.trim()?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;
  }});
  let n;while(n=w.nextNode())a.push(n);return a;
}
async function apply(root=document){
  if(busy||!document.body)return;
  busy=true;
  const L=locale();
  try{
    document.documentElement.lang=L;
    document.documentElement.dir=L==="en"?"ltr":"rtl";

    // Explicit bilingual values win first.
    root.querySelectorAll?.("[data-ar][data-en]").forEach(el=>{
      const v=L==="en"?el.dataset.en:el.dataset.ar;
      if(v!=null&&el.textContent!==v)el.textContent=v;
    });

    const nodes=textNodes(root);
    const jobs=[];
    for(const n of nodes){
      const current=n.nodeValue;
      if(needs(current,L)) jobs.push({n,current});
    }
    if(jobs.length){
      const map=await translate(jobs.map(x=>x.current),L);
      for(const x of jobs){
        // Only replace if page has not changed this node while translation was in flight.
        if(x.n.nodeValue!==x.current)continue;
        const tr=map.get(norm(x.current));
        if(!tr)continue;
        const lead=(x.current.match(/^\s*/)||[""])[0];
        const trail=(x.current.match(/\s*$/)||[""])[0];
        x.n.nodeValue=lead+tr+trail;
      }
    }

    const attrs=[];
    const attrTexts=[];
    root.querySelectorAll?.("[placeholder],[title],[aria-label],[data-tooltip]").forEach(el=>{
      if(skip(el))return;
      for(const at of ["placeholder","title","aria-label","data-tooltip"]){
        const v=el.getAttribute(at);
        if(v&&needs(v,L)){attrs.push({el,at,v});attrTexts.push(v)}
      }
    });
    if(attrs.length){
      const map=await translate(attrTexts,L);
      for(const x of attrs){
        if(x.el.getAttribute(x.at)!==x.v)continue;
        const tr=map.get(norm(x.v)); if(tr)x.el.setAttribute(x.at,tr);
      }
    }
    updateButton();
  }catch(e){
    console.error("[Orbit i18n v5.0.2]",e);
  }finally{busy=false}
}
function setLocale(L){
  if(L!=="ar"&&L!=="en")return;
  localStorage.setItem("orbit_locale",L);
  document.cookie="orbit_locale="+L+"; Path=/; Max-Age=31536000; SameSite=Lax";
  document.documentElement.lang=L;
  document.documentElement.dir=L==="en"?"ltr":"rtl";
  location.reload();
}
function updateButton(){
  const b=document.getElementById("orbit-language-toggle");if(!b)return;
  b.innerHTML=locale()==="ar"?"<b>EN</b><span>English</span>":"<b>AR</b><span>العربية</span>";
}
function mount(){
  let b=document.getElementById("orbit-language-toggle");
  if(!b){
    b=document.createElement("button");b.id="orbit-language-toggle";b.type="button";document.body.appendChild(b);
  }
  b.setAttribute("data-no-translate","1");
  b.onclick=(e)=>{e.preventDefault();e.stopPropagation();setLocale(locale()==="ar"?"en":"ar")};
  updateButton();
}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>apply(document),100)}
function localizeApiObject(input,L){
  if(input==null)return input;
  if(Array.isArray(input))return input.map(v=>localizeApiObject(v,L));
  if(typeof input!=="object")return input;
  const o={};for(const[k,v]of Object.entries(input))o[k]=localizeApiObject(v,L);
  for(const k of Object.keys(o)){
    if(L==="en"&&k.endsWith("_ar")){
      const e=k.slice(0,-3)+"_en";if(o[e]!=null&&String(o[e]).trim())o[k]=o[e];
    }
    if(L==="ar"&&k.endsWith("_en")){
      const a=k.slice(0,-3)+"_ar";if(o[a]!=null&&String(o[a]).trim())o[k]=o[a];
    }
  }
  return o;
}
if(global.fetch&&!global.__orbit502Fetch){
  global.__orbit502Fetch=true;
  const native=global.fetch.bind(global);
  global.fetch=async function(input,init={}){
    const url=typeof input==="string"?input:(input?.url||"");
    const headers=new Headers(init.headers||{});headers.set("Accept-Language",locale());headers.set("X-Orbit-Locale",locale());
    const r=await native(input,{...init,headers});
    if(url.includes(ENDPOINT))return r;
    if(!(r.headers.get("content-type")||"").includes("application/json"))return r;
    const j=r.json.bind(r);r.json=async()=>localizeApiObject(await j(),locale());return r;
  };
}

const ORBIT_V505_EXACT={
 en:{
  "د. حذيفة الصالح":"Dr. Hutheyfa Al-Saleh",
  "د. حذيفة صالح":"Dr. Hutheyfa Al-Saleh",
  "أ.م.د. علي هادي النعماني":"Dr. Ali Hadi Al-Numani",
  "الأستاذ حسين الخفاجي":"Mr. Hussein Al-Khafaji",
  "علم الأمراض النسيجي":"Histopathology",
  "التقطيع النسيجي":"Histopathological Tissue Processing",
  "المعلوماتية الحيوية":"Bioinformatics",
  "البايو إنفورماتكس":"Bioinformatics",
  "البايوإنفورماتكس":"Bioinformatics",
  "التسويق الطبي والعلمي والذكاء الاصطناعي":"Medical & Scientific Marketing and Artificial Intelligence",
  "الذكاء الاصطناعي والتسويق الرقمي":"Artificial Intelligence & Digital Marketing"
 },
 ar:{
  "Dr. Hutheyfa Al-Saleh":"د. حذيفة الصالح",
  "Dr. Ali Hadi Al-Numani":"أ.م.د. علي هادي النعماني",
  "Mr. Hussein Al-Khafaji":"الأستاذ حسين الخفاجي",
  "Histopathology":"علم الأمراض النسيجي",
  "Histopathological Tissue Processing":"التقطيع النسيجي",
  "Bioinformatics":"المعلوماتية الحيوية",
  "Medical & Scientific Marketing and Artificial Intelligence":"التسويق الطبي والعلمي والذكاء الاصطناعي",
  "Artificial Intelligence & Digital Marketing":"الذكاء الاصطناعي والتسويق الرقمي"
 }
};
function ORBIT_V505_EXACT_APPLY(){
 const lang=(document.documentElement.lang||localStorage.getItem("orbit_lang")||localStorage.getItem("lang")||"ar").toLowerCase().startsWith("en")?"en":"ar";
 if(!document.body)return;
 const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 const a=[]; while(w.nextNode())a.push(w.currentNode);
 for(const n of a){
  const e=n.parentElement;if(!e||/^(SCRIPT|STYLE|NOSCRIPT)$/i.test(e.tagName))continue;
  const raw=n.nodeValue,t=raw.trim(),v=ORBIT_V505_EXACT[lang][t];
  if(v){const i=raw.indexOf(t);n.nodeValue=raw.slice(0,i)+v+raw.slice(i+t.length);}
 }
}

const style=document.createElement("style");
style.textContent=`#orbit-language-toggle{position:fixed;z-index:2147483000;top:16px;inset-inline-end:16px;display:flex;align-items:center;gap:7px;border:1px solid rgba(77,124,255,.28);background:rgba(255,255,255,.96);color:#10233f;padding:9px 13px;border-radius:999px;box-shadow:0 8px 25px rgba(7,26,47,.16);font:700 14px Arial,sans-serif;cursor:pointer}#orbit-language-toggle b{color:#4d7cff}html[dir=rtl] body{direction:rtl;text-align:right}html[dir=ltr] body{direction:ltr;text-align:left}@media(max-width:600px){#orbit-language-toggle span{display:none}}`;
document.head.appendChild(style);
document.addEventListener("DOMContentLoaded",async()=>{
  mount();await apply(document);ORBIT_V505_EXACT_APPLY();
  new MutationObserver(m=>{if(!busy&&m.some(x=>x.addedNodes&&x.addedNodes.length))schedule()}).observe(document.body,{subtree:true,childList:true,characterData:false});
});
global.OrbitI18n={getLocale:locale,setLocale,apply,localizeApiObject};
})(window);
