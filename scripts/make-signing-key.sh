#!/usr/bin/env bash
# Create the release signing key for the Android app and store it as GitHub
# Actions secrets (VS_KEYSTORE_B64, VS_KEYSTORE_PASSWORD, VS_KEY_ALIAS,
# VS_KEY_PASSWORD). Run once, from the repo root, inside the mobile shell:
#
#   nix develop .#mobile -c scripts/make-signing-key.sh
#
# Keep the printed backup: losing the key means phones can't update the app.
set -euo pipefail
out="${HOME}/.config/variant-sudoku"
mkdir -p "$out" && chmod 700 "$out"
ks="$out/release.jks"
if [ -e "$ks" ]; then echo "already exists: $ks (delete it yourself to make a new one)"; exit 1; fi
pass="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
keytool -genkeypair -v -keystore "$ks" -alias variant-sudoku -keyalg RSA -keysize 4096 -validity 36500 \
  -storepass "$pass" -keypass "$pass" -dname "CN=Variant Sudoku" >/dev/null
printf 'VS_KEYSTORE_PASSWORD=%s\nVS_KEY_ALIAS=variant-sudoku\nVS_KEY_PASSWORD=%s\n' "$pass" "$pass" > "$out/release.properties"
chmod 600 "$ks" "$out/release.properties"
base64 -w0 "$ks" | gh secret set VS_KEYSTORE_B64
printf '%s' "$pass" | gh secret set VS_KEYSTORE_PASSWORD
printf '%s' "variant-sudoku" | gh secret set VS_KEY_ALIAS
printf '%s' "$pass" | gh secret set VS_KEY_PASSWORD
echo "key: $ks (back it up, e.g. into KeePassXC, with $out/release.properties)"
echo "GitHub secrets set: VS_KEYSTORE_B64 VS_KEYSTORE_PASSWORD VS_KEY_ALIAS VS_KEY_PASSWORD"
