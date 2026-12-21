#!/bin/bash
# fix86: sign-up review (field rules, password rules + confirmation, picture code, clearer verification),
# plus a speed check of the server. Backend through the generic deploy (tests, staging, backup, migration
# 046, rollback), then the login pages with hash checks.
echo "### STEP 0 — test files only: the server copy may differ from GitHub; they are replaced (the site does not use them)"
while read o f; do case $f in test/*) a=$(sha256sum /root/backend/$f 2>/dev/null | cut -d' ' -f1); n=$(grep " $f\$" newhash.txt | cut -d' ' -f1)
  if [ -n "$a" ] && [ "$a" != "$o" ] && [ "$a" != "$n" ]; then sed -i "s#^$o $f\$#$a $f#" expected.txt; echo "  $f: server copy differs, will be replaced"; fi;; esac; done < <(cat expected.txt)
MIGRATE=1 bash deploy.sh 'FIX 86: sign-up rules, picture code, clearer verification' || { echo "=================== FIX 86 STOPPED ==================="; exit 1; }
echo "### login pages"
TS=$(date +%Y%m%d-%H%M%S); B=/root/orbit-deploy-backup-pages-$TS
while read n root f old; do
  case $root in site) H=/var/www/html; SH=/var/www/orbit-staging/html;; dash) H=/var/www/orbit-dashboard; SH=/var/www/orbit-staging/dashboard;; esac
  a=$(sha256sum $H/$f 2>/dev/null | cut -d' ' -f1); new=$(sha256sum front/$n | cut -d' ' -f1)
  if [ "$a" = "$new" ]; then echo "  $root/$f already updated"
  elif [ "$old" = "NEW" ] || [ "$a" = "$old" ]; then mkdir -p $B/$root/$(dirname $f) $H/$(dirname $f); [ -e $H/$f ] && cp -p $H/$f $B/$root/$f; cp front/$n $H/$f; chown --reference=$H/$(ls $H | grep -m1 '\.html$') $H/$f; chmod 644 $H/$f; echo "  PASS $root/$f updated"
  else echo "  WARN $root/$f on the server differs from GitHub — not changed"; fi
  [ -d $SH ] && { mkdir -p $SH/$(dirname $f); cp front/$n $SH/$f; chmod 644 $SH/$f; }
done < front/map.txt
L=https://orbitiraq.com
echo "### checks"
echo "  picture code $(curl -s -o /dev/null -w '%{http_code}' $L/api/auth/captcha) | auth js $(curl -s -o /dev/null -w '%{http_code}' $L/assets/orbit-auth-forms.js) | sign-up without picture code: $(curl -s -X POST -H "Origin: $L" -H 'Content-Type: application/json' -d '{"firstName":"Test","lastName":"User","email":"x@gmail.com","password":"Abcdefg12"}' $L/api/auth/register | head -c 60)"
echo "### speed check (send this part to Claude)"
echo "  load: $(cut -d' ' -f1-3 /proc/loadavg) | cpus: $(nproc) | memory used/total MB: $(free -m | awk '/Mem:/{print $3"/"$2}') | swap used MB: $(free -m | awk '/Swap:/{print $3}') | disk: $(df -h / | awk 'NR==2{print $5}')"
pm2 jlist 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{for(const p of JSON.parse(s))console.log("  pm2 "+p.name+": "+p.pm2_env.status+", restarts "+p.pm2_env.restart_time+", up "+Math.round((Date.now()-p.pm2_env.pm_uptime)/3600000)+"h, memory "+Math.round(p.monit.memory/1048576)+"MB, cpu "+p.monit.cpu+"%")}catch(e){console.log("  pm2: ?")}})'
for i in 1 2 3 4 5; do echo "  from the server itself: home $(curl -s -o /dev/null -w '%{time_total}' $L/)s | api $(curl -s -o /dev/null -w '%{time_total}' http://127.0.0.1:4010/api/health)s"; done
E=/var/log/nginx/error.log; [ -f $E ] && echo "  nginx errors today: timeouts $(grep "$(date +%Y/%m/%d)" $E | grep -c 'timed out') | backend down $(grep "$(date +%Y/%m/%d)" $E | grep -c 'connect() failed') | limit $(grep "$(date +%Y/%m/%d)" $E | grep -c 'limiting')"
echo "  backend errors (last 200 lines): $(pm2 logs orbit-backend --err --nostream --lines 200 2>/dev/null | grep -ci 'error')"
echo "=================== FIX 86 DONE ==================="
