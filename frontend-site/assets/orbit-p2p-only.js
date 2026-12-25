/* fix73: checkout is P2P only (like Binance). Hides the old manual transfer + receipt upload,
   shows how to pay from Orbit balance, and adds membership payment from balance. */
(function(){
  var q=new URLSearchParams(location.search), purpose=q.get('purpose')||'course';
  function usd(c){return '$'+((Number(c)||0)/100).toFixed(2)}
  function bdi(t){return '<bdi dir="ltr">'+t+'</bdi>'} // fix89: amounts read right inside Arabic text
  function el(id){return document.getElementById(id)}
  // fix74: one key per payment attempt; the server refuses the same key twice (two clicks, a resent request).
  function idemKey(){var r=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():(Date.now().toString(36)+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2));return ('op-'+r).replace(/[^A-Za-z0-9_-]/g,'').slice(0,80)}
  var box='margin:14px 0;padding:16px;border-radius:14px;border:2px solid #fcd535;background:#fffbea;line-height:1.9;font-family:Tahoma,Arial,sans-serif';
  var btn='display:block;width:100%;text-align:center;margin-top:8px;border:0;border-radius:10px;padding:13px;font-weight:900;font-size:16px;text-decoration:none;cursor:pointer';
  var isEn=(function(){try{return (window.OrbitI18n&&window.OrbitI18n.getLocale&&window.OrbitI18n.getLocale())==='en'}catch(e){return false}})();
  var li='display:flex;gap:9px;align-items:flex-start;margin:6px 0', num='flex:0 0 24px;height:24px;border-radius:50%;background:#fcd535;color:#181a20;display:grid;place-items:center;font-weight:900;font-size:13px';
  var steps='<div style="margin:10px 0 2px;font-size:14px;color:#5b4a00"><b style="display:block;margin-bottom:4px">'+(isEn?'How to pay':'كيف تدفع؟')+'</b>'+
    (isEn?['Buy Orbit balance from one of our agents (Zain Cash or any method the agent accepts).','The balance is added to your account as soon as the agent confirms your transfer.','Come back here and pay from your balance; the course opens instantly.']
         :['اشترِ رصيد أوربت من أحد وكلائنا (زين كاش أو أي وسيلة يقبلها الوكيل).','يُضاف الرصيد إلى حسابك بمجرد أن يؤكد الوكيل استلام تحويلك.','ارجع إلى هذه الصفحة وادفع من رصيدك، ويُفتح الكورس فورًا.'])
    .map(function(t,k){return '<div style="'+li+'"><span style="'+num+'">'+(k+1)+'</span><span>'+t+'</span></div>'}).join('')+'</div>';
  fetch('/api/payment-methods',{credentials:'include'}).then(function(r){return r.json()}).then(function(pm){
    if(pm && pm.manual) return;                      // manual payments reopened by the admin: leave the page as it was
    var css=document.createElement('style');
    css.textContent='#paymentTitle,#paymentMethods,#paymentDetails,.orbit-proof,#reviewNotice,#submitPayment,#secureNote{display:none!important}';
    document.head.appendChild(css);
    var SUB=isEn?'You pay from your Orbit balance: top it up from one of our agents, then pay and the course opens instantly.':'الدفع في أوربت يتم من رصيدك: اشحن رصيدك من أحد وكلائنا، ثم ادفع منه ويُفتح الكورس فورًا.';
    var keep=setInterval(function(){var sub=el('checkoutSubtitle'); if(sub && sub.textContent!==SUB) sub.textContent=SUB;},250); setTimeout(function(){clearInterval(keep)},8000);
    fetch('/api/auth/me',{credentials:'include'}).then(function(r){return r.ok?r.json():null}).then(function(me){
      var main=el('checkoutMain'); if(!main) return;
      if(!me){
        var d=document.createElement('div'); d.style.cssText=box;
        d.innerHTML='<b style="font-size:16px">💰 ادفع من رصيد أوربت</b>'+steps+'<a href="/login.html?next='+encodeURIComponent(location.pathname+location.search)+'#register" style="'+btn+';background:#2ebd85;color:#fff">أنشئ حسابك حتى تكمل ←</a><div style="margin-top:8px;font-size:13px">عندك حساب؟ <a href="/login.html?next='+encodeURIComponent(location.pathname+location.search)+'" style="color:#2f5fe0;font-weight:800">سجّل الدخول</a></div>';
        main.appendChild(d); return;
      }
      if(purpose==='course'){ var t=setInterval(function(){var b=el('opBalBox'); if(b){clearInterval(t); if(b.parentNode!==main) main.appendChild(b); if(!el('opSteps')&&!el('opPayBal')){var s=document.createElement('div');s.id='opSteps';s.innerHTML=steps;b.appendChild(s);}}},400); setTimeout(function(){clearInterval(t)},15000); return; }
      if(purpose!=='membership') return;
      var tierCode=q.get('tier'), cycle=q.get('cycle')==='annual'?'annual':'monthly';
      Promise.all([fetch('/api/membership/tiers').then(function(r){return r.json()}),fetch('/api/content/p2p/me',{credentials:'include'}).then(function(r){return r.ok?r.json():{}}),fetch('/api/membership/mine',{credentials:'include'}).then(function(r){return r.ok?r.json():{}}).catch(function(){return {}}),fetch('/api/membership/plan-state',{credentials:'include',cache:'no-store'}).then(function(r){return r.ok?r.json():{}}).catch(function(){return {}}),fetch('/api/content/occasions/current',{credentials:'include',cache:'no-store'}).then(function(r){return r.ok?r.json():{}}).catch(function(){return {}})]).then(function(x){
        var tiers=(x[0]&&(x[0].tiers||x[0]))||[], tier=tiers.filter(function(t){return String(t.code)===String(tierCode)})[0]; if(!tier) return;
        // fix74 (third review, point 3): an active plan is never replaced; say so before any button.
        var act=(x[2]||{}).active;
        // fix100: in the last 7 days the same plan or a higher one can be paid; the server adds the new period after the current end.
        var utc=function(v){var t=String(v||'');return new Date(/^\d{4}-\d\d-\d\d \d/.test(t)?t.replace(' ','T')+'Z':t).getTime()};
        var rank=function(c){var t=tiers.filter(function(x){return String(x.code)===String(c)})[0];return t?Number(t.sort_order)||0:0};
        var left=act&&act.expires_at?utc(act.expires_at)-Date.now():Infinity, inWin=left<=7*86400000;
        var renewing=!!act && left>0 && inWin && rank(tierCode)>=rank(act.tier_code);
        // fix114: a higher plan before the window: pay only the difference for the days left.
        var up=((x[3]||{}).options||[]).filter(function(o){return String(o.code)===String(tierCode)&&o.mode==='difference'})[0];
        if(act && up){
          var esc=function(v){return String(v||'').replace(/[<>&"]/g,'')}, fromName=esc((x[3].active||{}).name_ar||act.tier_code), toName=esc(up.name_ar||tier.name_ar||tierCode);
          var bal2=(x[1]||{}).balance_cents||0, ok2=bal2>=up.price_cents;
          var u=document.createElement('div'); u.id='opBalBox'; u.style.cssText=box; u.setAttribute('data-no-translate','');
          u.innerHTML='<b style="font-size:17px">⬆️ طوّر باقتك من '+fromName+' إلى '+toName+'</b>'+
            '<div style="margin:6px 0">تدفع <b>الفرق بس</b> بين الباقتين للأيام الباقية من اشتراكك: <b style="font-size:20px">'+bdi(usd(up.price_cents))+'</b></div>'+
            '<div style="font-size:14px;color:#5b4a00">مزايا '+toName+' تبدأ هسه، وباقتك تنتهي بنفس موعدها: <b>'+bdi(String(act.expires_at||'').slice(0,10))+'</b>.</div>'+
            (ok2?'<button type="button" id="opPayUp" style="'+btn+';background:#2ebd85;color:#fff">ادفع الفرق '+usd(up.price_cents)+' وطوّر باقتك</button>'
               :'<div style="color:#7a5b00">تحتاج '+bdi(usd(up.price_cents-bal2))+' بعد.</div><a href="/p2p.html?amount='+Math.ceil((up.price_cents-bal2)/100)+'&back='+encodeURIComponent(location.pathname+location.search)+'" style="'+btn+';background:#fcd535;color:#181a20">اشحن رصيدك من وكيل ←</a>')+
            '<div id="opPayMsg" style="font-size:13px;margin-top:6px"></div>';
          main.appendChild(u);
          var ub=el('opPayUp'), ukey=idemKey(); if(ub) ub.onclick=function(){
            if(!confirm('راح ينخصم '+usd(up.price_cents)+' من رصيدك وتتطور باقتك إلى '+toName+'. متابعة؟')) return;
            ub.disabled=true; ub.textContent='جاري الدفع...';
            fetch('/api/content/p2p/pay-membership',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','Idempotency-Key':ukey},body:JSON.stringify({tierCode:tierCode,billingCycle:up.cycle})})
              .then(function(r){return r.json().then(function(d){if(!r.ok) throw new Error(d.message||'تعذر الدفع');return d})})
              .then(function(){el('opPayMsg').innerHTML='<b style="color:#1a8f62">✅ تطورت باقتك إلى '+toName+'!</b>';setTimeout(function(){location.href='/student.html'},1200)})
              .catch(function(e){el('opPayMsg').innerHTML='<b style="color:#c9283e">'+esc(e.message)+'</b>';ub.disabled=false;ub.textContent='ادفع الفرق '+usd(up.price_cents)+' وطوّر باقتك';});
          };
          return;
        }
        if(act && !renewing && (!act.expires_at || left>0)){
          var w=document.createElement('div'); w.id='opBalBox'; w.style.cssText=box;
          w.innerHTML='<b style="font-size:16px">ℹ️ عندك باقة فعالة</b><div>باقتك الحالية <b>'+String(act.name_ar||((tiers.filter(function(t){return String(t.code)===String(act.tier_code)})[0]||{}).name_ar)||act.tier_code||'').replace(/[<>&"]/g,'')+'</b> فعالة لغاية <b>'+String(act.expires_at||'').slice(0,10)+'</b>.</div><div>'+(inWin?'الباقة الأقل تكدر تختارها بعد ما تنتهي باقتك.':'التجديد ينفتح قبل نهاية باقتك بـ 7 أيام، حتى ما تضيع أيامك المدفوعة.')+'</div><a href="/student.html" style="'+btn+';background:#2ebd85;color:#fff">رجوع للوحتي ←</a>';
          main.appendChild(w); return;
        }
        var pro=(x[4]||{}).promo, proPct=(pro&&pro.active&&pro.eligible)?Number(pro.percent)||0:0; // fix118: the new-year offer, as the server charges it
        var price=Math.round((cycle==='annual'?(tier.annual_price_cents||tier.monthly_price_cents*12):tier.monthly_price_cents)*(1-proPct/100)), bal=(x[1]||{}).balance_cents||0, ok=bal>=price;
        var d=document.createElement('div'); d.id='opBalBox'; d.style.cssText=box;
        d.innerHTML=(proPct?'<div style="background:#fff4d6;border:1px solid #fcd535;border-radius:10px;padding:8px 10px;margin-bottom:8px;color:#6b4e00;font-weight:800">🎁 خصم '+proPct+'% مطبّق على السعر — عرض رأس السنة</div>':'')+(renewing?'<div style="background:#e9fbf3;border:1px solid #2ebd85;border-radius:10px;padding:10px;margin-bottom:8px;color:#0f6b47"><b>'+(String(tierCode)===String(act.tier_code)?'🔁 تجديد باقتك':'⬆️ ترقية باقتك')+'</b><div>'+(String(tierCode)===String(act.tier_code)?'المدة الجديدة تُضاف بعد نهاية باقتك الحالية، فلا يضيع أي يوم.':'مزايا الباقة الجديدة تبدأ فورًا، والمدة الجديدة تُضاف بعد نهاية الحالية.')+'</div></div>':'')+'<b style="font-size:16px">💰 ادفع من رصيد أوربت</b><div>رصيدك: <b>'+bdi(usd(bal))+'</b> — سعر الباقة: <b>'+bdi(usd(price))+'</b></div>'+
          (ok?'<button type="button" id="opPayMem" style="'+btn+';background:#2ebd85;color:#fff">ادفع '+usd(price)+' وفعّل الباقة فوراً</button>'
             :'<div style="color:#7a5b00">تحتاج '+bdi(usd(price-bal))+' بعد.</div><a href="/p2p.html?amount='+Math.ceil((price-bal)/100)+'&back='+encodeURIComponent(location.pathname+location.search)+'" style="'+btn+';background:#fcd535;color:#181a20">اشحن رصيدك من وكيل ←</a>')+
          steps+'<div id="opPayMsg" style="font-size:13px;margin-top:6px"></div>';
        main.appendChild(d);
        var b=el('opPayMem'), key=idemKey(); if(b) b.onclick=function(){
          if(!confirm('راح ينخصم '+usd(price)+' من رصيد أوربت وتتفعّل الباقة. متابعة؟')) return;
          b.disabled=true; b.textContent='جاري الدفع...';
          fetch('/api/content/p2p/pay-membership',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({tierCode:tierCode,billingCycle:cycle})})
            .then(function(r){return r.json().then(function(d){if(!r.ok) throw new Error(d.message||'تعذر الدفع');return d})})
            .then(function(r){el('opPayMsg').innerHTML='<b style="color:#1a8f62">✅ '+(r&&r.renewed?(r.upgraded?'تمت الترقية!':'تم التجديد!'):'تفعّلت الباقة!')+'</b>';setTimeout(function(){location.href='/student.html'},1200)})
            .catch(function(e){el('opPayMsg').innerHTML='<b style="color:#c9283e">'+e.message+'</b>';b.disabled=false;b.textContent='ادفع '+usd(price)+' وفعّل الباقة فوراً';});
        };
      });
    });
  }).catch(function(){});
})();
