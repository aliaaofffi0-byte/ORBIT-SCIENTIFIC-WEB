#!/bin/bash
# fix74: third review (Dr. Ibraheem, e3e5a70). Code fixes (part 1) through the generic deploy with the
# database migration 044, then the site/dashboard pages, then the server steps in ops.sh (parts 2-4).
MIGRATE=1 bash deploy.sh 'FIX 74: third review — balance payments, repeats, plans, held commissions, reconciliation' || { echo "=================== FIX 74 STOPPED ==================="; exit 1; }
echo "### site and dashboard pages"
TS=$(date +%Y%m%d-%H%M%S); B=/root/orbit-deploy-backup-pages-$TS
while read n root f old; do
  case $root in site) H=/var/www/html; SH=/var/www/orbit-staging/html;; dash) H=/var/www/orbit-dashboard; SH=/var/www/orbit-staging/dashboard;; esac
  a=$(sha256sum $H/$f 2>/dev/null | cut -d' ' -f1); new=$(sha256sum front/$n | cut -d' ' -f1)
  if [ "$a" = "$new" ]; then echo "  $root/$f already updated"
  elif [ "$old" = "NEW" ] || [ "$a" = "$old" ]; then mkdir -p $B/$root/$(dirname $f) $H/$(dirname $f); [ -e $H/$f ] && cp -p $H/$f $B/$root/$f; cp front/$n $H/$f; chown --reference=$H/$(ls $H | grep -m1 '\.html$') $H/$f; chmod 644 $H/$f; echo "  $root/$f updated"
  else echo "  WARN $root/$f on the server differs from GitHub — not changed"; fi
  [ -d $SH ] && { mkdir -p $SH/$(dirname $f); cp front/$n $SH/$f; chmod 644 $SH/$f; }
done < front/map.txt
# admin.html: only the version of one script changes (?v=1 -> ?v=2), so it is edited in place, not shipped.
for A in /var/www/orbit-dashboard/admin.html /var/www/orbit-staging/dashboard/admin.html; do [ -f $A ] || continue
  if grep -q 'orbit-admin-p2p-checks.js?v=2' $A; then echo "  $A already updated"
  elif grep -q 'orbit-admin-p2p-checks.js?v=1' $A; then cp -p $A $A.bak-fix74-$TS; sed -i 's#orbit-admin-p2p-checks.js?v=1#orbit-admin-p2p-checks.js?v=2#' $A; echo "  $A updated (script version)"
  else echo "  WARN $A has no orbit-admin-p2p-checks.js?v=1 — not changed"; fi; done
c() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
for u in https://orbitiraq.com/checkout-v3.html https://orbitiraq.com/assets/orbit-p2p-only.js https://orbitiraq.com/assets/orbit-pay-balance.js https://orbitiraq.com/publish.html https://dashboard.orbitiraq.com/login.html; do r=$(c $u); [ "$r" = "200" ] && echo "  PASS $u" || echo "  FAIL $u ($r)"; done
echo "### server steps (alerts, heartbeat, weekly report, restore test, old .env copies, staging accounts)"
bash ops.sh
echo "### version"
echo "  REVISION live:    $(cat /root/backend/REVISION)"
echo "  REVISION staging: $(cat /root/orbit-staging-site/backend/REVISION 2>/dev/null)"
echo "  health live:    $(curl -s https://orbitiraq.com/api/health | head -c 200)"
echo "  health staging: $(curl -s https://staging.orbitiraq.com/api/health | head -c 200)"
grep -q '^ORBIT_MANUAL_PAYMENTS=1' /root/backend/.env && echo "  NOTE manual payments OPEN in .env" || echo "  PASS manual payments closed in production (no ORBIT_MANUAL_PAYMENTS=1)"
echo "=================== FIX 74 DONE ==================="
