#!/usr/bin/env bash
# auto-publish.sh — run ON THE PI from cron. Publishes the newest successful
# Windows build on rebuild-v2, but only when its version is newer than what
# vea-web/releases already serves. Cheap when there is nothing to do: one
# `gh run list`, one `git fetch`, no downloads, no containers.
#
# It works from its own clone (default ~/.local/share/vea/publisher), kept at
# origin/rebuild-v2, so it never touches the checkout people develop in.
#
#   crontab:  */10 * * * * $HOME/.local/share/vea/publisher/scripts/auto-publish.sh
#   log:      ~/.local/state/vea/auto-publish.log
#
# Env: VEA_RELEASES (default ~/apps/church/vea-web/releases).
set -euo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"

repo=alejandronepro/vea
branch=rebuild-v2
clone="${VEA_PUBLISHER_CLONE:-$HOME/.local/share/vea/publisher}"
export VEA_RELEASES="${VEA_RELEASES:-$HOME/apps/church/vea-web/releases}"
state="$HOME/.local/state/vea"
log="$state/auto-publish.log"
mkdir -p "$state"

# One run at a time; a publish can outlast the 10-minute interval.
exec 9>"$state/auto-publish.lock"
flock -n 9 || exit 0

say() { echo "$(date '+%F %T') $*" >> "$log"; }
# Keep the log small.
[ -f "$log" ] && [ "$(wc -l < "$log")" -gt 2000 ] && tail -n 1000 "$log" > "$log.tmp" && mv "$log.tmp" "$log"

git_() { git -C "$clone" -c credential.helper='!gh auth git-credential' "$@"; }

read -r run sha < <(gh run list -R "$repo" -w windows.yml -b "$branch" -s success -L 1 \
  --json databaseId,headSha -q '.[0] | "\(.databaseId) \(.headSha)"') || { say "ERROR gh run list failed"; exit 1; }
[ -n "${run:-}" ] || exit 0

# Same run as last time: nothing to check. Quiet, so the log only shows events.
[ "$(cat "$state/last-run" 2>/dev/null)" = "$run" ] && exit 0

if [ ! -d "$clone/.git" ]; then
  mkdir -p "$(dirname "$clone")"
  git -c credential.helper='!gh auth git-credential' clone -q -b "$branch" "https://github.com/$repo.git" "$clone"
fi
git_ fetch -q origin "$branch"
git_ checkout -q -B "$branch" "origin/$branch"
git_ reset -q --hard "origin/$branch"

ci_version="$(git_ show "$sha:package.json" | sed -n 's/^[[:space:]]*"version":[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)"
live_version="$(sed -n 's/^version:[[:space:]]*//p' "$VEA_RELEASES/latest.yml" 2>/dev/null | tr -d "'\"")"

# Publish only if CI's version sorts strictly above the live one.
newest="$(printf '%s\n%s\n' "$ci_version" "${live_version:-0}" | sort -V | tail -1)"
if [ "$ci_version" = "${live_version:-}" ] || [ "$newest" != "$ci_version" ]; then
  say "skip run $run: version $ci_version, live is ${live_version:-none}"
  echo "$run" > "$state/last-run"
  exit 0
fi

say "publishing $ci_version from run $run (live was ${live_version:-none})"
if nice -n 10 ionice -c3 "$clone/scripts/publish-from-ci.sh" "$run" >> "$log" 2>&1; then
  say "OK published $ci_version"
  echo "$run" > "$state/last-run"
else
  say "ERROR publishing $ci_version from run $run failed; will retry next run"
  exit 1
fi
