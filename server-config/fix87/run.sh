#!/bin/bash
echo "=================== FIX 87: real visitor address behind Cloudflare ==================="
F=/etc/nginx/conf.d/orbit-cloudflare-realip.conf
[ -f $F ] && cp -p $F /root/orbit-cloudflare-realip.conf.bak-$(date +%Y%m%d-%H%M%S)
cp orbit-cloudflare-realip.conf $F && chmod 644 $F
if nginx -t 2>/tmp/nginx-test.log; then systemctl reload nginx && echo "  PASS nginx accepted the setting and reloaded"
else echo "  FAIL nginx refused it — removed, nothing changed:"; tail -3 /tmp/nginx-test.log; rm -f $F; nginx -t >/dev/null 2>&1 && systemctl reload nginx; echo "=================== FIX 87 STOPPED ==================="; exit 1; fi
echo "  site $(curl -s -o /dev/null -w '%{http_code}' https://orbitiraq.com/) | api $(curl -s -o /dev/null -w '%{http_code}' https://orbitiraq.com/api/health) | dashboard $(curl -s -o /dev/null -w '%{http_code}' https://dashboard.orbitiraq.com/login.html)"
echo "  trusted Cloudflare ranges: $(grep -c set_real_ip_from $F)"
echo "=================== FIX 87 DONE ==================="
