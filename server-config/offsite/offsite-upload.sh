#!/bin/bash
# Daily: copy the newest full backup and the newest DB backup to Google Drive (encrypted), keep 7 days there.
set -o pipefail
echo "== $(date '+%F %T') off-site upload"
F=$(ls -1t /root/orbit-backups/full/*.tar.gz 2>/dev/null | head -1); B=$(ls -1t /root/orbit-backups/db/*.gz 2>/dev/null | head -1)
[ -n "$F" ] || { echo "FAIL no full backup found"; exit 1; }
rclone copy "$F" orbitcrypt:full/ --retries 5 && echo "OK full $(basename "$F")" || { echo "FAIL upload full"; exit 1; }
[ -n "$B" ] && { rclone copy "$B" orbitcrypt:db/ --retries 5 && echo "OK db $(basename "$B")" || echo "FAIL upload db"; }
rclone delete orbitcrypt:full/ --min-age 8d >/dev/null 2>&1; rclone delete orbitcrypt:db/ --min-age 8d >/dev/null 2>&1
echo "drive now holds: $(rclone lsf orbitcrypt:full/ 2>/dev/null | wc -l) full backups"
date +%s > /root/orbit-offsite/last-ok
