/* fix89 */
(function(){
  var cta=document.getElementById('ctaBtn'), bar=document.getElementById('orbitStickyBuy'); if(!cta||!bar||!('IntersectionObserver' in window)) return;
  var inView=true;
  function usable(){ return cta.style.display!=='none' && cta.offsetParent!==null && !cta.disabled; }
  function sync(){
    var show=!inView && usable() && window.matchMedia('(max-width:820px)').matches;
    bar.classList.toggle('on',show); document.body.classList.toggle('orbit-sticky-on',show); bar.setAttribute('aria-hidden',show?'false':'true');
    document.getElementById('orbitStickyBtn').textContent=(cta.textContent||'').trim()||'اشترك الآن';
    var pf=document.querySelector('#priceLine .price-final'); document.getElementById('orbitStickyPrice').textContent=pf?pf.textContent.trim():'';
  }
  new IntersectionObserver(function(e){ inView=e[0].isIntersecting; sync(); }).observe(cta);
  document.getElementById('orbitStickyBtn').onclick=function(){ cta.click(); };
  setInterval(sync,1500);
})();
