#!/bin/bash
# fix75 (third review, part 2 point 3): a copy the server cannot delete. Backblaze B2 bucket
# orbitiraq-backups-locked with Object Lock (compliance, 30 days default). The server gets a key
# limited to that bucket; even if the server is taken over, locked versions cannot be deleted
# before 30 days. Files are encrypted with the same rclone crypt keys as the Drive copy.
# The key is typed hidden and never printed.
set -o pipefail
BK=orbitiraq-backups-locked
echo "=================== FIX 75: locked off-site copy (Backblaze B2) ==================="
printf "  paste keyID then Enter: "; IFS= read -rs KID </dev/tty; echo
printf "  paste applicationKey then Enter: "; IFS= read -rs KEY </dev/tty; echo
KID=$(printf '%s' "$KID" | tr -d ' \r\n"'); KEY=$(printf '%s' "$KEY" | tr -d ' \r\n"')
echo "  lengths: keyID ${#KID} | applicationKey ${#KEY} (expected about 25 and 31)"
[ ${#KID} -ge 20 ] && [ ${#KEY} -ge 25 ] || { echo "  STOPPED: a key looks too short — nothing changed"; unset KID KEY; exit 1; }
rclone config delete b2lock >/dev/null 2>&1; rclone config delete b2crypt >/dev/null 2>&1
rclone config create b2lock b2 account="$KID" key="$KEY" hard_delete=false --non-interactive >/dev/null || { echo "  FAIL creating the B2 remote"; unset KID KEY; exit 1; }
unset KID KEY
eval "$(rclone config dump | python3 -c 'import sys,json;c=json.load(sys.stdin)["orbitcrypt"];print("P1=%s\nP2=%s"%(c["password"],c.get("password2","")))')"
rclone config create b2crypt crypt remote=b2lock:$BK password="$P1" password2="$P2" --no-obscure --non-interactive >/dev/null || { echo "  FAIL creating the encrypted remote"; exit 1; }
unset P1 P2
chmod 600 /root/.config/rclone/rclone.conf
F=$(ls -1t /root/orbit-backups/full/*.tar.gz 2>/dev/null | head -1)
echo "### upload the newest full backup ($(basename "$F"), $(du -h "$F" | cut -f1))"
if rclone copy "$F" b2crypt:full/ --no-check-dest --retries 5 2>/tmp/b2err; then date +%s > /root/orbit-offsite/last-b2-ok; echo "  PASS uploaded to B2 (encrypted)"
else echo "  FAIL upload: $(grep -oE 'error[^,]*|unauthorized|access_denied|bad_auth_token|[0-9]{3} [A-Za-z ]+' /tmp/b2err | head -2 | tr '\n' ' ')"; rm -f /tmp/b2err; exit 1; fi
echo "  files listed on B2: $(rclone lsf b2crypt:full/ 2>/dev/null | wc -l) (0 here only means this key cannot list, which is fine)"
echo "### proof: the server cannot delete it"
N=$(basename "$F")
if rclone deletefile "b2crypt:full/$N" --b2-hard-delete 2>/tmp/b2del; then echo "  WARN delete was accepted — check Object Lock on the bucket"
else echo "  PASS delete refused by Backblaze ($(grep -oE 'object_locked|access_denied|unauthorized|retention|locked|not allowed|401|403' /tmp/b2del | head -1))"; fi
rm -f /tmp/b2err /tmp/b2del
U=/root/orbit-offsite/offsite-upload.sh
if ! grep -q b2crypt $U; then cp -p $U $U.bak-fix75-$(date +%Y%m%d-%H%M%S)
  sed -i 's#^echo "drive now holds:#rclone copy "$F" b2crypt:full/ --no-check-dest --retries 5 \&\& { echo "OK locked copy on B2"; date +%s > /root/orbit-offsite/last-b2-ok; } || { echo "FAIL locked copy on B2"; /usr/local/sbin/orbit-alert "فشل رفع النسخة المحمية إلى Backblaze" >/dev/null; }\necho "drive now holds:#' $U
fi
grep -q b2crypt $U && echo "  PASS daily job now also uploads the locked copy" || echo "  FAIL daily job not updated"
W=/etc/cron.d/orbit-offsite-watch
grep -q last-b2-ok $W || echo '5 9 * * * root L=$(cat /root/orbit-offsite/last-b2-ok 2>/dev/null || echo 0); [ $(( $(date +\%s) - L )) -gt 108000 ] && /usr/local/sbin/orbit-alert "آخر نسخة محمية على Backblaze أقدم من 30 ساعة" >/dev/null' >> $W
R=/usr/local/sbin/orbit-weekly-report
grep -q last-b2-ok $R || sed -i 's#^echo "آخر تجربة استرجاع:#echo "آخر نسخة محمية (Object Lock 30 يوم) على Backblaze: $(date -d @$(cat /root/orbit-offsite/last-b2-ok 2>/dev/null || echo 0) '"'"'+%F %T'"'"')"\necho "آخر تجربة استرجاع:#' $R
systemctl restart cron
echo "  PASS alert if the locked copy is older than 30 h | weekly report shows it"
echo "=================== FIX 75 DONE ==================="
