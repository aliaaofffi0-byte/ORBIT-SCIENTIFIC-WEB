(function(){
  const locale=()=>window.OrbitI18n?.getLocale?.()||localStorage.getItem('orbit_locale')||'ar';
  const t=(ar,en)=>locale()==='en'?en:ar;
  const style=document.createElement('style'); style.textContent=`
  :root{--anas-navy:#061a2d;--anas-navy2:#0a2740;--anas-cyan:#28d7e5;--anas-cyan2:#72f2f4;--anas-line:rgba(77,225,232,.34);--anas-text:#f6fbff;--anas-muted:#a9c3d1}
  #anas-fab{position:fixed;right:22px;bottom:22px;width:62px;height:62px;padding:0;border:1px solid rgba(103,239,242,.55);border-radius:50%;background:linear-gradient(145deg,#09243a,#0b314b);box-shadow:0 0 0 4px rgba(38,215,229,.08),0 16px 38px rgba(0,0,0,.38),0 0 28px rgba(40,215,229,.24);z-index:9998;cursor:pointer;overflow:hidden;transition:.2s transform,.2s box-shadow}
  #anas-fab:hover{transform:translateY(-2px);box-shadow:0 0 0 5px rgba(38,215,229,.1),0 18px 42px rgba(0,0,0,.42),0 0 34px rgba(40,215,229,.34)}
  #anas-fab svg{width:30px;height:30px;display:block;fill:none;stroke:#72f2f4;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 7px rgba(40,215,229,.55))}
  #anas-panel{position:fixed;right:22px;bottom:96px;width:min(410px,calc(100vw - 28px));height:570px;max-height:76vh;background:linear-gradient(180deg,rgba(6,27,45,.98),rgba(5,21,36,.98));border:1px solid var(--anas-line);border-radius:22px;box-shadow:0 28px 80px rgba(0,0,0,.5),0 0 34px rgba(35,208,224,.14),inset 0 1px rgba(255,255,255,.04);z-index:9999;display:none;overflow:hidden;font-family:inherit;color:var(--anas-text);backdrop-filter:blur(18px)}
  #anas-panel.open{display:flex;flex-direction:column;animation:anasIn .18s ease-out}@keyframes anasIn{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}
  .anas-head{min-height:78px;padding:12px 15px;background:linear-gradient(90deg,rgba(9,39,62,.98),rgba(6,28,47,.98));border-bottom:1px solid rgba(78,218,228,.18);display:flex;align-items:center;justify-content:space-between}
  .anas-identity{display:flex;align-items:center;gap:11px;min-width:0}.anas-avatar-wrap{position:relative;width:50px;height:50px;flex:0 0 50px}.anas-avatar{width:50px;height:50px;border-radius:50%;display:grid;place-items:center;border:2px solid #64edf0;background:linear-gradient(145deg,#09243a,#0b314b);box-shadow:0 0 18px rgba(58,225,232,.34)} .anas-avatar svg{width:25px;height:25px;fill:none;stroke:#72f2f4;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}.anas-dot{position:absolute;right:1px;bottom:2px;width:11px;height:11px;border-radius:50%;background:#43e18b;border:2px solid #08233a;box-shadow:0 0 8px rgba(67,225,139,.7)}
  .anas-title-wrap{display:flex;flex-direction:column;line-height:1.25}.anas-head b{font-size:17px;font-weight:800;color:#fff}.anas-online{font-size:11px;color:#79e9ec;margin-top:4px;letter-spacing:.1px}.anas-close{width:36px;height:36px;display:grid;place-items:center;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.08);border-radius:50%;color:#d9eef4;font-size:24px;line-height:1;cursor:pointer;transition:.2s}.anas-close:hover{background:rgba(48,215,226,.12);border-color:rgba(72,226,233,.35)}
  .anas-body{flex:1;padding:18px 14px;overflow:auto;background:radial-gradient(circle at 50% 0,rgba(24,104,130,.13),transparent 38%),linear-gradient(180deg,#071c30,#061827);scrollbar-width:thin;scrollbar-color:#1d5d70 transparent}.anas-msg{max-width:84%;padding:11px 13px;border-radius:15px;margin:8px 0;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;box-shadow:0 8px 18px rgba(0,0,0,.12)}
  .anas-msg.bot,.anas-msg.staff{background:linear-gradient(145deg,rgba(15,54,78,.96),rgba(10,42,64,.96));border:1px solid rgba(75,210,220,.2);color:#eefbff;margin-right:0;border-top-right-radius:6px}.anas-msg.staff{border-color:rgba(90,226,173,.35);background:linear-gradient(145deg,rgba(13,69,70,.92),rgba(9,49,60,.96))}.anas-msg.user{background:linear-gradient(135deg,#0f5368,#0c4059);border:1px solid rgba(78,226,233,.34);color:#fff;margin-left:auto;border-top-left-radius:6px}
  .anas-state{min-height:22px;font-size:11px;color:#8fb5c2;text-align:center;padding:3px 8px;background:#061827}.anas-foot{padding:11px 12px 13px;border-top:1px solid rgba(74,213,224,.16);display:flex;gap:9px;background:#071c2f}.anas-foot input{flex:1;min-width:0;border:1px solid rgba(74,213,224,.28);border-radius:17px;padding:11px 14px;font:inherit;color:#eefcff;background:#0b2a42;outline:none;transition:.2s;direction:rtl}.anas-foot input::placeholder{color:#7fa4b3}.anas-foot input:focus{border-color:#45dce5;box-shadow:0 0 0 3px rgba(50,217,228,.08)}.anas-foot button{width:44px;height:44px;padding:0;border:1px solid rgba(117,246,246,.45);border-radius:50%;background:linear-gradient(145deg,#27d5df,#159eb5);color:#042436;cursor:pointer;font-size:19px;font-weight:900;box-shadow:0 0 20px rgba(38,210,223,.24);transition:.2s}.anas-foot button:hover{transform:translateY(-1px);box-shadow:0 0 25px rgba(38,210,223,.38)}.anas-track{font-size:11px;color:#7bdde2;margin-top:6px}
  @media(max-width:520px){#anas-panel{right:10px;bottom:84px;width:calc(100vw - 20px);height:70vh;max-height:680px;border-radius:20px}#anas-fab{right:16px;bottom:16px;width:58px;height:58px}.anas-head{min-height:72px}.anas-avatar-wrap,.anas-avatar{width:46px;height:46px}.anas-avatar-wrap{flex-basis:46px}}
  `; document.head.appendChild(style);
  const fab=document.createElement('button'); fab.id='anas-fab'; fab.setAttribute('aria-label','Anas'); fab.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9.8 9.8 0 0 1-3.8-.8L3 21l1.6-4.6A8.4 8.4 0 1 1 21 11.5Z"></path><path d="M8 10h8M8 14h5"></path></svg>';
  const panel=document.createElement('div'); panel.id='anas-panel'; panel.innerHTML=`<div class="anas-head"><div class="anas-identity"><div class="anas-avatar-wrap"><div class="anas-avatar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9.8 9.8 0 0 1-3.8-.8L3 21l1.6-4.6A8.4 8.4 0 1 1 21 11.5Z"></path><path d="M8 10h8M8 14h5"></path></svg></div><span class="anas-dot"></span></div><div class="anas-title-wrap"><b>أنس</b><div class="anas-online">Orbit Scientific</div></div></div><button class="anas-close" aria-label="إغلاق">×</button></div><div class="anas-body"></div><div class="anas-state"></div><form class="anas-foot"><input maxlength="1000" autocomplete="off" placeholder="اكتب رسالتك هنا..."><button aria-label="إرسال">➤</button></form>`;
  document.body.append(fab,panel);
  const body=panel.querySelector('.anas-body'), input=panel.querySelector('input'), state=panel.querySelector('.anas-state');
  let conversationId=Number(localStorage.getItem('anas_conversation_id'))||null;
  let conversationToken=localStorage.getItem('anas_conversation_token')||null;
  
  // ORBIT_ANAS_ARCHIVE_UI_V2

  const archiveStyle = document.createElement('style');
  archiveStyle.textContent = `
    .anas-head-tools{
      display:flex;
      align-items:center;
      gap:7px;
      margin-inline-start:auto;
    }

    .anas-tool-btn{
      width:34px;
      height:34px;
      border-radius:50%;
      border:1px solid rgba(255,255,255,.13);
      background:rgba(255,255,255,.055);
      color:#dffcff;
      display:grid;
      place-items:center;
      cursor:pointer;
      font-size:17px;
      transition:.18s;
    }

    .anas-tool-btn:hover{
      background:rgba(42,211,224,.15);
      border-color:rgba(70,230,238,.35);
    }

    .anas-archive{
      position:absolute;
      inset:0;
      z-index:40;
      background:#071d31;
      display:none;
      flex-direction:column;
      border-radius:inherit;
      overflow:hidden;
    }

    .anas-archive.open{
      display:flex;
    }

    .anas-archive-head{
      min-height:68px;
      padding:14px 16px;
      display:flex;
      align-items:center;
      gap:10px;
      border-bottom:1px solid rgba(66,204,218,.18);
    }

    .anas-archive-head b{
      flex:1;
      font-size:17px;
      color:#fff;
    }

    .anas-archive-list{
      flex:1;
      overflow:auto;
      padding:12px;
    }

    .anas-archive-item{
      width:100%;
      text-align:start;
      border:1px solid rgba(55,190,210,.18);
      background:#0d3048;
      color:#fff;
      border-radius:16px;
      padding:13px 14px;
      margin-bottom:9px;
      cursor:pointer;
    }

    .anas-archive-date{
      font-size:11px;
      color:#77dce4;
      margin-bottom:6px;
    }

    .anas-archive-preview{
      white-space:nowrap;
      overflow:hidden;
      text-overflow:ellipsis;
      font-size:14px;
    }

    .anas-history-mode{
      padding:7px 12px;
      text-align:center;
      font-size:11px;
      color:#6edce5;
      border-bottom:1px solid rgba(66,204,218,.12);
    }

    .anas-msg-time{
      display:block;
      font-size:10px;
      opacity:.58;
      margin-top:6px;
    }
  `;

  document.head.appendChild(archiveStyle);

  const head = panel.querySelector('.anas-head');
  const closeButton = panel.querySelector('.anas-close');

  const headTools = document.createElement('div');
  headTools.className = 'anas-head-tools';

  const archiveBtn = document.createElement('button');
  archiveBtn.type = 'button';
  archiveBtn.className = 'anas-tool-btn';
  archiveBtn.title = 'أرشيف المحادثات';
  archiveBtn.setAttribute('aria-label','أرشيف المحادثات');
  archiveBtn.textContent = '▤';

  const newChatBtn = document.createElement('button');
  newChatBtn.type = 'button';
  newChatBtn.className = 'anas-tool-btn';
  newChatBtn.title = 'محادثة جديدة';
  newChatBtn.setAttribute('aria-label','محادثة جديدة');
  newChatBtn.textContent = '+';

  if(closeButton){
    head.insertBefore(headTools, closeButton);
  }else{
    head.appendChild(headTools);
  }

  headTools.appendChild(archiveBtn);
  headTools.appendChild(newChatBtn);

  const archivePanel = document.createElement('div');
  archivePanel.className = 'anas-archive';

  archivePanel.innerHTML = `
    <div class="anas-archive-head">
      <button type="button" class="anas-tool-btn" id="anasArchiveBack">‹</button>
      <b>أرشيف المحادثات</b>
      <button type="button" class="anas-tool-btn" id="anasArchiveNew">+</button>
    </div>
    <div class="anas-archive-list" id="anasArchiveList"></div>
  `;

  panel.appendChild(archivePanel);

  const archiveList = archivePanel.querySelector('#anasArchiveList');

  function formatAnasDate(value){
    if(!value) return '';

    const raw = String(value);
    const d = new Date(
      raw.includes('T')
        ? raw
        : raw.replace(' ','T') + 'Z'
    );

    if(Number.isNaN(d.getTime())) return raw;

    try{
      return new Intl.DateTimeFormat(
        locale()==='en' ? 'en-IQ' : 'ar-IQ',
        {
          dateStyle:'medium',
          timeStyle:'short'
        }
      ).format(d);
    }catch(_){
      return d.toLocaleString();
    }
  }

  function clearCurrentAnasConversation(){
    conversationId = null;
    conversationToken = null;

    localStorage.removeItem('anas_conversation_id');
    localStorage.removeItem('anas_conversation_token');

    if(pollTimer){
      clearInterval(pollTimer);
      pollTimer = null;
    }

    renderedIds.clear();
    body.innerHTML = '';
    state.textContent = '';

    archivePanel.classList.remove('open');

    greet();

    setTimeout(()=>{
      input.focus();
    },100);
  }

  async function openAnasArchive(){
    archivePanel.classList.add('open');

    archiveList.innerHTML =
      '<div style="padding:25px;text-align:center;color:#7edce4">جاري تحميل الأرشيف...</div>';

    try{
      const me = await fetch(
        '/api/auth/me',
        {
          credentials:'include',
          cache:'no-store'
        }
      ).then(r=>r.ok?r.json():null)
       .catch(()=>null);

      if(!me?.user){
        archiveList.innerHTML = `
          <div style="padding:28px 18px;text-align:center;line-height:1.8;color:#d7edf0">
            سجّل الدخول حتى يظهر أرشيف محادثاتك مع أنس.
          </div>
        `;
        return;
      }

      const r = await fetch(
        '/api/anas/archive',
        {
          credentials:'include',
          cache:'no-store'
        }
      );

      const data = await r.json();

      if(!r.ok){
        throw new Error(data.message || 'archive_error');
      }

      const rows = Array.isArray(data.conversations)
        ? data.conversations
        : [];

      if(!rows.length){
        archiveList.innerHTML = `
          <div style="padding:30px 18px;text-align:center;color:#8fbec5">
            ما عندك محادثات سابقة بعد.
          </div>
        `;
        return;
      }

      archiveList.innerHTML = '';

      for(const item of rows){
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'anas-archive-item';

        const preview = anasCanonicalText(
          item.title ||
          item.first_message ||
          'محادثة مع أنس'
        );

        button.innerHTML = `
          <div class="anas-archive-date">
            ${formatAnasDate(item.created_at || item.updated_at)}
          </div>
          <div class="anas-archive-preview"></div>
        `;

        button.querySelector('.anas-archive-preview').textContent = preview;

        button.onclick = () => openArchivedConversation(item.id);

        archiveList.appendChild(button);
      }

    }catch(error){
      console.error('[anas archive frontend]', error);

      archiveList.innerHTML = `
        <div style="padding:25px;text-align:center;color:#ffb7b7">
          تعذر تحميل الأرشيف.
        </div>
      `;
    }
  }

  async function openArchivedConversation(id){
    try{
      const r = await fetch(
        '/api/anas/archive/' + encodeURIComponent(id),
        {
          credentials:'include',
          cache:'no-store'
        }
      );

      const data = await r.json();

      if(!r.ok){
        throw new Error(data.message || 'archive_error');
      }

      archivePanel.classList.remove('open');

      if(pollTimer){
        clearInterval(pollTimer);
        pollTimer = null;
      }

      body.innerHTML = '';
      renderedIds.clear();

      const historyNotice = document.createElement('div');
      historyNotice.className = 'anas-history-mode';
      historyNotice.textContent =
        'محادثة سابقة • ' +
        formatAnasDate(data.conversation?.created_at);

      body.appendChild(historyNotice);

      for(const m of data.messages || []){
        const who =
          m.sender === 'customer'
            ? 'user'
            : m.sender === 'staff'
              ? 'staff'
              : 'bot';

        const node = add(
          m.message,
          who,
          null,
          m.id
        );

        if(node && m.created_at){
          const tm = document.createElement('span');
          tm.className = 'anas-msg-time';
          tm.textContent = formatAnasDate(m.created_at);
          node.appendChild(tm);
        }
      }

      state.textContent = 'هذه محادثة محفوظة في الأرشيف';

    }catch(error){
      console.error('[anas archive open]', error);
      alert('تعذر فتح المحادثة القديمة');
    }
  }

  archiveBtn.onclick = openAnasArchive;
  newChatBtn.onclick = clearCurrentAnasConversation;

  archivePanel
    .querySelector('#anasArchiveBack')
    .onclick = () => archivePanel.classList.remove('open');

  archivePanel
    .querySelector('#anasArchiveNew')
    .onclick = clearCurrentAnasConversation;

  let renderedIds=new Set(), pollTimer=null;

  // ORBIT_ANAS_HUMAN_CHAT_V3
  function humanText(value){
    if(value === null || value === undefined) return '';

    if(typeof value === 'string'){
      const x = value.trim();

      if(
        !x ||
        x === '[object Object]' ||
        x === '[object Array]' ||
        x === 'undefined' ||
        x === 'null'
      ){
        return '';
      }

      return x;
    }

    if(Array.isArray(value)){
      return value
        .map(humanText)
        .filter(Boolean)
        .join('\n')
        .trim();
    }

    if(typeof value === 'object'){
      const candidates = [
        value.message,
        value.text,
        value.content,
        value.answer,
        value.reply,
        value.output_text,
        value.value
      ];

      for(const item of candidates){
        const x = humanText(item);
        if(x) return x;
      }

      if(Array.isArray(value.messages)){
        return humanText(value.messages);
      }

      return '';
    }

    if(typeof value === 'number'){
      return String(value);
    }

    return '';
  }

  function makeClientMessageId(){
    try{
      if(window.crypto && crypto.randomUUID){
        return 'anas-' + crypto.randomUUID();
      }
    }catch(_){}

    return 'anas-' +
      Date.now() + '-' +
      Math.random().toString(36).slice(2,12);
  }

  function add(text,who='bot',tracking,id){
    const clean = humanText(text);

    if(!clean) return null;

    const messageId =
      id !== undefined && id !== null
        ? String(id)
        : null;

    if(messageId && renderedIds.has(messageId)){
      return null;
    }

    if(messageId){
      renderedIds.add(messageId);
    }

    const d = document.createElement('div');
    d.className = 'anas-msg ' + who;
    d.textContent = clean;

    if(messageId){
      d.dataset.messageId = messageId;
    }

    if(tracking){
      const x = document.createElement('div');
      x.className = 'anas-track';
      x.textContent =
        t('رقم المتابعة: ','Tracking number: ') +
        tracking;
      d.appendChild(x);
    }

    // ORBIT_ANAS_CONSECUTIVE_RENDER_DEDUPE_V5
    const previousBubble = body.lastElementChild;

    if (
      previousBubble &&
      previousBubble.classList &&
      previousBubble.classList.contains('anas-msg') &&
      previousBubble.classList.contains(who) &&
      String(previousBubble.textContent || '').trim() ===
        String(d.textContent || '').trim()
    ) {
      // Remember the server id as rendered as well, so polling
      // cannot bring the duplicate back again.
      if (id !== undefined && id !== null && id !== '') {
        renderedIds.add(String(id));
      }

      return previousBubble;
    }

    body.appendChild(d);
    body.scrollTop = body.scrollHeight;

    return d;
  }

  
  // ORBIT_ANAS_CANONICAL_DEDUPE_V6
  function anasCanonicalText(value){
    return String(value == null ? '' : value)
      .normalize('NFKC')
      .replace(/[\u200B-\u200D\u2060\uFEFF]/g,'')
      .replace(/\s+/g,' ')
      .trim();
  }

  function removeVisibleDuplicateMessages(){
    const nodes=[...body.querySelectorAll('.anas-msg')];
    let previous=null;

    for(const node of nodes){
      const who =
        node.classList.contains('user') ? 'user' :
        node.classList.contains('staff') ? 'staff' :
        'bot';

      const text=anasCanonicalText(node.textContent);

      if(
        previous &&
        previous.who===who &&
        previous.text===text &&
        text
      ){
        const mid=node.dataset?.messageId;
        if(mid) renderedIds.add(String(mid));
        node.remove();
        continue;
      }

      previous={who,text};
    }
  }

function greet(){if(body.childElementCount)return;add(t('أهلاً وسهلاً بحضرتكم.','Welcome.'));}
  async function sync(){ if(!conversationId||!conversationToken)return; try{const r=await fetch(`/api/anas/mine/${conversationId}`,{credentials:'include',headers:{'X-Anas-Token':conversationToken}}); if(!r.ok)return; const data=await r.json(); for(const m of data.messages||[]) add(m.message,m.sender==='customer'?'user':m.sender==='staff'?'staff':'bot',null,m.id); const labels={open:t('المحادثة مفتوحة','Chat open'),escalated:t('بانتظار الموظف','Waiting for staff'),in_progress:t('الموظف استلم المحادثة','Staff joined'),answered:t('تم الرد — يمكنك المتابعة هنا','Answered — continue here'),closed:t('تم إغلاق المحادثة','Chat closed')}; state.textContent=labels[data.conversation?.status]||''; removeVisibleDuplicateMessages();}catch(e){} }
  function startPolling(){clearInterval(pollTimer);sync();pollTimer=setInterval(sync,3000);} 
  fab.onclick=()=>{panel.classList.toggle('open');greet();if(panel.classList.contains('open')){setTimeout(()=>input.focus(),100);startPolling();}else clearInterval(pollTimer)};
  panel.querySelector('.anas-close').onclick=()=>{panel.classList.remove('open');clearInterval(pollTimer)};
  panel.querySelector('form').onsubmit=async(e)=>{e.preventDefault();const message=input.value.trim();if(!message)return;input.value='';const clientMessageId=makeClientMessageId();add(message,'user',null,'local-'+clientMessageId);const waitingId='wait-'+Date.now();add(t('لحظة من فضلك...','One moment please...'),'bot',null,waitingId);const waiting=body.lastElementChild;try{const me=await fetch('/api/auth/me',{credentials:'include'}).then(r=>r.ok?r.json():null).catch(()=>null);const payload={message,conversationId,conversationToken,clientMessageId,pageUrl:location.href,locale:locale()};if(!me?.user){payload.name=localStorage.getItem('anas_guest_name')||'';payload.phone=localStorage.getItem('anas_guest_phone')||'';payload.email=localStorage.getItem('anas_guest_email')||'';}const r=await fetch('/api/anas/message',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-Orbit-Locale':locale()},body:JSON.stringify(payload)});const data=await r.json();waiting.remove();renderedIds.delete(waitingId);if(!r.ok)throw new Error(data.message||'error');conversationId=data.conversationId;conversationToken=data.conversationToken||conversationToken;localStorage.setItem('anas_conversation_id',conversationId);localStorage.setItem('anas_conversation_token',conversationToken);if(data.customerMessageId!==undefined&&data.customerMessageId!==null){
  const serverCustomerId=String(data.customerMessageId);
  renderedIds.add(serverCustomerId);

  const localCustomerId='local-'+clientMessageId;
  const localCustomerNode=body.querySelector(
    '[data-message-id="'+localCustomerId+'"]'
  );

  if(localCustomerNode){
    localCustomerNode.dataset.messageId=serverCustomerId;
  }

  renderedIds.delete(localCustomerId);
  renderedIds.add(serverCustomerId);
}const replies=Array.isArray(data.messages)&&data.messages.length?data.messages:[data.answer];
for(let i=0;i<replies.length;i++){
    if(i){
      await new Promise(resolve=>setTimeout(resolve,420));
    }

    const item = replies[i];

    const replyId =
      item &&
      typeof item === 'object' &&
      item.id !== undefined
        ? item.id
        : null;

    add(
      humanText(item),
      'bot',
      i===replies.length-1 && data.escalated
        ? data.trackingCode
        : null,
      replyId
    );
  }
startPolling();}catch(err){waiting.remove();renderedIds.delete(waitingId);add(t('عذراً، صار خلل مؤقت. حاول مرة ثانية.','Sorry, a temporary error occurred. Please try again.'));}};
})();


/* ORBIT_ANAS_NATIVE_VIEWPORT_PIN_V1 */
(() => {
  'use strict';

  const isNative = (() => {
    try {
      if (!window.Capacitor) return false;

      if (typeof window.Capacitor.isNativePlatform === 'function') {
        return window.Capacitor.isNativePlatform();
      }

      if (typeof window.Capacitor.getPlatform === 'function') {
        return window.Capacitor.getPlatform() !== 'web';
      }

      return true;
    } catch (_) {
      return false;
    }
  })();

  if (!isNative) return;

  document.documentElement.classList.add('orbit-native-shell');

  if (document.getElementById('orbit-anas-native-pin-style')) return;

  const style = document.createElement('style');
  style.id = 'orbit-anas-native-pin-style';

  style.textContent = `
    html.orbit-native-shell #anas-fab {
      position: fixed !important;
      right: 16px !important;
      bottom: calc(92px + env(safe-area-inset-bottom, 0px)) !important;
      z-index: 2147482000 !important;
      margin: 0 !important;
      transform: translateZ(0);
      -webkit-transform: translateZ(0);
    }

    html.orbit-native-shell #anas-panel {
      position: fixed !important;
      right: 10px !important;
      bottom: calc(160px + env(safe-area-inset-bottom, 0px)) !important;
      z-index: 2147482001 !important;
      margin: 0 !important;
      max-height: calc(
        100dvh - 190px - env(safe-area-inset-bottom, 0px)
      ) !important;
      transform: translateZ(0);
      -webkit-transform: translateZ(0);
    }
  `;

  document.head.appendChild(style);
})();
