# FIX 62 part 2 — second review: close the old expert market; root never runs code the app can change; staging runs as its own user
TS=$(date +%Y%m%d-%H%M%S); P=/root/orbit-pm2; mkdir -p $P; chmod 700 $P; L=/root/backend; S=/root/orbit-staging-site; SB=$S/backend
c() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
health() { for i in $(seq 1 15); do [ "$(c $1)" = "200" ] && return 0; sleep 2; done; return 1; }
puser() { ps -o user= -p "$(pm2 pid $1 2>/dev/null | head -1)" 2>/dev/null | tr -d ' '; }
pm2 save >/dev/null 2>&1; cp -p /root/.pm2/dump.pm2 $P/dump-before-fix62-$TS.pm2

echo "### A — old expert market (port 4025) closed"
NG=$(grep -l "proxy_pass http://127.0.0.1:4025" /etc/nginx/sites-enabled/* 2>/dev/null | head -1); [ -n "$NG" ] && NG=$(readlink -f $NG)
if [ -n "$NG" ]; then cp -p $NG $P/nginx-$(basename $NG).$TS
  python3 - "$NG" <<'PY'
import re,sys
p=sys.argv[1]; s=open(p).read()
s=re.sub(r'location = /research-experts \{[^}]*\}', 'location = /research-experts { return 410; }', s, count=1)
s=re.sub(r'location /research-experts/ \{[^}]*proxy_pass http://127\.0\.0\.1:4025;[^}]*\}', 'location /research-experts/ { return 410; }  # orbit-fix62: old expert market closed', s, count=1)
open(p,'w').write(s)
PY
  if nginx -t >/dev/null 2>&1; then systemctl reload nginx; echo "  nginx: /research-experts now answers 410 (gone)"; else cp -p $P/nginx-$(basename $NG).$TS $NG; echo "  FAIL nginx refused the change — restored"; fi
else echo "  nginx: no proxy to 4025 found"; fi
pm2 stop orbit-research-experts >/dev/null 2>&1; pm2 delete orbit-research-experts >/dev/null 2>&1 && echo "  pm2: orbit-research-experts stopped and removed"
pkill -f "/opt/orbit-research-experts/src/server.js" 2>/dev/null; [ -d /opt/orbit-research-experts ] && chmod 700 /opt/orbit-research-experts
pm2 save >/dev/null 2>&1

echo "### B — live: code owned by root and read-only for the app; only data folders belong to orbit"
cp -p /root/orbit-pm2/orbit-backend.config.js $P/orbit-backend.config.js.$TS 2>/dev/null
chown -R root:orbit $L; chmod -R u+rwX,g+rX,g-w,o-rwx $L
for d in data uploads storage logs; do mkdir -p $L/$d; chown -R orbit:orbit $L/$d; chmod -R u+rwX,g+rX,o-rwx $L/$d; done
[ -f $L/.env ] && { chown root:orbit $L/.env; chmod 640 $L/.env; }
pm2 restart orbit-backend >/dev/null 2>&1
if health http://127.0.0.1:4010/api/health && [ "$(puser orbit-backend)" = "orbit" ]; then echo "  backend restarted as orbit, health 200"
else pm2 logs orbit-backend --lines 12 --nostream 2>&1 | tail -12; chown -R orbit:orbit $L; pm2 restart orbit-backend >/dev/null 2>&1; health http://127.0.0.1:4010/api/health; echo "  FAIL — went back to app-owned code (health $(c http://127.0.0.1:4010/api/health))"; fi
# avatar job: run as orbit with a root-owned script outside the app folder
if [ -f /etc/cron.d/orbit-avatars ] && [ -f /root/orbit-avatar-compress.py ]; then mkdir -p /usr/local/lib/orbit; install -o root -g root -m 755 /root/orbit-avatar-compress.py /usr/local/lib/orbit/orbit-avatar-compress.py
  cp -p /etc/cron.d/orbit-avatars $P/orbit-avatars.$TS
  sed -i -E 's#^(([^ ]+ ){5})root /usr/bin/python3 /root/orbit-avatar-compress.py#\1orbit /usr/bin/python3 /usr/local/lib/orbit/orbit-avatar-compress.py#; s#; chown -R orbit:orbit /var/www/html/uploads/avatars##' /etc/cron.d/orbit-avatars
  grep -q " orbit /usr/bin/python3" /etc/cron.d/orbit-avatars && echo "  avatar job runs as orbit"; fi
systemctl restart orbit-crossref-sync 2>/dev/null; sleep 2
echo "  crossref sync runs as: $(ps -o user= -p $(systemctl show -p MainPID --value orbit-crossref-sync 2>/dev/null) 2>/dev/null | tr -d ' ' || echo stopped)"

echo "### C — staging runs as its own user orbit-staging"
if [ -d $SB ]; then
  id orbit-staging >/dev/null 2>&1 || useradd --system --user-group --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin orbit-staging
  E=$SB/.env; cp -p $E $P/staging-env.$TS
  for kv in "PUBLIC_UPLOADS_DIR=$SB/uploads" "PUBLIC_WEB_ROOT=/var/www/orbit-staging/html" "AVATAR_UPLOAD_DIR=$SB/uploads/avatars"; do k=${kv%%=*}; sed -i "/^$k=/d" $E; echo "$kv" >> $E; done
  pm2 jlist > $P/jlist-staging-$TS.json 2>/dev/null
  node mkconf.js $P/jlist-staging-$TS.json $P/orbit-staging.config.js orbit-staging orbit-staging || echo "  FAIL could not read staging pm2 settings"
  chown -R root:orbit-staging $S; chmod -R u+rwX,g+rX,g-w,o-rwx $S
  for d in data uploads storage logs; do mkdir -p $SB/$d; chown -R orbit-staging:orbit-staging $SB/$d; chmod -R u+rwX,g+rX,o-rwx $SB/$d; done
  chown root:orbit-staging $E; chmod 640 $E
  pm2 delete orbit-staging >/dev/null 2>&1; pm2 start $P/orbit-staging.config.js >/dev/null 2>&1
  if health http://127.0.0.1:4098/api/health && [ "$(puser orbit-staging)" = "orbit-staging" ]; then echo "  staging backend runs as orbit-staging, health 200"
  else pm2 logs orbit-staging --lines 12 --nostream 2>&1 | tail -12; echo "  FAIL staging did not start as orbit-staging — restoring"; pm2 delete orbit-staging >/dev/null 2>&1; cp -p $P/staging-env.$TS $E; chown -R root:root $S; cp -p $P/dump-before-fix62-$TS.pm2 /root/.pm2/dump.pm2; pm2 resurrect >/dev/null 2>&1; fi
  # staging mail catcher
  MI=$(pm2 id orbit-staging-mail 2>/dev/null | tr -dc '0-9')
  if [ -n "$MI" ]; then mkdir -p $S/mail; chown orbit-staging:orbit-staging $S/mail
    pm2 jlist > $P/jlist-mail-$TS.json 2>/dev/null; node mkconf.js $P/jlist-mail-$TS.json $P/orbit-staging-mail.config.js orbit-staging-mail orbit-staging >/dev/null && sed -i "s#\"cwd\": \"[^\"]*\"#\"cwd\": \"$S/mail\"#" $P/orbit-staging-mail.config.js
    pm2 delete orbit-staging-mail >/dev/null 2>&1; pm2 start $P/orbit-staging-mail.config.js >/dev/null 2>&1; sleep 4
    if [ "$(pm2 jlist | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const a=JSON.parse(s).find(x=>x.name==="orbit-staging-mail");console.log(a?a.pm2_env.status:"none")})')" = "online" ] && [ "$(puser orbit-staging-mail)" = "orbit-staging" ]; then echo "  staging mail catcher runs as orbit-staging"
    else pm2 logs orbit-staging-mail --lines 6 --nostream 2>&1 | tail -6; pm2 delete orbit-staging-mail >/dev/null 2>&1; cp -p $P/dump-before-fix62-$TS.pm2 /root/.pm2/dump.pm2; pm2 resurrect >/dev/null 2>&1; echo "  WARN mail catcher could not run as orbit-staging — left as before"; fi; fi
fi
pm2 save >/dev/null 2>&1

echo "### D — checks"
r=$(c https://orbitiraq.com/research-experts/); [ "$r" = "410" ] && echo "  PASS old expert market closed (410)" || echo "  FAIL /research-experts/ answers $r"
(ss -ltn 2>/dev/null | grep -q ':4025 ') && echo "  FAIL something still listens on 4025" || echo "  PASS nothing listens on port 4025"
[ "$(puser orbit-backend)" = "orbit" ] && echo "  PASS live backend user: orbit" || echo "  FAIL live backend user: $(puser orbit-backend)"
runuser -u orbit -- test -w $L/src/routes/auth.js && echo "  FAIL orbit can change the code" || echo "  PASS orbit cannot change the code"
runuser -u orbit -- test -w $L/node_modules && echo "  FAIL orbit can change node_modules" || echo "  PASS orbit cannot change node_modules"
runuser -u orbit -- test -w $L/data && echo "  PASS orbit can write its database folder" || echo "  FAIL database folder not writable"
N=$(find $L -path $L/data -prune -o -path $L/uploads -prune -o -path $L/storage -prune -o -path $L/logs -prune -o -user orbit -print 2>/dev/null | wc -l); [ "$N" = "0" ] && echo "  PASS no code file is owned by orbit" || echo "  FAIL $N code files owned by orbit"
grep -lE "^[^#]*( root )[^#]*/root/backend" /etc/cron.d/* 2>/dev/null | sed 's#^#  WARN root cron still runs app code: #'
[ "$(puser orbit-staging)" = "orbit-staging" ] && echo "  PASS staging backend user: orbit-staging" || echo "  WARN staging backend user: $(puser orbit-staging)"
runuser -u orbit-staging -- test -r $L/.env 2>/dev/null && echo "  FAIL staging can read the live settings" || echo "  PASS staging cannot read live settings or data"
runuser -u orbit-staging -- test -r $L/data/orbit.db 2>/dev/null && echo "  FAIL staging can read the live database" || true
for u in https://orbitiraq.com/ https://orbitiraq.com/courses.html https://dashboard.orbitiraq.com/login.html https://staging.orbitiraq.com/api/health; do r=$(c $u); [ "$r" = "200" ] && echo "  PASS $u" || echo "  FAIL $u ($r)"; done
echo "  pm2 now:"; pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const a of JSON.parse(s))console.log("    "+a.name+"  "+a.pm2_env.status+"  user="+(a.pm2_env.uid||"root"))})'
