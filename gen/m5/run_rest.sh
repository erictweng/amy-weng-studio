#!/bin/bash
cd ~/projects/scroll-video-sites
for v in dawn golden dusk night; do
  node scripts/gen.mjs bytedance/seedance-2-5 gen/m5/$v.json gen/m5/$v.mp4 --est 1.70 --note "M5 AI pass: $v, cliff+forest+mountains, film 15-25 s, 480p + 10s ref" 2>&1 | tail -4
done
node ~/.hermes/skills/creative/scroll-craft/scripts/kie.mjs probe | tail -1
