// fix74 (third review, part 3 point 3): /api/health/backup answers 503 when the last hourly copy to
// Drive is older than 2 hours or unknown, so an outside monitor sees a stopped cron or a dead server.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { freshDb, startServer } = require('./helpers');
let srv, ctx, hb;
test.before(async () => { ctx = freshDb(); ctx.db.close(); hb = path.join(ctx.dir, 'last-hourly-ok'); srv = await startServer(ctx.file, { ORBIT_BACKUP_HEARTBEAT_FILE: hb }); });
test.after(async () => { if (srv) await srv.stop(); });
const get = async () => { const r = await fetch(srv.base + '/api/health/backup'); return { status: r.status, json: await r.json() }; };
test('backup heartbeat: unknown -> 503, fresh -> 200, older than 2 hours -> 503', async () => {
  let r = await get(); assert.equal(r.status, 503); assert.equal(r.json.backup, 'stale');
  fs.writeFileSync(hb, String(Math.floor(Date.now() / 1000) - 600)); r = await get();
  assert.equal(r.status, 200); assert.equal(r.json.age_minutes, 10);
  fs.writeFileSync(hb, String(Math.floor(Date.now() / 1000) - 7300)); r = await get();
  assert.equal(r.status, 503);
});
