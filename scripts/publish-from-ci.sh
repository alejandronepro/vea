#!/usr/bin/env bash
# publish-from-ci.sh — run ON THE PI. Takes the installer GitHub Actions built
# (.github/workflows/windows.yml, artifact "Vea-Setup", plus the Mac download
# from artifact "Vea-Mac" when that job succeeded), signs it with the key
# that lives only on the Pi, and puts it where installed copies look for
# updates (../vea-web/releases, served at https://vea.valdezapps.com/updates/).
#
#   scripts/publish-from-ci.sh            # latest successful run on main
#   scripts/publish-from-ci.sh <run-id>   # a specific run
#
# Needs gh (signed in) and Docker. Node runs in a throwaway node:20 container,
# so nothing is installed on the Pi. Key: ~/.config/vea/update-signing-key.pem
# VEA_RELEASES overrides the releases folder. scripts/auto-publish.sh runs this
# from cron whenever CI has a new version.
set -euo pipefail

repo=alejandronepro/vea
root="$(cd "$(dirname "$0")/.." && pwd)"
releases="$(cd "${VEA_RELEASES:-$root/../vea-web/releases}" && pwd)"
key="${VEA_UPDATE_KEY:-$HOME/.config/vea/update-signing-key.pem}"
[ -f "$key" ] || { echo "signing key not found at $key" >&2; exit 1; }

run="${1:-$(gh run list -R "$repo" -w windows.yml -b main -s success -L 1 --json databaseId -q '.[0].databaseId')}"
[ -n "$run" ] || { echo "no successful Windows build on main" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/release" "$work/out"
gh run download "$run" -R "$repo" -n Vea-Setup -D "$work/release"
# The Mac job may fail without failing the run; then Windows goes out alone and
# the previous Mac download stays up.
gh run download "$run" -R "$repo" -n Vea-Mac -D "$work/release" 2>/dev/null \
  || echo "No Mac build in run $run; publishing Windows only"
version="$(sed -n 's/^version:[[:space:]]*//p' "$work/release/latest.yml" | tr -d "'\"")"
echo "Signing Vea $version from run $run"

# package.json must match latest.yml; take it from the commit CI built.
sha="$(gh run view "$run" -R "$repo" --json headSha -q .headSha)"
git -C "$root" show "$sha:package.json" > "$work/package.json"
git -C "$root" show "$sha:scripts/publish-update.mjs" > "$work/publish-update.mjs"
mkdir -p "$work/scripts" && mv "$work/publish-update.mjs" "$work/scripts/"

docker run --rm --user "$(id -u):$(id -g)" \
  -v "$work:/w" -v "$key:/key.pem:ro" -e VEA_UPDATE_KEY=/key.pem -w /w \
  node:20-alpine node scripts/publish-update.mjs --out /w/out

# Installers first, manifests last, so nothing checking mid-copy sees a version
# whose file is not there yet. Then drop older installers.
exe="$(basename "$(ls "$work/out"/Vea-Setup-*.exe)")"
cp "$work/out/$exe" "$releases/$exe"
dmg=""
if [ -f "$work/out/mac.yml" ]; then
  dmg="$(basename "$(ls "$work/out"/Vea-*-mac.dmg)")"
  cp "$work/out/$dmg" "$releases/$dmg"
  cp "$work/out/mac.yml" "$releases/mac.yml.new" && mv "$releases/mac.yml.new" "$releases/mac.yml"
fi
cp "$work/out/latest.yml" "$releases/latest.yml.new" && mv "$releases/latest.yml.new" "$releases/latest.yml"
find "$releases" -maxdepth 1 -name 'Vea-Setup-*.exe' ! -name "$exe" -delete
[ -z "$dmg" ] || find "$releases" -maxdepth 1 -name 'Vea-*-mac.dmg' ! -name "$dmg" -delete
echo "Published Vea $version${dmg:+ (with the Mac download)}. Installed copies pick it up at their next check."
