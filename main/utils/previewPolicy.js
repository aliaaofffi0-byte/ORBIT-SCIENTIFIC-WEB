'use strict';

const MAX_PREVIEW_SECONDS = 600;

function normalizeSource(value) {
  const raw = String(value || '').trim();

  const id = raw.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
  );

  return id ? 'bunny:' + id[0].toLowerCase() : raw;
}

function firstPublishedLecture(lectures) {
  return lectures
    .filter(l => Number(l.published) === 1)
    .sort((a,b) =>
      Number(a.sort_order)-Number(b.sort_order) ||
      Number(a.id)-Number(b.id)
    )[0] || null;
}

function previewPolicy(lecture, lectures, fullAccess) {
  if (!lecture || Number(lecture.published) !== 1)
    return {mode:'locked',source:null,seconds:0};

  if (fullAccess)
    return {
      mode:'full',
      source:lecture.video_url,
      seconds:null
    };

  const first = firstPublishedLecture(lectures);

  if (!first || first.id !== lecture.id)
    return {mode:'locked',source:null,seconds:0};

  const full = normalizeSource(lecture.video_url);
  const preview = normalizeSource(lecture.preview_video_url);
  const duration = Number(lecture.duration_seconds);

  if (!full || !preview || full === preview ||
      !Number.isFinite(duration) || duration <= 0)
    return {mode:'locked',source:null,seconds:0};

  return {
    mode:'preview',
    source:lecture.preview_video_url,
    seconds:Math.min(duration,MAX_PREVIEW_SECONDS)
  };
}

module.exports = {
  MAX_PREVIEW_SECONDS,
  firstPublishedLecture,
  previewPolicy
};
