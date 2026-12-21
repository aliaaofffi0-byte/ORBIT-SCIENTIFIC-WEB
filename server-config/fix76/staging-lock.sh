#!/bin/bash
# fix76: staging stays (every update is tried there first) but only the owner can open it:
# HTTP basic auth on staging.orbitiraq.com and staging-dashboard.orbitiraq.com.
# /api/health stays open (it shows only the version) so the deploy check keeps working.
# The password is typed hidden, stored only as a hash, never printed.
C=$(grep -lE 'server_name staging\.orbitiraq\.com;' /etc/nginx/sites-enabled/* 2>/dev/null | head -1)
[ -n "$C" ] || { echo "  STOPPED: staging nginx file not found"; exit 1; }
C=$(readlink -f "$C"); H=/etc/nginx/orbit-staging.htpasswd; TS=$(date +%Y%m%d-%H%M%S)
echo "=================== FIX 76: password on staging ==================="
echo "  user name for staging: orbit"
printf "  type a NEW password for staging, then Enter: "; IFS= read -rs P1 </dev/tty; echo
printf "  type it again, then Enter: "; IFS= read -rs P2 </dev/tty; echo
[ "$P1" = "$P2" ] || { echo "  STOPPED: the two passwords differ — nothing changed"; unset P1 P2; exit 1; }
[ ${#P1} -ge 12 ] || { echo "  STOPPED: use at least 12 characters — nothing changed"; unset P1 P2; exit 1; }
unset P2
printf 'orbit:%s\n' "$(printf '%s' "$P1" | openssl passwd -apr1 -stdin)" > $H; chown root:www-data $H; chmod 640 $H
cp -p "$C" /root/nginx-staging.bak-fix76-$TS
if ! grep -q orbit-staging.htpasswd "$C"; then
  sed -i -E 's#^(server \{ listen 443 ssl; server_name (staging|staging-dashboard)\.orbitiraq\.com;)#\1\n  auth_basic "Orbit staging"; auth_basic_user_file /etc/nginx/orbit-staging.htpasswd;\n  location = /api/health { auth_basic off; proxy_pass http://127.0.0.1:4098; proxy_set_header Host $host; proxy_set_header X-Forwarded-Proto $scheme; }#' "$C"
fi
n=$(grep -c orbit-staging.htpasswd "$C")
if [ "$n" != "2" ] || ! nginx -t >/dev/null 2>&1; then cp -p /root/nginx-staging.bak-fix76-$TS "$C"; nginx -t >/dev/null 2>&1 && systemctl reload nginx; echo "  STOPPED: nginx change did not apply cleanly ($n) — restored, nothing changed"; unset P1; exit 1; fi
systemctl reload nginx; sleep 2
c() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
a() { printf 'user = "orbit:%s"\n' "$P1" | curl -s -o /dev/null -w '%{http_code}' -K - "$1"; }
r1=$(c https://staging.orbitiraq.com/); r2=$(c https://staging-dashboard.orbitiraq.com/login.html); r3=$(c https://staging.orbitiraq.com/api/health)
r4=$(a https://staging.orbitiraq.com/); r5=$(a https://staging-dashboard.orbitiraq.com/login.html); unset P1
[ "$r1" = 401 ] && echo "  PASS staging site without password: 401" || echo "  FAIL staging site without password: $r1"
[ "$r2" = 401 ] && echo "  PASS staging dashboard without password: 401" || echo "  FAIL staging dashboard without password: $r2"
[ "$r3" = 200 ] && echo "  PASS staging /api/health stays open for the deploy check: 200" || echo "  FAIL staging health: $r3"
[ "$r4" = 200 ] && echo "  PASS staging site with the password: 200" || echo "  FAIL staging site with the password: $r4"
[ "$r5" = 200 ] && echo "  PASS staging dashboard with the password: 200" || echo "  FAIL staging dashboard with the password: $r5"
echo "  live site: $(c https://orbitiraq.com/) | live dashboard: $(c https://dashboard.orbitiraq.com/login.html)"
echo "=================== FIX 76 DONE ==================="
