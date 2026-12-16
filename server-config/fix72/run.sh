#!/bin/bash
# fix72: alerts to phone (Telegram) + e-mail, hourly DB copy to Drive, remove unused ZainCash keys,
# drop the old 4025 proxy from nginx, then write a raw evidence file (no secrets).
TS=$(date +%Y%m%d-%H%M%S); E=/root/backend/.env; mkdir -p /var/lib/orbit; chmod 700 /var/lib/orbit
echo "=================== FIX72 ==================="
echo "### 1) alert command (Telegram + e-mail)"
echo "aliaaofffi0@gmail.com" > /root/orbit-alert-email; chmod 600 /root/orbit-alert-email
cat > /usr/local/sbin/orbit-alert <<'A'
#!/bin/bash
# usage: orbit-alert "message"   — sends to Telegram and e-mail; never prints secrets
MSG="$*"; E=/root/backend/.env; tg=no; em=no
T=$(grep -m1 '^TELEGRAM_BOT_TOKEN=' $E | cut -d= -f2- | tr -d '\r"'); C=$(grep -m1 '^TELEGRAM_CHAT_ID=' $E | cut -d= -f2- | tr -d '\r"')
if [ -n "$T" ] && [ -n "$C" ]; then
  r=$(printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$T" | curl -s -m 15 -o /dev/null -w '%{http_code}' -K - --data-urlencode "chat_id=$C" --data-urlencode "text=⚠️ Orbit: $MSG")
  [ "$r" = "200" ] && tg=yes; fi
TO=$(cat /root/orbit-alert-email 2>/dev/null)
if [ -n "$TO" ]; then cd /root/backend && MSG="$MSG" TO="$TO" timeout 30 node -e '
const fs=require("fs");const env={};for(const l of fs.readFileSync(".env","utf8").split("\n")){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m)env[m[1]]=m[2].replace(/^"|"$/g,"").trim();}
const t=require("nodemailer").createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT||587),secure:env.SMTP_SECURE==="true",auth:{user:env.SMTP_USER,pass:env.SMTP_PASS}});
t.sendMail({from:env.SMTP_FROM||env.SMTP_USER,to:process.env.TO,subject:"⚠️ Orbit server alert",text:process.env.MSG+"\n\n"+new Date().toISOString()}).then(()=>process.exit(0)).catch(()=>process.exit(1));' >/dev/null 2>&1 && em=yes; fi
echo "$(date '+%F %T') telegram=$tg email=$em : $MSG" >> /var/log/orbit-alerts.log
echo "telegram=$tg email=$em"
A
chmod 700 /usr/local/sbin/orbit-alert
echo "  test alert: $(/usr/local/sbin/orbit-alert 'تجربة تنبيه من السيرفر. إذا وصلتج هاي الرسالة فالتنبيهات شغّالة.')"
echo "### 2) watchers that call the alert"
cat > /usr/local/sbin/orbit-health-watch <<'H'
#!/bin/bash
S=/var/lib/orbit/health; c=$(curl -s -o /dev/null -m 10 -w '%{http_code}' https://orbitiraq.com/api/health)
if [ "$c" = "200" ]; then [ -f $S.alerted ] && /usr/local/sbin/orbit-alert "رجع الموقع يشتغل (health 200)" >/dev/null; rm -f $S.count $S.alerted; exit 0; fi
n=$(( $(cat $S.count 2>/dev/null || echo 0) + 1 )); echo $n > $S.count
if [ $n -ge 2 ] && [ ! -f $S.alerted ]; then /usr/local/sbin/orbit-alert "الموقع ما يستجيب: health=$c (فحصين متتاليين)" >/dev/null; touch $S.alerted; fi
H
chmod 700 /usr/local/sbin/orbit-health-watch
cat > /usr/local/sbin/orbit-readiness-watch <<'R'
#!/bin/bash
o=$(bash /root/orbit-readiness-check.sh 2>&1); f=$(echo "$o" | grep -o 'FAILED: [0-9]*' | grep -o '[0-9]*')
[ "${f:-1}" != "0" ] && /usr/local/sbin/orbit-alert "فحص الجاهزية اليومي فيه فشل: $(echo "$o" | grep '^FAIL' | head -3 | tr '\n' ' ')" >/dev/null
exit 0
R
chmod 700 /usr/local/sbin/orbit-readiness-watch
cat > /root/orbit-offsite/hourly-db-upload.sh <<'U'
#!/bin/bash
# Every hour: newest database copy to Google Drive (encrypted), keep 48 hours there -> at most ~1 hour of data lost even if the server is lost.
B=$(ls -1t /root/orbit-backups/db/*.gz 2>/dev/null | head -1); S=/var/lib/orbit/hourly
if [ -n "$B" ] && rclone copy "$B" orbitcrypt:hourly/ --retries 3 >/dev/null 2>&1; then
  rclone delete orbitcrypt:hourly/ --min-age 48h >/dev/null 2>&1; date +%s > /root/orbit-offsite/last-hourly-ok; rm -f $S.fail; echo "$(date '+%F %T') OK hourly $(basename "$B")"
else n=$(( $(cat $S.fail 2>/dev/null || echo 0) + 1 )); echo $n > $S.fail; echo "$(date '+%F %T') FAIL hourly ($n)"
  [ $n -eq 3 ] && /usr/local/sbin/orbit-alert "فشل رفع نسخة قاعدة البيانات الساعية إلى Drive ثلاث مرات متتالية" >/dev/null; fi
U
chmod 700 /root/orbit-offsite/hourly-db-upload.sh
cat > /etc/cron.d/orbit-offsite <<'C'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
HOME=/root
30 4 * * * root /root/orbit-offsite/offsite-upload.sh >> /var/log/orbit-offsite.log 2>&1 || /usr/local/sbin/orbit-alert "فشل الرفع اليومي إلى Google Drive" >/dev/null
35 * * * * root /root/orbit-offsite/hourly-db-upload.sh >> /var/log/orbit-offsite.log 2>&1
C
cat > /etc/cron.d/orbit-offsite-watch <<'C'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
0 9 * * * root L=$(cat /root/orbit-offsite/last-ok 2>/dev/null || echo 0); [ $(( $(date +\%s) - L )) -gt 108000 ] && /usr/local/sbin/orbit-alert "آخر رفع يومي ناجح إلى Drive أقدم من 30 ساعة" >/dev/null
*/5 * * * * root /usr/local/sbin/orbit-health-watch
15 8 * * * root /usr/local/sbin/orbit-readiness-watch
C
chmod 644 /etc/cron.d/orbit-offsite /etc/cron.d/orbit-offsite-watch; systemctl restart cron
echo "  PASS installed (health every 5 min, readiness daily, Drive daily + hourly)"
echo "  first hourly upload: $(/root/orbit-offsite/hourly-db-upload.sh | tee -a /var/log/orbit-offsite.log)"
echo "### 3) remove unused ZainCash keys from .env (the ZainCash payment code was removed earlier)"
Z=$(grep -oE '^ZAIN[A-Z0-9_]*' $E | tr '\n' ' ')
if [ -n "$Z" ]; then cp -p $E /root/orbit-env-backups/env.before-fix72-$TS 2>/dev/null || { mkdir -p /root/orbit-env-backups; chmod 700 /root/orbit-env-backups; cp -p $E /root/orbit-env-backups/env.before-fix72-$TS; }
  chmod 600 /root/orbit-env-backups/env.before-fix72-$TS; sed -i '/^ZAIN[A-Z0-9_]*=/d' $E; chown root:orbit $E; chmod 640 $E
  pm2 restart orbit-backend --update-env >/dev/null 2>&1; for i in $(seq 1 20); do sleep 1; [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4010/api/health)" = "200" ] && break; done
  if [ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4010/api/health)" = "200" ]; then echo "  PASS removed key names: $Z(site healthy)"
  else cp -p /root/orbit-env-backups/env.before-fix72-$TS $E; chown root:orbit $E; chmod 640 $E; pm2 restart orbit-backend --update-env >/dev/null 2>&1; echo "  FAIL health — restored"; fi
else echo "  no ZAIN* keys in .env"; fi
echo "### 4) old 4025 proxy in live nginx"
NF=$(readlink -f /etc/nginx/sites-enabled/default)
if grep -q "127.0.0.1:4025" "$NF"; then cp -p "$NF" /root/nginx-default.bak-fix72-$TS
  python3 - "$NF" <<'P'
import re,sys;p=sys.argv[1];s=open(p).read()
s=re.sub(r'location /research-experts/ \{[^}]*127\.0\.0\.1:4025[^}]*\}', 'location /research-experts/ {\n        return 410;\n    }', s)
open(p,'w').write(s)
P
  if nginx -t >/dev/null 2>&1 && ! grep -q "127.0.0.1:4025" "$NF"; then systemctl reload nginx; echo "  PASS proxy to 4025 removed"; else cp -p /root/nginx-default.bak-fix72-$TS "$NF"; echo "  FAIL — restored"; fi
else echo "  PASS no proxy to 4025 in live nginx"; fi
echo "  /research-experts/ answers: $(curl -s -o /dev/null -w '%{http_code}' https://orbitiraq.com/research-experts/)"
echo
O=/root/orbit-evidence-$TS.txt
{
echo "ORBIT SERVER EVIDENCE — $(date '+%F %T %Z') — host $(hostname)"
echo; echo "## version"; echo "REVISION $(cat /root/backend/REVISION)"; echo "health: $(curl -s https://orbitiraq.com/api/health | head -c 300)"
echo; echo "## free -h"; free -h
echo; echo "## df -h /"; df -h /
echo; echo "## swapon --show"; swapon --show
echo; echo "## pm2 list"; pm2 list --no-color 2>/dev/null || pm2 list
echo; echo "## settings (names only, no values)"
echo "ORBIT_ADMIN_2FA_OPTIONAL lines in live .env: $(grep -c '^ORBIT_ADMIN_2FA_OPTIONAL' $E)"
echo "ORBIT_ADMIN_2FA_OPTIONAL in pm2 environment: $(pm2 env 0 2>/dev/null | grep -c ORBIT_ADMIN_2FA_OPTIONAL)"
echo "ORBIT_ADMIN_HOSTS: $(grep '^ORBIT_ADMIN_HOSTS=' $E)"
echo "ZAIN* keys left: $(grep -c '^ZAIN' $E)"
echo "proxy to 4025 in nginx: $(grep -rc '127.0.0.1:4025' /etc/nginx/sites-enabled/ | awk -F: '{s+=$2} END{print s+0}')"
echo "staging on this server: $(pm2 jlist 2>/dev/null | grep -c '"name":"orbit-staging"') process(es), nginx: $(ls /etc/nginx/sites-enabled/ | grep -c staging) site(s)"
echo; echo "## dashboard CSP header"; curl -sI https://dashboard.orbitiraq.com/login.html | grep -i '^content-security-policy'
echo; echo "## readiness check (full)"; bash /root/orbit-readiness-check.sh 2>&1
echo; echo "## cron: /etc/cron.d/orbit-offsite"; cat /etc/cron.d/orbit-offsite
echo; echo "## cron: /etc/cron.d/orbit-offsite-watch"; cat /etc/cron.d/orbit-offsite-watch
echo; echo "## cron: /etc/cron.d/orbit-backup"; cat /etc/cron.d/orbit-backup 2>/dev/null
echo; echo "## last lines of /var/log/orbit-offsite.log"; tail -25 /var/log/orbit-offsite.log
echo; echo "## last successful daily upload: $(date -d @$(cat /root/orbit-offsite/last-ok) '+%F %T')"
echo "## last successful hourly upload: $(date -d @$(cat /root/orbit-offsite/last-hourly-ok 2>/dev/null || echo 0) '+%F %T')"
echo; echo "## Google Drive (encrypted) — full"; rclone lsl orbitcrypt:full/ | sort -k2,3
echo "## Google Drive (encrypted) — daily db"; rclone lsl orbitcrypt:db/ | sort -k2,3
echo "## Google Drive (encrypted) — hourly db"; rclone lsl orbitcrypt:hourly/ | sort -k2,3
echo; echo "## restore test from Google Drive"
RT=/root/orbit-restore-test-$TS; mkdir -p $RT; chmod 700 $RT; N=$(rclone lsf orbitcrypt:full/ | sort | tail -1)
rclone copy "orbitcrypt:full/$N" $RT/ && echo "downloaded + decrypted: $N ($(du -h $RT/$N | cut -f1))"
tar -xzf $RT/$N -C $RT root/orbit-db-snapshot/orbit.db
echo "archive holds .env: $(tar -tzf $RT/$N | grep -c '^root/backend/.env$') | nginx files: $(tar -tzf $RT/$N | grep -c '^etc/nginx/')"
node -e '
const D=require("/root/backend/node_modules/better-sqlite3");const r=new D(process.argv[1],{readonly:true}),l=new D("/root/backend/data/orbit.db",{readonly:true});
const q=(d,t)=>d.prepare("SELECT COUNT(*) n FROM "+t).get().n;
console.log("integrity of restored database: "+r.pragma("integrity_check",{simple:true}));
for(const t of ["users","courses","subscriptions","p2p_orders"])console.log(t+": restored "+q(r,t)+" | live now "+q(l,t));' "$RT/root/orbit-db-snapshot/orbit.db" 2>&1
rm -rf $RT; echo "restore test finished"
echo; echo "## alerts log"; tail -5 /var/log/orbit-alerts.log
} 2>&1 | grep -viE '(key|pass|token|secret)[a-z_]*=[^ ]{6,}' > $O
chmod 600 $O
cat $O
echo "=================== DONE (evidence saved at $O) ==================="
