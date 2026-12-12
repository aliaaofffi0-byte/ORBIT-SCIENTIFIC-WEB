#!/bin/bash
# fix68: boot autostart check, archive old DB copies, add 2G swap. No reboot.
TS=$(date +%Y%m%d-%H%M%S); D=/root/backend/data
echo "=================== FIX68 ==================="
echo "### 1) start after reboot"
pm2 save >/dev/null 2>&1
if systemctl is-enabled pm2-root >/dev/null 2>&1; then echo "  PASS pm2-root already enabled at boot"
else pm2 startup systemd -u root --hp /root >/dev/null 2>&1; pm2 save >/dev/null 2>&1
  systemctl is-enabled pm2-root >/dev/null 2>&1 && echo "  PASS pm2-root enabled at boot (new)" || echo "  FAIL could not enable pm2 at boot"; fi
node -e '
const d=JSON.parse(require("fs").readFileSync("/root/.pm2/dump.pm2","utf8"));
for(const p of d){const u=p.uid??p.pm2_env?.uid??p.username??"root";console.log("  saved: "+p.name+"  user="+u+"  cwd="+(p.pm_cwd||p.cwd||""))}
const b=d.find(p=>p.name==="orbit-backend");
if(!b)console.log("  FAIL orbit-backend not in saved list");
else if(String(b.uid??b.username??"")!=="orbit"&&String(b.uid)!=="999")console.log("  WARN orbit-backend saved without user orbit");
else console.log("  PASS orbit-backend will come back as user orbit");
if(d.some(p=>/research-experts|4025/.test(JSON.stringify(p))))console.log("  FAIL old market is in saved list");else console.log("  PASS old market not in saved list");
' 2>&1
echo "### 2) archive old database copies"
A=/root/orbit-db-archive/$TS; mkdir -p $A; chmod 700 /root/orbit-db-archive; n=0
for f in $D/orbit.db.backup-* $D/orbit.db.before-*; do [ -e "$f" ] || continue
  if fuser "$f" >/dev/null 2>&1; then echo "  skip (in use): $(basename $f)"; continue; fi
  mv "$f" $A/ && n=$((n+1)); done
echo "  moved $n files to $A ($(du -sh $A | cut -f1))"
ls $D | sed 's/^/  left in data: /'
curl -fsS -m 5 http://127.0.0.1:4010/api/health >/dev/null && echo "  PASS live site healthy" || echo "  FAIL live health"
echo "### 3) swap 2G"
if swapon --show | grep -q .; then echo "  swap already on"; else
  [ -f /swapfile ] || { fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none; }
  chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile; fi
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
echo 'vm.swappiness=10' > /etc/sysctl.d/99-orbit-swap.conf; sysctl -p /etc/sysctl.d/99-orbit-swap.conf >/dev/null
echo "  swap MB: $(free -m | awk '/Swap/{print $2}'), in fstab: $(grep -c '^/swapfile ' /etc/fstab)"
echo "### readiness"; bash /root/orbit-readiness-check.sh 2>&1 | grep -E "FAIL|WARN|PASSED|RESULT"
[ -f /var/run/reboot-required ] && echo "  NOTE reboot still needed (do it later, early morning)"
echo "=================== DONE ==================="
