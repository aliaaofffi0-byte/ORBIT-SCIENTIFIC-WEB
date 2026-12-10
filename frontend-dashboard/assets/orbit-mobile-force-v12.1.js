(function(){
 'use strict';
 function vh(){document.documentElement.style.setProperty('--orbit-vh',(window.innerHeight*.01)+'px');}
 function normalize(){
   vh(); document.documentElement.setAttribute('data-orbit-mobile-force','v12');
   if(innerWidth<=1024){
     document.querySelectorAll('main, main>section, section[id]').forEach(function(el){
       if(el.style.maxHeight && el.style.maxHeight!=='none') el.style.maxHeight='none';
     });
     document.querySelectorAll('.video-wrap iframe,.video-section iframe,iframe[src*="mediadelivery.net"]').forEach(function(f){
       f.style.removeProperty('transform'); f.style.removeProperty('min-height');
     });
   }
 }
 if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',normalize,{once:true}); else normalize();
 window.addEventListener('pageshow',normalize);
 window.addEventListener('orientationchange',function(){setTimeout(normalize,180)});
 var r; window.addEventListener('resize',function(){clearTimeout(r);r=setTimeout(normalize,120)});
})();
