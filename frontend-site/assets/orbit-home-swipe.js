/* fix89 */
(function(){
  var SEL=['#courses .course-grid','.services-grid','.plans-grid','.trainer-grid'];
  function setup(){
    SEL.forEach(function(sel){
      var g=document.querySelector(sel); if(!g||g.classList.contains('orbit-swipe')||g.children.length<2) return;
      g.classList.add('orbit-swipe');
      var hint=document.createElement('div'); hint.className='orbit-swipe-hint'; hint.textContent='اسحب لرؤية المزيد ⟵ ⟶';
      var dots=document.createElement('div'); dots.className='orbit-swipe-dots';
      g.parentNode.insertBefore(hint,g); g.parentNode.insertBefore(dots,g.nextSibling);
      function draw(){
        var kids=[].filter.call(g.children,function(c){return c.offsetParent!==null});
        if(dots.children.length!==kids.length){ dots.innerHTML=kids.map(function(){return '<i></i>'}).join(''); }
        var mid=g.getBoundingClientRect().left+g.clientWidth/2, best=0, bd=1e9;
        kids.forEach(function(c,i){var r=c.getBoundingClientRect(), d=Math.abs(r.left+r.width/2-mid); if(d<bd){bd=d;best=i;}});
        [].forEach.call(dots.children,function(d,i){d.classList.toggle('on',i===best)});
      }
      g.addEventListener('scroll',function(){window.requestAnimationFrame(draw)},{passive:true});
      setTimeout(draw,300); setTimeout(draw,2500);
      // start the plans row on the featured plan
      if(sel==='.plans-grid'){ setTimeout(function(){ var f=g.querySelector('.featured'); if(f && window.matchMedia('(max-width:640px)').matches){ g.scrollLeft+= (f.getBoundingClientRect().left+f.offsetWidth/2)-(g.getBoundingClientRect().left+g.clientWidth/2); draw(); } },1200); }
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',function(){setTimeout(setup,600)}); else setTimeout(setup,600);
  setTimeout(setup,3000); // course cards may arrive later
})();
