
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const forgotForm = document.getElementById('forgotForm');
const verifyForm = document.getElementById('verifyForm');
const resetOtpForm = document.getElementById('resetOtpForm');
const newPasswordForm = document.getElementById('newPasswordForm');

function showOnly(form) {
  [loginForm, registerForm, forgotForm, verifyForm, resetOtpForm, newPasswordForm].forEach(f => f.classList.toggle('hidden', f !== form));
}
document.getElementById('showRegister').onclick = () => showOnly(registerForm);
document.getElementById('showLogin').onclick = () => showOnly(loginForm);
document.getElementById('forgotLink').onclick = () => showOnly(forgotForm);
document.getElementById('backToLogin').onclick = () => showOnly(loginForm);
document.getElementById('verifyBackToLogin').onclick = () => showOnly(loginForm);

document.getElementById('togglePassword').onclick = function () {
  const password = document.getElementById('loginPassword');
  password.type = password.type === 'password' ? 'text' : 'password';
  this.textContent = password.type === 'password' ? 'إظهار' : 'إخفاء';
};

async function redirectAfterLogin(user) {
  if (user && user.role === 'admin') {
    location.href = 'admin.html';
    return;
  }

  try { await OrbitAPI.logout(); } catch (_) {}

  const errorBox = document.getElementById('loginError');
  if (errorBox) {
    errorBox.textContent = 'هذا الرابط مخصص لحسابات الإدارة فقط.';
    errorBox.style.display = 'block';
  }
}

// If already logged in, skip straight to the right dashboard.
OrbitAPI.me()
  .then(({ user }) => redirectAfterLogin(user))
  .catch(() => {});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById('loginError');
  const successBox = document.getElementById('loginSuccess');
  errorBox.style.display = 'none'; successBox.style.display = 'none';
  const btn = document.getElementById('loginSubmitBtn');
  btn.disabled = true;
  try {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const totpCode = document.getElementById('loginTotp').value.trim();
    const result = await apiPost('/login', { email, password, totpCode: /^[0-9]{6}$/.test(totpCode) ? totpCode : undefined, recoveryCode: /^[a-fA-F0-9]{32}$/.test(totpCode) ? totpCode : undefined });
    if (result.requiresTotp) {
      document.getElementById('totpField').classList.remove('hidden');
      successBox.textContent = 'أدخل رمز التحقق من تطبيق المصادقة الخاص بك';
      successBox.style.display = 'block';
      btn.disabled = false;
      return;
    }
    redirectAfterLogin(result.user);
  } catch (err) {
    if (err.code === 'email_not_verified') {
      document.getElementById('verifyEmail').value = document.getElementById('loginEmail').value.trim();
      showOnly(verifyForm);
      return;
    }
    errorBox.textContent = err.message || 'بيانات الدخول غير صحيحة';
    errorBox.style.display = 'block';
    btn.disabled = false;
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById('registerError');
  errorBox.style.display = 'none';
  const btn = document.getElementById('registerSubmitBtn');
  btn.disabled = true;
  try {
    const payload = {
      firstName: document.getElementById('regFirst').value.trim(),
      lastName: document.getElementById('regLast').value.trim(),
      email: document.getElementById('regEmail').value.trim(),
      phone: document.getElementById('regPhone').value.trim() || undefined,
      password: document.getElementById('regPassword').value,
      referralCode: document.getElementById('regReferral').value.trim() || undefined,
    };
    const result = await OrbitAPI.register(payload);
    const successBox = document.getElementById('registerSuccess');
    successBox.textContent = result.message || 'تم إرسال رمز التحقق إلى بريدك.';
    successBox.style.display = 'block';
    document.getElementById('verifyEmail').value = result.email || payload.email;
    document.getElementById('verifyIntro').textContent = `أرسلنا رمزًا من 6 أرقام إلى ${result.email || payload.email}. أدخله لتفعيل الحساب.`;
    setTimeout(() => showOnly(verifyForm), 1200);
  } catch (err) {
    if (err.code === 'email_pending_verification' || err.code === 'email_delivery_failed') {
      const email = document.getElementById('regEmail').value.trim();
      document.getElementById('verifyEmail').value = email;
      document.getElementById('verifyIntro').textContent =
        err.code === 'email_delivery_failed'
          ? 'تم حفظ حسابك، لكن تعذر إرسال الرمز. اضغط إعادة إرسال الرمز بعد دقيقة.'
          : `هذا الحساب ينتظر التفعيل. اطلب رمزًا جديدًا إلى ${email}.`;
      showOnly(verifyForm);
      btn.disabled = false;
      return;
    }
    errorBox.textContent = (err && err.message === 'Failed to fetch') ? 'تعذر الاتصال بخادم Orbit. شغّلي START_ORBIT_FINAL.bat واتركي نافذة الخادم السوداء مفتوحة.' : (err.message || 'تعذر إنشاء الحساب');
    errorBox.style.display = 'block';
    btn.disabled = false;
  }
});

verifyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById('verifyError');
  const successBox = document.getElementById('verifySuccess');
  const btn = document.getElementById('verifySubmitBtn');
  errorBox.style.display = 'none'; successBox.style.display = 'none'; btn.disabled = true;
  try {
    const result = await OrbitAPI.verifyEmail({
      email: document.getElementById('verifyEmail').value.trim(),
      code: document.getElementById('verifyCode').value.trim(),
    });
    successBox.innerHTML = `${result.message || 'تم تفعيل الحساب بنجاح.'}<br><a class="whatsapp-link" href="${result.whatsappContactUrl}" target="_blank" rel="noopener">تواصل معنا عبر واتساب</a>`;
    successBox.style.display = 'block';
    setTimeout(() => redirectAfterLogin(result.user), 3500);
  } catch (err) {
    errorBox.textContent = err.message || 'تعذر تأكيد الحساب';
    errorBox.style.display = 'block';
    btn.disabled = false;
  }
});

document.getElementById('resendCodeBtn').onclick = async function () {
  const errorBox = document.getElementById('verifyError');
  const successBox = document.getElementById('verifySuccess');
  errorBox.style.display = 'none'; successBox.style.display = 'none'; this.disabled = true;
  try {
    const result = await OrbitAPI.resendVerification(document.getElementById('verifyEmail').value.trim());
    successBox.textContent = result.message || 'تم إرسال رمز جديد.';
    successBox.style.display = 'block';
  } catch (err) {
    errorBox.textContent = err.message || 'تعذر إعادة إرسال الرمز';
    errorBox.style.display = 'block';
  } finally {
    setTimeout(() => { this.disabled = false; }, 60000);
  }
};

let resetState = { email:'', channel:'email', uid:null, resetToken:null, timer:null, remaining:0 };
function apiPost(path, body){
  return fetch('/api/auth'+path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'include',body:JSON.stringify(body)}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(d.message||'تعذر إكمال الطلب');e.code=d.error;throw e;}return d;});
}
function startResetCountdown(seconds=60){
  clearInterval(resetState.timer); resetState.remaining=seconds;
  const el=document.getElementById('resetCountdown'), btn=document.getElementById('resendResetOtp'); btn.disabled=true;
  const tick=()=>{el.textContent=String(resetState.remaining); if(resetState.remaining--<=0){clearInterval(resetState.timer);btn.disabled=false;el.textContent='0';}}; tick(); resetState.timer=setInterval(tick,1000);
}
async function sendResetOtp(){
  const result=await apiPost('/password-reset/otp/request',{email:resetState.email,channel:resetState.channel});
  document.getElementById('resetOtpIntro').textContent = resetState.channel==='whatsapp' ? 'إذا كان الحساب مرتبطًا برقم واتساب، سيصلك رمز من 6 أرقام. أدخله هنا خلال 10 دقائق.' : 'إذا كان البريد مسجّلًا، سيصلك رمز من 6 أرقام. أدخله هنا خلال 10 دقائق.';
  showOnly(resetOtpForm); startResetCountdown(60); return result;
}
forgotForm.addEventListener('submit', async (e) => {
  e.preventDefault(); const err=document.getElementById('forgotError'), btn=document.getElementById('forgotSubmitBtn'); err.style.display='none'; btn.disabled=true;
  resetState.email=document.getElementById('forgotEmail').value.trim(); resetState.channel=document.querySelector('input[name="resetChannel"]:checked').value;
  try{ await sendResetOtp(); }catch(x){ err.textContent=x.message||'تعذر إرسال الرمز'; err.style.display='block'; }finally{btn.disabled=false;}
});
document.getElementById('otpBack').onclick=(e)=>{e.preventDefault();showOnly(forgotForm)};
document.getElementById('resendResetOtp').onclick=async function(){const err=document.getElementById('resetOtpError'),ok=document.getElementById('resetOtpSuccess');err.style.display=ok.style.display='none';this.disabled=true;try{await sendResetOtp();ok.textContent='تم طلب رمز جديد.';ok.style.display='block';}catch(x){err.textContent=x.message||'تعذر إعادة الإرسال';err.style.display='block';startResetCountdown(60);}};
resetOtpForm.addEventListener('submit',async(e)=>{e.preventDefault();const err=document.getElementById('resetOtpError'),btn=document.getElementById('resetOtpBtn');err.style.display='none';btn.disabled=true;try{const r=await apiPost('/password-reset/otp/verify',{email:resetState.email,code:document.getElementById('resetOtpCode').value.trim()});resetState.uid=r.uid;resetState.resetToken=r.resetToken;showOnly(newPasswordForm);}catch(x){err.textContent=x.message||'الرمز غير صحيح';err.style.display='block';}finally{btn.disabled=false;}});
newPasswordForm.addEventListener('submit',async(e)=>{e.preventDefault();const err=document.getElementById('newPasswordError'),ok=document.getElementById('newPasswordSuccess'),btn=document.getElementById('newPasswordBtn');err.style.display=ok.style.display='none';const p=document.getElementById('newResetPassword').value,c=document.getElementById('confirmResetPassword').value;if(p!==c){err.textContent='كلمتا المرور غير متطابقتين';err.style.display='block';return;}btn.disabled=true;try{await apiPost('/password-reset/confirm',{uid:resetState.uid,token:resetState.resetToken,newPassword:p});ok.textContent='تم تغيير كلمة المرور بنجاح. سيتم تحويلك لتسجيل الدخول.';ok.style.display='block';setTimeout(()=>{showOnly(loginForm);document.getElementById('loginEmail').value=resetState.email;},1800);}catch(x){err.textContent=x.message||'تعذر تغيير كلمة المرور';err.style.display='block';}finally{btn.disabled=false;}});

// Pre-fill referral code from a link like login.html?ref=A1B2C3
const params = new URLSearchParams(location.search);
if (location.hash === '#register') showOnly(registerForm);
if (params.get('ref')) {
  document.getElementById('regReferral').value = params.get('ref');
  showOnly(registerForm);
}
