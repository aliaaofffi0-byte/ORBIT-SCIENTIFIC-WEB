(function(){
'use strict';

if(
  !location.pathname.endsWith(
    '/admin.html'
  )
) return;


if(
  window.__ORBIT_COURSE_INSTRUCTOR_FORM_V1
) return;

window.__ORBIT_COURSE_INSTRUCTOR_FORM_V1 =
  true;


function esc(v){
  return String(v ?? '')
    .replace(
      /[&<>"']/g,
      c=>({
        '&':'&amp;',
        '<':'&lt;',
        '>':'&gt;',
        '"':'&quot;',
        "'":'&#039;'
      }[c])
    );
}


function findCoursePanel(){

  const headings =
    document.querySelectorAll(
      'h1,h2,h3,h4,strong'
    );


  for(const h of headings){

    const text =
      String(
        h.textContent || ''
      ).trim();


    if(
      text.includes(
        'إضافة كورس جديد'
      ) ||
      text.toLowerCase()
        .includes(
          'add new course'
        )
    ){

      return (
        h.closest(
          'form,.card,.panel,section'
        ) ||
        h.parentElement
      );
    }
  }


  return null;
}


function field(
  id,
  label,
  type='text'
){

  return `
    <div class="orbit-if-field">
      <label for="${id}">
        ${label}
      </label>

      <input
        id="${id}"
        type="${type}">
    </div>
  `;
}


function installFields(){

  const panel =
    findCoursePanel();


  if(!panel) return;


  if(
    panel.querySelector(
      '#orbitInstructorCourseFields'
    )
  ) return;


  const section =
    document.createElement('section');

  section.id =
    'orbitInstructorCourseFields';


  section.innerHTML = `
    <div class="orbit-if-head">
      <div>
        <h3>
          بيانات المدرب
        </h3>

        <p>
          تُحفظ بيانات المدرب وتُربط بهذا الكورس تلقائيًا،
          ويظهر المدرب مباشرة في واجهة المدربين.
        </p>
      </div>
    </div>

    <div class="orbit-if-grid">

      ${field(
        'orbitInstructorName',
        'اسم المدرب بالعربي *'
      )}

      ${field(
        'orbitInstructorNameEn',
        'Instructor name in English'
      )}

      ${field(
        'orbitInstructorAcademic',
        'اللقب العلمي'
      )}

      ${field(
        'orbitInstructorAcademicEn',
        'Academic title in English'
      )}

      ${field(
        'orbitInstructorSpecialty',
        'الاختصاص'
      )}

      ${field(
        'orbitInstructorSpecialtyEn',
        'Specialty in English'
      )}

      ${field(
        'orbitAppleProductId',
        'Apple Product ID (iOS App Store)'
      )}

    </div>


    <div class="orbit-if-field">
      <label>
        صورة المدرب
      </label>

      <input
        id="orbitInstructorPhoto"
        type="file"
        accept="image/jpeg,image/png,image/webp">
    </div>


    <div class="orbit-if-field">
      <label>
        أو رابط صورة المدرب
      </label>

      <input
        id="orbitInstructorPhotoUrl"
        type="url"
        placeholder="https://...">
    </div>


    <div class="orbit-if-field">
      <label>
        CV / نبذة المدرب بالعربي
      </label>

      <textarea
        id="orbitInstructorBio"
        rows="5"></textarea>
    </div>


    <div class="orbit-if-field">
      <label>
        Instructor CV / Bio in English
      </label>

      <textarea
        id="orbitInstructorBioEn"
        rows="5"></textarea>
    </div>
  `;


  const style =
    document.createElement('style');

  style.textContent = `
    #orbitInstructorCourseFields{
      margin-top:28px;
      padding:22px;
      border:1px solid #dbe3ec;
      border-radius:18px;
      background:#f8fbff;
    }

    .orbit-if-head h3{
      margin:0 0 7px;
      font-size:22px;
    }

    .orbit-if-head p{
      margin:0 0 18px;
      color:#64748b;
      line-height:1.7;
    }

    .orbit-if-grid{
      display:grid;
      grid-template-columns:
        repeat(2,minmax(0,1fr));
      gap:15px;
    }

    .orbit-if-field{
      margin:13px 0;
    }

    .orbit-if-field label{
      display:block;
      margin-bottom:7px;
      font-weight:700;
    }

    .orbit-if-field input,
    .orbit-if-field textarea{
      width:100%;
      box-sizing:border-box;
      padding:12px;
      border:1px solid #d6dde6;
      border-radius:12px;
      background:#fff;
      font:inherit;
    }

    @media(max-width:700px){
      .orbit-if-grid{
        grid-template-columns:1fr;
      }
    }
  `;


  document.head.appendChild(
    style
  );


  panel.appendChild(
    section
  );
}


function value(id){
  return (
    document.getElementById(id)
      ?.value || ''
  ).trim();
}


function getSlug(){

  const panel =
    findCoursePanel();


  if(!panel) return String(window.__orbitLastCourseSlug || '').trim();


  const input =
    panel.querySelector(
      'input[name="slug"],' +
      '#slug,' +
      'input[id*="slug" i],' +
      'input[placeholder*="example-course" i]'
    );


  return (
    input?.value || window.__orbitLastCourseSlug || ''
  ).trim();
}


function imageExtension(file){

  if(!file) return 'jpg';

  const name =
    String(file.name || '')
      .toLowerCase();


  if(name.endsWith('.png'))
    return 'png';

  if(name.endsWith('.webp'))
    return 'webp';

  if(name.endsWith('.jpeg'))
    return 'jpeg';

  return 'jpg';
}


async function uploadPhoto(){

  const input =
    document.getElementById(
      'orbitInstructorPhoto'
    );


  const direct =
    value(
      'orbitInstructorPhotoUrl'
    );


  if(
    input &&
    input.files &&
    input.files[0]
  ){

    const file =
      input.files[0];


    const r =
      await originalFetch(
        '/api/admin/instructor-photo-upload?ext=' +
        encodeURIComponent(
          imageExtension(file)
        ),
        {
          method:'POST',
          credentials:'include',
          headers:{
            'Content-Type':
              'application/octet-stream'
          },
          body:file
        }
      );


    const data =
      await r.json()
        .catch(()=>null);


    if(
      !r.ok ||
      !data ||
      !data.photo_url
    ){
      throw new Error(
        'تعذر رفع صورة المدرب'
      );
    }


    return data.photo_url;
  }


  return direct;
}


async function syncInstructor(){

  const name =
    value(
      'orbitInstructorName'
    );


  /*
   * Existing courses can still be created
   * without trainer data.
   */
  if(!name) return;


  const slug =
    getSlug();


  if(!slug){
    throw new Error(
      'تعذر تحديد Slug الكورس لربط المدرب'
    );
  }


  const photoUrl =
    await uploadPhoto();


  const payload = {
    course_slug:slug,

    name,

    name_en:
      value(
        'orbitInstructorNameEn'
      ),

    academic_title_ar:
      value(
        'orbitInstructorAcademic'
      ),

    academic_title_en:
      value(
        'orbitInstructorAcademicEn'
      ),

    profile_specialty_ar:
      value(
        'orbitInstructorSpecialty'
      ),

    profile_specialty_en:
      value(
        'orbitInstructorSpecialtyEn'
      ),

    profile_bio_ar:
      value(
        'orbitInstructorBio'
      ),

    profile_bio_en:
      value(
        'orbitInstructorBioEn'
      ),

    photo_url:
      photoUrl
  };


  const r =
    await originalFetch(
      '/api/admin/course-instructor-sync',
      {
        method:'POST',
        credentials:'include',
        headers:{
          'Content-Type':
            'application/json'
        },
        body:JSON.stringify(
          payload
        )
      }
    );


  const data =
    await r.json()
      .catch(()=>null);


  if(!r.ok){
    throw new Error(
      data?.message ||
      data?.error ||
      'تعذر ربط المدرب بالكورس'
    );
  }


  console.log(
    '[ORBIT] instructor linked:',
    data
  );
}


/*
 * Intercept ONLY successful POST requests
 * whose pathname ends exactly with /courses.
 *
 * The original course creation behavior remains untouched.
 * We simply wait for it to succeed, then attach instructor.
 */
const originalFetch =
  window.fetch.bind(window);


window.fetch =
  async function(input,options={}){

    const method =
      String(
        options.method || 'GET'
      ).toUpperCase();


    let pathname='';


    try{
      pathname =
        new URL(
          typeof input === 'string'
            ? input
            : input.url,
          location.origin
        ).pathname;
    }catch(_){}


    const isCourseCreate =
      method === 'POST' &&
      /\/courses\/?$/.test(
        pathname
      );


    if(
      method === 'POST' &&
      (
        /\/api\/admin\/courses\/?$/.test(pathname) ||
        /\/api\/admin\/content\/courses\/?$/.test(pathname)
      )
    ){
      try{
        const body =
          JSON.parse(
            String(options.body || '{}')
          );

        body.apple_product_id =
          value('orbitAppleProductId') || null;

        options = Object.assign(
          {},
          options,
          {
            body:JSON.stringify(body)
          }
        );
      }catch(e){
        console.error(
          '[APPLE PRODUCT ID]',
          e
        );
      }
    }

    if(isCourseCreate){
      try{ window.__orbitLastCourseSlug = String(JSON.parse(String(options.body || '{}')).slug || ''); }catch(_){}
    }

    const response =
      await originalFetch(
        input,
        options
      );


    if(
      isCourseCreate &&
      response.ok
    ){
      try{
        await syncInstructor();
      }catch(e){
        console.error(
          '[COURSE INSTRUCTOR LINK]',
          e
        );

        alert(
          'تم إنشاء الكورس، لكن تعذر ربط بيانات المدرب: ' +
          e.message
        );
      }
    }


    return response;
  };


if(
  document.readyState === 'loading'
){
  document.addEventListener(
    'DOMContentLoaded',
    installFields,
    {once:true}
  );
}else{
  installFields();
}


new MutationObserver(
  installFields
).observe(
  document.documentElement,
  {
    childList:true,
    subtree:true
  }
);

})();
