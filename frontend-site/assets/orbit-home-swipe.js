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

/* fix90: fold long sections on phones */
(function(){
  if(!window.matchMedia('(max-width:640px)').matches) return;
  var FOLD=[['#orbit-publish-entry .orbit-publish-home',900],['#journal .panel',700],['#preview .video-copy',380],['.smart-contest',520],['#orbit-research-experts-entry .ore-box',560],['#orbit-agent-entry .oag-box',560]];
  function bgOf(el){ var n=el; while(n&&n!==document.body){ var c=getComputedStyle(n).backgroundColor; if(c&&c!=='rgba(0, 0, 0, 0)'&&c!=='transparent') return c; n=n.parentElement; } return '#f4f8fb'; }
  function fold(){
    FOLD.forEach(function(f){
      var el=document.querySelector(f[0]); if(!el||el.classList.contains('orbit-fold')||el.offsetHeight<f[1]+160) return;
      el.classList.add('orbit-fold'); el.style.maxHeight=f[1]+'px'; el.style.setProperty('--orbit-fold-bg',bgOf(el.parentElement||el));
      var b=document.createElement('button'); b.type='button'; b.className='orbit-fold-btn'; b.setAttribute('data-no-translate',''); b.textContent='عرض المزيد ▾';
      b.onclick=function(){ var open=!el.classList.contains('open'); el.classList.toggle('open',open); el.style.maxHeight=open?(el.scrollHeight+40)+'px':f[1]+'px'; b.textContent=open?'عرض أقل ▴':'عرض المزيد ▾'; if(!open) el.scrollIntoView({block:'start',behavior:'smooth'}); };
      el.parentNode.insertBefore(b,el.nextSibling);
    });
  }
  setTimeout(fold,1500); setTimeout(fold,4000);
})();

/* fix91: a signed-in visitor sees "لوحة الطالب" in the cover instead of the sign-up button */
(function(){
  var d=document.getElementById('orbitCoverDash'); if(!d) return;
  fetch('/api/auth/me',{credentials:'include',cache:'no-store'}).then(function(r){return r.ok?r.json():null}).then(function(x){
    var u=x&&x.user; if(!u) return;
    if(u.role==='admin'){ d.href='/admin.html'; d.textContent='لوحة الإدارة'; }
    d.style.display='';
  }).catch(function(){});
})();
