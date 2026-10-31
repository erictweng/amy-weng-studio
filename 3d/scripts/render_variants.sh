#!/bin/bash
# Full render: re-render the ending plates (golden-hour light changed), then the 5 time-of-day film
# versions, then encode each version as a full 25 s film (shared opening + its world-building stretch).
# Prints a progress line every 2 min (frames done / total).
cd ~/projects/scroll-video-sites
B=/Applications/Blender.app/Contents/MacOS/Blender
VARS="dawn day golden dusk night"
PER=265; TOTAL=$((PER * 5))
LOG=3d/out/variants_render.log; : > $LOG
rm -rf 3d/out/variants 3d/out/ending/plates

( while true; do
    n=$(ls 3d/out/variants/*/*.jpg 2>/dev/null | wc -l | tr -d ' ')
    p=$(ls 3d/out/ending/plates/*.jpg 2>/dev/null | wc -l | tr -d ' ')
    echo "PROGRESS $(date +%H:%M) plates $p/55 film $n/$TOTAL ($((100 * n / TOTAL))%) current: $(tail -1 $LOG)"
    sleep 120
  done ) & TICK=$!

echo "STEP plates" >> $LOG
$B -b 3d/hero_film.blend --python 3d/scripts/ending_plates.py -- --plates 2>&1 | grep -E "rror|Traceback" >> $LOG
for v in $VARS; do
  echo "STEP $v" >> $LOG
  $B -b 3d/hero_film.blend --python 3d/scripts/hero_variants.py -- --variant $v 2>&1 | grep -E "^VARIANT|rror|Traceback" >> $LOG
done
kill $TICK

# encode: shared opening frames 1..347 from the base film + this version's 348..600
for v in $VARS; do
  d=3d/out/variants/$v; L=$d/list.txt; : > $L
  for f in $(seq -f %04g 1 347); do echo "file '../../hero/$f.jpg'" >> $L; echo "duration 0.0416667" >> $L; done
  for f in $(seq -f %04g 348 600); do echo "file '$f.jpg'" >> $L; echo "duration 0.0416667" >> $L; done
  ffmpeg -v error -y -f concat -safe 0 -i $L -r 24 -c:v libx264 -pix_fmt yuv420p -crf 23 3d/out/film_$v.mp4
done
cp 3d/out/ending/plates/* site/ending/assets/plates/
# check: each version's last frame vs its plate (mean abs diff, 0 = identical)
for pair in dawn:0700 day:1315 golden:1845 dusk:1945 night:night; do
  v=${pair%%:*}; pl=${pair##*:}
  echo "MATCH $v $(ffmpeg -v error -i 3d/out/variants/$v/0600.jpg -i 3d/out/ending/plates/$pl.jpg -filter_complex '[0][1]blend=all_mode=difference,format=gray,scale=1:1' -f rawvideo - | od -An -tu1 | tr -d ' ')"
done
ls -la 3d/out/film_*.mp4
echo DONE
