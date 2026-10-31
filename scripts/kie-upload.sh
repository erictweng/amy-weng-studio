#!/usr/bin/env bash
# Upload a local file (video or image) to kie.ai's file host and print the public URL.
#   scripts/kie-upload.sh <file>
# Why: Seedance's reference_video_urls needs a URL, and kie-job.mjs only inlines images.
set -euo pipefail
f="$1"
KEY="${KIE_AI_API_KEY:-$(grep -E '^KIE_AI_API_KEY=' "$HOME/.hermes/.env" | head -1 | cut -d= -f2-)}"
resp=$(curl -sS -X POST https://kieai.redpandaai.co/api/file-stream-upload \
  -H "Authorization: Bearer $KEY" \
  -F "file=@$f" -F "uploadPath=scroll-video-sites")
python3 -c '
import json,sys
j=json.loads(sys.argv[1]); d=j.get("data") or {}
u=d.get("downloadUrl") or d.get("fileUrl") or d.get("url")
if not u: sys.exit("upload failed: "+sys.argv[1][:300])
print(u)' "$resp"
