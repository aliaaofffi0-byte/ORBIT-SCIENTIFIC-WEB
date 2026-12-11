#!/bin/bash
# Orbit backup: full | db | download
# keeps: 24 hourly DB, 7 daily full, 4 weekly, 3 monthly (weekly/monthly are hard links, no extra space)
set -euo pipefail
MODE="${1:-full}"; LABEL="${2:-}"
DEST=/root/orbit-backups; TS=$(date +%Y%m%d-%H%M%S)
mkdir -p "$DEST/full" "$DEST/db" "$DEST/weekly" "$DEST/monthly"; chmod 700 "$DEST"
dbsnap() { # $1 = output file
  node -e "
const D=require('/root/backend/node_modules/better-sqlite3');
const db=new D('/root/backend/data/orbit.db',{readonly:true});
db.backup(process.argv[1]).then(()=>{const c=new D(process.argv[1],{readonly:true});const r=c.pragma('integrity_check',{simple:true});if(r!=='ok'){console.error('INTEGRITY FAIL',r);process.exit(2)}console.log('db ok')}).catch(e=>{console.error(e);process.exit(1)});" "$1"
}
if [ "$MODE" = "db" ]; then
  F="$DEST/db/orbit-db-$TS.db"; dbsnap "$F" >/dev/null; rm -f "$F-shm" "$F-wal"; gzip -f "$F"; chmod 600 "$F.gz"; rm -f "$DEST"/db/*.db-shm "$DEST"/db/*.db-wal
  ls -1t "$DEST"/db/*.gz | tail -n +25 | xargs -r rm -f
  echo "DB backup: $F.gz"; exit 0
fi
if [ "$MODE" = "full" ]; then
  W=$(mktemp -d); mkdir -p "$W/root/orbit-db-snapshot"
  dbsnap "$W/root/orbit-db-snapshot/orbit.db"
  pm2 save --force >/dev/null 2>&1 || true
  { echo "created=$TS"; echo "label=$LABEL"; echo "host=$(hostname)"; node -v; nginx -v 2>&1; } > "$W/root/orbit-db-snapshot/MANIFEST.txt"
  NAME="orbit-full-$TS${LABEL:+-$LABEL}.tar.gz"; ODIR="$DEST/full"; [ "$LABEL" = "pre-restore" ] && ODIR="$DEST/pre-restore"; mkdir -p "$ODIR"; OUT="$ODIR/$NAME"
  LIST="root/backend var/www/html var/www/orbit-dashboard etc/nginx"
  for p in etc/letsencrypt root/.pm2/dump.pm2 root/orbit-backup root/orbit-avatar-compress.py; do [ -e "/$p" ] && LIST="$LIST $p"; done
  CR=$(cd / && ls etc/cron.d/orbit-* 2>/dev/null || true)
  tar -czf "$OUT" -C / --exclude='root/backend/node_modules' --exclude='var/www/html/_dl' --exclude='root/backend/data/orbit.db' \
      --exclude='root/backend/data/orbit.db-wal' --exclude='root/backend/data/orbit.db-shm' \
      $LIST $CR -C "$W" root/orbit-db-snapshot
  rm -rf "$W"; chmod 600 "$OUT"
  tar -tzf "$OUT" >/dev/null && echo "archive ok"
  if [ "$LABEL" = "pre-restore" ]; then ls -1t "$ODIR"/orbit-full-*.tar.gz | tail -n +2 | xargs -r rm -f
  else
    ls -1t "$ODIR"/orbit-full-*.tar.gz | tail -n +8 | xargs -r rm -f
    if [ "$(date +%u)" = "7" ] || [ -z "$(ls -A "$DEST/weekly" 2>/dev/null)" ]; then cp -l "$OUT" "$DEST/weekly/" 2>/dev/null || cp "$OUT" "$DEST/weekly/"; fi
    if [ "$(date +%d)" = "01" ] || [ -z "$(ls -A "$DEST/monthly" 2>/dev/null)" ]; then cp -l "$OUT" "$DEST/monthly/" 2>/dev/null || cp "$OUT" "$DEST/monthly/"; fi
    ls -1t "$DEST"/weekly/orbit-full-*.tar.gz 2>/dev/null | tail -n +5 | xargs -r rm -f
    ls -1t "$DEST"/monthly/orbit-full-*.tar.gz 2>/dev/null | tail -n +4 | xargs -r rm -f
  fi
  echo "FULL backup: $OUT ($(du -h "$OUT" | cut -f1))"; exit 0
fi
if [ "$MODE" = "download" ]; then
  LATEST=$(ls -1t "$DEST"/full/orbit-full-*.tar.gz | head -1)
  mkdir -p /var/www/html/_dl; chmod 755 /var/www/html/_dl
  KEY=*** rand -hex 16); PASS=*** rand -base64 18 | tr -d '/+=' | cut -c1-20)
  OUT="/var/www/html/_dl/orbit-backup-$KEY.enc"
  openssl enc -aes-256-cbc -pbkdf2 -salt -in "$LATEST" -out "$OUT" -pass "pass:$PASS"; chmod 644 "$OUT"
  echo ""
  echo "=========== DOWNLOAD (link works for 2 hours) ==========="
  echo "LINK:     https://orbitiraq.com/_dl/$(basename "$OUT")"
  echo "PASSWORD: ***"
  echo "Save the password somewhere safe. Without it the file cannot be opened."
  echo "=========================================================="
  exit 0
fi
echo "usage: orbit-backup.sh full|db|download"; exit 1
