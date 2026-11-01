#!/bin/bash
cd ~/projects/scroll-video-sites
for v in dawn golden dusk night; do
  node scripts/gen.mjs seedream/5-pro-image-to-image gen/m6/real_$v.json gen/m6/real_$v.png --est 0.07 --note "M6 realism still: $v from plate" 2>&1 | tail -3
done
