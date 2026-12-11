# FIX 58 (review H12): the live backend runs as its own user "orbit" instead of root
TS=$(date +%Y%m%d-%H%M%S); HERE=$(pwd); P=/root/orbit-pm2; L=/root/backend
echo "=================== FIX 58: backend runs as user orbit ==================="
c() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
health() { for i in $(seq 1 15); do [ "$(c http://127.0.0.1:4010/api/health)" = "200" ] && return 0; sleep 2; done; return 1; }
puser() { ps -o user= -p "$(pm2 pid orbit-backend 2>/dev/null | head -1)" 2>/dev/null | tr -d ' '; }
[ -d $L ] && [ ! -L $L ] || { echo "STOP: $L is not a normal folder — nothing changed"; exit 1; }
echo "  backend now runs as: $(puser)"
[ "$(puser)" = "orbit" ] && { echo "  already done"; exit 0; }
echo "### STEP 1 — backups"
bash /root/orbit-backup/orbit-backup.sh db >/dev/null 2>&1 && echo "  database backed up"
mkdir -p $P && chmod 700 $P; pm2 save >/dev/null 2>&1; cp -p /root/.pm2/dump.pm2 $P/dump-before-$TS.pm2; pm2 jlist > $P/jlist-$TS.json 2>/dev/null
stat -c '%a %n' /root /root/* /root/.[!.]* 2>/dev/null > $P/modes-before-$TS.txt; echo "  pm2 list and folder permissions saved in $P"
echo "### STEP 2 — user and pm2 config"
id orbit >/dev/null 2>&1 || useradd --system --user-group --home-dir /nonexistent --no-create-home --shell /usr/sbin/nologin orbit
echo "  user: $(id orbit)"
node mkconf.js $P/jlist-$TS.json $P/orbit-backend.config.js || { echo "STOP: could not read pm2 settings — nothing changed"; exit 1; }
echo "### STEP 3 — permissions"
chown -R orbit:orbit $L; chmod 750 $L; [ -f $L/.env ] && chmod 600 $L/.env
for d in avatars course-covers instructors; do mkdir -p /var/www/html/uploads/$d; chown -R orbit:orbit /var/www/html/uploads/$d; chmod 755 /var/www/html/uploads/$d; done
find /root -mindepth 1 -maxdepth 1 ! -name backend -exec chmod go-rwx {} + ; chmod 711 /root
echo "  backend owned by orbit; other /root folders closed to other users; /root can only be passed through"
rollback() { echo "  FAILED: $1 — going back to the old way"
  pm2 delete orbit-backend >/dev/null 2>&1; cp -p $P/dump-before-$TS.pm2 /root/.pm2/dump.pm2; pm2 resurrect >/dev/null 2>&1
  while read m f; do chmod "$m" "$f" 2>/dev/null; done < $P/modes-before-$TS.txt
  health && echo "  restored: backend back as $(puser), health 200" || echo "  !!! restore health failed — run: pm2 resurrect"; exit 1; }
echo "### STEP 4 — restart backend as orbit"
pm2 delete orbit-backend >/dev/null 2>&1; pm2 start $P/orbit-backend.config.js >/dev/null 2>&1 || rollback "pm2 did not start it"
health || { pm2 logs orbit-backend --lines 15 --nostream 2>&1 | tail -15; rollback "health check failed"; }
[ "$(puser)" = "orbit" ] || rollback "process is not running as orbit ($(puser))"
pm2 save >/dev/null 2>&1; echo "  backend runs as $(puser), health 200, pm2 saved"
echo "### STEP 5 — jobs that write the database run as orbit too"
for f in /etc/cron.d/orbit-expire-memberships /etc/cron.d/orbit-exchange-reminder; do [ -f $f ] || continue; cp -p $f $P/$(basename $f).$TS
  sed -i 's#^\(\([^ ]* \)\{5\}\)root \(/usr/bin/node /root/backend\)#\1orbit \3#' $f; lg=$(grep -o '/var/log/[^ ]*' $f | head -1); [ -n "$lg" ] && { touch $lg; chown orbit:orbit $lg; }; echo "  $(basename $f): $(grep -c ' orbit /usr/bin/node' $f) job(s) as orbit"; done
if [ -f /etc/cron.d/orbit-avatars ] && ! grep -q chown /etc/cron.d/orbit-avatars; then cp -p /etc/cron.d/orbit-avatars $P/orbit-avatars.$TS
  sed -i 's#>/dev/null 2>&1$#>/dev/null 2>\&1; chown -R orbit:orbit /var/www/html/uploads/avatars#' /etc/cron.d/orbit-avatars; echo "  avatar job hands files back to orbit"; fi
for s in orbit-notifications orbit-crossref-sync; do [ -f /etc/systemd/system/$s.service ] || continue; mkdir -p /etc/systemd/system/$s.service.d
  printf '[Service]\nUser=orbit\nGroup=orbit\n' > /etc/systemd/system/$s.service.d/orbit-user.conf; echo "  $s: runs as orbit from its next start"; done
systemctl daemon-reload
echo "### STEP 6 — checks"
[ "$(puser)" = "orbit" ] && echo "  PASS backend process user: orbit" || echo "  FAIL backend user $(puser)"
[ "$(c http://127.0.0.1:4010/api/health)" = "200" ] && echo "  PASS health 200"
for u in https://orbitiraq.com/ https://orbitiraq.com/courses.html https://dashboard.orbitiraq.com/login.html; do r=$(c $u); [ "$r" = "200" ] && echo "  PASS $u" || echo "  FAIL $u ($r)"; done
runuser -u orbit -- test -w $L/data && echo "  PASS orbit can write the database folder" || echo "  FAIL database folder not writable"
runuser -u orbit -- test -w /var/www/html/uploads/avatars && echo "  PASS orbit can write uploads" || echo "  FAIL uploads not writable"
runuser -u orbit -- test -r /root/orbit-offsite/encryption-keys.txt 2>/dev/null && echo "  FAIL orbit can read backup keys" || echo "  PASS orbit cannot read backup keys or other root files"
runuser -u orbit -- ls /root >/dev/null 2>&1 && echo "  FAIL orbit can list /root" || echo "  PASS orbit cannot list /root"
systemctl start orbit-notifications.service 2>/dev/null; sleep 3; systemctl is-failed orbit-notifications.service >/dev/null 2>&1 && echo "  WARN notifications job failed as orbit (see: journalctl -u orbit-notifications -n 20)" || echo "  PASS notifications job runs as orbit"
echo "### readiness"; bash /root/orbit-readiness-check.sh 2>&1 | grep -E "FAIL|PASSED|RESULT"
echo "  saved for undo: $P"
echo "=================== FIX 58 DONE ==================="
