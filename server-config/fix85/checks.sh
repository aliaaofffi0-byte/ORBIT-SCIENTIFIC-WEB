L=https://orbitiraq.com
H=$(curl -s $L/api/health); echo "$H" | grep -q "\"commit\":\"$(cat commit.txt)\"" && echo "  PASS /api/health shows commit $(cat commit.txt)" || echo "  WARN health: $H"
r=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Origin: $L" -H 'Content-Type: application/json' -d '{}' $L/api/content/p2p/orders); [ "$r" = "401" ] && echo "  PASS orders need sign-in (401)" || echo "  WARN orders answered $r"
