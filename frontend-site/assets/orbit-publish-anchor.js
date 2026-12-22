/* fix82: /publish#journal-search scrolls to the journal search, or to the $5 activation box while search is locked.
   fix94: the home-page chips open the search with their filter already set:
   /publish?index=scopus|doaj&quartile=Q1&oa=1&noapc=1#journal-search — and run it when the search is open. */
(function(){
  if(location.hash!=='#journal-search') return;
  var q=new URLSearchParams(location.search), ran=false;
  var want={ indexFilter:/^(scopus|doaj)$/.test(q.get('index')||'')?q.get('index'):'', quartileFilter:/^Q[1-4]$/.test(q.get('quartile')||'')?q.get('quartile'):'', oaFilter:q.get('oa')==='1'?'1':'', noApcFilter:q.get('noapc')==='1'?'1':'' };
  var any=Object.keys(want).some(function(k){return want[k]});
  function go(){
    var ex=document.getElementById('explorer'), open=ex && !ex.classList.contains('hidden');
    var target=open?ex:(document.getElementById('accessForm')||ex);
    if(!target) return;
    (target.closest('section,.panel,.card')||target).scrollIntoView({behavior:'smooth',block:'start'});
    if(!open) return;
    if(any && !ran){
      ran=true;
      Object.keys(want).forEach(function(id){ var el=document.getElementById(id); if(el && want[id]) el.value=want[id]; });
      var b=document.getElementById('searchBtn'); if(b) b.click();
    } else { var s=document.getElementById('journalQuery'); if(s) s.focus({preventScroll:true}); }
  }
  setTimeout(go,900); setTimeout(go,2200);
})();
