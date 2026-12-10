(function(){
'use strict';

if(!location.pathname.endsWith('/admin.html')) return;

function make(tag, attrs, text){
  const x=document.createElement(tag);

  Object.entries(attrs||{}).forEach(([k,v])=>{
    if(k==='class') x.className=v;
    else x.setAttribute(k,v);
  });

  if(text!==undefined) x.textContent=text;

  return x;
}

function field(id,label,type='text'){
  const w=make('div',{class:'ocif-field'});
  const l=make('label',{for:id},label);

  let i;

  if(type==='textarea'){
    i=make('textarea',{id});
    i.rows=4;
  }else{
    i=make('input',{id,type});
  }

  w.append(l,i);
  return w;
}

function findCreateButton(){
  return [...document.querySelectorAll('button')]
    .find(b=>{
      const t=(b.textContent||'').trim();

      return (
        t.includes('إنشاء الكورس') ||
        t.toLowerCase().includes('create course')
      );
    }) || null;
}

function install(){

  if(document.getElementById('orbitInstructorFieldsV4')){
    return;
  }

  const btn=findCreateButton();
  if(!btn) return;

  /*
   * زر إنشاء الكورس غالباً داخل action row.
   * لذلك نضيف القسم قبل ROW الزر، وليس داخل الصف.
   */
  const actionRow=btn.parentElement;

  if(!actionRow || !actionRow.parentElement) return;

  const formArea=actionRow.parentElement;


  const sec=make(
    'section',
    {id:'orbitInstructorFieldsV4'}
  );

  sec.innerHTML=`
    <div class="ocif-title">
      <h3>بيانات المدرب</h3>
      <p>
        تُحفظ بيانات المدرب مع الكورس،
        ويظهر كارت المدرب تلقائيًا في واجهة المدربين.
      </p>
    </div>
  `;


  const grid=make(
    'div',
    {class:'ocif-grid'}
  );

  grid.append(
    field(
      'orbitInstructorName',
      'اسم المدرب بالعربي *'
    ),

    field(
      'orbitInstructorNameEn',
      'اسم المدرب بالإنكليزي'
    ),

    field(
      'orbitInstructorAcademic',
      'اللقب العلمي'
    ),

    field(
      'orbitInstructorAcademicEn',
      'Academic title in English'
    ),

    field(
      'orbitInstructorSpecialty',
      'اختصاص المدرب'
    ),

    field(
      'orbitInstructorSpecialtyEn',
      'Specialty in English'
    ),

    field(
      'orbitAppleProductId',
      'Apple Product ID (iOS App Store)'
    )
  );

  sec.appendChild(grid);


  const photo=make(
    'div',
    {class:'ocif-field'}
  );

  photo.appendChild(
    make('label',{},'صورة المدرب')
  );

  photo.appendChild(
    make(
      'input',
      {
        id:'orbitInstructorPhoto',
        type:'file',
        accept:'image/jpeg,image/png,image/webp'
      }
    )
  );

  sec.appendChild(photo);


  sec.appendChild(
    field(
      'orbitInstructorPhotoUrl',
      'أو رابط صورة المدرب',
      'url'
    )
  );


  sec.appendChild(
    field(
      'orbitInstructorBio',
      'CV / نبذة المدرب بالعربي',
      'textarea'
    )
  );


  sec.appendChild(
    field(
      'orbitInstructorBioEn',
      'Instructor CV / Bio in English',
      'textarea'
    )
  );


  /*
   * THE IMPORTANT FIX:
   * section becomes sibling BEFORE button row.
   */
  formArea.insertBefore(
    sec,
    actionRow
  );


  if(!document.getElementById('orbitInstructorFieldsV4CSS')){

    const st=make(
      'style',
      {id:'orbitInstructorFieldsV4CSS'}
    );

    st.textContent=`
      #orbitInstructorFieldsV4{
        display:block!important;
        visibility:visible!important;
        opacity:1!important;
        width:100%!important;
        flex:none!important;
        clear:both!important;

        margin:30px 0 22px!important;
        padding:24px!important;

        border:2px solid #b8d7f5!important;
        border-radius:18px!important;

        background:#f4f9ff!important;
        box-sizing:border-box!important;
      }

      #orbitInstructorFieldsV4 h3{
        margin:0 0 7px!important;
        font-size:23px!important;
        color:#102f45!important;
      }

      #orbitInstructorFieldsV4 p{
        margin:0 0 20px!important;
        color:#64748b!important;
        line-height:1.8!important;
      }

      .ocif-grid{
        display:grid!important;
        grid-template-columns:
          repeat(2,minmax(0,1fr))!important;
        gap:16px!important;
      }

      .ocif-field{
        display:block!important;
        margin:13px 0!important;
        width:100%!important;
      }

      .ocif-field label{
        display:block!important;
        margin-bottom:7px!important;
        font-weight:800!important;
        color:#183b56!important;
      }

      .ocif-field input,
      .ocif-field textarea{
        display:block!important;
        width:100%!important;
        min-height:44px!important;
        padding:12px!important;
        box-sizing:border-box!important;

        border:1px solid #cbd5e1!important;
        border-radius:11px!important;
        background:#fff!important;

        font:inherit!important;
        color:#111827!important;
      }

      @media(max-width:760px){
        .ocif-grid{
          grid-template-columns:1fr!important;
        }
      }
    `;

    document.head.appendChild(st);
  }

  console.log('[ORBIT] INSTRUCTOR FIELDS V4 VISIBLE');
}


function run(){
  install();
}


/*
 * الصفحة تبني إدارة المحتوى ديناميكياً.
 */
if(document.readyState==='loading'){
  document.addEventListener(
    'DOMContentLoaded',
    run,
    {once:true}
  );
}else{
  run();
}


new MutationObserver(function(){

  /*
   * إذا انتقلتِ من قسم لآخر ثم رجعتِ لإضافة كورس
   * يعيد وضع الحقول تلقائياً.
   */
  if(
    !document.getElementById(
      'orbitInstructorFieldsV4'
    )
  ){
    install();
  }

}).observe(
  document.documentElement,
  {
    childList:true,
    subtree:true
  }
);

})();
