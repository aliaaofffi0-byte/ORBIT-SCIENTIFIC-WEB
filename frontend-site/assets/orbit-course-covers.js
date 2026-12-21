/* fix82: a cover picture for each course by its title, used when the course has no cover uploaded
   in the dashboard (an uploaded cover always wins). */
(function(){
  var MAP=[
    [/الأنسجة|نسيج|histo|tissue/i,'/assets/course-covers/histopathology.jpg'],
    [/المعلوماتية الحيوية|البايو ?إنفورماتكس|bioinformatic/i,'/assets/course-covers/bioinformatics.jpg'],
    [/التسويق|marketing/i,'/assets/course-covers/ai-medical-marketing.jpg']
  ];
  var STOCK=/images\.unsplash\.com\/photo-1576091160399/;
  function pick(t){t=String(t||'');for(var i=0;i<MAP.length;i++){if(MAP[i][0].test(t))return MAP[i][1];}return '';}
  function titleOf(el){var card=el.closest('article,.course-card,.card,a,li')||el.parentElement;var h=card&&card.querySelector('h3,h2,.title');return (el.getAttribute('alt')||'')+' '+(h?h.textContent:'')+' '+(el.textContent||'');}
  function run(){
    document.querySelectorAll('img').forEach(function(img){
      var src=img.getAttribute('src')||'';
      if(!STOCK.test(src)||img.dataset.orbitCover) return;
      var u=pick(titleOf(img)); if(!u) return;
      img.dataset.orbitCover='1'; img.src=u;
    });
    document.querySelectorAll('.ph').forEach(function(ph){
      if(ph.dataset.orbitCover) return;
      var u=pick(ph.textContent); if(!u) return;
      ph.dataset.orbitCover='1';
      var img=document.createElement('img'); img.src=u; img.alt=ph.textContent.trim(); img.loading='lazy';
      img.style.cssText='width:100%;height:100%;object-fit:cover;display:block';
      ph.replaceWith(img);
    });
  }
  var t=null;
  function later(){ if(t) return; t=setTimeout(function(){t=null;run();},120); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',run); else run();
  new MutationObserver(later).observe(document.documentElement,{childList:true,subtree:true});
})();
