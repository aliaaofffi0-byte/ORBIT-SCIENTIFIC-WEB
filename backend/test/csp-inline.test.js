// Second review: unsafe-inline is accepted only for now, under conditions that these tests hold.
// (They read the repository's pages and nginx file; on the server's test copy, which has only
// backend/, they are skipped.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const REPO = path.resolve(__dirname, '..', '..');
const BASELINE = { inlineScripts: 90, inlineHandlers: 102 }; // 11 Dec 2026; may only go down
const pages = () => ['frontend-site', 'frontend-dashboard'].flatMap((d) => { const p = path.join(REPO, d); return fs.existsSync(p) ? fs.readdirSync(p).filter((f) => f.endsWith('.html')).map((f) => path.join(p, f)) : []; });
const hasRepo = fs.existsSync(path.join(REPO, 'frontend-site')) && fs.existsSync(path.join(REPO, 'server-config', 'nginx-default.conf'));

test('CSP: scripts only from this site, blob: and the video player — no https:, no unsafe-eval', { skip: !hasRepo }, () => {
  const conf = fs.readFileSync(path.join(REPO, 'server-config', 'nginx-default.conf'), 'utf8');
  const lines = conf.split('\n').filter((l) => /add_header Content-Security-Policy /.test(l));
  assert.ok(lines.length > 0);
  for (const l of lines) {
    const src = (l.match(/script-src ([^;]+);/) || [])[1] || '';
    assert.doesNotMatch(src, /(^|\s)https:(\s|$)/, 'script-src allows any https site');
    assert.doesNotMatch(src, /unsafe-eval/);
    assert.deepEqual(src.trim().split(/\s+/).sort(), ["'self'", "'unsafe-inline'", 'blob:', 'https://assets.mediadelivery.net'].sort());
    assert.match(l, /object-src 'none'/); assert.match(l, /base-uri 'self'/); assert.match(l, /frame-ancestors 'self'/);
  }
});

test('Inline scripts and inline event handlers never increase (they are being moved out)', { skip: !hasRepo }, () => {
  let s = 0, h = 0;
  for (const f of pages()) { const t = fs.readFileSync(f, 'utf8'); s += (t.match(/<script(?![^>]*\bsrc=)[^>]*>/gi) || []).length; h += (t.match(/\son[a-z]+\s*=\s*["']/gi) || []).length; }
  assert.ok(s <= BASELINE.inlineScripts, `inline <script> blocks went up: ${s} > ${BASELINE.inlineScripts}`);
  assert.ok(h <= BASELINE.inlineHandlers, `inline on...= handlers went up: ${h} > ${BASELINE.inlineHandlers}`);
});

test('Pages that show what users typed escape it (an escape helper or orbit-safe-html.js)', { skip: !hasRepo }, () => {
  const userContent = ['frontend-dashboard/admin.html', 'frontend-dashboard/research-experts-admin.html', 'frontend-site/research-experts-dashboard.html',
    'frontend-site/research-experts.html', 'frontend-site/research-expert-profile.html', 'frontend-site/p2p-order.html', 'frontend-site/p2p-orders.html', 'frontend-site/partner.html', // fix85: wallet.html is now only a link to p2p-orders.html
    'frontend-site/instructor-panel.html', 'frontend-site/support.html'];
  for (const rel of userContent) {
    const f = path.join(REPO, rel); if (!fs.existsSync(f)) continue;
    const t = fs.readFileSync(f, 'utf8');
    const ok = /orbit-safe-html\.js/.test(t) || /\b(esc|escapeHtml|escHtml|preEscape)\s*\(/.test(t);
    assert.ok(ok, rel + ' renders user text without escaping');
  }
});

test('nginx: nothing proxies to the closed experts market on port 4025', { skip: !hasRepo }, () => {
  const conf = fs.readFileSync(path.join(REPO, 'server-config', 'nginx-default.conf'), 'utf8');
  assert.doesNotMatch(conf, /127\.0\.0\.1:4025/);
});
