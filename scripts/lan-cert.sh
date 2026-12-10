#!/bin/sh
# A self-signed certificate for this Mac's Wi-Fi address, so an iPad can use the mic (browsers only allow it over https).
# Remade when the address changes. Lives in .cert/, which git ignores.
set -e
cd "$(dirname "$0")/.."
ip=$(ipconfig getifaddr en0 || ipconfig getifaddr en1)
mkdir -p .cert
if [ ! -f .cert/cert.pem ] || ! grep -qx "$ip" .cert/ip 2>/dev/null; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=sysdesign-sim" \
    -addext "subjectAltName=IP:$ip,DNS:localhost" -keyout .cert/key.pem -out .cert/cert.pem 2>/dev/null
  echo "$ip" > .cert/ip
fi
echo ""
echo "  On your iPad (same Wi-Fi), open:  https://$ip:5273"
echo "  Safari warns the certificate isn't trusted: Show Details → visit this website. That's this Mac's own certificate."
echo ""
