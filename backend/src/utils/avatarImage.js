'use strict';
// fix88: checks and cleans an uploaded profile picture without any extra library.
//  - reads the real width/height from the file itself (JPEG SOF, PNG IHDR, WebP VP8/VP8L/VP8X)
//  - refuses pictures that are too small, too big or not square-ish enough to be a face photo
//  - removes hidden data (EXIF with GPS location, camera details, comments) from JPEG and PNG
// The browser already shrinks the photo to 512 x 512 before sending (orbit-account-center.js),
// so a normal upload is small; these checks protect against anything sent around the page.
const fs = require('fs');

const MIN_SIDE = 64;
const MAX_SIDE = 4096;
const MAX_PIXELS = 16 * 1024 * 1024;

function jpegSize(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    const len = b.readUInt16BE(i + 2);
    if ((m >= 0xc0 && m <= 0xcf) && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}
function pngSize(b) { return b.length >= 24 && b.toString('ascii', 12, 16) === 'IHDR' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null; }
function webpSize(b) {
  const t = b.toString('ascii', 12, 16);
  if (t === 'VP8 ' && b.length >= 30) return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  if (t === 'VP8L' && b.length >= 25) { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
  if (t === 'VP8X' && b.length >= 30) return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  return null;
}
function size(buf, mime) {
  if (mime === 'image/jpeg') return jpegSize(buf);
  if (mime === 'image/png') return pngSize(buf);
  if (mime === 'image/webp') return webpSize(buf);
  return null;
}

// JPEG: drop APP1..APP15 (EXIF/XMP/ICC extras…) and COM segments before the image data.
function stripJpeg(b) {
  const out = [b.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const m = b[i + 1];
    if (m === 0xda) { out.push(b.subarray(i)); return Buffer.concat(out); } // start of scan: the rest is image data
    const len = b.readUInt16BE(i + 2);
    const seg = b.subarray(i, i + 2 + len);
    const drop = (m >= 0xe1 && m <= 0xef && m !== 0xee) || m === 0xfe;
    if (!drop) out.push(seg);
    i += 2 + len;
  }
  return null; // not a JPEG we understand: refuse rather than keep hidden data
}
// PNG: drop text and EXIF chunks.
function stripPng(b) {
  const out = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i);
    const type = b.toString('ascii', i + 4, i + 8);
    const end = i + 12 + len;
    if (end > b.length) return null;
    if (!['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].includes(type)) out.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') return Buffer.concat(out);
  }
  return null;
}

// Returns { ok:true } after rewriting the file without hidden data, or { ok:false, message }.
function checkAndClean(filePath, mime) {
  const buf = fs.readFileSync(filePath);
  const s = size(buf, mime);
  if (!s || !s.w || !s.h) return { ok: false, message: 'تعذر قراءة أبعاد الصورة. اختر صورة JPG أو PNG أو WebP سليمة.' };
  if (s.w < MIN_SIDE || s.h < MIN_SIDE) return { ok: false, message: 'الصورة صغيرة جدًا (أقل من 64 بكسل).' };
  if (s.w > MAX_SIDE || s.h > MAX_SIDE || s.w * s.h > MAX_PIXELS) return { ok: false, message: 'أبعاد الصورة كبيرة جدًا. الحد الأعلى 4096 × 4096 بكسل.' };
  const ratio = Math.max(s.w, s.h) / Math.min(s.w, s.h);
  if (ratio > 4) return { ok: false, message: 'الصورة طويلة أو عريضة أكثر من اللازم لصورة شخصية.' };
  let clean = buf;
  if (mime === 'image/jpeg') clean = stripJpeg(buf);
  else if (mime === 'image/png') clean = stripPng(buf);
  if (!clean) return { ok: false, message: 'ملف الصورة تالف أو غير مألوف.' };
  if (clean !== buf) fs.writeFileSync(filePath, clean);
  return { ok: true, width: s.w, height: s.h, bytes: clean.length };
}

module.exports = { checkAndClean, size, stripJpeg, stripPng, MIN_SIDE, MAX_SIDE };
