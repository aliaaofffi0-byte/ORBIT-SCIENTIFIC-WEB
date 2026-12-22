(function(){
'use strict';

if(window.__ORBIT_ACCOUNT_CENTER_V1) return;
window.__ORBIT_ACCOUNT_CENTER_V1 = true;

const $ = s => document.querySelector(s);

const API = {
  async request(url, options={}){
    const r = await fetch(url,{
      credentials:'include',
      cache:'no-store',
      ...options,
      headers:{
        'Accept':'application/json',
        ...(options.body instanceof FormData ? {} : {'Content-Type':'application/json'}),
        ...(options.headers || {})
      }
    });

    const data = await r.json().catch(()=>({}));

    if(!r.ok){
      const e = new Error(data.message || 'تعذر إكمال العملية');
      e.code = data.error;
      throw e;
    }

    return data;
  },

  me(){
    return this.request('/api/account-center/me');
  },

  referrals(){
    return this.request('/api/wallet/referrals');
  },

  profile(payload){
    return this.request('/api/account-center/profile',{
      method:'PATCH',
      body:JSON.stringify(payload)
    });
  },

  notifications(payload){
    return this.request('/api/account-center/notifications',{
      method:'PATCH',
      body:JSON.stringify(payload)
    });
  },

  deleteReason(payload){
    return this.request('/api/account-center/delete-reason',{
      method:'POST',
      body:JSON.stringify(payload)
    });
  },

  avatar(file){
    const fd = new FormData();
    fd.append('avatar',file,file.name || 'avatar.jpg');

    return this.request('/api/account-center/avatar',{
      method:'POST',
      body:fd
    });
  },

  deleteAvatar(){
    return this.request('/api/account-center/avatar',{
      method:'DELETE'
    });
  }
};

let state = {
  user:null
};

function esc(v){
  return String(v ?? '')
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'","&#039;");
}

/* fix88: profile photo — checked, cut square and shrunk to 512 x 512 JPEG before upload */
const ORBIT_AVATAR_TYPES = ['image/jpeg','image/png','image/webp'];
async function orbitPrepareAvatar(file){
  if(!ORBIT_AVATAR_TYPES.includes(file.type)) throw new Error('نوع الصورة غير مسموح. اختر JPG أو PNG أو WebP.');
  if(file.size > 15*1024*1024) throw new Error('الصورة كبيرة جدًا (أكثر من 15 ميغابايت).');
  let img;
  try {
    img = await createImageBitmap(file);
  } catch (_) {
    img = await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>rej(new Error('الملف ليس صورة سليمة.')); i.src=URL.createObjectURL(file); });
  }
  const w = img.width, h = img.height;
  if(!w || !h) throw new Error('الملف ليس صورة سليمة.');
  if(w < 64 || h < 64) throw new Error('الصورة صغيرة جدًا (أقل من 64 بكسل).');
  const side = Math.min(w,h), sx = (w-side)/2, sy = (h-side)/2;
  const out = Math.min(512, side);
  const c = document.createElement('canvas'); c.width = out; c.height = out;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,out,out);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
  if (img.close) try { img.close(); } catch (_) {}
  const toBlob = (q) => new Promise(r => c.toBlob(r,'image/jpeg',q));
  let blob = await toBlob(0.86);
  if (blob && blob.size > 300*1024) blob = await toBlob(0.72);
  if (!blob) throw new Error('تعذر تجهيز الصورة.');
  return blob;
}

function closeSidebar(){
  $('#sidebar')?.classList.remove('open');
  $('#overlay')?.classList.remove('show');
}

function openModal(id){
  closeSidebar();
  document.getElementById(id)?.classList.add('open');
}

function closeModal(modal){
  modal?.classList.remove('open');
}

function message(el,text,type=''){
  if(!el) return;
  el.textContent=text || '';
  el.className='orbit-ac-message' + (type ? ' '+type : '');
}

async function copyText(value){
  try{
    await navigator.clipboard.writeText(value);
    return true;
  }catch(_){
    const ta=document.createElement('textarea');
    ta.value=value;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    return true;
  }
}

async function share(title,text,url){
  if(navigator.share){
    try{
      await navigator.share({title,text,url});
      return;
    }catch(err){
      if(err && err.name === 'AbortError') return;
    }
  }

  await copyText(url);
  alert('تم نسخ الرابط');
}

function fillUser(){
  const u=state.user || {};

  const fullName=[
    u.first_name || '',
    u.last_name || ''
  ].join(' ').trim();

  const menuName=$('#orbitAcMenuName');
  const menuMail=$('#orbitAcMenuEmail');
  const menuAvatar=$('#orbitAcMenuAvatar');

  if(menuName) menuName.textContent=fullName || 'مستخدم Orbit';
  if(menuMail) menuMail.textContent=u.email || '';

  if(menuAvatar){
    if(u.avatar_url){
      menuAvatar.innerHTML='<img src="'+esc(u.avatar_url)+'" alt="">';
    }else{
      menuAvatar.textContent=(fullName || u.email || '?').trim().charAt(0).toUpperCase();
    }
  }

  const preview=$('#orbitAvatarPreview');

  if(preview){
    if(u.avatar_url){
      preview.innerHTML='<img src="'+esc(u.avatar_url)+'" alt="">';
    }else{
      preview.textContent=(fullName || '?').charAt(0).toUpperCase();
    }
  }

  const deleteAvatarBtn=$('#orbitDeleteAvatar');

  if(deleteAvatarBtn){
    deleteAvatarBtn.style.display=u.avatar_url ? '' : 'none';
  }

  if($('#orbitFirstName')) $('#orbitFirstName').value=u.first_name || '';
  if($('#orbitLastName')) $('#orbitLastName').value=u.last_name || '';
  if($('#orbitPhone')) $('#orbitPhone').value=u.phone || '';

  if($('#orbitNotifyJobs')) $('#orbitNotifyJobs').checked=!!u.notify_jobs;
  if($('#orbitNotifyCourses')) $('#orbitNotifyCourses').checked=!!u.notify_courses;

  /* ORBIT_REFERRAL_DISPLAY_V4 */
  if ($('#orbitReferralCode')) {
    const referralEl = $('#orbitReferralCode');
    const copyBtn = $('#orbitCopyReferralCode');

    if (state.referralCode) {
      referralEl.textContent = state.referralCode;
      referralEl.classList.add('orbit-referral-active');
      referralEl.classList.remove('orbit-referral-inactive');

      if (copyBtn) {
        copyBtn.disabled = false;
        copyBtn.style.display = '';
      }

    } else {
      referralEl.textContent =
        'كود الإحالة متاح لمشتركي الباقة الماسية الفعالة';

      referralEl.classList.add('orbit-referral-inactive');
      referralEl.classList.remove('orbit-referral-active');

      if (copyBtn) {
        copyBtn.disabled = true;
        copyBtn.style.display = 'none';
      }
    }
  }
}

async function refresh(){
  try{
    const [d, referralData] = await Promise.all([
      API.me(),
      API.referrals()
    ]);

    state.user = d.user;

    state.referralCode =
      typeof referralData?.referralCode === 'string'
        ? referralData.referralCode.trim()
        : '';

    renderOrbitReferralState();
    fillUser();

  }catch(err){
    console.error('[Orbit Account Center load]',err);
  }
}

function buildSidebar(){
  const sidebar=$('#sidebar');
  if(!sidebar) return;

  sidebar.classList.add('orbit-account-sidebar');

  sidebar.innerHTML=`
    <a class="brand" href="/">
      <span class="mark"><span class="core"></span></span>
      <strong>ORBIT</strong>
    </a>

    <div class="account-center-profile">
      <div class="account-center-avatar" id="orbitAcMenuAvatar">?</div>
      <b id="orbitAcMenuName">...</b>
      <small id="orbitAcMenuEmail"></small>
    </div>

    <div class="account-center-list">

      <button class="account-center-item" type="button" data-ac-open="orbitAccountSettings">
        <span class="account-center-item-main">
          <span class="account-center-icon">⚙</span>
          <span>
            <b>إعدادات الحساب</b>
            <small>المعلومات الشخصية والأمان والحذف</small>
          </span>
        </span>
        <span class="account-center-chevron">‹</span>
      </button>

      <button class="account-center-item" type="button" data-ac-open="orbitSupportCenter">
        <span class="account-center-item-main">
          <span class="account-center-icon">◉</span>
          <span>
            <b>الدعم الفني</b>
            <small>الدردشة المباشرة والدعم السريع</small>
          </span>
        </span>
        <span class="account-center-chevron">‹</span>
      </button>

      <button class="account-center-item" type="button" data-ac-open="orbitNotificationCenter">
        <span class="account-center-item-main">
          <span class="account-center-icon">♢</span>
          <span>
            <b>تفعيل الإشعارات</b>
            <small>الفرص الوظيفية والكورسات الجديدة</small>
          </span>
        </span>
        <span class="account-center-chevron">‹</span>
      </button>

      <button class="account-center-item" type="button" data-ac-open="orbitShareCenter">
        <span class="account-center-item-main">
          <span class="account-center-icon">↗</span>
          <span>
            <b>مشاركة الحساب</b>
            <small>كود الإحالة وروابط المشاركة</small>
          </span>
        </span>
        <span class="account-center-chevron">‹</span>
      </button>

      <button class="account-center-item" type="button" onclick="location.href='/wallet.html'">
        <span class="account-center-item-main">
          <span class="account-center-icon">$</span>
          <span>
            <b>محفظتي</b>
            <small>الرصيد وطلبات السحب</small>
          </span>
        </span>
        <span class="account-center-chevron">‹</span>
      </button>

      <button class="account-center-item" id="orbitAcInstructorItem" style="display:none" type="button" onclick="location.href='/instructor-panel.html'">
        <span class="account-center-item-main">
          <span class="account-center-icon">✎</span>
          <span>
            <b>لوحة المدرب</b>
            <small>أسئلة الاختبار ونتائج المتدربين</small>
          </span>
        </span>
        <span class="account-center-chevron">‹</span>
      </button>

    </div>
  `;

  sidebar.querySelectorAll('[data-ac-open]').forEach(btn=>{
    btn.onclick=()=>{
      openModal(btn.dataset.acOpen);
    };
  });
}

/* fix89: on phones the side menu is hidden, so give the account items a clear button in the top bar
   that opens them as a bottom sheet (settings, support, notifications, share, wallet, instructor panel). */
function buildMobileAccountMenu(){
  const sidebar=$('#sidebar');
  const bar=document.querySelector('.topbar .top-actions');
  if(!sidebar || !bar || $('#orbitAcMobileBtn')) return;
  if(!document.getElementById('orbitAcMobileCss')){
    const st=document.createElement('style'); st.id='orbitAcMobileCss';
    st.textContent=`#orbitAcMobileBtn{display:none;align-items:center;gap:7px;border:1px solid rgba(16,35,63,.14);background:#fff;color:#10233f;border-radius:12px;padding:8px 12px;font-weight:800;font-size:14px;cursor:pointer;white-space:nowrap}
#orbitAcMobileBtn .av{width:26px;height:26px;border-radius:9px;display:grid;place-items:center;background:linear-gradient(135deg,#15c5d8,#4d7cff);color:#fff;font-size:13px;overflow:hidden}
#orbitAcMobileBtn .av img{width:100%;height:100%;object-fit:cover}
#orbitAcSheetWrap{position:fixed;inset:0;z-index:2147483000;display:none}
#orbitAcSheetWrap.show{display:block}
#orbitAcSheetWrap .bg{position:absolute;inset:0;background:rgba(4,17,31,.55)}
#orbitAcSheet{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(180deg,#071a2f,#04111f);color:#fff;border-radius:22px 22px 0 0;padding:10px 16px calc(18px + env(safe-area-inset-bottom));max-height:85vh;overflow:auto;direction:rtl}
#orbitAcSheet .grab{width:44px;height:5px;border-radius:9px;background:rgba(255,255,255,.3);margin:4px auto 12px}
#orbitAcSheet .who .account-center-avatar{width:46px!important;height:46px!important;min-width:46px!important;font-size:18px!important;margin:0!important;border-radius:14px!important;box-shadow:none!important}
#orbitAcSheet .who{display:flex;align-items:center;gap:11px;padding:6px 4px 14px;border-bottom:1px solid rgba(255,255,255,.1);margin-bottom:10px}
#orbitAcSheet .who b{display:block}#orbitAcSheet .who small{color:rgba(255,255,255,.6);direction:ltr;display:block;text-align:right}
#orbitAcSheet .account-center-item{width:100%}
#orbitAcSheet .closeRow{width:100%;margin-top:10px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#fff;border-radius:13px;padding:12px;font-weight:800;cursor:pointer}
@media (max-width:820px){#orbitAcMobileBtn{display:inline-flex!important}#orbitAcMobileBtn span{display:inline!important}#orbitAcMobileBtn .av{display:grid!important}}`;
    document.head.appendChild(st);
  }
  const btn=document.createElement('button');
  btn.type='button'; btn.id='orbitAcMobileBtn'; btn.setAttribute('aria-label','حسابي والإعدادات');
  btn.innerHTML='<span class="av" id="orbitAcMobileAv">?</span><span>حسابي</span>';
  bar.insertBefore(btn, bar.firstChild);
  const wrap=document.createElement('div'); wrap.id='orbitAcSheetWrap';
  wrap.innerHTML='<div class="bg"></div><div id="orbitAcSheet" role="dialog" aria-label="حسابي"><div class="grab"></div><div class="who"><span class="account-center-avatar" id="orbitAcSheetAv">?</span><div><b id="orbitAcSheetName">...</b><small id="orbitAcSheetEmail"></small></div></div><div class="list"></div><button type="button" class="closeRow">إغلاق</button></div>';
  document.body.appendChild(wrap);
  const list=sidebar.querySelector('.account-center-list');
  if(list){
    const copy=list.cloneNode(true);
    copy.querySelectorAll('[id]').forEach(el=>{ el.id=el.id+'Sheet'; });
    wrap.querySelector('.list').appendChild(copy);
    copy.querySelectorAll('[data-ac-open]').forEach(b=>{ b.onclick=()=>{ close(); openModal(b.dataset.acOpen); }; });
  }
  function close(){ wrap.classList.remove('show'); document.body.style.overflow=''; }
  function open(){
    const n=$('#orbitAcMenuName'), e=$('#orbitAcMenuEmail'), av=$('#orbitAcMenuAvatar');
    if(n) $('#orbitAcSheetName').textContent=n.textContent;
    if(e) $('#orbitAcSheetEmail').textContent=e.textContent;
    if(av) $('#orbitAcSheetAv').innerHTML=av.innerHTML;
    const ins=$('#orbitAcInstructorItem'), insS=$('#orbitAcInstructorItemSheet');
    if(ins && insS) insS.style.display=ins.style.display;
    wrap.classList.add('show'); document.body.style.overflow='hidden';
  }
  btn.onclick=open;
  wrap.querySelector('.bg').onclick=close;
  wrap.querySelector('.closeRow').onclick=close;
  document.addEventListener('keydown',ev=>{ if(ev.key==='Escape') close(); });
  const sync=()=>{ const av=$('#orbitAcMenuAvatar'); if(av) $('#orbitAcMobileAv').innerHTML=av.innerHTML; };
  setInterval(sync,1500); sync();
}

function buildModals(){
  if($('#orbitAccountCenterRoot')) return;

  const root=document.createElement('div');
  root.id='orbitAccountCenterRoot';

  root.innerHTML=`

  <div class="orbit-ac-modal" id="orbitAccountSettings">
    <div class="orbit-ac-card">
      <div class="orbit-ac-head">
        <h2>إعدادات الحساب</h2>
        <button class="orbit-ac-close" type="button">×</button>
      </div>

      <div class="orbit-ac-body">

        <section class="orbit-ac-section">
          <h3>المعلومات الشخصية</h3>
          <p>حدّث صورة الحساب والاسم. الصورة تُصغَّر تلقائيًا قبل رفعها (JPG أو PNG أو WebP).</p>

          <!-- ORBIT_AVATAR_DIRECT_INPUT_V3 -->
          <div
            class="orbit-ac-avatar-picker"
            style="
              position:relative;
              display:inline-block;
              line-height:0;
            "
          >
            <div
              class="orbit-ac-avatar-preview"
              id="orbitAvatarPreview"
              role="img"
              aria-label="صورة الحساب"
              style="
                cursor:pointer;
                -webkit-tap-highlight-color:transparent;
              "
            >?</div>

            <span
              aria-hidden="true"
              style="
                position:absolute;
                right:-2px;
                bottom:-2px;
                width:34px;
                height:34px;
                border-radius:50%;
                background:#111827;
                color:#fff;
                display:flex;
                align-items:center;
                justify-content:center;
                box-shadow:0 4px 12px rgba(0,0,0,.22);
                pointer-events:none;
                z-index:4;
              "
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M14.5 4l1.5 2H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l1.5-2z"/>
                <circle cx="12" cy="13" r="3"/>
              </svg>
            </span>

            <input
              id="orbitAvatarFile"
              type="file"
              accept="image/*"
              aria-label="اختيار أو التقاط صورة الحساب"
              style="
                position:absolute;
                inset:0;
                width:100%;
                height:100%;
                opacity:0;
                cursor:pointer;
                z-index:10;
                font-size:100px;
              "
            >
          </div>

          <div
            class="orbit-ac-field"
            style="margin-top:14px"
          >
            <div style="font-size:13px;opacity:.72">
              اضغط على صورة الحساب لاختيار صورة، التقاط صورة، أو اختيار ملف
            </div>
          </div>

          <button class="orbit-ac-btn soft" id="orbitUploadAvatar" type="button">
            حفظ الصورة
          </button>

          <button
            class="orbit-ac-btn soft"
            id="orbitDeleteAvatar"
            type="button"
            style="display:none"
          >
            حذف الصورة
          </button>

          <div class="orbit-ac-message" id="orbitAvatarMsg"></div>

          <div class="orbit-ac-grid">
            <div class="orbit-ac-field">
              <label>الاسم الأول</label>
              <input id="orbitFirstName" maxlength="40" autocomplete="given-name">
            </div>

            <div class="orbit-ac-field">
              <label>اسم العائلة</label>
              <input id="orbitLastName" maxlength="40" autocomplete="family-name">
            </div>
          </div>


          <button class="orbit-ac-btn primary" id="orbitSaveProfile" type="button">
            حفظ المعلومات
          </button>

          <div class="orbit-ac-message" id="orbitProfileMsg"></div>
        </section>


        <section class="orbit-ac-section">
          <h3>الأمان والحماية</h3>
          <p>إدارة رقم الهاتف وكلمة المرور.</p>

          <div class="orbit-ac-field">
            <label>رقم الهاتف (واتساب)</label>
            <input
              id="orbitPhone"
              type="tel"
              dir="ltr"
              inputmode="tel"
              placeholder="+966501234567"
              maxlength="20">
            <small style="display:block;color:#6b7a8c;margin-top:6px">اكتبه مع رمز الدولة مثل <bdi dir="ltr">+966501234567</bdi> أو <bdi dir="ltr">+971501234567</bdi>، والرقم العراقي يكفي مثل <bdi dir="ltr">07701234567</bdi>. نستخدمه فقط للتواصل معك بشأن طلباتك ودفعاتك.</small>
          </div>

          <button class="orbit-ac-btn soft" id="orbitSavePhone" type="button">
            حفظ رقم الهاتف
          </button>

          <hr style="border:0;border-top:1px solid #e4ebf1;margin:18px 0">

          <div class="orbit-ac-field">
            <label>كلمة المرور الحالية</label>
            <input id="orbitCurrentPassword" type="password" autocomplete="current-password">
          </div>

          <div class="orbit-ac-field">
            <label>كلمة المرور الجديدة</label>
            <input id="orbitNewPassword" type="password" autocomplete="new-password">
          </div>

          <div class="orbit-ac-field">
            <label>تأكيد كلمة المرور الجديدة</label>
            <input id="orbitConfirmPassword" type="password" autocomplete="new-password">
          </div>

          <button class="orbit-ac-btn primary" id="orbitChangePassword" type="button">
            تغيير كلمة المرور
          </button>

          <div class="orbit-ac-message" id="orbitSecurityMsg"></div>
        </section>


        <section class="orbit-ac-section orbit-ac-danger-zone">
          <h3>حذف الحساب</h3>
          <p>
            يمكنك تسجيل الخروج فقط، أو حذف الحساب نهائيًا.
            حذف الحساب لا يمكن التراجع عنه.
          </p>

          <div class="orbit-ac-field">
            <label>سبب حذف الحساب</label>

            <select id="orbitDeleteReason">
              <option value="">اختر السبب</option>
              <option value="no_longer_needed">لم أعد أحتاج الحساب</option>
              <option value="technical_problem">واجهت مشكلة تقنية</option>
              <option value="privacy">أسباب تتعلق بالخصوصية</option>
              <option value="another_account">أستخدم حسابًا آخر</option>
              <option value="other">سبب آخر</option>
            </select>
          </div>

          <div class="orbit-ac-field" id="orbitDeleteOtherWrap" style="display:none">
            <label>اكتب السبب</label>
            <textarea id="orbitDeleteOther" rows="3" maxlength="500"></textarea>
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button class="orbit-ac-btn outline" id="orbitLogoutOnly" type="button">
              تسجيل الخروج فقط
            </button>

            <button class="orbit-ac-btn danger" id="orbitDeleteAccount" type="button">
              حذف الحساب نهائيًا
            </button>
          </div>

          <div class="orbit-ac-message" id="orbitDeleteMsg"></div>
        </section>

      </div>
    </div>
  </div>


  <div class="orbit-ac-modal" id="orbitSupportCenter">
    <div class="orbit-ac-card">
      <div class="orbit-ac-head">
        <h2>الدعم الفني</h2>
        <button class="orbit-ac-close" type="button">×</button>
      </div>

      <div class="orbit-ac-body">

        <section class="orbit-ac-section">
          <h3>الدردشة المباشرة</h3>
          <p>تواصل مباشرة مع أنس أو موظف الدعم داخل Orbit.</p>

          <button class="orbit-ac-btn primary" id="orbitOpenAnas" type="button">
            فتح الدردشة المباشرة
          </button>
        </section>

        <section class="orbit-ac-section">
          <h3>الدعم السريع</h3>
          <p>للتواصل السريع مع فريق Orbit.</p>

          <div class="orbit-ac-support-number">
            +964 775 108 8196
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <a
              class="orbit-ac-btn primary"
              style="text-decoration:none"
              href="tel:+9647751088196">
              اتصال
            </a>

            <a
              class="orbit-ac-btn primary"
              style="text-decoration:none;background:#25d366;border-color:#25d366;color:#fff"
              href="https://wa.me/9647751088196"
              target="_blank" rel="noopener">
              واتساب
            </a>

            <button class="orbit-ac-btn outline" id="orbitCopySupport" type="button">
              نسخ الرقم
            </button>
          </div>
        </section>

        <section class="orbit-ac-section">
          <h3>البريد الإلكتروني</h3>
          <p>راسلنا على الإيميل، واذكر الإيميل المسجل بحسابك.</p>

          <div class="orbit-ac-support-number" style="font-size:18px;word-break:break-all">
            orbitiraqplatform@gmail.com
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <a
              class="orbit-ac-btn primary"
              style="text-decoration:none"
              href="mailto:orbitiraqplatform@gmail.com">
              إرسال إيميل
            </a>
          </div>
        </section>

      </div>
    </div>
  </div>


  <div class="orbit-ac-modal" id="orbitNotificationCenter">
    <div class="orbit-ac-card">
      <div class="orbit-ac-head">
        <h2>الإشعارات</h2>
        <button class="orbit-ac-close" type="button">×</button>
      </div>

      <div class="orbit-ac-body">

        <section class="orbit-ac-section">
          <div class="orbit-ac-toggle-row">
            <div>
              <b>فرص التوظيف الجديدة</b>
              <p style="margin:5px 0 0;color:#66788b;font-size:12px">
                أخبرني عند إضافة فرصة وظيفية جديدة.
              </p>
            </div>

            <label class="orbit-ac-toggle">
              <input type="checkbox" id="orbitNotifyJobs">
              <span></span>
            </label>
          </div>

          <div class="orbit-ac-toggle-row">
            <div>
              <b>الكورسات الجديدة</b>
              <p style="margin:5px 0 0;color:#66788b;font-size:12px">
                أخبرني عند إطلاق كورسات أو برامج جديدة.
              </p>
            </div>

            <label class="orbit-ac-toggle">
              <input type="checkbox" id="orbitNotifyCourses">
              <span></span>
            </label>
          </div>

          <div class="orbit-ac-message" id="orbitNotifyMsg"></div>
        </section>

      </div>
    </div>
  </div>


  <div class="orbit-ac-modal" id="orbitShareCenter">
    <div class="orbit-ac-card">
      <div class="orbit-ac-head">
        <h2>مشاركة الحساب</h2>
        <button class="orbit-ac-close" type="button">×</button>
      </div>

      <div class="orbit-ac-body">

        <section class="orbit-ac-section">
          <h3>كود الإحالة الخاص بي</h3>

          <div class="orbit-ac-referral">
            <code id="orbitReferralCode">...</code>
            <button class="orbit-ac-btn soft" id="orbitCopyReferralCode" type="button">
              نسخ
            </button>
          </div>
        </section>

        <section class="orbit-ac-section">
          <h3>مشاركة Orbit</h3>

          <div style="display:grid;gap:10px">
            <button class="orbit-ac-btn primary" id="orbitShareApp" type="button">
              مشاركة التطبيق
            </button>

            <button class="orbit-ac-btn outline" id="orbitShareWebsite" type="button">
              مشاركة الموقع
            </button>
          </div>

        </section>

      </div>
    </div>
  </div>

  `;

  document.body.appendChild(root);

  root.querySelectorAll('.orbit-ac-close').forEach(btn=>{
    btn.onclick=()=>{
      closeModal(btn.closest('.orbit-ac-modal'));
    };
  });

  root.querySelectorAll('.orbit-ac-modal').forEach(modal=>{
    modal.onclick=e=>{
      if(e.target===modal) closeModal(modal);
    };
  });
}

function bindActions(){

  /* ORBIT_AVATAR_NATIVE_LABEL_V2 */
  const avatarPreview = $('#orbitAvatarPreview');
  const avatarFile = $('#orbitAvatarFile');

  if (avatarPreview && avatarFile) {

    avatarFile.onchange = async () => {
      const file = avatarFile.files?.[0];
      state.avatarBlob = null;
      if (!file) return;

      const msg = $('#orbitAvatarMsg');
      // fix88: check the photo, cut it square and shrink it to 512 x 512 JPEG here in the browser,
      // so only a small clean file (no hidden location data) is sent.
      try {
        message(msg,'جاري تجهيز الصورة...');
        const blob = await orbitPrepareAvatar(file);
        state.avatarBlob = blob;
        const url = URL.createObjectURL(blob);
        avatarPreview.innerHTML =
          '<img src="'+url+'" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">';
        message(msg,'الصورة جاهزة ('+Math.max(1,Math.round(blob.size/1024))+' KB) — اضغط حفظ الصورة');
      } catch (err) {
        avatarFile.value='';
        message(msg,err.message || 'تعذر قراءة الصورة','error');
      }
    };
  }

  $('#orbitSaveProfile').onclick=async()=>{
    const msg=$('#orbitProfileMsg');

    message(msg,'جاري الحفظ...');

    try{
      await API.profile({
        firstName:$('#orbitFirstName').value.trim(),
        lastName:$('#orbitLastName').value.trim()
      });

      message(msg,'تم حفظ المعلومات ✓','ok');
      await refresh();

    }catch(err){
      message(msg,err.message,'error');
    }
  };


  $('#orbitSavePhone').onclick=async()=>{
    const msg=$('#orbitSecurityMsg');

    message(msg,'جاري حفظ رقم الهاتف...');

    try{
      await API.profile({
        phone:$('#orbitPhone').value.trim()
      });

      message(msg,'تم حفظ رقم الهاتف ✓','ok');
      await refresh();

    }catch(err){
      message(msg,err.message,'error');
    }
  };


  $('#orbitUploadAvatar').onclick=async()=>{
    const msg=$('#orbitAvatarMsg');
    const blob=state.avatarBlob;

    if(!blob){
      return message(msg,'اختر صورة أولًا','error');
    }

    message(msg,'جاري رفع الصورة...');
    const btn=$('#orbitUploadAvatar'); if(btn) btn.disabled=true;

    try{
      await API.avatar(new File([blob],'avatar.jpg',{type:'image/jpeg'}));
      message(msg,'تم تحديث صورة الحساب ✓','ok');
      $('#orbitAvatarFile').value='';
      state.avatarBlob=null;
      await refresh();

    }catch(err){
      message(msg,err.message,'error');
    }finally{
      if(btn) btn.disabled=false;
    }
  };

  $('#orbitDeleteAvatar').onclick=async()=>{
    const msg=$('#orbitAvatarMsg');

    const proceed=window.confirm(
      'هل تريد حذف صورة الحساب؟'
    );

    if(!proceed) return;

    message(msg,'جاري حذف الصورة...');

    try{
      await API.deleteAvatar();

      $('#orbitAvatarFile').value='';

      await refresh();

      message(msg,'تم حذف صورة الحساب ✓','ok');

    }catch(err){
      message(msg,err.message,'error');
    }
  };


  $('#orbitChangePassword').onclick=async()=>{
    const msg=$('#orbitSecurityMsg');

    const currentPassword=$('#orbitCurrentPassword').value;
    const newPassword=$('#orbitNewPassword').value;
    const confirmPassword=$('#orbitConfirmPassword').value;

    if(!currentPassword || !newPassword){
      return message(msg,'أدخل كلمة المرور الحالية والجديدة','error');
    }

    if(newPassword !== confirmPassword){
      return message(msg,'تأكيد كلمة المرور غير مطابق','error');
    }

    message(msg,'جاري تغيير كلمة المرور...');

    try{
      const r=await fetch('/api/auth/change-password',{
        method:'POST',
        credentials:'include',
        headers:{
          'Content-Type':'application/json',
          'Accept':'application/json'
        },
        body:JSON.stringify({
          currentPassword,
          newPassword
        })
      });

      const d=await r.json().catch(()=>({}));

      if(!r.ok){
        throw new Error(d.message || 'تعذر تغيير كلمة المرور');
      }

      $('#orbitCurrentPassword').value='';
      $('#orbitNewPassword').value='';
      $('#orbitConfirmPassword').value='';

      message(msg,'تم تغيير كلمة المرور بنجاح ✓','ok');

    }catch(err){
      message(msg,err.message,'error');
    }
  };


  $('#orbitDeleteReason').onchange=()=>{
    $('#orbitDeleteOtherWrap').style.display=
      $('#orbitDeleteReason').value === 'other'
        ? 'block'
        : 'none';
  };


  $('#orbitLogoutOnly').onclick=async()=>{
    try{
      await fetch('/api/auth/logout',{
        method:'POST',
        credentials:'include',
        headers:{'Accept':'application/json'}
      });
    }catch(_){}

    location.replace('/login.html');
  };


  $('#orbitDeleteAccount').onclick=async()=>{
    const msg=$('#orbitDeleteMsg');

    const reason=$('#orbitDeleteReason').value;
    const other=$('#orbitDeleteOther').value.trim();

    if(!reason){
      return message(msg,'اختر سبب حذف الحساب أولًا','error');
    }

    if(reason==='other' && !other){
      return message(msg,'اكتب سبب حذف الحساب','error');
    }

    const proceed=window.confirm(
      'سيتم حذف الحساب نهائيًا ولا يمكن التراجع عن هذا الإجراء. هل تريد المتابعة؟'
    );

    if(!proceed) return;

    message(msg,'جاري حذف الحساب...');

    try{
      await API.deleteReason({reason,other});

      const r=await fetch('/api/auth/account',{
        method:'DELETE',
        credentials:'include',
        cache:'no-store',
        headers:{'Accept':'application/json'}
      });

      const d=await r.json().catch(()=>({}));

      if(!r.ok){
        throw new Error(d.message || 'تعذر حذف الحساب');
      }

      try{
        sessionStorage.clear();
      }catch(_){}

      location.replace('/login.html');

    }catch(err){
      message(msg,err.message,'error');
    }
  };


  async function saveNotifications(){
    const msg=$('#orbitNotifyMsg');

    message(msg,'جاري الحفظ...');

    try{
      await API.notifications({
        jobs:$('#orbitNotifyJobs').checked,
        courses:$('#orbitNotifyCourses').checked
      });

      message(msg,'تم حفظ إعدادات الإشعارات ✓','ok');

    }catch(err){
      message(msg,err.message,'error');
    }
  }

  $('#orbitNotifyJobs').onchange=saveNotifications;
  $('#orbitNotifyCourses').onchange=saveNotifications;


  $('#orbitOpenAnas').onclick=()=>{
    closeModal($('#orbitSupportCenter'));

    const fab=$('#anas-fab');

    if(fab){
      fab.click();
      return;
    }

    location.href='/anas-v4/';
  };


  $('#orbitCopySupport').onclick=async()=>{
    await copyText('+9647751088196');
    alert('تم نسخ رقم الدعم');
  };


  $('#orbitCopyReferralCode').onclick=async()=>{
    const code = state.referralCode || '';

    if (!code) {
      return;
    }

    await copyText(code);
    alert('تم نسخ كود الإحالة');
  };


  $('#orbitShareWebsite').onclick=()=>{
    const code=state.referralCode || '';

    const url=
      'https://orbitiraq.com/' +
      (code ? '?ref='+encodeURIComponent(code) : '');

    share(
      'Orbit Scientific',
      'اكتشف منصة Orbit Scientific',
      url
    );
  };


  $('#orbitShareApp').onclick=()=>{
    const code=state.referralCode || '';

    /*
      Temporary official Orbit landing link.
      Replace with public App Store URL after publication.
    */
    const url=
      'https://orbitiraq.com/' +
      (code ? '?ref='+encodeURIComponent(code) : '');

    share(
      'Orbit Scientific',
      'انضم إلى Orbit Scientific' +
      (code ? ' — كود الإحالة: '+code : ''),
      url
    );
  };

  /* fix81: the dark (selected) colour follows the share button the user pressed */
  ['#orbitShareApp','#orbitShareWebsite'].forEach(sel=>{
    const btn=$(sel); if(!btn) return;
    btn.addEventListener('click',()=>{
      ['#orbitShareApp','#orbitShareWebsite'].forEach(o=>{
        const x=$(o); if(!x) return;
        x.classList.toggle('primary',o===sel);
        x.classList.toggle('outline',o!==sel);
      });
    });
  });
}



/* ========================================================
   ORBIT_ACCOUNT_CENTER_UNIVERSAL_LAUNCHER_V1
   Student page  -> existing sidebar
   Home page     -> dedicated Account Center hub
======================================================== */

function buildAccountHub(){

  /* ORBIT_ACCOUNT_CENTER_BRAND_FRAME_V2 */

  if ($('#orbitAccountHub')) return;

  const root = $('#orbitAccountCenterRoot');

  if (!root) {
    console.error('[Orbit Account Center] modal root is not ready');
    return;
  }

  const hub = document.createElement('div');

  hub.className = 'orbit-ac-modal';
  hub.id = 'orbitAccountHub';

  hub.innerHTML = `
    <div class="orbit-ac-card orbit-brand-frame">

      <!-- ==============================
           ORBIT BRAND HEADER
      =============================== -->
      <div class="orbit-brand-hero">

        <div class="orbit-brand-space-art" aria-hidden="true">
          <span class="orbit-line orbit-line-1"></span>
          <span class="orbit-line orbit-line-2"></span>
          <span class="orbit-line orbit-line-3"></span>
          <span class="orbit-star orbit-star-1"></span>
          <span class="orbit-star orbit-star-2"></span>
          <span class="orbit-star orbit-star-3"></span>
        </div>

        <button
          class="orbit-ac-close orbit-brand-close"
          id="orbitAccountHubClose"
          type="button"
          aria-label="إغلاق">
          ×
        </button>

        <div class="orbit-brand-logo-block">
          <div class="orbit-brand-mark" aria-hidden="true">
            <span class="orbit-brand-core"></span>
            <span class="orbit-brand-dot"></span>
          </div>

          <strong class="orbit-brand-word">ORBIT</strong>
        </div>

        <div class="orbit-brand-title">
          <span class="orbit-brand-eyebrow">ORBIT</span>

          <h2>مركز الحساب</h2>

          <p>
            إدارة حسابك وخدمات
            <b>Orbit</b>
          </p>
        </div>

        <div class="orbit-brand-user">
          <div class="orbit-brand-user-avatar" id="orbitHubAvatar">
            ?
          </div>

          <div>
            <b id="orbitHubUserName">مستخدم Orbit</b>
            <small id="orbitHubUserEmail"></small>
          </div>
        </div>

      </div>


      <!-- ==============================
           MAIN FEATURES
      =============================== -->
      <div class="orbit-ac-body orbit-brand-body">

        <div class="account-center-list orbit-brand-grid">


          <!-- ACCOUNT SETTINGS -->
          <button
            class="account-center-item orbit-brand-card"
            type="button"
            data-hub-open="orbitAccountSettings">

            <span class="account-center-item-main">

              <span class="account-center-icon orbit-brand-feature-icon">
                <svg viewBox="0 0 24 24"
                     width="38"
                     height="38"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="1.7"
                     stroke-linecap="round"
                     stroke-linejoin="round"
                     aria-hidden="true">
                  <circle cx="12" cy="12" r="3"></circle>
                  <path d="M19.4 15a1.8 1.8 0 0 0 .36 1.98l.06.06-2.12 2.12-.06-.06a1.8 1.8 0 0 0-1.98-.36 1.8 1.8 0 0 0-1.09 1.65V20.5h-3v-.11a1.8 1.8 0 0 0-1.09-1.65 1.8 1.8 0 0 0-1.98.36l-.06.06-2.12-2.12.06-.06A1.8 1.8 0 0 0 6.6 15a1.8 1.8 0 0 0-1.65-1.09H4.5v-3h.45A1.8 1.8 0 0 0 6.6 9.82a1.8 1.8 0 0 0-.36-1.98l-.06-.06L8.3 5.66l.06.06a1.8 1.8 0 0 0 1.98.36 1.8 1.8 0 0 0 1.09-1.65V4.5h3v.11a1.8 1.8 0 0 0 1.09 1.65 1.8 1.8 0 0 0 1.98-.36l.06-.06 2.12 2.12-.06.06a1.8 1.8 0 0 0-.36 1.98 1.8 1.8 0 0 0 1.65 1.09h.11v3h-.11A1.8 1.8 0 0 0 19.4 15z"></path>
                </svg>
              </span>

              <span>
                <b>إعدادات الحساب</b>
                <small>
                  المعلومات الشخصية والأمان والحذف
                </small>
                <em>تحكم كامل في حسابك</em>
              </span>

            </span>

            <span class="account-center-chevron">‹</span>
          </button>


          <!-- SUPPORT -->
          <button
            class="account-center-item orbit-brand-card"
            type="button"
            data-hub-open="orbitSupportCenter">

            <span class="account-center-item-main">

              <span class="account-center-icon orbit-brand-feature-icon orbit-support-icon">

                <!-- Clean vector version of support headset -->
                <svg viewBox="0 0 64 64"
                     width="46"
                     height="46"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="4"
                     stroke-linecap="round"
                     stroke-linejoin="round"
                     aria-hidden="true">

                  <path d="M12 34v-6C12 17 21 8 32 8s20 9 20 20v6"></path>

                  <rect x="8" y="30" width="10" height="18" rx="4"></rect>

                  <rect x="46" y="30" width="10" height="18" rx="4"></rect>

                  <path d="M51 46c0 7-5 10-12 10h-4"></path>

                  <rect x="28" y="52" width="10" height="5" rx="2.5"></rect>
                </svg>

              </span>

              <span>
                <b>الدعم الفني</b>
                <small>
                  الدردشة المباشرة والدعم السريع
                </small>
                <em>فريقنا جاهز لمساعدتك</em>
              </span>

            </span>

            <span class="account-center-chevron">‹</span>
          </button>


          <!-- NOTIFICATIONS -->
          <button
            class="account-center-item orbit-brand-card"
            type="button"
            data-hub-open="orbitNotificationCenter">

            <span class="account-center-item-main">

              <span class="account-center-icon orbit-brand-feature-icon">

                <!-- Bell icon -->
                <svg viewBox="0 0 24 24"
                     width="40"
                     height="40"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="1.8"
                     stroke-linecap="round"
                     stroke-linejoin="round"
                     aria-hidden="true">
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path>
                  <path d="M10 21h4"></path>
                  <path d="M12 2V1"></path>
                </svg>

              </span>

              <span>
                <b>تفعيل الإشعارات</b>
                <small>
                  الفرص الوظيفية والكورسات الجديدة
                </small>
                <em>ابقَ على اطلاع بكل جديد</em>
              </span>

            </span>

            <span class="account-center-chevron">‹</span>
          </button>


          <!-- SHARE -->
          <button
            class="account-center-item orbit-brand-card"
            type="button"
            data-hub-open="orbitShareCenter">

            <span class="account-center-item-main">

              <span class="account-center-icon orbit-brand-feature-icon">

                <svg viewBox="0 0 24 24"
                     width="39"
                     height="39"
                     fill="none"
                     stroke="currentColor"
                     stroke-width="1.8"
                     stroke-linecap="round"
                     stroke-linejoin="round"
                     aria-hidden="true">
                  <path d="M7 17L17 7"></path>
                  <path d="M8 7h9v9"></path>
                  <path d="M17 13v6H5V7h6"></path>
                </svg>

              </span>

              <span>
                <b>مشاركة الحساب</b>
                <small>
                  كود الإحالة وروابط المشاركة
                </small>
                <em>ادعُ أصدقاءك وشارك Orbit</em>
              </span>

            </span>

            <span class="account-center-chevron">‹</span>
          </button>

          <button class="account-center-item" type="button" onclick="location.href='/wallet.html'">
            <span class="account-center-item-main">
              <span class="account-center-icon orbit-brand-feature-icon" style="font-size:26px">$</span>
              <span>
                <b>محفظتي</b>
                <small>
                  الرصيد وطلبات السحب
                </small>
                <em>تابع أرباح الإحالة واسحبها</em>
              </span>
            </span>
            <span class="account-center-chevron">‹</span>
          </button>

          <button class="account-center-item" type="button" id="orbitAcInstructorHub" style="display:none" onclick="location.href='/instructor-panel.html'">
            <span class="account-center-item-main">
              <span class="account-center-icon orbit-brand-feature-icon" style="font-size:26px">✎</span>
              <span>
                <b>لوحة المدرب</b>
                <small>
                  أسئلة الاختبار ونتائج المتدربين
                </small>
                <em>خاصة بالمدربين المعتمدين</em>
              </span>
            </span>
            <span class="account-center-chevron">‹</span>
          </button>


        </div>
      </div>


      <!-- ==============================
           ORBIT BRAND FOOTER
      =============================== -->
      <div class="orbit-brand-footer">

        <div class="orbit-brand-footer-logo">

          <div class="orbit-brand-mark orbit-brand-mark-small">
            <span class="orbit-brand-core"></span>
            <span class="orbit-brand-dot"></span>
          </div>

          <strong>ORBIT</strong>

          <span class="orbit-brand-divider"></span>

          <p>
            من كرسي الجامعة إلى
            <b>مدار الحياة العملية</b>
          </p>

        </div>

        <div class="orbit-brand-trust">

          <span>
            <b>✓</b>
            آمن وموثوق
          </span>

          <span>
            <b>◉</b>
            دعم على مدار الساعة
          </span>

          <span>
            <b>↻</b>
            تحديثات مستمرة
          </span>

        </div>

      </div>

    </div>
  `;

  root.appendChild(hub);

  const closeBtn =
    hub.querySelector('#orbitAccountHubClose');

  if (closeBtn) {
    closeBtn.onclick = () => {
      closeModal(hub);
    };
  }

  hub.onclick = e => {
    if (e.target === hub) {
      closeModal(hub);
    }
  };

  hub
    .querySelectorAll('[data-hub-open]')
    .forEach(btn => {

      btn.onclick = () => {

        const target =
          btn.dataset.hubOpen;

        closeModal(hub);

        openModal(target);
      };

    });


  /*
   * Populate brand header with current account.
   */
  const u = state.user || {};

  const fullName = [
    u.first_name || '',
    u.last_name || ''
  ].join(' ').trim();

  const hubName =
    $('#orbitHubUserName');

  const hubEmail =
    $('#orbitHubUserEmail');

  const hubAvatar =
    $('#orbitHubAvatar');

  if (hubName) {
    hubName.textContent =
      fullName || 'مستخدم Orbit';
  }

  if (hubEmail) {
    hubEmail.textContent =
      u.email || '';
  }

  if (hubAvatar) {

    if (u.avatar_url) {

      hubAvatar.innerHTML =
        '<img src="' +
        esc(u.avatar_url) +
        '" alt="">';

    } else {

      hubAvatar.textContent =
        (
          fullName ||
          u.email ||
          '?'
        )
        .trim()
        .charAt(0)
        .toUpperCase();

    }
  }
}



/* ORBIT_REFERRAL_RENDER_SYNC_V5 */
function renderOrbitReferralState(){

  const referralEl =
    document.getElementById('orbitReferralCode');

  const copyBtn =
    document.getElementById('orbitCopyReferralCode');

  if (!referralEl) {
    return;
  }

  const code =
    state &&
    typeof state.referralCode === 'string'
      ? state.referralCode.trim()
      : '';

  if (code) {

    referralEl.textContent = code;

    referralEl.classList.add(
      'orbit-referral-active'
    );

    referralEl.classList.remove(
      'orbit-referral-inactive'
    );

    if (copyBtn) {
      copyBtn.disabled = false;
      copyBtn.style.display = '';
    }

  } else {

    referralEl.textContent =
      'كود الإحالة متاح لمشتركي الباقة الماسية الفعالة';

    referralEl.classList.add(
      'orbit-referral-inactive'
    );

    referralEl.classList.remove(
      'orbit-referral-active'
    );

    if (copyBtn) {
      copyBtn.disabled = true;
      copyBtn.style.display = 'none';
    }
  }
}

function openOrbitAccountCenter(){

  /*
   * Student portal:
   * use the real existing sidebar.
   */
  const sidebar = $('#sidebar');
  const overlay = $('#overlay');

  if (sidebar && overlay) {

    sidebar.classList.add(
      'open'
    );

    overlay.classList.add(
      'show'
    );

    setTimeout(
      renderOrbitReferralState,
      0
    );

    return true;
  }


  /*
   * Main website / iOS home:
   * no student sidebar exists,
   * therefore open the Account Center hub.
   */
  buildAccountHub();

  const hub =
    $('#orbitAccountHub');

  if (!hub) {
    console.error(
      '[Orbit Account Center] hub could not be created'
    );

    return false;
  }

  hub.classList.add(
    'open'
  );

  setTimeout(
    renderOrbitReferralState,
    0
  );

  return true;
}


/*
 * Public API used by every Orbit surface.
 */
window.OrbitAccountCenter = {
  open: openOrbitAccountCenter
};

window.openOrbitAccountCenter =
  openOrbitAccountCenter;


/*
 * Event API for future integrations.
 */
window.addEventListener(
  'orbit:account-center:open',
  function(){
    openOrbitAccountCenter();
  }
);


/* ORBIT_ACCOUNT_NAVIGATION_V3
   Every Account Center sub-screen receives a real Back button.
   Back returns to Account Center itself — never to website home.
*/
function installOrbitAccountBackButtons(){

  document
    .querySelectorAll('.orbit-ac-modal')
    .forEach(modal => {

      const head =
        modal.querySelector('.orbit-ac-head');

      if (!head) return;

      if (
        head.querySelector(
          '.orbit-ac-back'
        )
      ) return;

      const back =
        document.createElement('button');

      back.type = 'button';
      back.className = 'orbit-ac-back';
      back.setAttribute(
        'aria-label',
        'الرجوع إلى إعدادات الحساب'
      );

      back.innerHTML =
        '<span aria-hidden="true">→</span>' +
        '<b>رجوع</b>';

      back.onclick = function(event){
        event.preventDefault();
        event.stopPropagation();

        try{
          closeModal(modal);
        }catch(_){
          modal.classList.remove('open');
        }

        setTimeout(
          function(){
            openOrbitAccountCenter();
          },
          10
        );
      };

      head.insertBefore(
        back,
        head.firstChild
      );
    });
}


async function start(){

  buildSidebar();
  buildModals();
  installOrbitAccountBackButtons();
  bindActions();
  buildMobileAccountMenu(); // fix89

  /*
    Existing menu button remains the single entry point.
  */
  const menu=$('#menu');
  const sidebar=$('#sidebar');
  const overlay=$('#overlay');

  if(menu && sidebar && overlay){
    menu.onclick=()=>{
      sidebar.classList.add('open');
      overlay.classList.add('show');
    };

    overlay.onclick=closeSidebar;
  }

  await refresh();
}

if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',start,{once:true});
}else{
  start();
}

})();

;(function(){ /* orbit-fix15 trainer entry */
  var known=null;
  function apply(){ ['orbitAcInstructorItem','orbitAcInstructorHub'].forEach(function(id){ var el=document.getElementById(id); if(el&&known) el.style.display=''; }); }
  fetch('/api/content/instructor-portal/status',{credentials:'include'}).then(function(r){ if(r.ok){ return r.json().then(function(d){ known=!!d.instructor; apply(); }); } }).catch(function(){});
  setInterval(apply,1500);
})();
