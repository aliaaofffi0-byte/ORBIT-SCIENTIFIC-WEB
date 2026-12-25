/* orbit-pay-balance-v1: pay a course from Orbit P2P balance on the checkout page */
(function(){
  var q=new URLSearchParams(location.search); var slug=q.get('slug');
  if(!slug || (q.get('purpose') && q.get('purpose')!=='course')) return;
  function usd(c){return '$'+((Number(c)||0)/100).toFixed(2)}
  function bdi(t){return '<bdi dir="ltr">'+t+'</bdi>'} // fix89: amounts read right inside Arabic text
  function go(){
    var anchor=document.getElementById('orbitIqdBox')||document.getElementById('totalPrice');
    if(!anchor || document.getElementById('opBalBox')) return;
    Promise.all([
      fetch('/api/content/p2p/me',{credentials:'include'}).then(function(r){return r.ok?r.json():null}),
      fetch('/api/courses/'+encodeURIComponent(slug),{credentials:'include'}).then(function(r){return r.json()})
    ]).then(function(x){
      var me=x[0], c=x[1]||{};
      if(c.hasAccess){ var bn=document.createElement('div'); bn.id='opBalBox'; bn.style.cssText='margin:14px 0;padding:18px;border-radius:14px;border:2px solid #2ebd85;background:#eafaf3;line-height:1.9;font-family:Tahoma,Arial,sans-serif;text-align:center'; bn.innerHTML='<b style="font-size:17px">✅ أنت مشترك بهذا الكورس</b><div>ما تحتاج تدفع مرة ثانية.</div><a href="/course.html?slug='+encodeURIComponent(slug)+'" style="display:block;margin-top:10px;border-radius:10px;padding:13px;background:#2ebd85;color:#fff;font-weight:900;text-decoration:none">افتح الكورس وكمّل التعلّم ←</a>'; var cm=document.getElementById('checkoutMain'); if(cm){ cm.innerHTML=''; cm.appendChild(bn); } else { anchor.parentNode.insertBefore(bn, anchor); } return; }
      if(!me) return;
      var price=(c.pricing&&c.pricing.finalPriceCents!=null)?c.pricing.finalPriceCents:(c.course||{}).price_cents;
      var bal=me.balance_cents||0, enough=bal>=price;
      // fix119: say plainly when a discount is already in the price (plan or new-year offer)
      var pr=c.pricing||{}, orig=Number(pr.originalPriceCents)||0, pct=Number(pr.discountPercent)||0;
      var priceHtml=(pct>0&&orig>price)?'<s style="color:#8a8f98;font-weight:400">'+bdi(usd(orig))+'</s> <b>'+bdi(usd(price))+'</b> <span style="display:inline-block;background:#2ebd85;color:#fff;border-radius:999px;padding:0 9px;font-size:12px;font-weight:800">خصم '+pct+'%'+(pr.promoApplied?' · عرض رأس السنة':'')+'</span>':'<b>'+bdi(usd(price))+'</b>';
      var box=document.createElement('div'); box.id='opBalBox';
      box.style.cssText='margin:14px 0;padding:16px;border-radius:14px;border:2px solid #fcd535;background:#fffbea;line-height:1.9;font-family:Tahoma,Arial,sans-serif';
      box.innerHTML='<b style="font-size:16px">💰 ادفع من رصيد أوربت</b><div>رصيدك: <b>'+bdi(usd(bal))+'</b> — سعر الكورس: '+priceHtml+'</div>'+
        (enough?'<button type="button" id="opPayBal" style="margin-top:8px;width:100%;border:0;border-radius:10px;padding:13px;background:#2ebd85;color:#fff;font-weight:900;font-size:16px;cursor:pointer">ادفع '+usd(price)+' وفعّل الكورس فورًا</button>'
        :'<div style="color:#7a5b00">تحتاج '+bdi(usd(price-bal))+' بعد.</div><a href="/p2p.html?amount='+Math.ceil((price-bal)/100)+'&back='+encodeURIComponent(location.pathname+location.search)+'" style="display:block;text-align:center;margin-top:8px;border-radius:10px;padding:12px;background:#fcd535;color:#181a20;font-weight:900;text-decoration:none">اشحن رصيدك من وكيل ←</a>')+
        '<div id="opPayMsg" style="font-size:13px;margin-top:6px"></div>';
      anchor.parentNode.insertBefore(box, anchor.nextSibling);
      var b=document.getElementById('opPayBal');
      // fix74: one key per payment attempt; the server refuses the same key twice.
      function idemKey(){var r=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2));return ('op-'+r).replace(/[^A-Za-z0-9_-]/g,'').slice(0,80)}
      var key=idemKey();
      if(b) b.onclick=function(){
        if(!confirm('راح ينخصم '+usd(price)+' من رصيد أوربت ويتفعل الكورس. متابعة؟')) return;
        b.disabled=true; b.textContent='جاري الدفع...';
        fetch('/api/content/p2p/pay-course',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({slug:slug})})
          .then(function(r){return r.json().then(function(d){if(!r.ok) throw new Error(d.message||'تعذر الدفع');return d})})
          .then(function(){document.getElementById('opPayMsg').innerHTML='<b style="color:#1a8f62">✅ تفعل الكورس! جاري فتحه...</b>';setTimeout(function(){location.href='/course.html?slug='+encodeURIComponent(slug)},1200)})
          .catch(function(e){document.getElementById('opPayMsg').innerHTML='<b style="color:#c9283e">'+e.message+'</b>';b.disabled=false;b.textContent='ادفع '+usd(price)+' وفعّل الكورس فورًا';});
      };
    }).catch(function(){});
  }
  // fix89: a clear way back to the course page
  (function(){ var t=document.getElementById('checkoutSubtitle'); var h=t&&t.parentNode; if(!h||document.getElementById('opBackCourse')) return;
    var a=document.createElement('a'); a.id='opBackCourse'; a.href='/course.html?slug='+encodeURIComponent(slug); a.textContent='→ الرجوع لصفحة الكورس';
    a.style.cssText='display:inline-block;margin-bottom:10px;color:#4d7cff;font-weight:800;text-decoration:none;font-size:14px'; h.insertBefore(a,h.firstChild); })();
  var n=0, iv=setInterval(function(){ n++; if(document.getElementById('totalPrice')||n>30){ clearInterval(iv); setTimeout(go,900); } },300);
})();
