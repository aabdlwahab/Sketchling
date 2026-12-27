#!/bin/bash
# Makes a signing certificate that stays on this Mac, once.
# macOS ties permissions such as Accessibility to an app's signature. Without a
# certificate every build looks like a new app and has to be allowed again.
# The key lives in its own keychain file, so the login keychain is not changed
# apart from one entry with that file's password.
set -euo pipefail
name="Sketchling Local Signing" service="app.sketchling.signing"
chain="$HOME/Library/Keychains/sketchling-signing.keychain-db"
if [ -f "$chain" ]; then echo "The certificate is already there: $chain"; exit 0; fi
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT; chmod 700 "$work"
word=$(/usr/bin/openssl rand -hex 24)
cat > "$work/form" <<F
[req]
distinguished_name=who
x509_extensions=use
prompt=no
[who]
CN=$name
[use]
basicConstraints=critical,CA:false
keyUsage=critical,digitalSignature
extendedKeyUsage=critical,codeSigning
F
/usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -config "$work/form" -keyout "$work/key" -out "$work/cert" 2>/dev/null
/usr/bin/openssl pkcs12 -export -inkey "$work/key" -in "$work/cert" -name "$name" -out "$work/both.p12" -passout "pass:$word"
security -i <<F >/dev/null
create-keychain -p $word "$chain"
set-keychain-settings "$chain"
unlock-keychain -p $word "$chain"
import "$work/both.p12" -k "$chain" -P $word -T /usr/bin/codesign
set-key-partition-list -S apple-tool:,apple:,codesign: -s -k $word "$chain"
add-generic-password -U -s $service -a keychain -l "Sketchling · signing" -w $word
F
security find-certificate -c "$name" "$chain" >/dev/null && echo "Made \"$name\" in $chain"
