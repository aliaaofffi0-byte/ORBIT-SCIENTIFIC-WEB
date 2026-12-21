'use strict';
// fix86: a small picture code (CAPTCHA) made on our own server, so it works in Iraq without
// Google or any outside service and needs no extra account or key. The digits are drawn as
// wobbly hand-made strokes (no text in the picture), crossed by noise lines. Each code is used
// once and lasts 10 minutes. Table: orbit_captchas (migration 046).
const crypto = require('crypto');
const db = require('../db/connection');

const TTL_SECONDS = 10 * 60;
const LEN = 5;

// Each digit as strokes of points on a 10 x 16 grid.
const GLYPHS = {
  0: [[[2, 1], [8, 1], [9, 4], [9, 12], [8, 15], [2, 15], [1, 12], [1, 4], [2, 1]]],
  1: [[[3, 4], [6, 1], [6, 15]], [[3, 15], [9, 15]]],
  2: [[[1, 4], [3, 1], [7, 1], [9, 4], [8, 7], [1, 15], [9, 15]]],
  3: [[[1, 2], [8, 1], [9, 4], [5, 8], [9, 11], [8, 15], [1, 14]]],
  4: [[[7, 15], [7, 1], [1, 11], [9, 11]]],
  5: [[[9, 1], [2, 1], [1, 7], [7, 6], [9, 10], [8, 14], [1, 15]]],
  6: [[[8, 1], [3, 3], [1, 9], [2, 14], [7, 15], [9, 11], [7, 8], [2, 9]]],
  7: [[[1, 1], [9, 1], [4, 15]], [[3, 8], [8, 8]]],
  8: [[[5, 8], [2, 5], [3, 1], [7, 1], [8, 5], [5, 8], [1, 11], [3, 15], [7, 15], [9, 11], [5, 8]]],
  9: [[[8, 7], [3, 7], [1, 4], [3, 1], [8, 2], [9, 7], [7, 13], [2, 15]]]
};

const rnd = (a, b) => a + crypto.randomInt(0, 1000000) / 1000000 * (b - a);

function draw(code) {
  const W = 190, H = 64;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" rx="10" fill="#eef4fb"/>`;
  for (let i = 0; i < 26; i++) out += `<circle cx="${rnd(0, W).toFixed(1)}" cy="${rnd(0, H).toFixed(1)}" r="${rnd(0.8, 2.2).toFixed(1)}" fill="#7d93b3" opacity="${rnd(0.3, 0.7).toFixed(2)}"/>`;
  for (let i = 0; i < 3; i++) {
    out += `<path d="M${rnd(0, 20).toFixed(1)} ${rnd(8, H - 8).toFixed(1)} C${rnd(40, 80).toFixed(1)} ${rnd(0, H).toFixed(1)} ${rnd(100, 150).toFixed(1)} ${rnd(0, H).toFixed(1)} ${rnd(170, W).toFixed(1)} ${rnd(8, H - 8).toFixed(1)}" stroke="#5b7aa6" stroke-width="${rnd(1.2, 2.2).toFixed(1)}" fill="none" opacity="0.65"/>`;
  }
  const colors = ['#10233f', '#1d3f73', '#0b5d6b', '#3b2a72', '#143b2c'];
  [...code].forEach((ch, i) => {
    const sx = rnd(2.1, 2.6), sy = rnd(2.3, 2.8);
    const ox = 14 + i * 34 + rnd(-3, 3), oy = rnd(6, 14);
    const rot = rnd(-14, 14);
    const cx = ox + 5 * sx, cy = oy + 8 * sy;
    const d = GLYPHS[ch].map((stroke) => 'M' + stroke.map(([x, y]) => (ox + (x + rnd(-0.45, 0.45)) * sx).toFixed(1) + ' ' + (oy + (y + rnd(-0.45, 0.45)) * sy).toFixed(1)).join(' L')).join(' ');
    out += `<path d="${d}" transform="rotate(${rot.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})" stroke="${colors[i % colors.length]}" stroke-width="${rnd(2.6, 3.4).toFixed(1)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  for (let i = 0; i < 2; i++) out += `<line x1="${rnd(0, 60).toFixed(1)}" y1="${rnd(0, H).toFixed(1)}" x2="${rnd(130, W).toFixed(1)}" y2="${rnd(0, H).toFixed(1)}" stroke="#10233f" stroke-width="1.1" opacity="0.45"/>`;
  return out + '</svg>';
}

function issue() {
  const id = crypto.randomBytes(18).toString('base64url');
  let code = '';
  for (let i = 0; i < LEN; i++) code += String(crypto.randomInt(0, 10));
  const t = Math.floor(Date.now() / 1000);
  db.prepare('DELETE FROM orbit_captchas WHERE expires_at < ?').run(t);
  db.prepare('INSERT INTO orbit_captchas (id, code, expires_at) VALUES (?, ?, ?)').run(id, code, t + TTL_SECONDS);
  return { id, svg: draw(code), expiresInSeconds: TTL_SECONDS };
}

// One try per picture: right or wrong, the code is gone, so it cannot be guessed again and again.
function check(id, answer) {
  if (!id || typeof id !== 'string' || id.length > 64) return false;
  const row = db.transaction(() => {
    const r = db.prepare('SELECT code, expires_at FROM orbit_captchas WHERE id = ?').get(id);
    if (r) db.prepare('DELETE FROM orbit_captchas WHERE id = ?').run(id);
    return r;
  }).immediate();
  if (!row || row.expires_at < Math.floor(Date.now() / 1000)) return false;
  const a = String(answer || '').replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/\s/g, '');
  return a.length === row.code.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(row.code));
}

module.exports = { issue, check, draw, LEN };
