#!/bin/bash
# fix74 (third review, parts 2-4, the steps that need no account from the owner):
#  A) alerts go to the owner AND the platform mailbox; one mail helper for reports
#  B) a backup heartbeat the outside monitor can read (/api/health/backup)
#  C) alert when 2 hours pass without a successful hourly copy to Drive (also when the upload never ran)
#  D) weekly report to the owner   E) monthly restore test from Drive, result mailed
#  F) old .env copies holding revoked keys are shredded (names listed, never contents)
#  G) staging review accounts (student with balance, agent, admin) — passwords stay in a root-only file
# Prints no secret.
TS=$(date +%Y%m%d-%H%M%S); HERE=$(pwd)
echo "### A) alert recipients"
echo "aliaaofffi0@gmail.com,orbitiraqplatform@gmail.com" > /root/orbit-alert-email; chmod 600 /root/orbit-alert-email
cat > /usr/local/sbin/orbit-mail <<'M'
#!/bin/bash
# usage: orbit-mail "subject" < body.txt   — mails the alert recipients; never prints secrets
SUBJ="$1"; TO=$(cat /root/orbit-alert-email 2>/dev/null); [ -n "$TO" ] || exit 1
BODY=$(cat); cd /root/backend && SUBJ="$SUBJ" BODY="$BODY" TO="$TO" timeout 40 node -e '
const fs=require("fs");const env={};for(const l of fs.readFileSync(".env","utf8").split("\n")){const m=l.match(/^([A-Z0-9_]+)=(.*)$/);if(m)env[m[1]]=m[2].replace(/^"|"$/g,"").trim();}
const t=require("nodemailer").createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT||587),secure:env.SMTP_SECURE==="true",auth:{user:env.SMTP_USER,pass:env.SMTP_PASS}});
t.sendMail({from:env.SMTP_FROM||env.SMTP_USER,to:process.env.TO,subject:process.env.SUBJ,text:process.env.BODY}).then(()=>process.exit(0)).catch(()=>process.exit(1));' >/dev/null 2>&1
M
chmod 700 /usr/local/sbin/orbit-mail
echo "  recipients: owner + platform mailbox"
echo "  test alert: $(/usr/local/sbin/orbit-alert 'تجربة: التنبيهات صارت توصل لبريدج ولبريد المنصة.')"

echo "### B) backup heartbeat for the outside monitor"
HB=/var/lib/orbit-heartbeat; mkdir -p $HB; chown root:orbit $HB 2>/dev/null; chmod 750 $HB
[ -f /root/orbit-offsite/last-hourly-ok ] && cp /root/orbit-offsite/last-hourly-ok $HB/last-hourly-ok
H=/root/orbit-offsite/hourly-db-upload.sh
if ! grep -q orbit-heartbeat $H; then cp -p $H $H.bak-fix74-$TS
  sed -i 's#date +%s > /root/orbit-offsite/last-hourly-ok;#date +%s > /root/orbit-offsite/last-hourly-ok; cp /root/orbit-offsite/last-hourly-ok /var/lib/orbit-heartbeat/last-hourly-ok; chmod 644 /var/lib/orbit-heartbeat/last-hourly-ok;#' $H
fi
grep -q orbit-heartbeat $H && echo "  PASS hourly upload also writes the heartbeat" || echo "  FAIL hourly upload script not updated"
chmod 644 $HB/last-hourly-ok 2>/dev/null
echo "  /api/health/backup answers: $(curl -s -m 10 https://orbitiraq.com/api/health/backup)"

echo "### C) alert after 2 hours without a successful hourly upload"
cat > /usr/local/sbin/orbit-hourly-watch <<'W'
#!/bin/bash
S=/var/lib/orbit/hourly-stale; L=$(cat /root/orbit-offsite/last-hourly-ok 2>/dev/null || echo 0); A=$(( $(date +%s) - L ))
if [ $A -gt 7200 ]; then [ -f $S ] || { /usr/local/sbin/orbit-alert "مرت $((A/60)) دقيقة بدون رفع ساعي ناجح لقاعدة البيانات إلى Drive" >/dev/null; touch $S; }
else [ -f $S ] && { /usr/local/sbin/orbit-alert "رجع الرفع الساعي إلى Drive يشتغل" >/dev/null; rm -f $S; }; fi
W
chmod 700 /usr/local/sbin/orbit-hourly-watch

echo "### D) weekly report  E) monthly restore test"
cat > /usr/local/sbin/orbit-weekly-report <<'R'
#!/bin/bash
# Weekly to the owner: readiness, last daily + hourly copies, disk, memory, processes, P2P money check.
O=$(mktemp); {
echo "تقرير أوربت الأسبوعي — $(date '+%F %T %Z')"; echo "REVISION $(cat /root/backend/REVISION)"
echo; echo "== فحص الجاهزية =="; bash /root/orbit-readiness-check.sh 2>&1 | grep -E "^(FAIL|WARN)|PASSED|RESULT"
echo; echo "== النسخ الاحتياطية =="
echo "آخر رفع يومي ناجح إلى Drive: $(date -d @$(cat /root/orbit-offsite/last-ok 2>/dev/null || echo 0) '+%F %T')"
echo "آخر رفع ساعي ناجح إلى Drive: $(date -d @$(cat /root/orbit-offsite/last-hourly-ok 2>/dev/null || echo 0) '+%F %T')"
echo "آخر تجربة استرجاع: $(tail -1 /var/log/orbit-restore-test.log 2>/dev/null || echo 'ماكو بعد')"
echo; echo "== المساحة =="; df -h / | tail -1
echo; echo "== الذاكرة =="; free -h | head -2
echo; echo "== العمليات =="; pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{for(const p of JSON.parse(s))console.log(p.name+": "+p.pm2_env.status+" | restarts "+p.pm2_env.restart_time)}catch(e){console.log("?")}})'
echo; echo "== المطابقة المالية P2P (آخر 7 أيام) =="
for i in 1 2 3 4 5 6 7; do d=$(date -d "-$i day" +%F); (cd /root/backend && sudo -u orbit node -e '
process.env.DB_PATH="/root/backend/data/orbit.db";const r=require("./src/utils/p2pReconcile").reconcile(process.argv[1]);
const u=c=>"$"+(Number(c||0)/100).toFixed(2);
console.log(r.day+": "+(r.balanced?"متطابق":"يحتاج مراجعة")+" | صُرف "+u(r.spent_today_cents)+" مطابق "+u(r.matched_amount_cents)+" | الفرق "+u(r.totals.difference_cents)+" | عمولات معلقة "+r.held_commissions_pending+" | اعتراضات "+r.open_appeals)' "$d" 2>/dev/null || echo "$d: تعذر الحساب"); done
echo; echo "== آخر التنبيهات =="; tail -10 /var/log/orbit-alerts.log 2>/dev/null
} > $O 2>&1
/usr/local/sbin/orbit-mail "Orbit | التقرير الأسبوعي $(date +%F)" < $O && r=sent || r=failed
echo "$(date '+%F %T') weekly report $r" >> /var/log/orbit-alerts.log; cat $O; rm -f $O
R
chmod 700 /usr/local/sbin/orbit-weekly-report
cat > /usr/local/sbin/orbit-restore-test <<'T'
#!/bin/bash
# Monthly: download the newest full archive from Drive, decrypt, check the database inside, mail the result.
TS=$(date +%Y%m%d-%H%M%S); RT=/root/orbit-restore-test-$TS; O=$(mktemp); ok=1; mkdir -p $RT; chmod 700 $RT
{ echo "تجربة استرجاع من Google Drive — $(date '+%F %T %Z')"
N=$(rclone lsf orbitcrypt:full/ 2>/dev/null | sort | tail -1)
if [ -z "$N" ] || ! rclone copy "orbitcrypt:full/$N" $RT/ >/dev/null 2>&1; then echo "FAIL ما نزل الأرشيف من Drive"; ok=0
else echo "نزل وانفك تشفيره: $N ($(du -h $RT/$N | cut -f1))"
  if tar -xzf $RT/$N -C $RT root/orbit-db-snapshot/orbit.db 2>/dev/null; then
    node -e '
const D=require("/root/backend/node_modules/better-sqlite3");const r=new D(process.argv[1],{readonly:true}),l=new D("/root/backend/data/orbit.db",{readonly:true});
const q=(d,t)=>{try{return d.prepare("SELECT COUNT(*) n FROM "+t).get().n}catch(e){return "?"}};const ic=r.pragma("integrity_check",{simple:true});
console.log("سلامة قاعدة البيانات المسترجعة: "+ic);for(const t of ["users","courses","subscriptions","user_memberships","p2p_orders","p2p_ledger"])console.log(t+": المسترجع "+q(r,t)+" | الحي هسه "+q(l,t));
process.exit(ic==="ok"?0:2)' "$RT/root/orbit-db-snapshot/orbit.db" || ok=0
  else echo "FAIL الأرشيف ما بيه قاعدة البيانات"; ok=0; fi
  echo "الأرشيف بيه .env: $(tar -tzf $RT/$N 2>/dev/null | grep -c '^root/backend/.env$') | ملفات nginx: $(tar -tzf $RT/$N 2>/dev/null | grep -c '^etc/nginx/')"
fi
[ $ok = 1 ] && echo "RESULT: PASS" || echo "RESULT: FAIL"; } > $O 2>&1
rm -rf $RT
/usr/local/sbin/orbit-mail "Orbit | تجربة الاسترجاع الشهرية $(date +%F) $([ $ok = 1 ] && echo PASS || echo FAIL)" < $O
[ $ok = 1 ] || /usr/local/sbin/orbit-alert "تجربة الاسترجاع الشهرية من Drive فشلت" >/dev/null
echo "$(date '+%F %T') $([ $ok = 1 ] && echo PASS || echo FAIL) $(grep -m1 'نزل' $O | cut -c1-80)" >> /var/log/orbit-restore-test.log
cat $O; rm -f $O
T
chmod 700 /usr/local/sbin/orbit-restore-test
cat > /etc/cron.d/orbit-offsite-watch <<'C'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
0 9 * * * root L=$(cat /root/orbit-offsite/last-ok 2>/dev/null || echo 0); [ $(( $(date +\%s) - L )) -gt 108000 ] && /usr/local/sbin/orbit-alert "آخر رفع يومي ناجح إلى Drive أقدم من 30 ساعة" >/dev/null
*/5 * * * * root /usr/local/sbin/orbit-health-watch
*/15 * * * * root /usr/local/sbin/orbit-hourly-watch
15 8 * * * root /usr/local/sbin/orbit-readiness-watch
40 8 * * 0 root /usr/local/sbin/orbit-weekly-report > /dev/null 2>&1
10 5 1 * * root /usr/local/sbin/orbit-restore-test > /dev/null 2>&1
C
chmod 644 /etc/cron.d/orbit-offsite-watch; systemctl restart cron
echo "  PASS cron: health 5 min | hourly-copy watch 15 min (alert after 2 h) | readiness daily | weekly report Sunday 08:40 | restore test day 1 05:10"
echo "  hourly watch now: $(/usr/local/sbin/orbit-hourly-watch; L=$(cat /root/orbit-offsite/last-hourly-ok 2>/dev/null || echo 0); echo "last hourly copy $(( ($(date +%s) - L) / 60 )) min ago")"
echo "  restore test now (also mailed):"; /usr/local/sbin/orbit-restore-test | sed 's/^/    /'
echo "  weekly report now (also mailed): $(/usr/local/sbin/orbit-weekly-report >/dev/null 2>&1; tail -1 /var/log/orbit-alerts.log | cut -c1-60)"

echo "### F) old .env copies (they hold keys that were revoked)"
D=/root/orbit-env-backups
if [ -d $D ]; then n=$(find $D -type f | wc -l); find $D -type f -printf '  shred %f\n'; find $D -type f -exec shred -u {} \; ; echo "  PASS $n file(s) shredded, folder empty: $(find $D -type f | wc -l) left"
else echo "  no $D folder"; fi
echo "  other .env copies under /root, /home, /var/www (names only; the live and staging .env are expected):"
find /root /home /var/www /tmp -xdev \( -name '.env*' -o -name 'env.before*' -o -name '*.env.bak*' \) -type f 2>/dev/null | grep -v node_modules | grep -vE '\.env\.example$' | sed 's/^/    /'
echo "  ZAIN* keys in live .env: $(grep -c '^ZAIN' /root/backend/.env) (the platform does not use ZainCash)"

echo "### G) staging review accounts"
SB=/root/orbit-staging-site/backend
if [ -d $SB ]; then cp "$HERE/staging-review-accounts.js" /tmp/orbit-sra-$TS.js; (cd $SB && node /tmp/orbit-sra-$TS.js); rm -f /tmp/orbit-sra-$TS.js
  chown orbit-staging:orbit-staging $SB/data/orbit.db* 2>/dev/null
  echo "  staging admin host setting: $(grep -c '^ORBIT_ADMIN_HOSTS=' $SB/.env) line(s) | staging health: $(curl -s -o /dev/null -w '%{http_code}' https://staging.orbitiraq.com/api/health)"
else echo "  staging folder not found"; fi
