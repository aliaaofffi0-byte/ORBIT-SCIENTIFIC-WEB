
const statusBox = document.getElementById('statusBox');
const setupArea = document.getElementById('setupArea');
const enabledArea = document.getElementById('enabledArea');
const qrArea = document.getElementById('qrArea');
const err = document.getElementById('err');
const ok = document.getElementById('ok');

function showError(msg){
  err.textContent = msg;
  err.style.display = 'block';
  ok.style.display = 'none';
}

function showOk(msg){
  ok.textContent = msg;
  ok.style.display = 'block';
  err.style.display = 'none';
}

async function authCheck(){
  try{
    const {user} = await OrbitAPI.me();

    if(!user || user.role !== 'admin'){
      location.href = 'login.html';
      return;
    }

    statusBox.style.display = 'none';

    if(user.totpEnabled){
      enabledArea.classList.remove('hidden');
    }else{
      setupArea.classList.remove('hidden');
    }

  }catch(e){
    location.href = 'login.html';
  }
}

document.getElementById('setupBtn').onclick = async () => {
  const currentPassword=await orbitSecurePasswordDialog(
    'أدخل كلمة المرور الحالية لإعداد المصادقة الثنائية'
  );
  if(!currentPassword) return;

  err.style.display = 'none';

  try{
    const r = await fetch('/api/auth/2fa/setup',{
      method:'POST',
      credentials:'include',
      headers:{'Content-Type':'application/json'},
       body:JSON.stringify({currentPassword})
    });

    const data = await r.json();

    if(!r.ok) throw new Error(data.message || 'تعذر إنشاء إعداد 2FA');

    document.getElementById('qrImage').src = data.qrCodeDataUrl;
    document.getElementById('secretText').textContent = data.secret;
    qrArea.classList.remove('hidden');

  }catch(e){
    showError(e.message);
  }
};

document.getElementById('enableBtn').onclick = async () => {
  const code = document.getElementById('code').value.trim();

  if(!/^[0-9]{6}$/.test(code)){
    showError('أدخل رمزًا صحيحًا من 6 أرقام.');
    return;
  }

  try{
    
     const currentPassword=await orbitSecurePasswordDialog(
       'أدخل كلمة المرور الحالية لتأكيد تفعيل المصادقة الثنائية'
     );
     if(!currentPassword) return;

     const r = await fetch('/api/auth/2fa/enable',{
      method:'POST',
      credentials:'include',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({code,currentPassword})
    });

    const data = await r.json();

    if(!r.ok) throw new Error(data.message || 'تعذر تفعيل 2FA');

    showOk('تم تفعيل المصادقة الثنائية بنجاح.');

    setupArea.classList.add('hidden');
    enabledArea.classList.remove('hidden');

  }catch(e){
    showError(e.message);
  }
};

authCheck();
