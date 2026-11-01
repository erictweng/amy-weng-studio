#!/bin/bash
cd ~/projects/scroll-video-sites
for t in 0 7 13 20 22.5; do
  node scripts/gen.mjs seedream/5-pro-image-to-image gen/m7/kf_$t.json gen/m7/kf_real_$t.png --est 0.07 --note "M7 Kling test keyframe: day t=$t s" 2>&1 | tail -2
done
node ~/.hermes/skills/creative/scroll-craft/scripts/kie.mjs probe | tail -1
