#!/bin/bash
# Higgsfield z_image texture swatches for the look comparison (0.15 credits each)
cd "$(dirname "$0")"
gen(){ n=$1; shift
  higgsfield generate create ${MODEL:-z_image} --prompt "$*" --aspect_ratio 1:1 --wait --json > $n.json 2>$n.err
  u=$(python3 -c "import json;d=json.load(open('$n.json'));print(d[0]['result_url'])" 2>/dev/null)
  if [ -n "$u" ]; then curl -s -o $n.src "$u"; file $n.src | cut -c1-90; else echo "FAIL $n"; tail -2 $n.err; fi; }
if [ -n "$ONLY2" ]; then
gen paint_wall3 "Digital painting texture, Studio Ghibli background art style, a flat cream-white painted wall filling the entire square edge to edge, uniform coverage, soft visible gouache brush strokes everywhere, very subtle warm and cool colour variation, painterly, seamless repeating texture, no objects, no light spot, no vignette"
gen paint_wood3 "Digital painting texture, Studio Ghibli background art style, horizontal wooden planks filling the entire square edge to edge, warm honey brown, wood grain suggested with loose soft painterly brush strokes, gentle colour variation between planks, hand-painted game texture, seamless repeating texture, no objects, no vignette"
else
gen concrete_real "Seamless tileable texture, flat orthographic photo of smooth board-formed architectural concrete wall, light warm grey, subtle horizontal formwork board lines and tie holes, fine pores, soft even daylight, no shadows, no perspective, high detail, PBR albedo"
gen paint_wall "Seamless tileable texture, flat scan of a hand-painted gouache wash on cold-press watercolour paper, warm cream and soft peach, visible soft broad brush strokes, gentle uneven pigment, paper grain, no objects, no shadows, illustration texture in the style of a storybook painting"
gen paint_wood "Seamless tileable texture, flat scan of hand-painted gouache wooden planks, warm honey and soft brown, painterly brush strokes following the grain, soft edges, storybook illustration, paper grain, no shadows, no perspective"
fi
higgsfield account status 2>&1 | sed -E 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/<email>/g'
