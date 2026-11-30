#!/usr/bin/env bash
# Signs a built Vea.app so macOS remembers what the operator allowed.
#
#   scripts/sign-mac.sh release/mac-universal/Vea.app
#
# macOS keeps "Vea may open your Downloads folder" (and Desktop, Documents,
# control of PowerPoint) against the app's code signature. electron-builder,
# with no Apple Developer ID, leaves Electron's own signature broken by the
# renaming, and a broken signature gives macOS nothing to remember: it asked
# again on every launch.
#
# With MAC_SIGN_P12 (a base64 .p12 holding a self-signed code-signing
# certificate) and MAC_SIGN_PASSWORD set, the app is signed with it, and every
# version carries the same identity, so a permission granted once survives
# updates. Without them it is signed ad hoc with a requirement that names only
# the bundle identifier, which is still a valid signature.
set -euo pipefail

app="${1:?usage: sign-mac.sh path/to/Vea.app}"
[ -d "$app" ] || { echo "sign-mac: $app not found" >&2; exit 1; }
bundle_id="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Contents/Info.plist")"

if [ -n "${MAC_SIGN_P12:-}" ]; then
  work="$(mktemp -d)"
  keychain="$work/vea-sign.keychain-db"
  kc_pass="$(uuidgen)"
  printf '%s' "$MAC_SIGN_P12" | base64 --decode > "$work/cert.p12"
  security create-keychain -p "$kc_pass" "$keychain"
  security set-keychain-settings -lut 3600 "$keychain"
  security unlock-keychain -p "$kc_pass" "$keychain"
  security import "$work/cert.p12" -k "$keychain" -P "${MAC_SIGN_PASSWORD:-}" -T /usr/bin/codesign
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$kc_pass" "$keychain" >/dev/null
  # codesign only finds identities in keychains on the search list, whatever
  # --keychain says. Put ours first, and the old list back when done.
  old_list=()
  while IFS= read -r line; do
    line="${line#"${line%%[![:space:]]*}"}"; line="${line#\"}"; line="${line%\"}"
    [ -n "$line" ] && old_list+=("$line")
  done < <(security list-keychains -d user)
  restore() {
    security list-keychains -d user -s "${old_list[@]}"
    security delete-keychain "$keychain" 2>/dev/null || true
    rm -rf "$work"
  }
  trap restore EXIT
  security list-keychains -d user -s "$keychain" "${old_list[@]}"
  identity="$(security find-identity -p codesigning "$keychain" | awk '/[0-9A-F]{40}/ { print $2; exit }')"
  [ -n "$identity" ] || { echo "sign-mac: no identity in MAC_SIGN_P12" >&2; exit 1; }
  codesign --force --deep --timestamp=none --keychain "$keychain" --sign "$identity" "$app"
else
  # Helpers and frameworks first, then the app itself with its requirement:
  # applied with --deep it would be wrong for every helper.
  codesign --force --deep --sign - "$app"
  codesign --force --sign - -r="designated => identifier \"$bundle_id\"" "$app"
fi

codesign --verify --deep --strict "$app"
codesign -d -r- "$app" 2>&1 | grep designated
