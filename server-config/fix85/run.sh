#!/bin/bash
# fix85: instructor 25% share, flat 10% referral into the Orbit balance, P2P cash-out through agents,
# "join as agent" on the home page. Backend through the generic deploy (tests, staging, backup,
# migration 045, rollback), then the site and dashboard pages with hash checks.
echo "### STEP 0 — money already in the old wallet (moved to the Orbit balance by migration 045)"
W=$(cd /root/backend && node -e 'const D=require("better-sqlite3");const d=new D("data/orbit.db",{readonly:true});const r=d.prepare("SELECT COUNT(*) n, COALESCE(SUM(balance_cents),0) s FROM wallet_balances WHERE balance_cents > 0").get();console.log(r.n+" "+r.s)')
echo "  old wallet: ${W% *} account(s), total ${W#* }"
if [ "${W% *}" != "0" ] && [ "$FIX85_WALLET_OK" != "1" ]; then echo "  STOP: there is old wallet money; send this screen to Claude before moving it"; echo "=================== FIX 85 STOPPED ==================="; exit 1; fi
MIGRATE=1 bash deploy.sh 'FIX 85: instructor share, referral into Orbit balance, P2P cash-out' || { echo "=================== FIX 85 STOPPED ==================="; exit 1; }
echo "### site and dashboard pages"
TS=$(date +%Y%m%d-%H%M%S); B=/root/orbit-deploy-backup-pages-$TS
while read n root f old; do
  case $root in site) H=/var/www/html; SH=/var/www/orbit-staging/html;; dash) H=/var/www/orbit-dashboard; SH=/var/www/orbit-staging/dashboard;; esac
  a=$(sha256sum $H/$f 2>/dev/null | cut -d' ' -f1); new=$(sha256sum front/$n | cut -d' ' -f1)
  if [ "$a" = "$new" ]; then echo "  $root/$f already updated"
  elif [ "$old" = "NEW" ] || [ "$a" = "$old" ]; then mkdir -p $B/$root/$(dirname $f) $H/$(dirname $f); [ -e $H/$f ] && cp -p $H/$f $B/$root/$f; cp front/$n $H/$f; chown --reference=$H/$(ls $H | grep -m1 '\.html$') $H/$f; chmod 644 $H/$f; echo "  PASS $root/$f updated"
  else echo "  WARN $root/$f on the server differs from GitHub — not changed"; fi
  [ -d $SH ] && { mkdir -p $SH/$(dirname $f); cp front/$n $SH/$f; chmod 644 $SH/$f; }
done < front/map.txt
echo "### checks"
L=https://orbitiraq.com; c() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
cd /root/backend && echo "  migration 045 applied: $(node -e 'const D=require("better-sqlite3");console.log(new D("data/orbit.db",{readonly:true}).prepare("SELECT COUNT(*) n FROM schema_migrations WHERE filename LIKE ?").get("045_%").n)')"; cd - >/dev/null
echo "  cash-out market $(c "$L/api/content/p2p/ads?side=buy") | wallet needs sign-in $(c $L/api/wallet/mine) | agent section $(curl -s $L/ | grep -c orbit-agent-entry) | css $(c $L/assets/orbit-agent-entry.css) | payouts js $(c https://dashboard.orbitiraq.com/assets/orbit-admin-instructor-payouts.js)"
echo "  REVISION live: $(cat /root/backend/REVISION) | health: $(curl -s $L/api/health | head -c 120)"
echo "=================== FIX 85 DONE ==================="
