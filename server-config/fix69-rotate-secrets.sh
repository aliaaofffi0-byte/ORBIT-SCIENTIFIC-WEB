#!/bin/bash
# fix69: replace leaked secrets in .env. Values are typed hidden and never printed.
E=/root/backend/.env; TS=$(date +%Y%m%d-%H%M%S); B=/root/orbit-env-backups
mkdir -p $B && chmod 700 $B && cp -p $E $B/env.$TS && chmod 600 $B/env.$TS
echo "=================== FIX69 ==================="
echo "Paste each NEW value then press Enter (nothing will show on screen). Press Enter alone to skip."
changed=0
for K in OPENAI_API_KEY SMTP_PASS TELEGRAM_BOT_TOKEN BUNNY_STREAM_TOKEN_KEY; do
  printf "  new %s: " "$K"; IFS= read -rs V </dev/tty; echo
  V="$(printf '%s' "$V" | tr -d '\r\n' | sed 's/^ *//;s/ *$//')"
  if [ -z "$V" ]; then echo "    skipped"; continue; fi
  K="$K" V="$V" node -e '
    const fs=require("fs"),f="/root/backend/.env",k=process.env.K,v=process.env.V;
    let t=fs.readFileSync(f,"utf8"); const re=new RegExp("^"+k+"=.*$","m");
    t=re.test(t)?t.replace(re,()=>k+"="+v):t.replace(/\n?$/,"\n"+k+"="+v+"\n");
    fs.writeFileSync(f,t);' && { echo "    updated ($(printf '%s' "$V" | wc -c) chars)"; changed=$((changed+1)); }
done
unset V; chown root:orbit $E; chmod 640 $E
if [ $changed -gt 0 ]; then
  pm2 restart orbit-backend --update-env >/dev/null 2>&1; sleep 5
  if curl -fsS -m 5 http://127.0.0.1:4010/api/health >/dev/null; then echo "  PASS live site healthy after restart"
  else echo "  FAIL health — restoring old .env"; cp -p $B/env.$TS $E; chown root:orbit $E; chmod 640 $E; pm2 restart orbit-backend --update-env >/dev/null 2>&1; sleep 5
    curl -fsS -m 5 http://127.0.0.1:4010/api/health >/dev/null && echo "  restored, site healthy"; fi
fi
echo "  changed: $changed key(s); old copy kept at $B/env.$TS (root only)"
history -c 2>/dev/null; clear 2>/dev/null; echo "  changed: $changed key(s). screen cleared."
echo "=================== DONE ==================="
