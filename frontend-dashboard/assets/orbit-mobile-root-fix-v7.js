
(function(){
"use strict";

function mobile(){try{return window.innerWidth<=1024}catch(e){return true}}
function imp(el,p,v){if(!el||!el.style)return;try{el.style.setProperty(p,v,"important")}catch(e){}}
function esc(v){
  v=String(v==null?"":v);
  return v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function unlock(){
  if(!mobile())return;
  imp(document.documentElement,"height","auto"); imp(document.documentElement,"max-height","none");
  imp(document.documentElement,"overflow-y","auto"); imp(document.documentElement,"position","static");
  imp(document.body,"height","auto"); imp(document.body,"max-height","none");
  imp(document.body,"overflow-y","auto"); imp(document.body,"position","static");
  imp(document.body,"opacity","1"); imp(document.body,"visibility","visible");

  var m=document.querySelector("main");
  imp(m,"height","auto");imp(m,"max-height","none");imp(m,"overflow","visible");
  imp(m,"position","relative");imp(m,"opacity","1");imp(m,"visibility","visible");

  var secs=document.querySelectorAll("main > section,section[id],footer"),i;
  for(i=0;i<secs.length;i++){
    imp(secs[i],"height","auto");imp(secs[i],"max-height","none");
    imp(secs[i],"opacity","1");imp(secs[i],"visibility","visible");imp(secs[i],"transform","none");
  }
  var c=document.querySelector(".orbit-cover");
  if(c){
    var vh=window.innerHeight||document.documentElement.clientHeight||700;
    imp(c,"min-height",vh+"px");imp(c,"height","auto");imp(c,"opacity","1");imp(c,"visibility","visible");
  }
  try{document.documentElement.setAttribute("data-orbit-mobile-root-fix","v7-ready")}catch(e){}
}

function renderCourses(courses){
  var g=document.getElementById("dynamicCourseGrid");
  if(!g||!courses||!courses.length)return false;
  var h="",i,c,p,cover,title,desc,cat,ins,slug;
  for(i=0;i<courses.length;i++){
    c=courses[i]||{};
    p=c.pricing&&c.pricing.finalPriceCents!=null
      ? (Number(c.pricing.finalPriceCents)/100).toFixed(2)
      : (Number(c.price_cents||0)/100).toFixed(2);
    cover=c.cover_image_url||"https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=900&q=80";
    title=c.title_ar||c.title_en||"Orbit Course";
    desc=c.description_ar||c.description_en||"";
    cat=c.category||"";
    ins=c.instructor_name||"";
    slug=c.slug||"";
    h+='<article class="course-card">'+
      '<div class="course-cover"><img src="'+esc(cover)+'" alt="'+esc(title)+'">'+
      (ins?'<span class="badge">'+esc(ins)+'</span>':'')+'</div>'+
      '<div class="course-body"><div class="course-meta"><span>'+esc(cat)+'</span></div>'+
      '<h3>'+esc(title)+'</h3><p>'+esc(desc)+'</p>'+
      '<div class="course-footer"><span class="price">$'+esc(p)+'</span>'+
      '<a class="btn btn-primary" href="/course.html?slug='+encodeURIComponent(slug)+'">عرض الكورس</a>'+
      '</div></div></article>';
  }
  g.innerHTML=h;
  unlock();
  return true;
}

function loadCoursesRoot(){
  if(!mobile())return;
  var g=document.getElementById("dynamicCourseGrid");
  if(!g)return;

  /* If original code already rendered cards, leave it alone. */
  if(g.querySelector(".course-card")){unlock();return}

  var x;
  try{x=new XMLHttpRequest()}catch(e){return}
  x.open("GET","/api/courses?_orbit_mobile_v7="+Date.now(),true);
  x.withCredentials=true;
  x.timeout=12000;
  x.onreadystatechange=function(){
    if(x.readyState!==4)return;
    if(x.status>=200&&x.status<300){
      var d;
      try{d=JSON.parse(x.responseText)}catch(e){d=null}
      if(d&&d.courses&&d.courses.length){
        renderCourses(d.courses);
        return;
      }
    }
    /* Never leave the user on an endless loader. */
    if(!g.querySelector(".course-card")){
      g.innerHTML='<div style="padding:22px;text-align:center;color:var(--muted)">تعذر تحميل الكورسات حاليًا. <button type="button" id="orbit-v7-retry" class="btn btn-primary" style="margin-top:12px">إعادة المحاولة</button></div>';
      var b=document.getElementById("orbit-v7-retry");
      if(b)b.onclick=function(){g.innerHTML='<p style="color:var(--muted)">جاري تحميل الكورسات...</p>';loadCoursesRoot()};
    }
  };
  x.ontimeout=function(){
    if(!g.querySelector(".course-card")){
      g.innerHTML='<div style="padding:22px;text-align:center;color:var(--muted)">الاتصال بطيء. <button type="button" id="orbit-v7-retry2" class="btn btn-primary" style="margin-top:12px">إعادة المحاولة</button></div>';
      var b=document.getElementById("orbit-v7-retry2");
      if(b)b.onclick=function(){g.innerHTML='<p style="color:var(--muted)">جاري تحميل الكورسات...</p>';loadCoursesRoot()};
    }
  };
  try{x.send(null)}catch(e){}
}

function bindAnchors(){
  if(!mobile())return;
  var a=document.querySelectorAll('a[href^="#"]'),i;
  for(i=0;i<a.length;i++){
    if(a[i].getAttribute("data-orbit-v7-bound")==="1")continue;
    a[i].setAttribute("data-orbit-v7-bound","1");
    a[i].addEventListener("click",function(e){
      var h=this.getAttribute("href");
      if(!h||h==="#")return;
      var t=document.getElementById(h.substring(1));
      if(!t)return;
      e.preventDefault();unlock();
      setTimeout(function(){
        try{t.scrollIntoView({behavior:"smooth",block:"start"})}
        catch(err){try{location.hash=h}catch(x){}}
      },40);
    },false);
  }
}

function boot(){
  unlock();
  bindAnchors();
  setTimeout(loadCoursesRoot,250);
  setTimeout(loadCoursesRoot,1300);
  setTimeout(loadCoursesRoot,3500);
}

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,false);else boot();
window.addEventListener("pageshow",boot,false);
window.addEventListener("orientationchange",function(){setTimeout(boot,200)},false);
window.addEventListener("resize",function(){setTimeout(unlock,100)},false);
setTimeout(boot,500);
})();
