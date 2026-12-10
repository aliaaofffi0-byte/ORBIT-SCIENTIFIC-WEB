
(function(){
"use strict";
function mob(){try{return window.innerWidth<=1024}catch(e){return true}}
function imp(el,p,v){if(!el||!el.style)return;try{el.style.setProperty(p,v,"important")}catch(e){}}
function unlock(){
 if(!mob())return;
 imp(document.documentElement,"height","auto");imp(document.documentElement,"max-height","none");imp(document.documentElement,"overflow-y","auto");imp(document.documentElement,"position","static");
 imp(document.body,"height","auto");imp(document.body,"max-height","none");imp(document.body,"overflow-y","auto");imp(document.body,"position","static");imp(document.body,"opacity","1");imp(document.body,"visibility","visible");
 var m=document.querySelector("main");imp(m,"height","auto");imp(m,"max-height","none");imp(m,"overflow","visible");imp(m,"position","relative");imp(m,"opacity","1");imp(m,"visibility","visible");
 var s=document.querySelectorAll("main > section, section[id], footer"),i;
 for(i=0;i<s.length;i++){imp(s[i],"height","auto");imp(s[i],"max-height","none");imp(s[i],"opacity","1");imp(s[i],"visibility","visible");imp(s[i],"transform","none")}
 var c=document.querySelector(".orbit-cover"),inn=document.querySelector(".orbit-cover-inner");
 if(c){var vh=window.innerHeight||document.documentElement.clientHeight||700;imp(c,"min-height",vh+"px");imp(c,"height","auto");imp(c,"opacity","1");imp(c,"visibility","visible")}
 imp(inn,"opacity","1");imp(inn,"visibility","visible");
 try{document.documentElement.setAttribute("data-orbit-universal-mobile","v6-ready")}catch(e){}
}
function bind(){
 if(!mob())return;var a=document.querySelectorAll('a[href^="#"]'),i;
 for(i=0;i<a.length;i++){if(a[i].getAttribute("data-orbit-v6-bound")==="1")continue;a[i].setAttribute("data-orbit-v6-bound","1");
 a[i].addEventListener("click",function(e){var h=this.getAttribute("href");if(!h||h==="#")return;var t=document.getElementById(h.substring(1));if(!t)return;e.preventDefault();unlock();setTimeout(function(){try{t.scrollIntoView({behavior:"smooth",block:"start"})}catch(x){location.hash=h}},40)},false)}
}
function fallback(){
 if(!mob())return;var g=document.getElementById("dynamicCourseGrid");if(!g)return;
 var txt=(g.textContent||"").replace(/\s+/g," "),has=g.querySelector(".course-card");if(has||!(txt.indexOf("جاري تحميل")!==-1||txt.length<20))return;
 var x;try{x=new XMLHttpRequest()}catch(e){return}x.open("GET","/api/courses",true);x.withCredentials=true;
 x.onreadystatechange=function(){if(x.readyState!==4||x.status<200||x.status>=300)return;var d;try{d=JSON.parse(x.responseText)}catch(e){return}if(!d||!d.courses||!d.courses.length)return;
 var h="",i,c,p,cover,title,desc,cat,ins;for(i=0;i<d.courses.length;i++){c=d.courses[i]||{};p=c.pricing&&c.pricing.finalPriceCents!=null?(Number(c.pricing.finalPriceCents)/100).toFixed(2):(Number(c.price_cents||0)/100).toFixed(2);cover=c.cover_image_url||"https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=900&q=80";title=c.title_ar||c.title_en||"Orbit Course";desc=c.description_ar||c.description_en||"";cat=c.category||"";ins=c.instructor_name||"";
 h+='<article class="course-card"><div class="course-cover"><img src="'+cover+'" alt="">'+(ins?'<span class="badge">'+ins+'</span>':'')+'</div><div class="course-body"><div class="course-meta"><span>'+cat+'</span></div><h3>'+title+'</h3><p>'+desc+'</p><div class="course-footer"><span class="price">$'+p+'</span><button class="btn btn-primary" type="button" data-orbit-course-slug="'+(c.slug||"")+'">عرض الكورس</button></div></div></article>'}
 g.innerHTML=h;var b=g.querySelectorAll("[data-orbit-course-slug]");for(i=0;i<b.length;i++){b[i].onclick=function(){var sl=this.getAttribute("data-orbit-course-slug");if(sl)location.href="/course.html?slug="+encodeURIComponent(sl)}}unlock()};
 try{x.send(null)}catch(e){}
}
function boot(){unlock();bind();setTimeout(fallback,900);setTimeout(fallback,2500)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,false);else boot();
window.addEventListener("pageshow",boot,false);window.addEventListener("orientationchange",function(){setTimeout(boot,250)},false);window.addEventListener("resize",function(){setTimeout(unlock,120)},false);
setTimeout(boot,500);setTimeout(boot,1800);setTimeout(boot,4500);
})();
