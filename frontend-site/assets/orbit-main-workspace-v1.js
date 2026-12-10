/* ==========================================================
   ORBIT_MAIN_WORKSPACE_V1
   App-like Home / Learn / Account for main website.
   Website payment implementation intentionally untouched.
   ========================================================== */
(function () {
  'use strict';

  // ORBIT_MAIN_WORKSPACE_WEBSITE_ONLY_V1
  // The native iOS application already has its own native tab bar
  // and native Learning / Account interfaces.
  // Do not create the website dock inside Capacitor.
  try {
    if (
      window.Capacitor &&
      (
        (
          typeof window.Capacitor.isNativePlatform === 'function' &&
          window.Capacitor.isNativePlatform()
        ) ||
        (
          typeof window.Capacitor.getPlatform === 'function' &&
          window.Capacitor.getPlatform() !== 'web'
        )
      )
    ) {
      console.log(
        '[ORBIT MAIN WORKSPACE V1] Native app detected — website dock skipped'
      );
      return;
    }
  } catch (_) {}


  if (window.__ORBIT_MAIN_WORKSPACE_V1) return;
  window.__ORBIT_MAIN_WORKSPACE_V1 = true;

  const $ = (s, r=document) => r.querySelector(s);

  function lang(){
    try{
      const value =
        (window.OrbitI18n &&
         typeof window.OrbitI18n.getLocale === 'function' &&
         window.OrbitI18n.getLocale()) ||
        localStorage.getItem('orbit_locale') ||
        document.documentElement.lang ||
        'ar';

      return String(value).toLowerCase().startsWith('en')
        ? 'en'
        : 'ar';
    }catch(_){
      return 'ar';
    }
  }

  function t(ar,en){
    return lang() === 'en' ? en : ar;
  }

  function esc(value){
    return String(value ?? '')
      .replace(/&/g,'&amp;')
      .replace(/</g,'&lt;')
      .replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;')
      .replace(/'/g,'&#039;');
  }

  function number(value,fallback=0){
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function createDock(){
    if ($('#orbit-main-dock')) return;

    const dock=document.createElement('nav');
    dock.id='orbit-main-dock';
    dock.setAttribute('aria-label','Orbit navigation');

    dock.innerHTML=`
      <button type="button" class="orbit-main-tab active" data-orbit-main-tab="home">
        <svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10.5V20h13v-9.5"/><path d="M9.5 20v-5.5h5V20"/></svg>
        <span data-orbit-label="home"></span>
      </button>

      <button type="button" class="orbit-main-tab" data-orbit-main-tab="learn">
        <svg viewBox="0 0 24 24"><path d="m3 8.5 9-4.5 9 4.5-9 4.5-9-4.5Z"/><path d="M6.5 10.5V16c3.5 2.6 7.5 2.6 11 0v-5.5"/><path d="M21 9v6"/></svg>
        <span data-orbit-label="learn"></span>
      </button>

      <button type="button" class="orbit-main-tab" data-orbit-main-tab="account">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4.5 21c.8-4.2 3.3-6.5 7.5-6.5s6.7 2.3 7.5 6.5"/></svg>
        <span data-orbit-label="account"></span>
      </button>
    `;

    document.body.appendChild(dock);

    dock.addEventListener('click',function(e){
      const button=e.target.closest('[data-orbit-main-tab]');
      if(!button) return;

      const tab=button.dataset.orbitMainTab;

      if(tab==='home'){
        closeLearning();
        setActive('home');
        window.scrollTo({top:0,behavior:'smooth'});
        return;
      }

      if(tab==='learn'){
        openLearning();
        return;
      }

      if(tab==='account'){
        closeLearning();
        setActive('account');
        openAccount();
      }
    });
  }

  function createLearning(){
    if ($('#orbit-learning-workspace')) return;

    const wrap=document.createElement('section');
    wrap.id='orbit-learning-workspace';

    wrap.innerHTML=`
      <div class="orbit-learning-shell">
        <div class="orbit-learning-head">
          <h2 class="orbit-learning-title" data-orbit-i18n="learningTitle"></h2>
          <button class="orbit-learning-close" type="button" aria-label="Close">×</button>
        </div>

        <div class="orbit-learning-card">
          <h3 data-orbit-i18n="continueTitle"></h3>
          <p data-orbit-i18n="continueText"></p>
          <button id="orbit-open-my-courses" class="orbit-learning-action orbit-learning-wide" type="button"></button>
        </div>

        <div class="orbit-learning-card">
          <div class="orbit-learning-card-head">
            <div>
              <h3 data-orbit-i18n="progressTitle"></h3>
              <p data-orbit-i18n="synced"></p>
            </div>
            <button id="orbit-refresh-learning" class="orbit-learning-secondary" type="button"></button>
          </div>

          <div id="orbit-learning-progress-list"></div>
        </div>

        <div class="orbit-learning-card orbit-focus-wrap">
          <h3 data-orbit-i18n="focusTitle"></h3>

          <div id="orbit-focus-time">25:00</div>

          <div class="orbit-focus-actions">
            <button id="orbit-focus-toggle" class="orbit-learning-action" type="button"></button>
            <button id="orbit-focus-reset" class="orbit-learning-secondary" type="button"></button>
          </div>

          <div id="orbit-focus-stats"></div>
        </div>

        <div class="orbit-learning-card">
          <h3 data-orbit-i18n="notesTitle"></h3>
          <p data-orbit-i18n="notesText"></p>
          <textarea id="orbit-study-notes"></textarea>
        </div>

        <div class="orbit-learning-card">
          <h3 data-orbit-i18n="shortcutsTitle"></h3>

          <div class="orbit-course-shortcuts">
            <button type="button" class="orbit-course-shortcut" data-course-slug="bioinformatics-beginner">
              <span>Bioinformatics</span><span>›</span>
            </button>

            <button type="button" class="orbit-course-shortcut" data-course-slug="histopathology-theoretical">
              <span>Histological Sectioning</span><span>›</span>
            </button>

            <button type="button" class="orbit-course-shortcut" data-course-slug="ai-digital-marketing-startups">
              <span>Medical Marketing</span><span>›</span>
            </button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(wrap);

    $('.orbit-learning-close',wrap).onclick=()=>{
      closeLearning();
      setActive('home');
    };

    $('#orbit-open-my-courses',wrap).onclick=()=>{
      location.href='/student.html';
    };

    $('#orbit-refresh-learning',wrap).onclick=()=>{
      loadProgress(true);
    };

    wrap.addEventListener('click',function(e){
      const b=e.target.closest('[data-course-slug]');
      if(!b) return;

      location.href=
        '/course.html?slug='+
        encodeURIComponent(
          b.dataset.courseSlug
        );
    });

    installNotes();
    installFocusTimer();
  }

  function setActive(name){
    document
      .querySelectorAll('[data-orbit-main-tab]')
      .forEach(btn=>{
        btn.classList.toggle(
          'active',
          btn.dataset.orbitMainTab===name
        );
      });
  }

  function openLearning(){
    createLearning();

    const wrap=$('#orbit-learning-workspace');

    wrap.classList.add('open');
    document.body.style.overflow='hidden';

    setActive('learn');
    applyLanguage();
    loadProgress(false);
  }

  function closeLearning(){
    const wrap=$('#orbit-learning-workspace');

    if(wrap){
      wrap.classList.remove('open');
    }

    document.body.style.overflow='';
  }

  function openAccount(){
    try{
      if(
        window.OrbitAccountCenter &&
        typeof window.OrbitAccountCenter.open === 'function'
      ){
        window.OrbitAccountCenter.open();
        return;
      }

      if(
        typeof window.openOrbitAccountCenter === 'function'
      ){
        window.openOrbitAccountCenter();
        return;
      }
    }catch(_){}

    location.href='/login.html';
  }

  const dict={
    ar:{
      home:'الرئيسية',
      learn:'التعلم',
      account:'حسابي',
      learningTitle:'مساحة التعلم',
      continueTitle:'متابعة التعلم',
      continueText:'الوصول السريع إلى دوراتك وبوابة الطالب.',
      openCourses:'فتح كورساتي',
      progressTitle:'تقدمي الدراسي',
      synced:'متزامن مع حسابك',
      refresh:'تحديث',
      loading:'جاري تحميل تقدمك...',
      retry:'إعادة المحاولة',
      empty:'لا توجد دورات مفعّلة حاليًا',
      emptyText:'ستظهر هنا الدورات المرتبطة بحسابك تلقائيًا بعد الاشتراك.',
      login:'سجّل الدخول لمشاهدة تقدمك الدراسي.',
      loginButton:'تسجيل الدخول',
      continueLearning:'متابعة التعلم',
      reviewCourse:'مراجعة الكورس',
      lectureWord:'محاضرة',
      focusTitle:'جلسة تركيز',
      start:'ابدأ',
      pause:'إيقاف مؤقت',
      reset:'إعادة',
      sessions:'الجلسات المكتملة',
      minutes:'دقائق التركيز',
      notesTitle:'ملاحظاتي الدراسية',
      notesText:'تُحفظ الملاحظات تلقائيًا على جهازك.',
      notesPlaceholder:'اكتب ملاحظاتك الدراسية هنا...',
      shortcutsTitle:'اختصارات الكورسات',
      error:'تعذر تحميل تقدمك الآن. حاول مجددًا.'
    },
    en:{
      home:'Home',
      learn:'Learn',
      account:'Account',
      learningTitle:'Learning Space',
      continueTitle:'Continue Learning',
      continueText:'Quick access to your courses and Student Portal.',
      openCourses:'Open My Courses',
      progressTitle:'My Learning Progress',
      synced:'Synced with your account',
      refresh:'Refresh',
      loading:'Loading your progress...',
      retry:'Try Again',
      empty:'No active courses yet',
      emptyText:'Your enrolled courses will appear here automatically after purchase.',
      login:'Sign in to view your learning progress.',
      loginButton:'Sign In',
      continueLearning:'Continue Learning',
      reviewCourse:'Review Course',
      lectureWord:'lectures',
      focusTitle:'Focus Session',
      start:'Start',
      pause:'Pause',
      reset:'Reset',
      sessions:'Completed sessions',
      minutes:'Focus minutes',
      notesTitle:'Study Notes',
      notesText:'Notes are saved automatically on your device.',
      notesPlaceholder:'Write your study notes here...',
      shortcutsTitle:'Course Shortcuts',
      error:'Unable to load your progress right now. Please try again.'
    }
  };

  function text(key){
    return dict[lang()][key] || key;
  }

  function applyLanguage(){
    const current=lang();

    document
      .querySelectorAll('[data-orbit-label="home"]')
      .forEach(el=>el.textContent=dict[current].home);

    document
      .querySelectorAll('[data-orbit-label="learn"]')
      .forEach(el=>el.textContent=dict[current].learn);

    document
      .querySelectorAll('[data-orbit-label="account"]')
      .forEach(el=>el.textContent=dict[current].account);

    const wrap=$('#orbit-learning-workspace');

    if(!wrap) return;

    wrap.dir=current==='en' ? 'ltr' : 'rtl';

    const map={
      learningTitle:'learningTitle',
      continueTitle:'continueTitle',
      continueText:'continueText',
      progressTitle:'progressTitle',
      synced:'synced',
      focusTitle:'focusTitle',
      notesTitle:'notesTitle',
      notesText:'notesText',
      shortcutsTitle:'shortcutsTitle'
    };

    Object.entries(map).forEach(([attr,key])=>{
      const el=wrap.querySelector(
        `[data-orbit-i18n="${attr}"]`
      );

      if(el) el.textContent=dict[current][key];
    });

    const open=$('#orbit-open-my-courses',wrap);
    if(open) open.textContent=dict[current].openCourses;

    const refresh=$('#orbit-refresh-learning',wrap);
    if(refresh) refresh.textContent=dict[current].refresh;

    const notes=$('#orbit-study-notes',wrap);
    if(notes) notes.placeholder=dict[current].notesPlaceholder;

    updateFocusUI();

    if(wrap.classList.contains('open')){
      renderProgress(lastCourses,lastProgressState);
    }
  }

  let lastCourses=[];
  let lastProgressState='idle';

  async function loadProgress(force){
    const box=$('#orbit-learning-progress-list');
    if(!box) return;

    if(!force && lastProgressState==='loaded'){
      renderProgress(lastCourses,'loaded');
      return;
    }

    lastProgressState='loading';
    box.innerHTML=`<div class="orbit-learning-empty">${esc(text('loading'))}</div>`;

    try{
      const response=await fetch(
        '/api/learning/courses/mine',
        {
          credentials:'include',
          headers:{
            'Accept':'application/json',
            'Accept-Language':lang(),
            'X-Orbit-Locale':lang()
          }
        }
      );

      if(response.status===401 || response.status===403){
        lastCourses=[];
        lastProgressState='auth';
        renderProgress([], 'auth');
        return;
      }

      if(!response.ok){
        throw new Error(
          'HTTP '+response.status
        );
      }

      const data=await response.json();

      let courses=
        Array.isArray(data)
          ? data
          : (
              data.courses ||
              data.items ||
              data.data ||
              []
            );

      if(!Array.isArray(courses)){
        courses=[];
      }

      lastCourses=courses;
      lastProgressState='loaded';

      renderProgress(
        courses,
        'loaded'
      );

    }catch(err){
      console.error(
        '[Orbit Main Workspace progress]',
        err
      );

      lastCourses=[];
      lastProgressState='error';

      renderProgress(
        [],
        'error'
      );
    }
  }

  function courseData(c){
    const progress=
      c.progress &&
      typeof c.progress==='object'
        ? c.progress
        : {};

    const title=
      lang()==='en'
        ? (
            c.title_en ||
            c.title ||
            c.name ||
            c.title_ar ||
            'Course'
          )
        : (
            c.title_ar ||
            c.title ||
            c.name ||
            c.title_en ||
            'كورس'
          );

    const slug=
      c.slug ||
      c.course_slug ||
      c.courseSlug ||
      '';

    const watched=number(
      c.watchedLectures ??
      c.watched_lectures ??
      progress.watchedLectures ??
      progress.watched_lectures ??
      0
    );

    const total=number(
      c.totalLectures ??
      c.total_lectures ??
      progress.totalLectures ??
      progress.total_lectures ??
      0
    );

    let percent=number(
      c.percent ??
      c.progress_percent ??
      c.progressPercent ??
      progress.percent ??
      progress.progress_percent ??
      (
        total > 0
          ? Math.round(
              watched * 100 / total
            )
          : 0
      )
    );

    percent=Math.max(
      0,
      Math.min(100,percent)
    );

    const complete=
      c.allWatched === true ||
      c.all_watched === true ||
      progress.allWatched === true ||
      percent >= 100;

    return{
      title,
      slug,
      watched,
      total,
      percent,
      complete
    };
  }

  function renderProgress(courses,state){
    const box=$('#orbit-learning-progress-list');
    if(!box) return;

    if(state==='loading'){
      box.innerHTML=
        `<div class="orbit-learning-empty">${esc(text('loading'))}</div>`;
      return;
    }

    if(state==='auth'){
      box.innerHTML=`
        <div class="orbit-learning-empty">
          <div>${esc(text('login'))}</div>
          <button type="button" class="orbit-learning-action orbit-learning-wide" id="orbit-progress-login">
            ${esc(text('loginButton'))}
          </button>
        </div>
      `;

      const login=$('#orbit-progress-login',box);
      if(login){
        login.onclick=()=>location.href='/login.html';
      }
      return;
    }

    if(state==='error'){
      box.innerHTML=`
        <div class="orbit-learning-empty">
          <div>${esc(text('error'))}</div>
          <button type="button" class="orbit-learning-secondary orbit-learning-wide" id="orbit-progress-retry">
            ${esc(text('retry'))}
          </button>
        </div>
      `;

      const retry=$('#orbit-progress-retry',box);
      if(retry){
        retry.onclick=()=>loadProgress(true);
      }
      return;
    }

    if(!courses.length){
      box.innerHTML=`
        <div class="orbit-learning-empty">
          <strong>${esc(text('empty'))}</strong>
          <div style="margin-top:6px">${esc(text('emptyText'))}</div>
        </div>
      `;
      return;
    }

    box.innerHTML=
      courses.map(raw=>{
        const c=courseData(raw);

        return `
          <div class="orbit-progress-course">
            <div class="orbit-progress-course-top">
              <span>${esc(c.title)}</span>
              <span>${c.percent}%</span>
            </div>

            <div class="orbit-progress-track">
              <span style="width:${c.percent}%"></span>
            </div>

            <div class="orbit-progress-meta">
              <span>
                ${c.watched} / ${c.total} ${esc(text('lectureWord'))}
              </span>

              ${
                c.slug
                  ? `<button
                       type="button"
                       class="orbit-learning-action"
                       style="min-height:38px;padding:7px 12px;font-size:13px"
                       data-progress-course="${esc(c.slug)}"
                     >${esc(c.complete ? text('reviewCourse') : text('continueLearning'))}</button>`
                  : ''
              }
            </div>
          </div>
        `;
      }).join('');

    box
      .querySelectorAll('[data-progress-course]')
      .forEach(button=>{
        button.onclick=()=>{
          location.href=
            '/course.html?slug='+
            encodeURIComponent(
              button.dataset.progressCourse
            );
        };
      });
  }

  function installNotes(){
    const notes=$('#orbit-study-notes');
    if(!notes) return;

    const key='orbit_web_study_notes_v1';

    try{
      notes.value=
        localStorage.getItem(key) || '';
    }catch(_){}

    notes.addEventListener(
      'input',
      ()=>{
        try{
          localStorage.setItem(
            key,
            notes.value
          );
        }catch(_){}
      }
    );
  }

  let focusSeconds=25*60;
  let focusRunning=false;
  let focusTimer=null;

  function getFocusNumber(key){
    try{
      return number(
        localStorage.getItem(key),
        0
      );
    }catch(_){
      return 0;
    }
  }

  function setFocusNumber(key,value){
    try{
      localStorage.setItem(
        key,
        String(value)
      );
    }catch(_){}
  }

  function installFocusTimer(){
    const toggle=$('#orbit-focus-toggle');
    const reset=$('#orbit-focus-reset');

    if(!toggle || !reset) return;

    toggle.onclick=()=>{
      focusRunning=!focusRunning;

      if(focusRunning){
        startFocusInterval();
      }else{
        stopFocusInterval();
      }

      updateFocusUI();
    };

    reset.onclick=()=>{
      focusRunning=false;
      stopFocusInterval();
      focusSeconds=25*60;
      updateFocusUI();
    };

    updateFocusUI();
  }

  function startFocusInterval(){
    stopFocusInterval();

    focusTimer=setInterval(
      ()=>{
        if(!focusRunning) return;

        focusSeconds--;

        if(focusSeconds<=0){
          focusSeconds=25*60;
          focusRunning=false;
          stopFocusInterval();

          const sessions=
            getFocusNumber(
              'orbit_web_focus_sessions_v1'
            )+1;

          const minutes=
            getFocusNumber(
              'orbit_web_focus_minutes_v1'
            )+25;

          setFocusNumber(
            'orbit_web_focus_sessions_v1',
            sessions
          );

          setFocusNumber(
            'orbit_web_focus_minutes_v1',
            minutes
          );
        }

        updateFocusUI();
      },
      1000
    );
  }

  function stopFocusInterval(){
    if(focusTimer){
      clearInterval(focusTimer);
      focusTimer=null;
    }
  }

  function updateFocusUI(){
    const time=$('#orbit-focus-time');
    const toggle=$('#orbit-focus-toggle');
    const reset=$('#orbit-focus-reset');
    const stats=$('#orbit-focus-stats');

    const m=Math.floor(
      focusSeconds/60
    );

    const s=focusSeconds%60;

    if(time){
      time.textContent=
        String(m).padStart(2,'0')+
        ':'+
        String(s).padStart(2,'0');
    }

    if(toggle){
      toggle.textContent=
        focusRunning
          ? text('pause')
          : text('start');
    }

    if(reset){
      reset.textContent=
        text('reset');
    }

    if(stats){
      const sessions=
        getFocusNumber(
          'orbit_web_focus_sessions_v1'
        );

      const minutes=
        getFocusNumber(
          'orbit_web_focus_minutes_v1'
        );

      stats.textContent=
        `${text('sessions')}: ${sessions} • ${text('minutes')}: ${minutes}`;
    }
  }

  function boot(){
    document.documentElement
      .classList.add(
        'orbit-main-workspace-enabled'
      );

    createDock();
    createLearning();
    applyLanguage();

    window.addEventListener(
      'orbit:languagechange',
      ()=>{
        setTimeout(
          applyLanguage,
          0
        );
      }
    );

    window.addEventListener(
      'storage',
      e=>{
        if(e.key==='orbit_locale'){
          applyLanguage();
        }
      }
    );

    console.log(
      '[ORBIT MAIN WORKSPACE V1] READY'
    );
  }

  if(document.readyState==='loading'){
    document.addEventListener(
      'DOMContentLoaded',
      boot,
      {once:true}
    );
  }else{
    boot();
  }

})();
