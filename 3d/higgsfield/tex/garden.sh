#!/bin/bash
# Kyoto spring garden textures (Eric picked the Japanese garden theme). z_image, 0.15 credits each.
cd "$(dirname "$0")"
gen(){ n=$1; shift
  higgsfield generate create z_image --prompt "$*" --aspect_ratio 1:1 --wait --json > $n.json 2>$n.err
  u=$(python3 -c "import json;d=json.load(open('$n.json'));print(d[0]['result_url'])" 2>/dev/null)
  if [ -n "$u" ]; then curl -s -o $n.src "$u"; file $n.src | cut -c1-90; else echo "FAIL $n"; tail -2 $n.err; fi; }
gen g_moss "Seamless tileable texture, top-down orthographic photo of a lush Kyoto temple moss garden carpet, vivid fresh green cushion moss with subtle lighter and darker patches, tiny sprigs, soft even overcast daylight, no shadows, no perspective, edge to edge, high detail, PBR albedo"
gen g_stone "Seamless tileable texture, flat orthographic photo of a natural weathered grey granite rock face with horizontal stratified layers, fine moss in the cracks, soft even daylight, no shadows, no perspective, edge to edge, high detail, PBR albedo"
gen g_gravel "Seamless tileable texture, top-down orthographic photo of a Japanese zen garden fine pale grey granite gravel with gently raked parallel lines, soft even daylight, no shadows, no perspective, edge to edge, high detail"
gen g_granite "Seamless tileable texture, flat orthographic photo of a smooth grey river boulder surface, speckled granite with subtle warm lichen spots, soft even daylight, no shadows, edge to edge, high detail, PBR albedo"
higgsfield account status 2>&1 | sed -E 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/<email>/g'
