#!/usr/bin/env bash
set -euo pipefail
ZIP="${1:-/root/ORBIT-RESEARCH-EXPERTS-COMPLETE-V1.zip}"
APP="/opt/orbit-research-experts"; STAMP="$(date +%Y%m%d-%H%M%S)"
command -v node >/dev/null; command -v npm >/dev/null; command -v unzip >/dev/null; test -f "$ZIP"
if [ -d "$APP" ]; then cp -a "$APP" "/opt/orbit-research-experts-backup-$STAMP"; fi
TMP="/tmp/ore-$STAMP"; mkdir -p "$TMP"; unzip -q "$ZIP" -d "$TMP"; SRC="$(find "$TMP" -maxdepth 2 -name package.json -printf '%h\n'|head -1)"; test -n "$SRC"
mkdir -p "$APP"; rsync -a --delete --exclude='.env' --exclude='data/' --exclude='storage/' "$SRC/" "$APP/"; mkdir -p "$APP/data" "$APP/storage/private"
if [ ! -f "$APP/.env" ]; then cp "$APP/.env.example" "$APP/.env"; SECRET="$(openssl rand -hex 48)"; PASS="$(openssl rand -base64 24|tr -d '/+='|head -c 20)"; sed -i "s/CHANGE_THIS_TO_A_LONG_RANDOM_SECRET/$SECRET/" "$APP/.env"; sed -i "s/CHANGE_THIS_STRONG_PASSWORD/$PASS/" "$APP/.env"; printf "ADMIN_EMAIL=admin@orbitiraq.com\nADMIN_PASSWORD=***" "$PASS" > /root/orbit-research-experts-admin.txt; chmod 600 /root/orbit-research-experts-admin.txt; fi
cd "$APP"; npm install --omit=dev; npm run check
command -v pm2 >/dev/null || npm i -g pm2
pm2 delete orbit-research-experts >/dev/null 2>&1 || true; pm2 start ecosystem.config.js; pm2 save
cat > /root/orbit-research-experts-nginx.conf <<'NG'
location = /research-experts { return 301 /research-experts/; }
location /research-experts/ {
 proxy_pass http://127.0.0.1:4025;
 proxy_http_version 1.1;
 proxy_set_header Host $host;
 proxy_set_header X-Real-IP $remote_addr;
 proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
 proxy_set_header X-Forwarded-Proto $scheme;
 client_max_body_size 35m;
 proxy_read_timeout 120s;
}
NG
echo "DONE"; echo "Health: curl http://127.0.0.1:4025/research-experts/health"; echo "Admin: /root/orbit-research-experts-admin.txt"; echo "Nginx: /root/orbit-research-experts-nginx.conf"
