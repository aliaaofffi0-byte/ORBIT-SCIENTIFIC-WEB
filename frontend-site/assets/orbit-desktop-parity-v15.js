(function(){
"use strict";
var COURSE_GRID_ID="dynamicCourseGrid";
var API="/api/courses";

function lang(){
  try{
    var v=(window.OrbitI18n && window.OrbitI18n.getLocale && window.OrbitI18n.getLocale())
      || localStorage.getItem("orbit_locale")
      || document.documentElement.lang || "ar";
    return String(v).toLowerCase().indexOf("en")===0 ? "en" : "ar";
  }catch(e){ return "ar"; }
}
function text(ar,en){ return lang()==="en" ? (en||ar||"") : (ar||en||""); }
function esc(v){
  return String(v==null?"":v).replace(/[&<>"']/g,function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
}
function price(c){
  var p=(c&&c.pricing)||{};
  var original=Number(p.originalPriceCents!=null?p.originalPriceCents:(c&&c.price_cents!=null?c.price_cents:0));
  var finalPrice=Number(p.finalPriceCents!=null?p.finalPriceCents:original);
  var discount=Number(p.discountPercent!=null?p.discountPercent:0);
  if(!isFinite(original)) original=0;
  if(!isFinite(finalPrice)) finalPrice=original;
  var symbol=((c&&c.currency)||"USD")==="USD"?"$":"";
  if(discount>0){
    return '<span class="price">'+symbol+(finalPrice/100).toFixed(2)+' <s style="opacity:.55;font-size:14px">'+symbol+(original/100).toFixed(2)+'</s></span>';
  }
  return '<span class="price">'+symbol+(original/100).toFixed(2)+'</span>';
}
function render(courses){
  var g=document.getElementById(COURSE_GRID_ID);
  if(!g) return;
  if(!Array.isArray(courses)||!courses.length){
    g.innerHTML='<p style="color:var(--muted)">لا توجد كورسات منشورة حاليًا.</p>';
    return;
  }
  var cover="https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=900&q=80";
  g.innerHTML=courses.map(function(c){
    var title=text(c.title_ar,c.title_en);
    var instructor=text(c.instructor_name,c.instructor_name_en);
    var category=text(c.category,c.category_en);
    var desc=text(c.description_ar,c.description_en);
    var slug=encodeURIComponent(c.slug||"");
    return '<article class="course-card">'+
      '<div class="course-cover"><img src="'+esc(c.cover_image_url||cover)+'" alt="'+esc(title)+'" loading="lazy">'+
      (instructor?'<span class="badge">'+esc(instructor)+'</span>':'')+'</div>'+
      '<div class="course-body"><div class="course-meta"><span>'+esc(category)+'</span></div>'+
      '<h3>'+esc(title)+'</h3><p>'+esc(desc)+'</p>'+
      '<div class="course-footer">'+price(c)+
      '<button class="btn btn-primary" type="button" data-orbit-course="'+slug+'">'+esc(text("عرض الكورس","View Course"))+'</button>'+
      '</div></div></article>';
  }).join("");
  Array.prototype.forEach.call(g.querySelectorAll("[data-orbit-course]"),function(b){
    b.onclick=function(){ location.href="course.html?slug="+b.getAttribute("data-orbit-course"); };
  });
}
function errorState(){
  var g=document.getElementById(COURSE_GRID_ID);
  if(!g) return;
  g.innerHTML='<p style="color:var(--muted)">تعذر تحميل الكورسات. <button type="button" class="btn" id="orbitCourseRetry">إعادة المحاولة</button></p>';
  var b=document.getElementById("orbitCourseRetry");
  if(b) b.onclick=function(){ loadCourses(true); };
}
function loadCourses(force){
  var g=document.getElementById(COURSE_GRID_ID);
  if(!g) return;
  if(force) g.innerHTML='<p style="color:var(--muted)">جاري تحميل الكورسات...</p>';

  var x=new XMLHttpRequest();
  var done=false;
  var timer=setTimeout(function(){
    if(done) return; done=true;
    try{x.abort();}catch(e){}
    errorState();
  },8000);

  x.onreadystatechange=function(){
    if(x.readyState!==4||done) return;
    done=true; clearTimeout(timer);
    if(x.status>=200&&x.status<300){
      try{
        var data=JSON.parse(x.responseText);
        render(data&&data.courses);
      }catch(e){ errorState(); }
    }else{ errorState(); }
  };
  x.onerror=function(){ if(done)return; done=true; clearTimeout(timer); errorState(); };
  x.open("GET",API+"?_orbit_v15="+Date.now(),true);
  x.setRequestHeader("Accept","application/json");
  try{x.withCredentials=true;}catch(e){}
  x.send();
}
function unlockLayout(){
  try{
    document.documentElement.setAttribute("data-orbit-desktop-parity","v15");
    if(window.innerWidth<=1100){
      document.documentElement.style.setProperty("overflow-y","auto","important");
      document.body.style.setProperty("overflow-y","auto","important");
      document.body.style.setProperty("height","auto","important");
    }
  }catch(e){}
}
function boot(){
  unlockLayout();
  loadCourses(false);
  setTimeout(function(){
    var g=document.getElementById(COURSE_GRID_ID);
    if(g && /جاري تحميل الكورسات|Loading courses/i.test(g.textContent||"")) loadCourses(true);
  },1200);
}
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",boot,{once:true});
else boot();
window.addEventListener("pageshow",function(){unlockLayout(); setTimeout(function(){
  var g=document.getElementById(COURSE_GRID_ID);
  if(g && /جاري تحميل الكورسات|Loading courses/i.test(g.textContent||"")) loadCourses(true);
},200);});
})();