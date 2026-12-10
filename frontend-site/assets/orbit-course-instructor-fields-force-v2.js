(function(){
'use strict';

if(!location.pathname.endsWith('/admin.html')) return;
if(window.__ORBIT_INSTRUCTOR_FIELDS_FORCE_V2) return;

window.__ORBIT_INSTRUCTOR_FIELDS_FORCE_V2 = true;


function makeField(id,label,type){
  const wrap=document.createElement('div');
  wrap.className='orbit-instructor-field';

  const lab=document.createElement('label');
  lab.setAttribute('for',id);
  lab.textContent=label;

  let input;

  if(type==='textarea'){
    input=document.createElement('textarea');
    input.rows=4;
  }else{
    input=document.createElement('input');
    input.type=type||'text';
  }

  input.id=id;

  wrap.appendChild(lab);
  wrap.appendChild(input);

  return wrap;
}


function findCreateButton(){
  const buttons=document.querySelectorAll('button');

  for(const btn of buttons){
    const text=(btn.textContent||'').trim();

    if(
      text==='إنشاء الكورس' ||
      text.toLowerCase()==='create course'
    ){
      return btn;
    }
  }

  return null;
}


function findCourseContainer(btn){
  if(!btn) return null;

  let el=btn.parentElement;

  while(el && el!==document.body){

    const text=(el.textContent||'');

    const hasSlug=
      !!el.querySelector(
        'input[placeholder*="example-course"],input[id*="slug" i],input[name="slug"]'
      );

    const hasCourseTitle=
      text.includes('اسم الكورس بالعربي') ||
      text.includes('Course name in English');

    if(hasSlug && hasCourseTitle){
      return el;
    }

    el=el.parentElement;
  }

  return btn.parentElement;
}


function install(){
  if(document.getElementById('orbitInstructorCourseFields')) return;

  const createBtn=findCreateButton();
  if(!createBtn) return;

  const container=findCourseContainer(createBtn);
  if(!container) return;

  const section=document.createElement('section');
  section.id='orbitInstructorCourseFields';

  const title=document.createElement('h3');
  title.textContent='بيانات المدرب';

  const desc=document.createElement('p');
  desc.textContent=
    'هذه البيانات تُربط بالكورس، ويُنشأ أو يُحدّث كارت المدرب تلقائيًا في واجهة المدربين.';

  section.appendChild(title);
  section.appendChild(desc);


  const grid=document.createElement('div');
  grid.className='orbit-instructor-grid';

  grid.appendChild(
    makeField(
      'orbitInstructorName',
      'اسم المدرب بالعربي *'
    )
  );

  grid.appendChild(
    makeField(
      'orbitInstructorNameEn',
      'اسم المدرب بالإنكليزي'
    )
  );

  grid.appendChild(
    makeField(
      'orbitInstructorAcademic',
      'اللقب العلمي'
    )
  );

  grid.appendChild(
    makeField(
      'orbitInstructorAcademicEn',
      'Academic title in English'
    )
  );

  grid.appendChild(
    makeField(
      'orbitInstructorSpecialty',
      'اختصاص المدرب'
    )
  );

  grid.appendChild(
    makeField(
      'orbitInstructorSpecialtyEn',
      'Specialty in English'
    )
  );

  section.appendChild(grid);


  const photoWrap=document.createElement('div');
  photoWrap.className='orbit-instructor-field';

  const photoLabel=document.createElement('label');
  photoLabel.textContent='صورة المدرب';

  const photo=document.createElement('input');
  photo.id='orbitInstructorPhoto';
  photo.type='file';
  photo.accept='image/jpeg,image/png,image/webp';

  photoWrap.appendChild(photoLabel);
  photoWrap.appendChild(photo);

  section.appendChild(photoWrap);


  section.appendChild(
    makeField(
      'orbitInstructorPhotoUrl',
      'أو رابط صورة المدرب',
      'url'
    )
  );


  section.appendChild(
    makeField(
      'orbitInstructorBio',
      'CV / نبذة المدرب بالعربي',
      'textarea'
    )
  );


  section.appendChild(
    makeField(
      'orbitInstructorBioEn',
      'Instructor CV / Bio in English',
      'textarea'
    )
  );


  const style=document.createElement('style');
  style.id='orbitInstructorFieldsStyleV2';

  style.textContent=`
    #orbitInstructorCourseFields{
      margin:28px 0 20px;
      padding:22px;
      border:2px solid #b9d6f5;
      border-radius:18px;
      background:#f4f9ff;
      width:100%;
      box-sizing:border-box;
    }

    #orbitInstructorCourseFields h3{
      margin:0 0 8px;
      font-size:22px;
      color:#0b2942;
    }

    #orbitInstructorCourseFields p{
      margin:0 0 20px;
      color:#64748b;
      line-height:1.7;
    }

    .orbit-instructor-grid{
      display:grid;
      grid-template-columns:repeat(2,minmax(0,1fr));
      gap:16px;
    }

    .orbit-instructor-field{
      margin:14px 0;
    }

    .orbit-instructor-field label{
      display:block;
      margin-bottom:7px;
      font-weight:800;
      color:#183b56;
    }

    .orbit-instructor-field input,
    .orbit-instructor-field textarea{
      width:100%;
      padding:12px;
      border:1px solid #cbd5e1;
      border-radius:11px;
      background:#fff;
      box-sizing:border-box;
      font:inherit;
    }

    @media(max-width:760px){
      .orbit-instructor-grid{
        grid-template-columns:1fr;
      }
    }
  `;

  if(!document.getElementById(style.id)){
    document.head.appendChild(style);
  }


  createBtn.parentNode.insertBefore(
    section,
    createBtn
  );

  console.log(
    '[ORBIT] Instructor fields V2 installed'
  );
}


if(document.readyState==='loading'){
  document.addEventListener(
    'DOMContentLoaded',
    install,
    {once:true}
  );
}else{
  install();
}


new MutationObserver(function(){
  install();
}).observe(
  document.documentElement,
  {
    childList:true,
    subtree:true
  }
);

})();
