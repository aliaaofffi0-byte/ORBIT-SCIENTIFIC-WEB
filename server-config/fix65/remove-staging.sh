# FIX 65: remove staging from the live server (second review, point 4). Run only after the review is finished.
TS=$(date +%Y%m%d-%H%M%S); S=/root/orbit-staging-site
echo "=================== FIX 65: remove staging from this server ==================="
c() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
echo "### 1 — small archive (code + test database, no node_modules)"
if [ -d $S ]; then tar -C /root --exclude='orbit-staging-site/backend/node_modules' -czf /root/orbit-staging-archive-$TS.tar.gz orbit-staging-site 2>/dev/null && chmod 600 /root/orbit-staging-archive-$TS.tar.gz && echo "  /root/orbit-staging-archive-$TS.tar.gz ($(du -h /root/orbit-staging-archive-$TS.tar.gz | cut -f1))"; fi
echo "### 2 — stop staging processes"
for n in orbit-staging orbit-staging-mail; do pm2 delete $n >/dev/null 2>&1 && echo "  removed $n from pm2"; done; pm2 save >/dev/null 2>&1
echo "### 3 — nginx"
for l in /etc/nginx/sites-enabled/*; do f=$(readlink -f "$l"); grep -q "server_name staging" "$f" && { mkdir -p /root/orbit-pm2; cp -p "$f" /root/orbit-pm2/nginx-$(basename $f).$TS; rm -f "$l"; echo "  disabled $(basename $f)"; }; done
if nginx -t >/dev/null 2>&1; then systemctl reload nginx; echo "  nginx reloaded"; else echo "  FAIL nginx test — restoring"; for b in /root/orbit-pm2/nginx-*.$TS; do n=$(basename $b .$TS); n=${n#nginx-}; ln -sf /etc/nginx/sites-available/$n /etc/nginx/sites-enabled/$n; done; nginx -t && systemctl reload nginx; exit 1; fi
echo "### 4 — files, user, certificate"
rm -rf $S /var/www/orbit-staging /var/www/orbit-staging-acme /root/orbit-review-accounts.txt /root/orbit-pm2/orbit-staging*.config.js
certbot delete --cert-name staging.orbitiraq.com --non-interactive >/dev/null 2>&1 && echo "  staging certificate removed"
id orbit-staging >/dev/null 2>&1 && userdel orbit-staging 2>/dev/null && echo "  user orbit-staging removed"
echo "### 5 — checks"
pm2 jlist 2>/dev/null | grep -q '"name":"orbit-staging' && echo "  FAIL staging still in pm2" || echo "  PASS no staging process"
(ss -ltn | grep -qE ':(4098|2525) ') && echo "  WARN a staging port still open" || echo "  PASS staging ports closed"
[ -d $S ] && echo "  FAIL staging folder still here" || echo "  PASS staging files removed"
for u in https://orbitiraq.com/ https://dashboard.orbitiraq.com/login.html http://127.0.0.1:4010/api/health; do r=$(c $u); [ "$r" = "200" ] && echo "  PASS $u" || echo "  FAIL $u ($r)"; done
echo "### readiness"; bash /root/orbit-readiness-check.sh 2>&1 | grep -E "FAIL|PASSED|RESULT"
echo "  note: deploys skip staging when the folder is missing; the DNS records staging.* can be deleted at the domain provider"
echo "=================== FIX 65 DONE ==================="
