
(function(){
"use strict";
function mobile(){return window.matchMedia&&window.matchMedia("(max-width:900px)").matches}
function fix(){
 if(!mobile())return;
 var c=document.querySelector(".orbit-cover"),i=document.querySelector(".orbit-cover-inner");
 if(!c||!i)return;
 try{
  var vh=window.innerHeight||document.documentElement.clientHeight||700;
  c.style.setProperty("min-height",vh+"px","important");
  c.style.setProperty("visibility","visible","important");
  c.style.setProperty("opacity","1","important");
  i.style.setProperty("visibility","visible","important");
  i.style.setProperty("opacity","1","important");
  document.documentElement.setAttribute("data-orbit-mobile-v5","ready");
 }catch(e){}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",fix,{once:true});else fix();
window.addEventListener("pageshow",fix);
window.addEventListener("resize",function(){setTimeout(fix,80)});
window.addEventListener("orientationchange",function(){setTimeout(fix,250)});
setTimeout(fix,400);setTimeout(fix,1400);
})();
