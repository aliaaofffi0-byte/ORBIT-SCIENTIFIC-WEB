# FIX 63: finish fix62 — old expert market stays off, crossref check, staging as orbit-staging (own node_modules)
TS=$(date +%Y%m%d-%H%M%S); P=/root/orbit-pm2; S=/root/orbit-staging-site; SB=$S/backend
echo "=================== FIX 63 ==================="
c() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
health() { for i in $(seq 1 15); do [ "$(c $1)" = "200" ] && return 0; sleep 2; done; return 1; }
puser() { ps -o user= -p "$(pm2 pid $1 2>/dev/null | head -1)" 2>/dev/null | tr -d ' '; }
status() { pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const a=JSON.parse(s).find(x=>x.name===process.argv[1]);console.log(a?a.pm2_env.status:"none")})' "$1"; }
nouid() { sed -E '/"(uid|gid)":/d' "$1" > "$2"; }

echo "### A — old expert market off for good"
pm2 delete orbit-research-experts >/dev/null 2>&1 && echo "  removed from pm2 again (the earlier staging undo had brought it back)"
pkill -f "/opt/orbit-research-experts/src/server.js" 2>/dev/null; sleep 1; pm2 save >/dev/null 2>&1
(ss -ltn | grep -q ':4025 ') && echo "  FAIL port 4025 still open" || echo "  PASS nothing listens on 4025"
[ "$(c https://orbitiraq.com/research-experts/)" = "410" ] && echo "  PASS /research-experts answers 410"

echo "### B — crossref sync"
systemctl is-enabled orbit-crossref-sync >/dev/null 2>&1 && en=enabled || en=disabled
st=$(systemctl is-active orbit-crossref-sync 2>/dev/null)
echo "  service: $en, $st, user $(systemctl show -p User --value orbit-crossref-sync)"
if [ "$st" != "active" ] && [ "$en" = "enabled" ]; then journalctl -u orbit-crossref-sync -n 8 --no-pager 2>/dev/null | sed 's/^/    /'; fi

echo "### C — staging as orbit-staging"
id orbit-staging >/dev/null 2>&1 || useradd --system --user-group --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin orbit-staging
if [ -L $SB/node_modules ]; then T=$(readlink -f $SB/node_modules); echo "  staging node_modules was a link to $T (the live app's) — giving staging its own copy"
  rm $SB/node_modules; cp -a "$T" $SB/node_modules; fi
for f in $(find $S -maxdepth 3 -type l 2>/dev/null); do t=$(readlink -f "$f"); case "$t" in /root/backend*) echo "  WARN link into the live app: $f -> $t";; esac; done
pm2 jlist > $P/jlist-staging-$TS.json 2>/dev/null
[ -f $P/orbit-staging.config.js ] || node mkconf.js $P/jlist-staging-$TS.json $P/orbit-staging.config.js orbit-staging orbit-staging
nouid $P/orbit-staging.config.js $P/orbit-staging.root.config.js
chown -R root:orbit-staging $S; chmod -R u+rwX,g+rX,g-w,o-rwx $S
for d in data uploads storage logs; do mkdir -p $SB/$d; chown -R orbit-staging:orbit-staging $SB/$d; chmod -R u+rwX,g+rX,o-rwx $SB/$d; done
chown root:orbit-staging $SB/.env; chmod 640 $SB/.env
pm2 delete orbit-staging >/dev/null 2>&1; pm2 start $P/orbit-staging.config.js >/dev/null 2>&1
if health http://127.0.0.1:4098/api/health && [ "$(puser orbit-staging)" = "orbit-staging" ]; then echo "  PASS staging backend runs as orbit-staging, health 200"
else echo "  FAIL staging as orbit-staging:"; pm2 logs orbit-staging --err --lines 40 --nostream 2>&1 | grep -E "Cannot find|EACCES|Error:" | sort -u | head -6 | sed 's/^/    /'
  pm2 delete orbit-staging >/dev/null 2>&1; pm2 start $P/orbit-staging.root.config.js >/dev/null 2>&1; health http://127.0.0.1:4098/api/health; echo "  staging restored (as before), health $(c http://127.0.0.1:4098/api/health)"; fi
MI=$(pm2 id orbit-staging-mail 2>/dev/null | tr -dc '0-9')
if [ -n "$MI" ] && [ "$(puser orbit-staging)" = "orbit-staging" ]; then
  pm2 jlist > $P/jlist-mail-$TS.json; node mkconf.js $P/jlist-mail-$TS.json $P/orbit-staging-mail.config.js orbit-staging-mail orbit-staging >/dev/null
  sed -i "s#\"cwd\": \"[^\"]*\"#\"cwd\": \"$S\"#" $P/orbit-staging-mail.config.js; nouid $P/orbit-staging-mail.config.js $P/orbit-staging-mail.root.config.js
  pm2 delete orbit-staging-mail >/dev/null 2>&1; pm2 start $P/orbit-staging-mail.config.js >/dev/null 2>&1; sleep 4
  if [ "$(status orbit-staging-mail)" = "online" ] && [ "$(puser orbit-staging-mail)" = "orbit-staging" ]; then echo "  PASS staging mail catcher runs as orbit-staging"
  else pm2 logs orbit-staging-mail --err --lines 20 --nostream 2>&1 | grep -E "Cannot find|EACCES|Error:" | sort -u | head -4 | sed 's/^/    /'; pm2 delete orbit-staging-mail >/dev/null 2>&1; pm2 start $P/orbit-staging-mail.root.config.js >/dev/null 2>&1; echo "  WARN mail catcher left as root (listens on this server only)"; fi; fi
pm2 save >/dev/null 2>&1

echo "### D — checks"
runuser -u orbit-staging -- test -r /root/backend/.env 2>/dev/null && echo "  FAIL staging can read live settings" || echo "  PASS staging cannot read live settings or data"
runuser -u orbit-staging -- test -w $SB/server.js && echo "  FAIL staging user can change staging code" || echo "  PASS staging user cannot change its code"
for u in https://orbitiraq.com/ https://dashboard.orbitiraq.com/login.html https://staging.orbitiraq.com/api/health http://127.0.0.1:4010/api/health; do r=$(c $u); [ "$r" = "200" ] && echo "  PASS $u" || echo "  FAIL $u ($r)"; done
echo "  pm2 now:"; pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const a of JSON.parse(s))console.log("    "+a.name+"  "+a.pm2_env.status+"  user="+(a.pm2_env.uid||"root"))})'
echo "### readiness"; bash /root/orbit-readiness-check.sh 2>&1 | grep -E "FAIL|PASSED|RESULT"
echo "=================== FIX 63 DONE ==================="
