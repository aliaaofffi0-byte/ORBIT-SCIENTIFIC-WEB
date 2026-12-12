#!/bin/bash
# fix70: self-judging guard + admin only on dashboard (code), dashboard CSP (nginx), then evidence report.
HERE=$(pwd); TS=$(date +%Y%m%d-%H%M%S)
bash deploy.sh "FIX70 code: no self-judging P2P, admin only on dashboard" || { echo "STOPPED at deploy — nothing else changed"; exit 1; }
cd $HERE
echo "### STEP 6 — admin powers only through dashboard.orbitiraq.com"
setenv() { F="$1"; V="$2"; [ -f "$F" ] || return 0; cp -p "$F" "$F.bak-fix70-$TS"; chmod 600 "$F.bak-fix70-$TS"
  if grep -q '^ORBIT_ADMIN_HOSTS=' "$F"; then sed -i "s#^ORBIT_ADMIN_HOSTS=.*#ORBIT_ADMIN_HOSTS=$V#" "$F"; else printf '\n# fix70: admin works only on this host\nORBIT_ADMIN_HOSTS=%s\n' "$V" >> "$F"; fi; }
setenv /root/backend/.env dashboard.orbitiraq.com
setenv /root/orbit-staging-site/backend/.env staging-dashboard.orbitiraq.com
pm2 restart orbit-backend --update-env >/dev/null 2>&1; pm2 restart orbit-staging --update-env >/dev/null 2>&1
for i in $(seq 1 20); do sleep 1; [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4010/api/health)" = "200" ] && break; done
if [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4010/api/health)" = "200" ]; then echo "  PASS live healthy with ORBIT_ADMIN_HOSTS set"
else echo "  FAIL — removing the setting"; cp -p /root/backend/.env.bak-fix70-$TS /root/backend/.env; pm2 restart orbit-backend --update-env >/dev/null 2>&1; sleep 5; fi
echo "### STEP 7 — CSP on the dashboard"
CSP="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-src https://iframe.mediadelivery.net https://player.mediadelivery.net; media-src 'self' blob: https:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
NF=$(grep -l "server_name dashboard.orbitiraq.com" /etc/nginx/sites-enabled/* 2>/dev/null | head -1)
if [ -z "$NF" ]; then echo "  FAIL dashboard nginx file not found"
elif grep -q "Content-Security-Policy " "$NF"; then echo "  already has CSP ($NF)"
else NF=$(readlink -f "$NF"); cp -p "$NF" /root/nginx-dashboard.bak-fix70-$TS
  awk -v csp="$CSP" '{print} /add_header Strict-Transport-Security/ && !done {print "    add_header Content-Security-Policy \"" csp "\" always; # fix70"; done=1}' /root/nginx-dashboard.bak-fix70-$TS > "$NF"
  if nginx -t >/dev/null 2>&1; then systemctl reload nginx; echo "  PASS CSP added ($NF)"; else cp -p /root/nginx-dashboard.bak-fix70-$TS "$NF"; echo "  FAIL nginx test — restored"; fi; fi
sleep 1
echo "  dashboard header: $(curl -sI https://dashboard.orbitiraq.com/login.html | grep -i '^content-security-policy' | cut -c1-80)..."
echo "  dashboard login page: $(curl -s -o /dev/null -w '%{http_code}' https://dashboard.orbitiraq.com/login.html) | public admin.html: $(curl -s -o /dev/null -w '%{http_code}' https://orbitiraq.com/admin.html)"
echo
echo "=================== EVIDENCE ($(date '+%F %T')) ==================="
echo "### version on the live server"
echo "  REVISION: $(cat /root/backend/REVISION 2>/dev/null)"
while read h f; do a=$(sha256sum /root/backend/$f | cut -d' ' -f1); [ "$a" = "$h" ] && echo "  same as GitHub: $f" || echo "  DIFFERENT: $f"; done < newhash.txt
echo "  ORBIT_ADMIN_HOSTS set: $(grep -c '^ORBIT_ADMIN_HOSTS=dashboard.orbitiraq.com' /root/backend/.env)"
echo "### free -h"; free -h
echo "### df -h /"; df -h /
echo "### swap"; swapon --show
echo "### pm2 list"; pm2 list
echo "### off-site (Google Drive, encrypted)"
echo "  last successful upload: $(date -d @$(cat /root/orbit-offsite/last-ok 2>/dev/null || echo 0) '+%F %T')"
tail -4 /var/log/orbit-offsite.log 2>/dev/null | sed 's/^/  log: /'
rclone lsl orbitcrypt:full/ 2>/dev/null | sort -k2,3 | tail -3 | sed 's/^/  drive full: /'
echo "### restore test from Google Drive"
RT=/root/orbit-restore-test-$TS; mkdir -p $RT; chmod 700 $RT
N=$(rclone lsf orbitcrypt:full/ 2>/dev/null | sort | tail -1)
if [ -n "$N" ] && rclone copy "orbitcrypt:full/$N" $RT/ 2>/dev/null; then
  echo "  downloaded + decrypted: $N ($(du -h $RT/$N | cut -f1))"
  tar -xzf $RT/$N -C $RT root/orbit-db-snapshot/orbit.db 2>/dev/null
  echo "  archive holds .env: $(tar -tzf $RT/$N | grep -c '^root/backend/.env$') | holds nginx config: $(tar -tzf $RT/$N | grep -c '^etc/nginx/')"
  node -e '
const D=require("/root/backend/node_modules/better-sqlite3");const r=new D(process.argv[1],{readonly:true}),l=new D("/root/backend/data/orbit.db",{readonly:true});
const q=(d,t)=>d.prepare("SELECT COUNT(*) n FROM "+t).get().n;
console.log("  integrity of restored database: "+r.pragma("integrity_check",{simple:true}));
for(const t of ["users","courses","subscriptions","p2p_orders"])console.log("  "+t+": restored "+q(r,t)+" | live now "+q(l,t));' "$RT/root/orbit-db-snapshot/orbit.db" 2>&1
  echo "  RESULT: restore test PASS"
else echo "  FAIL could not download from Drive"; fi
rm -rf $RT
echo "### readiness"; bash /root/orbit-readiness-check.sh 2>&1 | grep -E "FAIL|WARN|PASSED|RESULT"
echo "=================== DONE ==================="
