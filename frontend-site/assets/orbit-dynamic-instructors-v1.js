(function(){
'use strict';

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


function findGrid(){

  const direct =
    document.querySelector(
      '#dynamicTrainerGrid,' +
      '.trainer-grid'
    );

  if(direct) return direct;


  const headings =
    document.querySelectorAll(
      'h1,h2,h3'
    );


  for(const h of headings){

    const text =
      String(
        h.textContent || ''
      );


    if(
      text.includes(
        'مدربونا المحترفون'
      ) ||
      text.toLowerCase()
        .includes(
          'professional instructors'
        )
    ){

      const section =
        h.closest(
          'section'
        );


      if(section){

        return section.querySelector(
          '.grid,.trainer-grid,' +
          '[class*="trainer"]'
        );
      }
    }
  }


  return null;
}


async function load(){

  const grid =
    findGrid();


  if(!grid) return;


  const r =
    await fetch(
      '/api/content/instructors/directory',
      {
        credentials:'include',
        cache:'no-store'
      }
    );


  if(!r.ok) return;


  const data =
    await r.json();


  const instructors =
    Array.isArray(
      data.instructors
    )
      ? data.instructors
      : [];


  const existingIds =
    new Set(
      Array.from(
        grid.querySelectorAll(
          '[data-instructor-id]'
        )
      ).map(
        x=>String(
          x.dataset.instructorId
        )
      )
    );


  /*
   * The original three cards already exist in the design.
   * Add only newly-created instructors dynamically.
   */
  instructors
    .filter(
      i=>
        Number(i.id) > 3 &&
        !existingIds.has(
          String(i.id)
        )
    )
    .forEach(function(i){

      const card =
        document.createElement(
          'article'
        );

      card.className =
        'trainer orbit-dynamic-instructor';

      card.dataset.instructorId =
        String(i.id);

      card.style.cssText = [
        'position:relative',
        'overflow:hidden',
        'border-radius:22px',
        'background:#0c2639',
        'border:1px solid #23455e',
        'cursor:pointer'
      ].join(';');


      const image =
        i.photo_url
          ? i.photo_url
          : '/assets/pwa/orbit-512.png';


      card.innerHTML = `
        <img
          src="${esc(image)}"
          alt="${esc(i.name)}"
          loading="lazy"
          style="
            width:100%;
            aspect-ratio:4/5;
            object-fit:cover;
            display:block;
          ">

        <div style="
          padding:18px;
          text-align:center;
        ">

          <h3 style="
            margin:0 0 10px;
          ">
            ${esc(i.name)}
          </h3>

          <div style="
            margin-bottom:9px;
            opacity:.9;
          ">
            ${esc(
              i.academic_title_ar ||
              i.specialty_ar ||
              ''
            )}
          </div>

          <small style="
            display:block;
            line-height:1.7;
            opacity:.8;
          ">
            ${esc(
              i.latest_course
                ? (
                    i.latest_course.title_ar ||
                    i.latest_course.title_en ||
                    ''
                  )
                : (
                    i.specialty_ar ||
                    ''
                  )
            )}
          </small>

        </div>

        <a
          href="/instructor.html?id=${encodeURIComponent(i.id)}"
          aria-label="فتح صفحة المدرب"
          style="
            position:absolute;
            inset:0;
            z-index:5;
          ">
        </a>
      `;


      grid.appendChild(
        card
      );
    });
}


if(
  document.readyState === 'loading'
){
  document.addEventListener(
    'DOMContentLoaded',
    load,
    {once:true}
  );
}else{
  load();
}

})();
