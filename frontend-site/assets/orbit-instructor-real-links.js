(function(){
'use strict';

const instructors = [
  {
    id: 1,
    names: [
      'د. حذيفة الصالح',
      'حذيفة الصالح',
      'Dr. Hutheyfa Al-Saleh'
    ]
  },
  {
    id: 2,
    names: [
      'أ.م.د. علي هادي النعماني',
      'علي هادي النعماني',
      'Dr. Ali Hadi Al-Numani'
    ]
  },
  {
    id: 3,
    names: [
      'الأستاذ حسين الخفاجي',
      'حسين الخفاجي',
      'Mr. Hussein Al-Khafaji'
    ]
  }
];

function normalize(v){
  return String(v || '')
    .replace(/\s+/g,' ')
    .trim();
}

function instructorIdFromText(text){

  text = normalize(text);

  for(const item of instructors){
    for(const name of item.names){
      if(text.includes(name)){
        return item.id;
      }
    }
  }

  return null;
}

function findRealCard(el){

  let current = el;

  while(
    current &&
    current !== document.body
  ){

    /* Never treat a course card as an instructor card */
    if (
      current.matches?.(
        '.course-card,[data-orbit-course-card],[data-orbit-v17-course]'
      )
    ) {
      return null;
    }

    const isInstructorCard =
      current.matches?.(
        '.trainer,.trainer-card,.instructor-card,' +
        '[data-instructor-id],[data-trainer-id],' +
        '[class*="trainer-card"],[class*="instructor-card"]'
      );

    if (isInstructorCard) {
      const text =
        normalize(current.textContent);

      const id =
        instructorIdFromText(text);

      const hasImage =
        !!current.querySelector?.('img');

      if(
        id &&
        hasImage
      ){
        return {
          card: current,
          id
        };
      }
    }

    current =
      current.parentElement;
  }

  return null;
}

function install(){

  /*
   * Find elements containing the known instructor names.
   */
  const candidates =
    document.querySelectorAll(
      'h1,h2,h3,h4,strong,b,p,span,div'
    );

  candidates.forEach(function(el){

    const id =
      instructorIdFromText(
        el.textContent
      );

    if(!id) return;

    const found =
      findRealCard(el);

    if(!found) return;

    const card =
      found.card;

    if(
      card.dataset.orbitRealInstructorLink === '1'
    ){
      return;
    }

    card.dataset.orbitRealInstructorLink = '1';

    const computed =
      getComputedStyle(card);

    if(computed.position === 'static'){
      card.style.position = 'relative';
    }

    card.style.cursor = 'pointer';

    /*
     * REAL browser link over the whole card.
     */
    const link =
      document.createElement('a');

    link.href =
      '/instructor.html?id=' +
      encodeURIComponent(found.id);

    link.setAttribute(
      'aria-label',
      'فتح صفحة المدرب'
    );

    link.className =
      'orbit-real-instructor-profile-link';

    link.style.cssText = [
      'position:absolute',
      'inset:0',
      'display:block',
      'z-index:2147483000',
      'cursor:pointer',
      'background:transparent',
      'border:0',
      'padding:0',
      'margin:0'
    ].join(';');

    card.appendChild(link);

    /*
     * Keep card contents visible.
     */
    Array.from(card.children)
      .forEach(function(child){

        if(child === link) return;

        if(
          getComputedStyle(child).position ===
          'static'
        ){
          child.style.position =
            'relative';
        }

        child.style.zIndex = '1';
      });

    /*
     * Overlay MUST remain on top.
     */
    link.style.zIndex =
      '2147483000';
  });
}


if(document.readyState === 'loading'){
  document.addEventListener(
    'DOMContentLoaded',
    install,
    {once:true}
  );
}else{
  install();
}


/*
 * Trainers may be rendered after API response.
 */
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
