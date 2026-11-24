#!/bin/bash
# Run once from your own Terminal (the Hermes gateway isn't allowed to install LaunchAgents):
#   bash ~/projects/scroll-video-sites/studio/install.sh
# Keeps the studio (:4512) and the live site (:4510) running across restarts.
set -e
cd "$(dirname "$0")"
PLIST=~/Library/LaunchAgents/com.erictweng.amy-studio.plist
launchctl bootout gui/$(id -u)/com.erictweng.amy-studio 2>/dev/null || true
for p in 4510 4512; do lsof -ti tcp:$p -sTCP:LISTEN | xargs kill 2>/dev/null || true; done   # the temporary server
sleep 1
cp com.erictweng.amy-studio.plist "$PLIST"
launchctl bootstrap gui/$(id -u) "$PLIST"
sleep 3
curl -s -o /dev/null -w "live site %{http_code}\n" http://127.0.0.1:4510/model/
curl -s -o /dev/null -w "studio %{http_code} (403 = running and locked to your tailnet login)\n" http://127.0.0.1:4512/
