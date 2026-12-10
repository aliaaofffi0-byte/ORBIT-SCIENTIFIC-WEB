(function(){
'use strict';

if(!location.pathname.endsWith('/admin.html')) return;
if(window.__ORBIT_INSTRUCTOR_FIELDS_V3) return;
window.__ORBIT_INSTRUCTOR_FIELDS_V3 = true;

function el(tag, attrs, text){
  const n=document.createElement(tag);

  if(attrs){
    Object.entries(attrs).forEach(([k,v])=>{
      if(k==='class') n.className=v;
      else if(k==='style') n.style.cssText=v;
      else n.setAttribute(k,v);
    });
  }

  if(text!==undefined) n.textContent=text;

  return n;
}

function field(id,label,type='text'){
  const wrap=el('div',{class:'orbit-if-v3-field'});

  wrap.appendChild(
    el('label',{for:id},label)
  );

  let input;

  if(type==='textarea'){
    input=el('textarea',{id});
    input.rows=4;
  }else{
    input=el('input',{id,type});
  }

  wrap.appendChild(input);

  return wrap;
}

function findCreateButton(){
  const buttons=[...document.querySelectorAll('button')];

  return buttons.find(btn=>{
    const t=(btn.textContent||'').trim();

    return (
      t.includes('إنشاء الكورس') ||
      t.toLowerCase().includes('create course')
    );
  }) || null;
}

function install(){

  if(document.getElementById('orbitInstructorFieldsV3')){
    return;
  }

  const btn=findCreateButton();
  if(!btn) return;

  const parent=btn.parentElement;
  if(!parent) return;

  const section=el(
    'section',
    {
      id:'orbitInstructorFieldsV3'
    }
  );

  const title=el(
    'h3',
    null,
    'بيانات المدرب'
  );

  const note=el(
    'p',
    null,
    'أدخل بيانات المدرب هنا. عند إنشاء الكورس سيتم إنشاء أو تحديث المدرب وربطه بالكورس، ويظهر كارت المدرب تلقائيًا في واجهة المدربين.'
  );

  section.appendChild(title);
  section.appendChild(note);

  const grid=el(
    'div',
    {class:'orbit-if-v3-grid'}
  );

  grid.appendChild(
    field(
      'orbitInstructorName',
      'اسم المدرب بالعربي *'
    )
  );

  grid.appendChild(
    field(
      'orbitInstructorNameEn',
      'اسم المدرب بالإنكليزي'
    )
  );

  grid.appendChild(
    field(
      'orbitInstructorAcademic',
      'اللقب العلمي'
    )
  );

  grid.appendChild(
    field(
      'orbitInstructorAcademicEn',
      'Academic title in English'
    )
  );

  grid.appendChild(
    field(
      'orbitInstructorSpecialty',
      'اختصاص المدرب'
    )
  );

  grid.appendChild(
    field(
      'orbitInstructorSpecialtyEn',
      'Specialty in English'
    )
  );

  section.appendChild(grid);


  const photoWrap=el(
    'div',
    {class:'orbit-if-v3-field'}
  );

  photoWrap.appendChild(
    el('label',null,'صورة المدرب')
  );

  const photo=el(
    'input',
    {
      id:'orbitInstructorPhoto',
      type:'file',
      accept:'image/jpeg,image/png,image/webp'
    }
  );

  photoWrap.appendChild(photo);
  section.appendChild(photoWrap);


  section.appendChild(
    field(
      'orbitInstructorPhotoUrl',
      'أو رابط صورة المدرب',
      'url'
    )
  );

  section.appendChild(
    field(
      'orbitInstructorBio',
      'CV / نبذة المدرب بالعربي',
      'textarea'
    )
  );

  section.appendChild(
    field(
      'orbitInstructorBioEn',
      'Instructor CV / Bio in English',
      'textarea'
    )
  );


  parent.insertBefore(
    section,
    btn
  );


  const style=el(
    'style',
    {id:'orbitInstructorFieldsV3Style'}
  );

  style.textContent=`
    #orbitInstructorFieldsV3{
      margin:28px 0 18px;
      padding:22px;
      border:2px solid #b9d6f5;
      border-radius:18px;
      background:#f4f9ff;
      width:100%;
      box-sizing:border-box;
    }

    #orbitInstructorFieldsV3 h3{
      margin:0 0 8px;
      font-size:22px;
      color:#0b2942;
    }

    #orbitInstructorFieldsV3 p{
      margin:0 0 18px;
      color:#64748b;
      line-height:1.7;
    }

    .orbit-if-v3-grid{
      display:grid;
      grid-template-columns:repeat(2,minmax(0,1fr));
      gap:16px;
    }

    .orbit-if-v3-field{
      margin:12px 0;
    }

    .orbit-if-v3-field label{
      display:block;
      margin-bottom:7px;
      font-weight:800;
      color:#183b56;
    }

    .orbit-if-v3-field input,
    .orbit-if-v3-field textarea{
      width:100%;
      box-sizing:border-box;
      padding:12px;
      border:1px solid #cbd5e1;
      border-radius:11px;
      background:#fff;
      font:inherit;
    }

    @media(max-width:760px){
      .orbit-if-v3-grid{
        grid-template-columns:1fr;
      }
    }
  `;

  document.head.appendChild(style);

  console.log('[ORBIT] INSTRUCTOR FIELDS V3 INSTALLED');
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
  document.body,
  {
    childList:true,
    subtree:true
  }
);

})();
