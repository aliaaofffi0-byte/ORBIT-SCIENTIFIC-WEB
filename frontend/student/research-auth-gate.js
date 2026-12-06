
(function(){
  const state={user:null,pending:null};
  function modal(){
    let m=document.getElementById('oreAuthModal');
    if(m)return m;
    m=document.createElement('div');
    m.id='oreAuthModal';
    m.className='ore-auth-overlay hidden';
    m.innerHTML=`
      <div class="ore-auth-card" role="dialog" aria-modal="true" aria-labelledby="oreAuthTitle">
        <button class="ore-auth-close" type="button" aria-label="إغلاق">×</button>
        <div class="ore-auth-brand">Orbit Research Experts</div>
        <h2 id="oreAuthTitle">سجّل دخولك لإكمال الطلب</h2>
        <p class="ore-auth-sub">بعد تسجيل الدخول سنرجعك مباشرة إلى نفس الخطوة بدون ما تعيد أي شيء.</p>
        <form id="oreLoginForm">
          <label>البريد الإلكتروني</label>
          <input name="email" type="email" autocomplete="email" required>
          <label>كلمة المرور</label>
          <input name="password" type="password" autocomplete="current-password" required>
          <div id="oreTotpWrap" class="hidden">
            <label>رمز التحقق</label>
            <input name="totpCode" inputmode="text" maxlength="32" autocomplete="one-time-code">
          </div>
          <button class="btn btn-primary ore-auth-submit" type="submit">تسجيل الدخول والمتابعة</button>
        </form>
        <div id="oreAuthMessage" class="ore-auth-message"></div>
        <div class="ore-auth-links">
          <a id="oreCreateAccountLink" href="/login.html?return=%2Fresearch-expert-apply.html">إنشاء حساب جديد</a>
          <a href="/login.html">نسيت كلمة المرور؟</a>
        </div>
      </div>`;
    document.body.appendChild(m);
    m.querySelector('.ore-auth-close').onclick=()=>close();
    m.addEventListener('click',e=>{if(e.target===m)close()});
    m.querySelector('#oreLoginForm').onsubmit=login;
    return m;
  }
  function open(options={}){
    const m=modal();
    state.pending=options.onSuccess||null;
    m.querySelector('#oreAuthTitle').textContent=options.title||'سجّل دخولك لإكمال الطلب';
    const createLink=m.querySelector('#oreCreateAccountLink');
    if(createLink){
      const expertIntent=sessionStorage.getItem('ore_intent')==='expert_apply' || location.pathname.includes('research-expert-apply');
      const target=expertIntent?'/research-expert-apply.html':location.pathname+location.search;
      createLink.href='/login.html?return='+encodeURIComponent(target);
      createLink.onclick=()=>sessionStorage.setItem('ore_after_auth',target);
    }
    m.querySelector('.ore-auth-sub').textContent=options.subtitle||'بعد تسجيل الدخول سنرجعك مباشرة إلى نفس الخطوة بدون ما تعيد أي شيء.';
    m.querySelector('#oreAuthMessage').textContent='';
    m.classList.remove('hidden');
    setTimeout(()=>m.querySelector('input[name=email]').focus(),20);
  }
  function close(){const m=document.getElementById('oreAuthModal');if(m)m.classList.add('hidden')}
  async function me(){
    try{
      const r=await fetch('/api/auth/me',{credentials:'include'});
      if(!r.ok)throw new Error();
      const d=await r.json();state.user=d.user||d;return state.user;
    }catch{state.user=null;return null}
  }
  async function login(e){
    e.preventDefault();
    const form=e.currentTarget,m=modal(),msg=m.querySelector('#oreAuthMessage'),submit=m.querySelector('.ore-auth-submit');
    msg.textContent='جارٍ تسجيل الدخول...';submit.disabled=true;
    const payload=Object.fromEntries(new FormData(form));
    const code=String(payload.totpCode||'').trim();
    delete payload.totpCode;
    if (/^[0-9]{6}$/.test(code)) payload.totpCode=code;
    else if (/^[a-fA-F0-9]{32}$/.test(code)) payload.recoveryCode=code;
    else if (code) {msg.textContent='رمز التحقق غير صالح';submit.disabled=false;return;}
    try{
      const r=await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){
        if(r.status===404){
          const target=sessionStorage.getItem('ore_after_auth') || location.pathname+location.search;
          location.href='/login.html?return='+encodeURIComponent(target);
          return;
        }
        throw new Error(d.message||'تعذر تسجيل الدخول');
      }
      if(d.requiresTotp){
        m.querySelector('#oreTotpWrap').classList.remove('hidden');
        msg.textContent='أدخل رمز التحقق أو رمز الاسترداد ثم اضغط تسجيل الدخول.';
        return;
      }
      state.user=d.user||null;msg.textContent='تم تسجيل الدخول بنجاح';const action=state.pending;close();
      if(typeof action==='function')await action(state.user);
      document.dispatchEvent(new CustomEvent('ore:authenticated',{detail:state.user}));
    }catch(err){msg.textContent=err.message||'بيانات الدخول غير صحيحة'}
    finally{submit.disabled=false}
  }
  async function requireAuth(action,options={}){
    const u=await me();
    if(u){if(typeof action==='function')return action(u);return u}
    open({...options,onSuccess:action});return null;
  }
  window.OrbitResearchAuth={me,open,close,requireAuth,get user(){return state.user}};
})();
