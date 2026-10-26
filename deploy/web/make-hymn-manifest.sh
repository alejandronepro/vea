#!/bin/sh
# Writes hymns/hymns.json: every recording and its size, which is what the app
# downloads (src/main/hymnSync.ts). Run on the server after changing ./hymns:
#   rsync -a assets/hymnal-audio/instrumental assets/hymnal-audio/cantado <server>:<dir>/hymns/
#   ssh <server> 'cd <dir> && ./make-hymn-manifest.sh'
set -eu
cd "$(dirname "$0")/hymns"
{
  printf '{"files":['
  find instrumental cantado -name '[0-9][0-9][0-9].mp3' | sort | while read -r f; do
    printf '%s{"path":"%s","size":%s}' "${sep:-}" "$f" "$(stat -c %s "$f" 2>/dev/null || stat -f %z "$f")"
    sep=,
  done
  printf ']}\n'
} > hymns.json.new
mv hymns.json.new hymns.json
# nginx runs as another user; rsync keeps the Mac's private folder modes.
chmod -R a+rX .
echo "hymns.json: $(grep -o '"path"' hymns.json | wc -l | tr -d ' ') recordings"
