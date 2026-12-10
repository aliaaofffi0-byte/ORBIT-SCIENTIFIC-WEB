(function(){
'use strict';

if(
  location.pathname !== '/admin.html' &&
  !location.pathname.endsWith('/admin.html')
) return;

if(window.__ORBIT_ADMIN_INSTRUCTOR_MANAGER_V1) return;
window.__ORBIT_ADMIN_INSTRUCTOR_MANAGER_V1=true;


const API='/api/lms';

function esc(v){
  return String(v ?? '').replace(/[&<>"']/g,function(c){
    return {
      '&':'&amp;',
      '<':'&lt;',
      '>':'&gt;',
      '"':'&quot;',
      "'":'&#039;'
    }[c];
  });
}

async function request(path,options){
  const r=await fetch(API+path,{
    credentials:'include',
    ...(options||{}),
    headers:{
      ...(
        options && options.body
          ? {'Content-Type':'application/json'}
          : {}
      ),
      ...((options&&options.headers)||{})
    }
  });

  let data=null;
  try{data=await r.json();}catch(_){}

  if(!r.ok){
    throw new Error(
      (data&&(data.message||data.error)) ||
      'تعذر تنفيذ العملية'
    );
  }

  return data;
}


function ensureStyles(){

  if(document.getElementById('orbitInstructorManagerCSS')) return;

  const st=document.createElement('style');
  st.id='orbitInstructorManagerCSS';

  st.textContent=`
  .orbit-instructor-manage-btn{
    margin-top:10px!important;
    padding:10px 16px!important;
    border:0!important;
    border-radius:11px!important;
    background:linear-gradient(135deg,#06b6d4,#2563eb)!important;
    color:#fff!important;
    font-weight:800!important;
    cursor:pointer!important;
  }

  #orbitInstructorManagerModal{
    position:fixed;
    inset:0;
    z-index:2147483000;
    background:rgba(2,12,23,.82);
    display:none;
    align-items:flex-start;
    justify-content:center;
    padding:22px;
    overflow:auto;
  }

  #orbitInstructorManagerModal.open{
    display:flex;
  }

  .oim-panel{
    width:min(1100px,100%);
    background:#071b2b;
    color:#fff;
    border:1px solid #244b65;
    border-radius:24px;
    padding:24px;
    margin:auto;
    box-shadow:0 30px 90px rgba(0,0,0,.4);
  }

  .oim-head{
    display:flex;
    align-items:center;
    justify-content:space-between;
    gap:16px;
    margin-bottom:22px;
  }

  .oim-close{
    border:1px solid #31536a;
    background:#0d2a3e;
    color:#fff;
    border-radius:10px;
    padding:9px 14px;
    cursor:pointer;
  }

  .oim-grid{
    display:grid;
    grid-template-columns:280px 1fr;
    gap:18px;
  }

  .oim-box{
    background:#0c2639;
    border:1px solid #23455e;
    border-radius:16px;
    padding:16px;
  }

  .oim-item{
    display:block;
    width:100%;
    text-align:right;
    margin:7px 0;
    padding:11px;
    border:1px solid #31536a;
    border-radius:10px;
    background:#091f30;
    color:#fff;
    cursor:pointer;
  }

  .oim-item.active{
    border-color:#31c4ec;
    background:#123a53;
  }

  .oim-field{
    margin:12px 0;
  }

  .oim-field label{
    display:block;
    margin-bottom:6px;
    color:#bcd2e1;
    font-weight:700;
  }

  .oim-field input,
  .oim-field textarea,
  .oim-field select{
    width:100%;
    border:1px solid #31536a;
    border-radius:10px;
    padding:11px;
    background:#061827;
    color:#fff;
  }

  .oim-actions{
    display:flex;
    flex-wrap:wrap;
    gap:9px;
    margin-top:14px;
  }

  .oim-primary,
  .oim-danger,
  .oim-muted{
    border:0;
    border-radius:10px;
    padding:10px 15px;
    font-weight:800;
    cursor:pointer;
  }

  .oim-primary{
    background:linear-gradient(135deg,#06b6d4,#2563eb);
    color:#fff;
  }

  .oim-danger{
    background:#b91c1c;
    color:#fff;
  }

  .oim-muted{
    background:#334155;
    color:#fff;
  }

  .oim-question{
    padding:13px;
    margin:10px 0;
    border:1px solid #31536a;
    border-radius:12px;
    background:#071b2a;
  }

  .oim-empty{
    color:#9eb8ca;
    padding:18px;
    text-align:center;
  }

  @media(max-width:800px){
    .oim-grid{
      grid-template-columns:1fr;
    }
  }
  `;

  document.head.appendChild(st);
}


function ensureModal(){

  let modal=document.getElementById('orbitInstructorManagerModal');

  if(modal) return modal;

  modal=document.createElement('div');
  modal.id='orbitInstructorManagerModal';

  modal.innerHTML=`
    <div class="oim-panel">
      <div class="oim-head">
        <div>
          <h2 style="margin:0">إدارة محتوى المدرب</h2>
          <div id="oimInstructorName" style="color:#9fc4d8;margin-top:5px"></div>
        </div>
        <button class="oim-close" type="button">✕ إغلاق</button>
      </div>

      <div class="oim-grid">
        <div class="oim-box">
          <h3>الكورسات</h3>
          <div id="oimCourses"></div>
        </div>

        <div>
          <div class="oim-box">
            <h3>المحاضرات</h3>
            <div id="oimLessons">
              <div class="oim-empty">اختر كورسًا أولًا</div>
            </div>
          </div>

          <div class="oim-box" style="margin-top:18px">
            <h3>إدارة الكويز</h3>
            <div id="oimQuiz">
              <div class="oim-empty">اختر محاضرة</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('.oim-close').onclick=function(){
    modal.classList.remove('open');
  };

  modal.addEventListener('click',function(e){
    if(e.target===modal){
      modal.classList.remove('open');
    }
  });

  return modal;
}


let currentInstructor=null;
let currentCourse=null;
let currentLesson=null;


async function openInstructor(id){

  ensureStyles();

  const modal=ensureModal();

  modal.classList.add('open');

  currentInstructor=Number(id);
  currentCourse=null;
  currentLesson=null;

  document.getElementById('oimInstructorName').textContent='جاري التحميل...';
  document.getElementById('oimCourses').innerHTML='<div class="oim-empty">تحميل...</div>';
  document.getElementById('oimLessons').innerHTML='<div class="oim-empty">اختر كورسًا</div>';
  document.getElementById('oimQuiz').innerHTML='<div class="oim-empty">اختر محاضرة</div>';

  try{

    const data=await request(
      '/admin/instructors/'+currentInstructor+'/courses'
    );

    document.getElementById('oimInstructorName').textContent=
      data.instructor.name || data.instructor.name_en || '';

    const box=document.getElementById('oimCourses');

    if(!data.courses.length){
      box.innerHTML='<div class="oim-empty">لا توجد كورسات مرتبطة بهذا المدرب.</div>';
      return;
    }

    box.innerHTML=data.courses.map(c=>`
      <button
        type="button"
        class="oim-item"
        data-course="${Number(c.id)}">
        <b>${esc(c.title_ar || c.title_en)}</b>
        <br>
        <small>${Number(c.lesson_count||0)} محاضرة</small>
      </button>
    `).join('');

    box.querySelectorAll('[data-course]').forEach(btn=>{
      btn.onclick=function(){
        box.querySelectorAll('.oim-item').forEach(x=>x.classList.remove('active'));
        this.classList.add('active');
        loadLessons(Number(this.dataset.course));
      };
    });

  }catch(err){
    document.getElementById('oimCourses').innerHTML=
      '<div class="oim-empty">'+esc(err.message)+'</div>';
  }
}


async function loadLessons(courseId){

  currentCourse=courseId;
  currentLesson=null;

  const box=document.getElementById('oimLessons');
  const quiz=document.getElementById('oimQuiz');

  box.innerHTML='<div class="oim-empty">تحميل المحاضرات...</div>';
  quiz.innerHTML='<div class="oim-empty">اختر محاضرة</div>';

  try{

    const data=await request(
      '/admin/courses/'+courseId+'/lessons'
    );

    if(!data.lessons || !data.lessons.length){
      box.innerHTML='<div class="oim-empty">لا توجد محاضرات.</div>';
      return;
    }

    box.innerHTML=data.lessons.map(l=>`
      <button
        type="button"
        class="oim-item"
        data-lesson="${l.id}">
        <b>${esc(l.title_ar || l.title_en)}</b>
        <br>
        <small>
          ${l.quiz_id
            ? '📝 كويز — '+Number(l.question_count||0)+' سؤال'
            : 'لا يوجد كويز'}
        </small>
      </button>
    `).join('');

    box.querySelectorAll('[data-lesson]').forEach(btn=>{
      btn.onclick=function(){
        box.querySelectorAll('.oim-item').forEach(x=>x.classList.remove('active'));
        this.classList.add('active');
        loadQuiz(Number(this.dataset.lesson));
      };
    });

  }catch(err){
    box.innerHTML='<div class="oim-empty">'+esc(err.message)+'</div>';
  }
}


async function loadQuiz(lessonId){

  currentLesson=lessonId;

  const box=document.getElementById('oimQuiz');

  box.innerHTML='<div class="oim-empty">تحميل الكويز...</div>';

  try{

    const data=await request(
      '/admin/instructor-lessons/'+lessonId+'/quiz-manager'
    );

    if(!data.quiz){

      box.innerHTML=`
        <div class="oim-field">
          <label>عنوان الكويز</label>
          <input id="oimNewQuizTitle" value="اختبار المحاضرة">
        </div>

        <div class="oim-field">
          <label>نسبة النجاح %</label>
          <input id="oimNewQuizPass" type="number" min="1" max="100" value="70">
        </div>

        <div class="oim-field">
          <label>عدد الأسئلة في المحاولة</label>
          <input id="oimNewQuizCount" type="number" min="1" value="5">
        </div>

        <button class="oim-primary" id="oimCreateQuiz">
          + إنشاء الكويز
        </button>
      `;

      document.getElementById('oimCreateQuiz').onclick=async function(){

        try{

          await request(
            '/admin/lessons/'+lessonId+'/quiz',
            {
              method:'POST',
              body:JSON.stringify({
                title_ar:document.getElementById('oimNewQuizTitle').value,
                title_en:'Lesson Quiz',
                passing_percent:Number(document.getElementById('oimNewQuizPass').value)||70,
                questions_per_attempt:Number(document.getElementById('oimNewQuizCount').value)||5
              })
            }
          );

          await loadQuiz(lessonId);
          await loadLessons(currentCourse);

        }catch(err){
          alert(err.message);
        }
      };

      return;
    }


    const q=data.quiz;

    box.innerHTML=`
      <div class="oim-field">
        <label>عنوان الكويز</label>
        <input id="oimQuizTitle" value="${esc(q.title_ar||'')}">
      </div>

      <div class="oim-field">
        <label>نسبة النجاح %</label>
        <input id="oimQuizPass" type="number" min="1" max="100"
               value="${Number(q.passing_percent||70)}">
      </div>

      <div class="oim-field">
        <label>عدد الأسئلة في المحاولة</label>
        <input id="oimQuizCount" type="number" min="1"
               value="${Number(q.questions_per_attempt||1)}">
      </div>

      <div class="oim-actions">
        <button class="oim-primary" id="oimSaveQuiz">
          حفظ تعديل الكويز
        </button>

        <button class="oim-danger" id="oimDeleteQuiz">
          حذف / تعطيل الكويز
        </button>
      </div>

      <hr style="border-color:#31536a;margin:22px 0">

      <h3>الأسئلة</h3>

      <div id="oimQuestions">
        ${data.questions.length
          ? data.questions.map(questionHtml).join('')
          : '<div class="oim-empty">لا توجد أسئلة بعد.</div>'}
      </div>

      <hr style="border-color:#31536a;margin:22px 0">

      <h3>+ إضافة سؤال MCQ</h3>

      <div class="oim-field">
        <label>السؤال</label>
        <textarea id="oimQuestionText"></textarea>
      </div>

      <div class="oim-field">
        <label>الخيار 1</label>
        <input id="oimChoice1">
      </div>

      <div class="oim-field">
        <label>الخيار 2</label>
        <input id="oimChoice2">
      </div>

      <div class="oim-field">
        <label>الخيار 3</label>
        <input id="oimChoice3">
      </div>

      <div class="oim-field">
        <label>الخيار 4</label>
        <input id="oimChoice4">
      </div>

      <div class="oim-field">
        <label>الإجابة الصحيحة</label>
        <select id="oimCorrect">
          <option value="0">الخيار 1</option>
          <option value="1">الخيار 2</option>
          <option value="2">الخيار 3</option>
          <option value="3">الخيار 4</option>
        </select>
      </div>

      <button class="oim-primary" id="oimAddQuestion">
        + إضافة السؤال
      </button>
    `;


    document.getElementById('oimSaveQuiz').onclick=async function(){

      try{

        await request(
          '/admin/quizzes/'+q.id,
          {
            method:'PATCH',
            body:JSON.stringify({
              title_ar:document.getElementById('oimQuizTitle').value,
              passing_percent:Number(document.getElementById('oimQuizPass').value)||70,
              questions_per_attempt:Number(document.getElementById('oimQuizCount').value)||1,
              active:true
            })
          }
        );

        alert('تم حفظ تعديل الكويز ✓');
        await loadQuiz(lessonId);

      }catch(err){
        alert(err.message);
      }
    };


    document.getElementById('oimDeleteQuiz').onclick=async function(){

      if(!confirm('تعطيل هذا الكويز؟')) return;

      try{

        await request(
          '/admin/quizzes/'+q.id,
          {
            method:'DELETE'
          }
        );

        await loadQuiz(lessonId);
        await loadLessons(currentCourse);

      }catch(err){
        alert(err.message);
      }
    };


    document.getElementById('oimAddQuestion').onclick=async function(){

      const choices=[
        document.getElementById('oimChoice1').value.trim(),
        document.getElementById('oimChoice2').value.trim(),
        document.getElementById('oimChoice3').value.trim(),
        document.getElementById('oimChoice4').value.trim()
      ].filter(x=>x);

      if(!document.getElementById('oimQuestionText').value.trim()){
        alert('اكتب السؤال أولًا');
        return;
      }

      if(choices.length < 2){
        alert('أضف خيارين على الأقل');
        return;
      }

      try{

        await request(
          '/admin/quizzes/'+q.id+'/questions',
          {
            method:'POST',
            body:JSON.stringify({
              question_ar:document.getElementById('oimQuestionText').value.trim(),
              question_en:'',
              choices,
              correct_index:Number(document.getElementById('oimCorrect').value)||0,
              difficulty:'medium'
            })
          }
        );

        await loadQuiz(lessonId);
        await loadLessons(currentCourse);

      }catch(err){
        alert(err.message);
      }
    };


    box.querySelectorAll('[data-delete-question]').forEach(btn=>{
      btn.onclick=async function(){

        if(!confirm('حذف هذا السؤال؟')) return;

        try{
          await request(
            '/admin/quiz-questions/'+this.dataset.deleteQuestion,
            {method:'DELETE'}
          );

          await loadQuiz(lessonId);
          await loadLessons(currentCourse);

        }catch(err){
          alert(err.message);
        }
      };
    });


  }catch(err){
    box.innerHTML='<div class="oim-empty">'+esc(err.message)+'</div>';
  }
}


function questionHtml(q){

  const choices=Array.isArray(q.choices)
    ? q.choices
    : [];

  return `
    <div class="oim-question">
      <b>${esc(q.question_ar || q.question_en || '')}</b>

      <ol>
        ${choices.map((x,i)=>`
          <li>
            ${i===Number(q.correct_index)?'✅ ':''}${esc(
              typeof x==='object'
                ? (x.ar || x.text_ar || x.text || '')
                : x
            )}
          </li>
        `).join('')}
      </ol>

      <button
        class="oim-danger"
        type="button"
        data-delete-question="${q.id}">
        حذف السؤال
      </button>
    </div>
  `;
}


/*
 * Find Instructor ID cards already rendered by admin.html.
 * We DO NOT rebuild the existing instructor management page.
 */
function injectButtons(){

  ensureStyles();

  const all=document.querySelectorAll(
    'article,section,.card,div'
  );

  all.forEach(el=>{

    if(el.dataset.orbitInstructorManagerDone) return;

    const text=el.textContent || '';

    const match=text.match(
      /Instructor\s*ID\s*:\s*(\d+)/i
    );

    if(!match) return;

    /*
     * Avoid putting several buttons inside nested DIVs.
     */
    const id=Number(match[1]);

    let card=el.closest(
      '.card,.instructor-card,article'
    ) || el;

    if(
      card.dataset.orbitInstructorManagerDone
    ) return;

    card.dataset.orbitInstructorManagerDone='1';

    const btn=document.createElement('button');

    btn.type='button';
    btn.className='orbit-instructor-manage-btn';
    btn.textContent='⚙ إدارة الكورسات والكويزات';

    btn.onclick=function(e){
      e.preventDefault();
      e.stopPropagation();
      openInstructor(id);
    };

    card.appendChild(btn);
  });
}


if(document.readyState==='loading'){
  document.addEventListener(
    'DOMContentLoaded',
    injectButtons,
    {once:true}
  );
}else{
  injectButtons();
}


/*
 * Admin dashboard sections render dynamically.
 */
const observer=new MutationObserver(function(){
  injectButtons();
});

observer.observe(
  document.documentElement,
  {
    childList:true,
    subtree:true
  }
);

})();
