(function(){
"use strict";
function mobile(){try{return window.matchMedia("(max-width:900px)").matches}catch(e){return false}}
function unlock(){
 if(!mobile())return;
 try{
  document.documentElement.style.setProperty("overflow-y","auto","important");
  document.body.style.setProperty("overflow-y","auto","important");
  document.body.style.setProperty("height","auto","important");
  document.body.style.setProperty("position","static","important");
  var m=document.querySelector("main");
  if(m){m.style.setProperty("height","auto","important");m.style.setProperty("overflow","visible","important");m.style.setProperty("position","relative","important")}
  document.documentElement.setAttribute("data-orbit-mobile-scroll","unlocked");
 }catch(e){}
}
function bind(){
 var links=document.querySelectorAll('a[href="#courses"]');
 for(var i=0;i<links.length;i++){
  if(links[i].dataset.orbitScrollBound==="1")continue;
  links[i].dataset.orbitScrollBound="1";
  links[i].addEventListener("click",function(e){
   if(!mobile())return;
   var t=document.getElementById("courses"); if(!t)return;
   e.preventDefault(); unlock();
   setTimeout(function(){try{t.scrollIntoView({behavior:"smooth",block:"start"})}catch(x){location.hash="courses"}},50);
  });
 }
}
function boot(){unlock();bind()}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
window.addEventListener("pageshow",boot);setTimeout(boot,500);
})();