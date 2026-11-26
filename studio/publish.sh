#!/bin/bash
# Publish Amy's model page to Vercel (public site). Run by studio/server.py after every Keep / Revert, or by hand.
# Builds a small copy of what the page loads (studio/.publish/amy-weng-portfolio, not in git) and deploys it with
# the Vercel CLI under Eric's login. Nothing in the repo is changed or deleted.
#   bash studio/publish.sh          build + deploy to production
#   bash studio/publish.sh build    build only (no upload)
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/studio/.publish/amy-weng-portfolio"
mkdir -p "$OUT/model" "$OUT/live/vendor" "$OUT/live/assets"

# the model page, without the files the page never downloads (tests, generators, raw terrain heights)
rsync -a --delete \
  --exclude 'test/' --exclude 'tools/' --exclude '*.before*' --exclude '.DS_Store' \
  --exclude 'assets/height*.bin' --exclude 'assets/zones.bin' --exclude 'assets/tex/building_lm.png' \
  "$ROOT/site/model/" "$OUT/model/"
# the 3D library and the one data file the page reads from site/live (copied, never edited)
rsync -a --delete --exclude '.DS_Store' "$ROOT/site/live/vendor/" "$OUT/live/vendor/"
cp "$ROOT/site/live/assets/scene.json" "$OUT/live/assets/scene.json"
cat > "$OUT/vercel.json" <<'EOF'
{
  "cleanUrls": false,
  "trailingSlash": true,
  "redirects": [{ "source": "/", "destination": "/model/", "permanent": false }],
  "headers": [{ "source": "/(.*)", "headers": [{ "key": "Cache-Control", "value": "public, max-age=0, must-revalidate" }] }]
}
EOF
echo "built $(du -sh "$OUT" | cut -f1) at $(git -C "$ROOT" rev-parse --short HEAD)"
[ "${1:-}" = "build" ] && exit 0

if ! vercel whoami >/dev/null 2>&1; then echo "NOT_LOGGED_IN: run 'vercel login' once on the Mac mini"; exit 3; fi
cd "$OUT"
URL="$(vercel deploy --prod --yes 2>"$ROOT/studio/publish.err.log" | grep -Eo 'https://[A-Za-z0-9.-]+\.vercel\.app' | head -1)"
[ -n "$URL" ] || { tail -5 "$ROOT/studio/publish.err.log"; exit 4; }
echo "PUBLISHED $URL"
