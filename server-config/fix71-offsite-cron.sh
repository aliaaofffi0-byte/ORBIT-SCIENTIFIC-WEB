#!/bin/bash
# fix71: make the daily Google Drive upload run every day (cron.d with its own log), upload now, prove it.
echo "=================== FIX71 ==================="
echo "### before"
echo "  root crontab line: $(crontab -l 2>/dev/null | grep -c offsite-upload)"
echo "  cron service: $(systemctl is-active cron)"
echo "  upload script present: $([ -x /root/orbit-offsite/offsite-upload.sh ] && echo yes || echo NO)"
echo "  rclone remote: $(rclone listremotes 2>/dev/null | grep -c '^orbitcrypt:')"
tail -5 /var/log/orbit-offsite.log 2>/dev/null | sed 's/^/  old log: /'
echo "### install as a system cron job (04:30 every day, after the 03:41 full backup)"
( crontab -l 2>/dev/null | grep -v orbit-offsite/offsite-upload.sh ) | crontab -
cat > /etc/cron.d/orbit-offsite <<'C'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
HOME=/root
30 4 * * * root /root/orbit-offsite/offsite-upload.sh >> /var/log/orbit-offsite.log 2>&1
C
chmod 644 /etc/cron.d/orbit-offsite; systemctl restart cron
echo "  PASS installed: $(cat /etc/cron.d/orbit-offsite | tail -1)"
echo "### alarm if an upload is missed (checked 09:00 daily, written to the readiness log)"
cat > /etc/cron.d/orbit-offsite-watch <<'C'
0 9 * * * root L=$(cat /root/orbit-offsite/last-ok 2>/dev/null || echo 0); [ $(( $(date +\%s) - L )) -gt 108000 ] && echo "$(date '+\%F \%T') FAIL off-site upload older than 30h" >> /var/log/orbit-offsite.log
C
chmod 644 /etc/cron.d/orbit-offsite-watch
echo "### upload now (same command cron runs)"
HOME=/root /root/orbit-offsite/offsite-upload.sh 2>&1 | tee -a /var/log/orbit-offsite.log | sed 's/^/  /'
echo "### after"
echo "  last successful upload: $(date -d @$(cat /root/orbit-offsite/last-ok 2>/dev/null || echo 0) '+%F %T')"
rclone lsl orbitcrypt:full/ 2>/dev/null | sort -k2,3 | sed 's/^/  drive full: /'
rclone lsl orbitcrypt:db/ 2>/dev/null | sort -k2,3 | tail -2 | sed 's/^/  drive db: /'
echo "=================== DONE ==================="
