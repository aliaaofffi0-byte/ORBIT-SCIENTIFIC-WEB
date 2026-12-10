# Off-site encrypted backup to Google Drive. Step 2 of 2: connect the Drive token, test, schedule.
set -e
TOKEN="$1"; D=/root/orbit-offsite
case "$TOKEN" in *access_token*) ;; *) echo "  FAIL paste the whole line that starts with {\"access_token\""; exit 1;; esac
P1=$(sed -n 's/^password=//p' $D/encryption-keys.txt); P2=$(sed -n 's/^password2=//p' $D/encryption-keys.txt)
rclone config delete orbitgdrive >/dev/null 2>&1 || true; rclone config delete orbitcrypt >/dev/null 2>&1 || true
rclone config create orbitgdrive drive scope=drive.file token="$TOKEN" --non-interactive >/dev/null
rclone config create orbitcrypt crypt remote=orbitgdrive:orbit-backups password="$(rclone obscure "$P1")" password2="$(rclone obscure "$P2")" --non-interactive >/dev/null
chmod 600 /root/.config/rclone/rclone.conf
echo "orbit off-site test $(date)" > /tmp/orbit-offsite-test.txt
rclone copy /tmp/orbit-offsite-test.txt orbitcrypt:test/ && rclone cat orbitcrypt:test/orbit-offsite-test.txt | grep -q "orbit off-site test" \
  && echo "  PASS Google Drive connected, encrypted upload and read-back work" || { echo "  FAIL test upload"; exit 1; }
rclone delete orbitcrypt:test/ >/dev/null 2>&1 || true
( crontab -l 2>/dev/null | grep -v orbit-offsite/offsite-upload.sh; echo "30 4 * * * /root/orbit-offsite/offsite-upload.sh >> /var/log/orbit-offsite.log 2>&1" ) | crontab -
echo "  daily upload scheduled 04:30 (server time)"
echo "  first upload now..."; /root/orbit-offsite/offsite-upload.sh | tail -3
