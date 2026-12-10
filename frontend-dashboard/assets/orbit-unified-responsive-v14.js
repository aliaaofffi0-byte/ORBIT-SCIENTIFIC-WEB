(function(){
"use strict";

function viewport(){
  try{
    document.documentElement.style.setProperty("--orbit-vh",(window.innerHeight*0.01)+"px");
    document.documentElement.setAttribute("data-orbit-unified-responsive","v14");
  }catch(e){}
}

function unlock(){
  viewport();
  if(window.innerWidth>1180) return;
  try{
    var body=document.body, html=document.documentElement;
    html.style.setProperty("overflow-y","auto","important");
    body.style.setProperty("overflow-y","auto","important");
    body.style.setProperty("height","auto","important");
    body.style.setProperty("max-height","none","important");

    document.querySelectorAll("main,main>section,section[id],footer").forEach(function(el){
      el.style.setProperty("height","auto","important");
      el.style.setProperty("max-height","none","important");
      el.style.setProperty("visibility","visible","important");
      el.style.setProperty("opacity","1","important");
    });

    document.querySelectorAll('.video-wrap iframe,.video-section iframe,iframe[src*="mediadelivery.net"]').forEach(function(f){
      f.style.removeProperty("transform");
      f.style.removeProperty("min-height");
      f.style.setProperty("max-width","100%","important");
    });
  }catch(e){}
}

function boot(){
  unlock();
  setTimeout(unlock,250);
  setTimeout(unlock,1000);
}

if(document.readyState==="loading"){
  document.addEventListener("DOMContentLoaded",boot,{once:true});
}else{
  boot();
}
window.addEventListener("pageshow",boot);
window.addEventListener("orientationchange",function(){setTimeout(boot,180)});
var rt;
window.addEventListener("resize",function(){clearTimeout(rt);rt=setTimeout(unlock,120)});
})();