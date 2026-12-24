// fix110: an expert can apply with a service that is not in the list ("another service"), and the admin sees it.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { freshDb, addUser, startServer, api } = require('./helpers');

let srv, ctx, cookie;
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');

test.before(async () => {
  ctx = freshDb(); addUser(ctx.db, { email: 'exp@t.local' }); ctx.db.close();
  // a stand-in virus scanner for this test server only: every file is clean
  const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fakeclam-'));
  fs.writeFileSync(path.join(bin, 'clamdscan'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  srv = await startServer(ctx.file, { PATH: bin + path.delimiter + process.env.PATH });
  const r = await api(srv.base, 'POST', '/api/auth/login', { email: 'exp@t.local', password: 'Test-password-123' });
  cookie = r.cookie;
});
test.after(async () => { if (srv) await srv.stop(); });

function form(extra) {
  const fd = new FormData();
  const f = { full_name_ar: 'خبير', academic_title: 'د.', highest_degree: 'دكتوراه', general_specialty: 'أحياء', precise_specialty: 'جزيئي', phone: '07700000000', email: 'exp@t.local', bio_ar: 'نبذة', years_experience: '5', terms_accepted: '1', truth_declaration_accepted: '1', non_circumvention_accepted: '1', services: '[]', portfolio_meta: '[]', ...extra };
  for (const k in f) fd.append(k, f[k]);
  fd.append('profile_photo', new Blob([PNG], { type: 'image/png' }), 'p.png');
  fd.append('cv', new Blob([PDF], { type: 'application/pdf' }), 'cv.pdf');
  fd.append('degree_certificate', new Blob([PDF], { type: 'application/pdf' }), 'd.pdf');
  for (let i = 0; i < 5; i++) fd.append('publications', new Blob([PDF], { type: 'application/pdf' }), 'pub' + i + '.pdf');
  for (let i = 0; i < 3; i++) fd.append('portfolio', new Blob([PDF], { type: 'application/pdf' }), 'w' + i + '.pdf');
  return fd;
}
const post = (fd) => fetch(srv.base + '/api/research-experts/apply', { method: 'POST', body: fd, headers: { Cookie: cookie, Origin: 'https://orbitiraq.com' } }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => ({})) }));

test('no listed service and no other service is refused', async () => {
  const r = await post(form({}));
  assert.equal(r.status, 400); assert.equal(r.json.error, 'services_required');
});

test('only "another service" is accepted and kept', async () => {
  const r = await post(form({ other_services: 'تصميم استبيانات' }));
  if (r.status >= 300) console.log(srv.log().split('\n').filter((l) => /at |Error/.test(l)).slice(0, 8).join('\n'));
  assert.ok(r.status < 300, JSON.stringify(r.json));
  const d = new Database(ctx.file, { readonly: true });
  const row = d.prepare('SELECT other_services FROM research_expert_applications ORDER BY id DESC LIMIT 1').get(); d.close();
  assert.equal(row.other_services, 'تصميم استبيانات');
});
