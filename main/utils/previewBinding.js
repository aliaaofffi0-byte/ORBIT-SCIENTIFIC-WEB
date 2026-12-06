'use strict';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function videoId(value){
 return String(value||'').match(
 /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
 )?.[0].toLowerCase()||null;
}

function bindReadyPreview(db,{
 lectureId,fullId,result
}){
 if(result?.status!=='READY')
  throw new Error('PREVIEW_NOT_READY');

 const previewId=result.preview_video_id;
 const seconds=Number(result.preview_duration_seconds);

 if(!UUID.test(fullId)||!UUID.test(previewId))
  throw new Error('INVALID_VIDEO_ID');

 if(fullId.toLowerCase()===previewId.toLowerCase())
  throw new Error('VIDEO_COLLISION');

 if(!Number.isFinite(seconds)||seconds<=0||seconds>600)
  throw new Error('INVALID_DURATION');

 return db.transaction(()=>{
  const lecture=db.prepare(
   'SELECT * FROM lectures WHERE id=?'
  ).get(lectureId);

  if(!lecture||Number(lecture.published)!==1)
   throw new Error('LECTURE_UNAVAILABLE');

  if(videoId(lecture.video_url)!==fullId.toLowerCase())
   throw new Error('SOURCE_CHANGED');

  const first=db.prepare(`
   SELECT id FROM lectures
   WHERE course_id=? AND published=1
   ORDER BY sort_order,id LIMIT 1
  `).get(lecture.course_id);

  if(!first||first.id!==lecture.id)
   throw new Error('NOT_FIRST_LECTURE');

  const expected=Math.min(
   Number(lecture.duration_seconds),600
  );

  if(!Number.isFinite(expected)||
     expected<=0||
     seconds>expected||
     seconds<expected-1)
   throw new Error('DURATION_MISMATCH');

  const url='bunny:'+previewId.toLowerCase();

  const rows=db.prepare(`
   SELECT id,video_url,preview_video_url
   FROM lectures
  `).all();

  if(rows.some(r=>
   videoId(r.video_url)===previewId.toLowerCase()||
   (r.id!==lecture.id&&
    videoId(r.preview_video_url)===previewId.toLowerCase())
  ))throw new Error('PREVIEW_ALREADY_USED');

  db.prepare(`
   UPDATE lectures
   SET preview_video_url=NULL,is_free_preview=0
   WHERE course_id=? AND id<>?
  `).run(lecture.course_id,lecture.id);

  db.prepare(`
   UPDATE lectures
   SET preview_video_url=?,is_free_preview=1
   WHERE id=?
  `).run(url,lecture.id);

  return {status:'BOUND',lecture_id:lecture.id};
 }).immediate();
}

module.exports={bindReadyPreview};
