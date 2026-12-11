#!/bin/bash
# Orbit readiness check v2.3 — checks content, not only status codes.
# exit code: 0 = READY, 1 = NOT READY (a FAIL), 2 = INCOMPLETE (not run as root on the server)
# Run on the server as root:  bash /root/orbit-readiness-check.sh
B="${BASE:-https://orbitiraq.com}"; P=0; F=0; W=0
C="curl -s --connect-timeout 5 --max-time 15"
ok()   { P=$((P+1)); echo "PASS  $1"; }
bad()  { F=$((F+1)); echo "FAIL  $1"; }
warn() { W=$((W+1)); echo "WARN  $1"; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
# req <id> <expected code> <method> <path> <must-contain text or -> <description> [body]
req() {
  local code; code=$($C -o "$TMP/b" -w '%{http_code}' -X "$3" -H 'Content-Type: application/json' ${7:+--data "$7"} "$B$4")
  [ -z "$code" ] || [ "$code" = "000" ] && { bad "$1 $6 — no answer within 15s"; return; }
  [ "$code" != "$2" ] && { bad "$1 $6 — expected $2 got $code"; return; }
  if [ "$5" != "-" ] && ! grep -q -- "$5" "$TMP/b"; then bad "$1 $6 — code $code but content missing: $5"; return; fi
  ok "$1 $6 ($code)"
}
echo "== Pages (status + expected content) =="
req P01 200 GET / "ORBIT" "home"
req P02 200 GET /courses.html "<title>" "courses"
req P03 200 GET "/course.html?slug=bioinformatics-beginner" "orbit-udemy-course.js" "course page with player script"
req P04 200 GET /membership.html "data-tier" "membership tiers page"
req P05 200 GET "/checkout-v3.html?purpose=membership&tier=gold&cycle=monthly" "submitPayment" "checkout form"
req P06 200 GET /research-experts.html "<title>" "experts market"
req P07 200 GET /research-expert-apply.html "publications" "expert application form"
req P08 200 GET /p2p.html "P2P" "P2P market"
req P09 200 GET /login.html "redirectAfterLogin" "login"
req P10 200 GET /student.html "orbitHomeBtn" "student panel with home button"
req P11 200 GET /instructor-panel.html "<title>" "trainer panel"
req P12 200 GET /verify.html "<title>" "certificate verify"
for p in faq contact refund terms privacy journal; do req "P-$p" 200 GET "/$p.html" "<title>" "$p"; done
req P13 404 GET /no-such-page-xyz - "unknown page is 404"
echo "== Public API (status + JSON fields) =="
req A1 200 GET /api/courses/bioinformatics-beginner '"slug":"bioinformatics-beginner"' "published course data"
req A2 404 GET /api/courses/histopathology-theoretical '"not_found"' "unpublished course hidden"
req A3 200 GET /api/membership/tiers '"code":"gold"' "membership tiers"
req A4 200 GET /api/content/p2p/ads '"ads"' "P2P ads"
req A5 400 POST /api/auth/login '"bad_json"' "broken JSON rejected" '{bad'
echo "== Protection (no login => 401 + error body) =="
i=1; for e in "GET /api/auth/me" "GET /api/wallet/mine" "GET /api/membership/mine" "GET /api/subscriptions/mine" "GET /api/content/p2p/me" "POST /api/content/membership/cancel-mine" "GET /api/admin/users" "GET /api/content/admin/memberships/active" "GET /api/content/admin/p2p/agents" "GET /api/content/admin/monitor/issues" "GET /api/admin/courses/3/exam" "POST /api/learning/exams/1/start"; do set -- $e; req "S$i" 401 "$1" "$2" '"unauthenticated"' "$2"; i=$((i+1)); done
echo "== Video =="
$C "$B/api/lms/courses/bioinformatics-beginner/classroom" -o "$TMP/cls"
node -e '
const d=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));
const L=d.lectures||[]; const leak=L.filter(l=>!(l.unlocked&&l.access)&&Object.entries(l).some(([k,v])=>/embed|video|stream|mp4|hls|guid/i.test(k)&&v&&v!=="null"));
const free=L.find(l=>l.unlocked&&l.access&&l.embed_url);
console.log(L.length+" "+leak.length+" "+(free?free.embed_url:""));' "$TMP/cls" > "$TMP/v" 2>/dev/null || echo "0 ERR" > "$TMP/v"
read n leak url < "$TMP/v"
[ "$n" -gt 0 ] 2>/dev/null && ok "V1 classroom lists $n lectures" || bad "V1 classroom unreadable"
[ "$leak" = "0" ] && ok "V2 no video field of any locked lecture is exposed" || bad "V2 locked lecture video data exposed: $leak"
if [ -n "$url" ]; then vc=$($C -o /dev/null -w '%{http_code}' -H "Referer: $B/" "$url"); [ "$vc" = "200" ] && ok "V3 free preview player answers 200 at Bunny" || bad "V3 free preview player returned $vc"
else warn "V3 no free preview lecture to test the player"; fi
echo "== Security headers (values, not only presence) =="
H=$($C -I "$B/")
if ! echo "$H" | head -1 | grep -q "^HTTP/.* 200"; then bad "H0 home page headers unreadable — header checks skipped"; H=""; HSKIP=1; else HSKIP=0; fi
hv() { echo "$H" | grep -i "^$1:" | head -1 | cut -d: -f2- | tr -d '\r'; }
if [ "$HSKIP" = "0" ]; then
ma=$(hv strict-transport-security | grep -o 'max-age=[0-9]*' | cut -d= -f2)
[ "${ma:-0}" -ge 15552000 ] && ok "H1 HSTS max-age=$ma" || bad "H1 HSTS weak/missing (${ma:-none})"
csp=$(hv content-security-policy)
[ -z "$csp" ] && bad "H2 CSP missing" || { echo "$csp" | grep -q "default-src" && ok "H2 CSP has default-src" || bad "H2 CSP without default-src"; echo "$csp" | grep -q "unsafe-eval" && warn "H3 CSP allows unsafe-eval"; echo "$csp" | grep -q "unsafe-inline" && warn "H4 CSP allows inline scripts (needed by current pages)"; }
xfo=$(hv x-frame-options | tr a-z A-Z); [[ "$xfo" == *DENY* || "$xfo" == *SAMEORIGIN* ]] && ok "H5 X-Frame-Options $xfo" || bad "H5 X-Frame-Options weak/missing"
hv x-content-type-options | grep -qi nosniff && ok "H6 nosniff" || bad "H6 nosniff missing"
[ -z "$(hv x-powered-by)" ] && ok "H7 no X-Powered-By leak" || bad "H7 X-Powered-By exposed"
fi
hc=$($C -o /dev/null -w '%{http_code}' "http://${B#https://}/"); [[ "$hc" == 301 || "$hc" == 308 ]] && ok "H8 http redirects to https ($hc)" || bad "H8 http returned $hc"
SERVER=0
if [ "$(id -u)" = "0" ] && [ -d /root/backend ]; then
  SERVER=1; echo "== Server =="
  pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const p=JSON.parse(s).find(x=>x.name==="orbit-backend");console.log(p?p.pm2_env.status+" "+p.pm2_env.restart_time:"missing")})' > "$TMP/pm" 2>/dev/null; read st rs < "$TMP/pm"
  [ "$st" = "online" ] && ok "R1 backend online (restarts: $rs)" || bad "R1 backend $st"
  nginx -t >/dev/null 2>&1 && ok "R2 nginx config valid" || bad "R2 nginx config invalid"
  echo "== Database integrity + money consistency =="
  node -e '
const D=require("/root/backend/node_modules/better-sqlite3"); const db=new D("/root/backend/data/orbit.db",{readonly:true});
const out=(r,m)=>console.log((r?"PASS":"FAIL")+"  "+m); const tr=(n,f)=>{try{f()}catch(e){console.log("FAIL  "+n+" could not run: "+e.message)}}; const T=n=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type=? AND name=?").get("table",n);
const need=["users","lectures","user_memberships","p2p_agents","p2p_orders","p2p_balances","lesson_quizzes","lesson_quiz_questions","lesson_quiz_attempts","research_payouts","research_disputes","payment_proof_hashes"].filter(n=>!T(n)); out(need.length===0,"D0 all required tables exist"+(need.length?" (missing: "+need.join(",")+")":""));
tr("D1",()=>out(db.pragma("integrity_check",{simple:true})==="ok","D1 integrity_check ok"));
tr("D2",()=>{const fk=db.pragma("foreign_key_check"); out(fk.length===0,"D2 foreign keys: "+fk.length+" broken links")});
tr("D3-D4",()=>{const s=db.prepare("SELECT COUNT(*) c FROM user_memberships WHERE status=\x27active\x27 AND expires_at IS NOT NULL AND datetime(expires_at)<datetime(\x27now\x27,\x27-2 hours\x27)").get().c; out(s===0,"D3 expired memberships still active: "+s);
 const o=db.prepare("SELECT COUNT(*) c FROM user_memberships m LEFT JOIN users u ON u.id=m.user_id WHERE u.id IS NULL").get().c; out(o===0,"D4 memberships without a user: "+o);});
tr("D5-D6",()=>{
 const bad=db.prepare("SELECT a.id,a.locked_cents l,COALESCE((SELECT SUM(usd_cents) FROM p2p_orders o WHERE o.agent_id=a.id AND o.status IN (\x27pending_payment\x27,\x27paid\x27,\x27appeal\x27)),0) s FROM p2p_agents a").all().filter(r=>r.l!==r.s);
 out(bad.length===0,"D5 P2P agent locked money = open orders"+(bad.length?" ("+JSON.stringify(bad)+")":""));
 const neg=db.prepare("SELECT COUNT(*) c FROM p2p_agents WHERE balance_cents<0 OR locked_cents<0 OR locked_cents>balance_cents").get().c; out(neg===0,"D6 P2P agent balances valid: "+neg+" bad");});
tr("D8",()=>{const m=db.prepare("SELECT l.id FROM lectures l LEFT JOIN lesson_quizzes q ON q.lecture_id=l.id AND q.active=1 WHERE l.published=1 AND l.quiz_required=1 AND (q.id IS NULL OR (SELECT COUNT(*) FROM lesson_quiz_questions x WHERE x.quiz_id=q.id AND x.active=1)<q.questions_per_attempt)").all().map(r=>r.id); out(m.length===0,"D8 every lecture that requires a quiz has one with enough questions"+(m.length?" (missing: lectures "+m.join(",")+")":""));});
tr("D7",()=>{const n=db.prepare("SELECT COUNT(*) c FROM p2p_balances WHERE balance_cents<0").get().c; out(n===0,"D7 no negative student balances: "+n);});
' 2>&1 | while read -r l; do echo "$l"; done > "$TMP/db"; cat "$TMP/db"
  P=$((P+$(grep -c '^PASS' "$TMP/db"))); F=$((F+$(grep -c '^FAIL' "$TMP/db"))); W=$((W+$(grep -c '^WARN' "$TMP/db")))
  grep -q '^PASS\|^FAIL\|^WARN' "$TMP/db" || bad "D database check could not run"
  echo "== Free preview is the separate short video =="
  node -e '
const D=require("/root/backend/node_modules/better-sqlite3"); const db=new D("/root/backend/data/orbit.db",{readonly:true});
const g=v=>(String(v||"").match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)||[""])[0].toLowerCase();
const L=db.prepare("SELECT id,video_url,preview_video_url FROM lectures WHERE published=1 AND is_free_preview=1").all();
const url=String(process.argv[1]||"").toLowerCase();
if(!L.length){console.log("FAIL  V4 no lecture is marked as free preview");process.exit(0)}
const bad=L.filter(l=>!g(l.preview_video_url)||g(l.preview_video_url)===g(l.video_url));
const servedFull=L.some(l=>g(l.video_url)&&url.includes(g(l.video_url)));
const servedPrev=L.some(l=>g(l.preview_video_url)&&url.includes(g(l.preview_video_url)));
console.log((bad.length===0&&!servedFull&&servedPrev?"PASS":"FAIL")+"  V4 visitors get the separate preview video, not the full lecture"+(bad.length?" (lectures without own preview: "+bad.map(l=>l.id).join(",")+")":"")+(servedFull?" (FULL video served to visitors)":"")+(!servedPrev?" (preview video not found in the visitor player)":""));
' "${url:-}" > "$TMP/v4" 2>&1 || echo "FAIL  V4 preview check could not run" > "$TMP/v4"
  cat "$TMP/v4"; grep -q '^PASS' "$TMP/v4" && P=$((P+1)) || F=$((F+1))
  echo "== Backups: fresh + restorable =="
  now=$(date +%s)
  ld=$(ls -1t /root/orbit-backups/db/*.gz 2>/dev/null | head -1); lf=$(ls -1t /root/orbit-backups/full/*.tar.gz 2>/dev/null | head -1)
  [ -n "$ld" ] && [ $((now-$(stat -c %Y "$ld"))) -lt 7200 ] && ok "B1 hourly DB backup is fresh ($(basename "$ld"))" || bad "B1 no DB backup in the last 2 hours"
  [ -n "$lf" ] && [ $((now-$(stat -c %Y "$lf"))) -lt 93600 ] && ok "B2 nightly full backup is fresh ($(basename "$lf"))" || bad "B2 no full backup in the last 26 hours"
  if [ -n "$lf" ]; then
    mkdir -p "$TMP/r"; if tar -xzf "$lf" -C "$TMP/r" 2>/dev/null; then
      node -e 'const D=require("/root/backend/node_modules/better-sqlite3");const a=new D(process.argv[1],{readonly:true});const b=new D("/root/backend/data/orbit.db",{readonly:true});
const ok=a.pragma("integrity_check",{simple:true})==="ok";const tb=x=>x.prepare("SELECT name FROM sqlite_master WHERE type=\x27table\x27").all().map(r=>r.name).sort().join(",");
const u=x=>x.prepare("SELECT COUNT(*) c FROM users").get().c;console.log((ok&&tb(a)===tb(b)?"PASS":"FAIL")+"  B3 backup database opens, integrity ok, same tables as live (users: backup "+u(a)+" / live "+u(b)+")")' "$TMP/r/root/orbit-db-snapshot/orbit.db" > "$TMP/b3" 2>&1 || echo "FAIL  B3 backup database could not be opened" > "$TMP/b3"
      cat "$TMP/b3"; grep -q '^PASS' "$TMP/b3" && P=$((P+1)) || F=$((F+1))
      for d in root/backend/server.js var/www/html/index.html var/www/orbit-dashboard/admin.html etc/nginx; do [ -e "$TMP/r/$d" ] || miss="$miss $d"; done
      [ -z "${miss:-}" ] && ok "B4 backup contains code, site, dashboard, nginx" || bad "B4 backup missing:$miss"
    else bad "B3 latest full backup cannot be extracted"; fi
  fi
  nd=$(ls /root/orbit-backups/full/*.tar.gz 2>/dev/null | wc -l); nw=$(ls /root/orbit-backups/weekly/*.tar.gz 2>/dev/null | wc -l); nm=$(ls /root/orbit-backups/monthly/*.tar.gz 2>/dev/null | wc -l)
  [ "$nw" -ge 1 ] && [ "$nm" -ge 1 ] && ok "B5 backup history kept (daily $nd/7, weekly $nw/4, monthly $nm/3)" || bad "B5 no weekly/monthly backup history (daily $nd, weekly $nw, monthly $nm)"
  echo "== Scheduled jobs actually ran =="
  ag() { [ -f "$1" ] && echo $(( (now-$(stat -c %Y "$1"))/60 )) || echo 99999; }
  m=$(ag /var/log/orbit-expire-memberships.log); [ "$m" -lt 120 ] && ok "J1 membership expiry ran ${m} min ago" || bad "J1 membership expiry has not run in 2 hours"
  if [ ! -s /var/log/orbit-backup.log ]; then bad "J2 backup log missing or empty"
  elif grep -qi 'error\|fail' <(tail -5 /var/log/orbit-backup.log); then bad "J2 recent errors in backup log"
  elif [ "$(ag /var/log/orbit-backup.log)" -ge 120 ]; then bad "J2 backup log not written in 2 hours"
  else ok "J2 backup log clean and recent"; fi
  echo "      disk free: $(df -h / | tail -1 | awk '{print $4}')"
fi
echo "======================================"
echo "PASSED: ***   FAILED: $F   WARNINGS: $W   ($(date '+%Y-%m-%d %H:%M'))"
if [ "$F" != "0" ]; then echo "RESULT: NOT READY — fix the FAIL lines"; exit 1
elif [ "$SERVER" != "1" ]; then echo "RESULT: INCOMPLETE — server, database and backup checks need root on the server"; exit 2
elif [ "$W" != "0" ]; then echo "RESULT: READY WITH $W KNOWN WARNING(S) — listed above as WARN"; exit 0
else echo "RESULT: READY"; exit 0; fi
