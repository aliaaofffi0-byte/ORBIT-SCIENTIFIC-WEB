(function(){
"use strict";
var m=false;try{m=window.matchMedia&&window.matchMedia("(max-width:900px)").matches}catch(e){}
if(!m)return;
function show(e){if(!e)return;try{e.style.setProperty("visibility","visible","important");e.style.setProperty("opacity","1","important")}catch(x){}}
function fix(){
show(document.documentElement);show(document.body);
var c=document.querySelector(".orbit-cover"),i=document.querySelector(".orbit-cover-inner");show(c);show(i);
if(c)try{c.style.setProperty("min-height",(window.innerHeight||700)+"px","important")}catch(e){}
if(i){for(var n=0;n<i.children.length;n++)show(i.children[n])}
try{document.documentElement.setAttribute("data-orbit-mobile-v3","active")}catch(e){}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",fix,false);else fix();
window.addEventListener("pageshow",fix,false);
window.addEventListener("orientationchange",function(){setTimeout(fix,250)},false);
setTimeout(fix,500);setTimeout(fix,1800);
})();