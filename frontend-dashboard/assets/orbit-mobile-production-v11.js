(function(){
  'use strict';
  function setVH(){document.documentElement.style.setProperty('--orbit-vh',(window.innerHeight*.01)+'px')}
  function normalize(){
    setVH();
    document.documentElement.setAttribute('data-orbit-mobile-production','v11');
    if(window.innerWidth<=650){
      document.querySelectorAll('.video-wrap iframe').forEach(function(f){f.style.removeProperty('transform');f.style.removeProperty('min-height')});
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',normalize,{once:true}); else normalize();
  window.addEventListener('pageshow',normalize);
  window.addEventListener('orientationchange',function(){setTimeout(normalize,150)});
  var t; window.addEventListener('resize',function(){clearTimeout(t);t=setTimeout(setVH,100)});
})();
