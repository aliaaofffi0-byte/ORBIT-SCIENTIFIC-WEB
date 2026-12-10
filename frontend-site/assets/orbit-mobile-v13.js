(function(){
"use strict";
function unlock(){
 try{
  document.documentElement.style.setProperty("overflow-y","auto","important");
  document.body.style.setProperty("overflow-y","auto","important");
  document.body.style.setProperty("height","auto","important");
  document.body.style.setProperty("max-height","none","important");
  var a=document.querySelectorAll("main,main>section,section[id],footer"),i;
  for(i=0;i<a.length;i++){
    a[i].style.setProperty("height","auto","important");
    a[i].style.setProperty("max-height","none","important");
    a[i].style.setProperty("visibility","visible","important");
    a[i].style.setProperty("opacity","1","important");
  }
 }catch(e){}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",unlock,false);else unlock();
window.addEventListener("pageshow",unlock,false);
window.addEventListener("orientationchange",function(){setTimeout(unlock,200)},false);
setTimeout(unlock,500);setTimeout(unlock,1800);
})();