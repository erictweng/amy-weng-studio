#!/bin/bash
# Encode the 5 film versions for scrubbing (dense GOP) into site/film/ (gitignored; rebuild from 3d/out).
cd "$(dirname "$0")/.." && mkdir -p site/film
for v in dawn day golden dusk night; do
  ffmpeg -v error -y -i 3d/out/film_$v.mp4 -an -c:v libx264 -preset slow -crf 23 -g 4 -keyint_min 4 -sc_threshold 0 -bf 0 -pix_fmt yuv420p -movflags +faststart site/film/$v.mp4
done
ls -la site/film
