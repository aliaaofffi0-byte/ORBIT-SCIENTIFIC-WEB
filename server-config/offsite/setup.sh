# Off-site encrypted backup to Google Drive (review H12). Step 1 of 2, runs on the server.
set -e
D=/root/orbit-offsite; mkdir -p $D; cp -f offsite-upload.sh connect.sh $D/; chmod 700 $D/*.sh
if ! command -v rclone >/dev/null; then curl -fsSL https://rclone.org/install.sh | bash >/dev/null 2>&1 || apt-get install -y rclone >/dev/null 2>&1; fi
command -v rclone >/dev/null || { echo "  FAIL rclone could not be installed"; exit 1; }
echo "  rclone $(rclone version | head -1 | awk '{print $2}') installed"
if [ ! -f $D/encryption-keys.txt ]; then
  P1=$(head -c 32 /dev/urandom | base64 | tr -d '/+=' | head -c 32); P2=$(head -c 32 /dev/urandom | base64 | tr -d '/+=' | head -c 32)
  umask 077; printf 'ORBIT off-site backup encryption keys (rclone crypt, standard filename encryption)\npassword=%s\npassword2=%s\n' "$P1" "$P2" > $D/encryption-keys.txt
fi
echo
echo "======================================================================"
echo " مفاتيح تشفير النسخ الاحتياطية — انسخيها واحفظيها بمكان آمن (مو بالمحادثة)"
echo " بدونها ما تنفتح النسخ اللي بـ Google Drive إذا راح السيرفر"
echo "----------------------------------------------------------------------"
sed -n 2,3p $D/encryption-keys.txt
echo "======================================================================"
echo
echo "الخطوة الجاية على حاسبتج (Windows):"
echo " 1) نزّلي rclone من: https://rclone.org/downloads/  (Windows - Intel/AMD 64 Bit) وفكّي الملف"
echo " 2) افتحي المجلد، اكتبي cmd بشريط العنوان واضغطي Enter، والصقي هذا السطر:"
echo
echo '   rclone authorize "drive" "eyJzY29wZSI6ImRyaXZlLmZpbGUifQ"'
echo
echo " 3) يفتح المتصفح: سجلي دخول بحساب Google اللي تريدين النسخ بيه ووافقي"
echo " 4) يطلع بالـ cmd سطر طويل يبدي بـ {\"access_token\" — انسخيه كامل"
echo " 5) ارجعي للسيرفر واكتبي:  bash /root/orbit-offsite/connect.sh '"'"'الصقي السطر هنا'"'"'"
