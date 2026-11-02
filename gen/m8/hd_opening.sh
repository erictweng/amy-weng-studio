#!/bin/bash
# Full-HD opening: render Blender frames 1-264 at 1920x1080 (32 samples), then rebuild the stops film
# (site/film/ai_day.mp4, 1920x1080: HD opening + AI build upscaled) and its 60 fps transition clips.
set -e
cd ~/projects/scroll-video-sites
B=/Applications/Blender.app/Contents/MacOS/Blender
HD=3d/out/variants_hd/day
( while true; do n=$(ls $HD/*.jpg 2>/dev/null | wc -l | tr -d ' '); echo "PROGRESS $(date +%H:%M) $n/264 frames"; sleep 300; done ) & MON=$!
trap "kill $MON 2>/dev/null" EXIT
$B -b 3d/hero_film.blend --python 3d/scripts/hero_variants.py -- --variant day --hd --frames $(python3 -c "print(','.join(map(str,range(1,265))))") 2>&1 | grep -E "Traceback|Error" -A5 || true
n=$(ls $HD/*.jpg | wc -l | tr -d ' '); [ "$n" -ge 264 ] || { echo "ONLY $n frames"; exit 1; }
echo "STEP film"
F=site/film/ai_day.mp4
ffmpeg -v error -y -framerate 24 -start_number 1 -i $HD/%04d.jpg -i gen/m8/world_retimed.mp4 -filter_complex \
 "[0]setsar=1,format=yuv420p[a];[1]tpad=stop_mode=clone:stop=4,scale=1920:1080:flags=lanczos,setsar=1,format=yuv420p[b];[a][b]concat=n=2:v=1,trim=end_frame=600,setpts=N/24/TB" \
 -an -c:v libx264 -preset slow -crf 17 -tune film -g 4 -keyint_min 4 -sc_threshold 0 -bf 0 -pix_fmt yuv420p -movflags +faststart $F
mk(){ N=$(python3 -c "print(round($4*60))"); R=$(python3 -c "print(($3-$2)/24/$4)"); V="trim=start_frame=$2:end_frame=$(($3+1)),setpts=(PTS-STARTPTS)/$R"; [ "$5" = 1 ] && V="$V,reverse"
  ffmpeg -v error -y -i $F -vf "$V,fps=60,tpad=stop_mode=clone:stop=4,trim=end_frame=$N,setpts=N/60/TB" -an -c:v libx264 -preset slow -crf 17 -tune film -pix_fmt yuv420p -movflags +faststart site/film/t/$1.mp4; }
mk day_01 0 143 2.0 0; mk day_12 143 263 1.2 0; mk day_21 143 263 1.2 1; mk day_23 263 599 3.33 0; mk day_32 263 599 3.33 1
# phone (720p) copies of the film and every clip
ffmpeg -v error -y -i $F -vf scale=1280:720:flags=lanczos -an -c:v libx264 -preset slow -crf 20 -g 4 -keyint_min 4 -sc_threshold 0 -bf 0 -pix_fmt yuv420p -movflags +faststart site/film/ai_day_m.mp4
for c in day_01 day_12 day_21 day_23 day_32; do ffmpeg -v error -y -i site/film/t/$c.mp4 -vf scale=1280:720:flags=lanczos -an -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart site/film/t/${c}_m.mp4; done
ffprobe -v error -count_frames -show_entries stream=nb_read_frames,width,height -of csv=p=0 $F
du -h $F site/film/t/*.mp4
echo ALL_DONE
