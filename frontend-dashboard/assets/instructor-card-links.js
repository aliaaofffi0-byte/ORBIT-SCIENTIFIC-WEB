(function(){
async function wire(){
  const grid=document.getElementById('dynamicTrainerGrid'); if(!grid)return;
  let data;try{const r=await fetch('/api/content/instructors');data=await r.json()}catch(e){return}
  const list=data.instructors||[];
  function apply(){
    const cards=[...grid.querySelectorAll('.trainer')];
    cards.forEach((card,idx)=>{
      let t=list[idx];
      const txt=(card.textContent||'').trim();
      if(!t)t=list.find(x=>txt.includes(x.name)||txt.includes(x.name_en||''));
      if(!t)return;
      card.dataset.instructorId=t.id;
      card.setAttribute('role','link');card.setAttribute('tabindex','0');
      card.style.cursor='pointer';
      card.onclick=()=>location.href='/instructor.html?id='+encodeURIComponent(t.id);
      card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();card.click()}};
    });
  }
  apply();
  new MutationObserver(apply).observe(grid,{childList:true,subtree:true});
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',wire);else wire();
})();