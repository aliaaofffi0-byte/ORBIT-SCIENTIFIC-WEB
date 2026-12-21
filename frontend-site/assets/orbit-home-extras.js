/* fix82: home page extras.
   1) "تواصل معنا" in the cover opens the support window (call / WhatsApp / email); without it, /contact.html.
   2) Every part of the Orbit Publish preview opens Orbit Publish (the search box opens the journal search). */
(function(){
  function openSupport(e){
    var m=document.getElementById('orbitSupportCenter');
    if(m){ e.preventDefault(); m.classList.add('open'); }
  }
  function wire(){
    var b=document.getElementById('orbitCoverContact');
    if(b && !b.dataset.wired){ b.dataset.wired='1'; b.addEventListener('click',openSupport); }
    var sec=document.getElementById('orbit-publish-entry'); if(!sec || sec.dataset.wired) return;
    sec.dataset.wired='1';
    var css=document.createElement('style');
    css.textContent='#orbit-publish-entry .orbit-publish-feature,#orbit-publish-entry .orbit-publish-search-demo,#orbit-publish-entry .orbit-publish-demo-card,#orbit-publish-entry .orbit-publish-stat,#orbit-publish-entry .orbit-publish-preview-top{cursor:pointer;transition:transform .15s,box-shadow .15s}#orbit-publish-entry .orbit-publish-feature:hover,#orbit-publish-entry .orbit-publish-search-demo:hover,#orbit-publish-entry .orbit-publish-demo-card:hover,#orbit-publish-entry .orbit-publish-stat:hover{transform:translateY(-2px);box-shadow:0 8px 22px rgba(34,211,238,.18)}';
    document.head.appendChild(css);
    function link(el,href){ el.setAttribute('role','link'); el.tabIndex=0;
      el.addEventListener('click',function(){ location.href=href; });
      el.addEventListener('keydown',function(ev){ if(ev.key==='Enter') location.href=href; }); }
    sec.querySelectorAll('.orbit-publish-search-demo').forEach(function(el){ link(el,'/publish#journal-search'); });
    sec.querySelectorAll('.orbit-publish-feature').forEach(function(el){ link(el,/ISSN|بحث/.test(el.textContent)?'/publish#journal-search':'/publish'); });
    sec.querySelectorAll('.orbit-publish-demo-card,.orbit-publish-stat,.orbit-publish-preview-top').forEach(function(el){ link(el,'/publish'); });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',wire); else wire();
  setTimeout(wire,1500); setTimeout(wire,4000);
})();
