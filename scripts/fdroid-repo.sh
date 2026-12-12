#!/usr/bin/env bash
# Build Cellmates' own F-Droid repo from release APKs.
#
#   scripts/fdroid-repo.sh <dir with cellmates-*.apk> <site dir> <server url>
#
# Writes <site>/fdroid/repo (the repo F-Droid clients add) and
# <site>/fdroid/index.html + icon.png (how to add it); the Worker serves
# <site>/fdroid as <server>/fdroid/ from R2. The index is signed with the app's release key (the VS_*
# secrets from scripts/make-signing-key.sh), so the repo fingerprint is the
# APK signer's. Needs fdroidserver and keytool on PATH.
set -euo pipefail
apks="$(realpath "$1")" site="$(realpath -m "$2")" url="${3%/}"
root="$(cd "$(dirname "$0")/.." && pwd)"
: "${VS_KEYSTORE_B64:?}" "${VS_KEYSTORE_PASSWORD:?}" "${VS_KEY_ALIAS:?}" "${VS_KEY_PASSWORD:?}"

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp -r "$root/fdroid/metadata" "$work/"
mkdir -p "$work/repo/icons"
cp "$apks"/cellmates-*.apk "$work/repo/"
rm -f "$work/repo/cellmates.apk"
cp "$root/packages/app/assets/icon.png" "$work/cellmates.png"
(umask 077 && printf '%s' "$VS_KEYSTORE_B64" | base64 -d > "$work/keystore.p12")

cat > "$work/config.yml" <<CONFIG
repo_url: $url/fdroid/repo
repo_name: Cellmates
repo_description: >-
  Cellmates, variant sudoku solved together. Built and signed by the
  project's CI from https://github.com/hzmmohamed/variant-sudoku.
repo_icon: cellmates.png
archive_older: 0
keystore: keystore.p12
repo_keyalias: $VS_KEY_ALIAS
keystorepass: {env: VS_KEYSTORE_PASSWORD}
keypass: {env: VS_KEY_PASSWORD}
CONFIG
chmod 600 "$work/config.yml"

(cd "$work" && fdroid update --pretty)

fp="$(keytool -list -v -keystore "$work/keystore.p12" -storepass "$VS_KEYSTORE_PASSWORD" -alias "$VS_KEY_ALIAS" \
  | sed -n 's/^.*SHA256: *//p' | head -1 | tr -d ':' | tr 'A-F' 'a-f')"
[ -n "$fp" ] || { echo "no fingerprint" >&2; exit 1; }
rm -f "$work/keystore.p12"

mkdir -p "$site/fdroid"
rm -rf "$site/fdroid/repo"
cp -r "$work/repo" "$site/fdroid/repo"
add="$url/fdroid/repo?fingerprint=$fp"
sed -e "s|@ADD@|$add|g" -e "s|@FP@|$fp|g" -e "s|@REPO@|$url/fdroid/repo|g" "$root/fdroid/index.html" > "$site/fdroid/index.html"
cp "$root/packages/app/assets/icon.png" "$site/fdroid/icon.png"
echo "F-Droid repo: $add"
