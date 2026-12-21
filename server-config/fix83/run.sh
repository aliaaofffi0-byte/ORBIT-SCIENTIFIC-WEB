echo "=================== FIX 83: journal issue 2026-1 ==================="
U=https://raw.githubusercontent.com/aliaaofffi0-byte/ORBIT-SCIENTIFIC-WEB/6263852f71f01a3dbf1a24cee4ee9458d86f4341/magazine/2026-1
curl -sfL -o issue.pdf $U/orbit-weekly-2026-1.pdf; curl -sfL -o cover.jpg $U/cover.jpg
echo "e0ca14c512b0ce2a41d6f561d231e6fd9f012ebb3e967f9f701bf9101153bac3  issue.pdf
a569474cc834049b4d4d92d3cef7cd4ffb3b25e626a6c450c14b907dea80a16a  cover.jpg" | sha256sum -c --quiet || { echo "  STOP: download failed or files changed — nothing changed"; exit 1; }
echo "  PASS files downloaded and checked"
M=/root/backend/uploads/magazine; mkdir -p $M/covers $M/issues
OWN=$(stat -c %U:%G /root/backend/data/orbit.db)
C=$(date +%s)000-orbit-weekly-2026-1-cover.jpg; P=$(date +%s)000-orbit-weekly-2026-1.pdf
cp cover.jpg $M/covers/$C; cp issue.pdf $M/issues/$P; chown $OWN $M $M/covers $M/issues $M/covers/$C $M/issues/$P; chmod 640 $M/covers/$C $M/issues/$P
cp /root/backend/data/orbit.db /root/orbit-db-before-fix83-$(date +%Y%m%d-%H%M%S).db 2>/dev/null
cp add-issue.js /tmp/fix83-add-issue.js; chmod 644 /tmp/fix83-add-issue.js
runuser -u ${OWN%%:*} -- node /tmp/fix83-add-issue.js /root/backend/data/orbit.db $C $P
echo "  check: featured issue $(curl -s https://orbitiraq.com/api/magazine/featured | grep -o '"issue_number":[0-9]*' | head -1) | cover $(curl -s -o /dev/null -w '%{http_code}' https://orbitiraq.com/api/magazine/issues/$(curl -s https://orbitiraq.com/api/magazine/featured | grep -o '"id":[0-9]*' | head -1 | cut -d: -f2)/cover)"
echo "=================== FIX 83 DONE ==================="
