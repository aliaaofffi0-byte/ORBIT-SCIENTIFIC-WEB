#!/bin/bash
# Orbit restore:  orbit-restore.sh <backup file> [full|db|site|code]
set -euo pipefail
F="${1:-}"; MODE="${2:-full}"
[ -z "$F" ] && { echo "usage: orbit-restore.sh <backup.tar.gz|.enc|.db.gz> [full|db|site|code]"; echo; echo "Full backups:"; ls -1t /root/orbit-backups/full/ 2>/dev/null | head; echo "DB backups:"; ls -1t /root/orbit-backups/db/ 2>/dev/null | head -5; exit 1; }
[ -f "$F" ] || { echo "file not found: $F"; exit 1; }
TS=$(date +%Y%m%d-%H%M%S); W=/tmp/orbit-restore-$TS; mkdir -p "$W"
if [[ "$F" == *.enc ]]; then
  echo "Type the backup password:"; openssl enc -d -aes-256-cbc -pbkdf2 -in "$F" -out "$W/b.tar.gz" || { echo "wrong password"; exit 1; }; F="$W/b.tar.gz"
fi
health() { sleep 4; code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:4010/api/courses/bioinformatics-beginner || true); echo "health: $code"; }
start_backend() {
  command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs; }
  command -v pm2 >/dev/null || npm i -g pm2
  [ -d /root/backend/node_modules ] || (cd /root/backend && npm ci --omit=dev || npm install --omit=dev)
  if pm2 describe orbit-backend >/dev/null 2>&1; then pm2 restart orbit-backend --update-env >/dev/null
  elif [ -f /root/.pm2/dump.pm2 ] && pm2 resurrect >/dev/null 2>&1 && pm2 describe orbit-backend >/dev/null 2>&1; then :
  else (cd /root/backend && pm2 start server.js --name orbit-backend >/dev/null); fi
  pm2 save --force >/dev/null 2>&1 || true
}
restore_db_file() { # $1 = sqlite file
  pm2 stop orbit-backend >/dev/null 2>&1 || true
  mkdir -p /root/backend/data
  [ -f /root/backend/data/orbit.db ] && cp /root/backend/data/orbit.db "/root/orbit-backups/orbit.db.before-restore-$TS"
  rm -f /root/backend/data/orbit.db-wal /root/backend/data/orbit.db-shm
  cp "$1" /root/backend/data/orbit.db; echo "  database restored"
}
if [[ "$F" == *.db.gz ]]; then gunzip -c "$F" > "$W/orbit.db"; restore_db_file "$W/orbit.db"; start_backend; health; echo "== DONE restore (db) =="; exit 0; fi
if [ -d /root/backend ] && [ -f /root/orbit-backup/orbit-backup.sh ]; then echo "  safety copy of current state first..."; bash /root/orbit-backup/orbit-backup.sh full pre-restore || echo "  (safety copy failed, continuing)"; fi
tar -xzf "$F" -C "$W"
cpdir() { mkdir -p "$2"; if command -v rsync >/dev/null; then rsync -a "$1/" "$2/"; else cp -a "$1/." "$2/"; fi; }
case "$MODE" in
  db)   restore_db_file "$W/root/orbit-db-snapshot/orbit.db"; start_backend ;;
  site) cpdir "$W/var/www/html" /var/www/html; cpdir "$W/var/www/orbit-dashboard" /var/www/orbit-dashboard; echo "  website files restored" ;;
  code) pm2 stop orbit-backend >/dev/null 2>&1 || true; cpdir "$W/root/backend" /root/backend; echo "  backend code + uploads restored"; start_backend ;;
  full)
    command -v nginx >/dev/null || apt-get install -y nginx
    pm2 stop orbit-backend >/dev/null 2>&1 || true
    cpdir "$W/root/backend" /root/backend
    restore_db_file "$W/root/orbit-db-snapshot/orbit.db"
    LDB=$(ls -1t /root/orbit-backups/db/*.gz 2>/dev/null | head -1)
    if [ -n "$LDB" ] && [ "$LDB" -nt "$F" ]; then echo "  newer hourly database found, applying it: $(basename "$LDB")"; gunzip -c "$LDB" > "$W/newer.db" && restore_db_file "$W/newer.db"; fi
    cpdir "$W/var/www/html" /var/www/html; cpdir "$W/var/www/orbit-dashboard" /var/www/orbit-dashboard
    cpdir "$W/etc/nginx" /etc/nginx
    [ -d "$W/etc/letsencrypt" ] && cpdir "$W/etc/letsencrypt" /etc/letsencrypt
    [ -d "$W/etc/cron.d" ] && cp -a "$W"/etc/cron.d/orbit-* /etc/cron.d/ 2>/dev/null || true
    [ -d "$W/root/orbit-backup" ] && cpdir "$W/root/orbit-backup" /root/orbit-backup
    [ -f "$W/root/.pm2/dump.pm2" ] && { mkdir -p /root/.pm2; cp -a "$W/root/.pm2/dump.pm2" /root/.pm2/; }
    [ -f "$W/root/orbit-avatar-compress.py" ] && cp -a "$W/root/orbit-avatar-compress.py" /root/
    nginx -t && systemctl reload nginx || systemctl restart nginx
    start_backend ;;
  *) echo "mode must be full|db|site|code"; exit 1 ;;
esac
rm -rf "$W"; health; echo "== DONE restore ($MODE) =="
