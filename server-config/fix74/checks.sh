L=https://orbitiraq.com
H=$(curl -s $L/api/health); echo "$H" | grep -q "\"commit\":\"$(cat commit.txt)\"" && echo "  PASS /api/health shows commit $(cat commit.txt)" || echo "  WARN health: $H"
m=$(curl -s $L/api/payment-methods); echo "$m" | grep -q '"manual":false' && echo "  PASS payment methods: P2P only" || echo "  WARN payment methods: $(echo $m | head -c 120)"
for p in pay-membership pay-publish-access pay-course; do r=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Origin: $L" $L/api/content/p2p/$p); [ "$r" = "401" ] && echo "  PASS $p needs sign-in (401)" || echo "  WARN $p answered $r"; done
r=$(curl -s -o /dev/null -w '%{http_code}' $L/api/health/backup); echo "  /api/health/backup: $r (200 = hourly copy under 2 h old; 503 until the first heartbeat is written by ops.sh)"
cd /root/backend && echo "  migration 044 applied: $(sqlite3 data/orbit.db "SELECT COUNT(*) FROM schema_migrations WHERE filename LIKE '044_%'" 2>/dev/null || node -e 'const D=require("better-sqlite3");console.log(new D("data/orbit.db",{readonly:true}).prepare("SELECT COUNT(*) n FROM schema_migrations WHERE filename LIKE ?").get("044_%").n)')"
cd - >/dev/null
