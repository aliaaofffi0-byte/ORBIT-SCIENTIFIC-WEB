/* fix82: /publish#journal-search scrolls to the journal search, or to the $5 activation box while search is locked. */
(function(){
  if(location.hash!=='#journal-search') return;
  function go(){
    var ex=document.getElementById('explorer');
    var target=(ex && !ex.classList.contains('hidden'))?ex:(document.getElementById('accessForm')||ex);
    if(!target) return;
    var box=target.closest('section,.panel,.card')||target;
    box.scrollIntoView({behavior:'smooth',block:'start'});
    var q=document.getElementById('journalQuery'); if(ex && !ex.classList.contains('hidden') && q) q.focus({preventScroll:true});
  }
  setTimeout(go,900); setTimeout(go,2200);
})();
