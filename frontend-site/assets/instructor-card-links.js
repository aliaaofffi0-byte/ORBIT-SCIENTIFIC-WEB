(function(){
'use strict';

function getInstructorId(card){

  if(!card) return null;

  const attrs = [
    'data-instructor-id',
    'data-trainer-id',
    'data-instructor',
    'data-id'
  ];

  for(const attr of attrs){
    const value = card.getAttribute(attr);

    if(value && /^\d+$/.test(String(value).trim())){
      return String(value).trim();
    }
  }

  const link = card.querySelector(
    'a[href*="instructor.html?id="]'
  );

  if(link){
    try{
      const url = new URL(
        link.getAttribute('href'),
        location.origin
      );

      const id = url.searchParams.get('id');

      if(id) return id;
    }catch(_){}
  }

  const onclick =
    card.getAttribute('onclick') || '';

  let match =
    onclick.match(
      /instructor\.html\?id=(\d+)/i
    );

  if(match) return match[1];

  const html = card.innerHTML || '';

  match = html.match(
    /instructor\.html\?id=(\d+)/i
  );

  if(match) return match[1];

  return null;
}


function findCard(target){

  if(!target || !target.closest) return null;

  return target.closest(
    '[data-instructor-id],' +
    '[data-trainer-id],' +
    '.trainer,' +
    '.trainer-card,' +
    '.instructor-card,' +
    '[class*="trainer-card"],' +
    '[class*="instructor-card"]'
  );
}


function openProfileFrom(target){

  const card = findCard(target);

  if(!card) return false;

  const id = getInstructorId(card);

  if(!id) return false;

  location.href =
    '/instructor.html?id=' +
    encodeURIComponent(id);

  return true;
}


/*
 * CAPTURE PHASE:
 * يسبق أي onclick أو stopPropagation آخر.
 */
document.addEventListener(
  'click',
  function(e){

    const target = e.target;

    if(!target) return;

    /*
     * نفعّل الضغط على:
     * الصورة
     * الاسم
     * أو الكارت نفسه
     */
    const clickedInstructorArea =
      target.closest &&
      target.closest(
        '.trainer img,' +
        '.trainer-card img,' +
        '.instructor-card img,' +
        '.trainer h1,.trainer h2,.trainer h3,.trainer h4,' +
        '.trainer-card h1,.trainer-card h2,.trainer-card h3,.trainer-card h4,' +
        '.instructor-card h1,.instructor-card h2,.instructor-card h3,.instructor-card h4,' +
        '[data-instructor-id],' +
        '[data-trainer-id],' +
        '.trainer,' +
        '.trainer-card,' +
        '.instructor-card'
      );

    if(!clickedInstructorArea) return;

    if(openProfileFrom(target)){
      e.preventDefault();
      e.stopImmediatePropagation();
    }

  },
  true
);


/*
 * Keyboard access.
 */
document.addEventListener(
  'keydown',
  function(e){

    if(
      e.key !== 'Enter' &&
      e.key !== ' '
    ) return;

    if(openProfileFrom(e.target)){
      e.preventDefault();
      e.stopImmediatePropagation();
    }

  },
  true
);


/*
 * Mark cards visually clickable.
 */
function decorate(){

  document.querySelectorAll(
    '[data-instructor-id],' +
    '[data-trainer-id],' +
    '.trainer,' +
    '.trainer-card,' +
    '.instructor-card'
  ).forEach(function(card){

    const id = getInstructorId(card);

    if(!id) return;

    card.style.cursor = 'pointer';

    card.querySelectorAll(
      'img,h1,h2,h3,h4'
    ).forEach(function(el){
      el.style.cursor = 'pointer';
    });
  });
}


if(document.readyState === 'loading'){
  document.addEventListener(
    'DOMContentLoaded',
    decorate,
    {once:true}
  );
}else{
  decorate();
}

new MutationObserver(decorate)
  .observe(
    document.documentElement,
    {
      childList:true,
      subtree:true
    }
  );

})();
