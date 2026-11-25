Use only the artlist MCP tools plus curl/ls/file/sleep. Make 4 layered ledge-rock 3D models (Maine / Portland Head Light style coast: stratified metamorphic rock in flat stacked tilted layers). Reply at the end ONLY with one JSON object.

STEP 1, images: Z-Image Turbo via modelGroupId 329, aspect 1:1, 2K, 1 image each. Quote first (each must be <= 45 credits). Generate with confirmCost true, wait, download_generation, save with curl as ./<name>.png. Common suffix: ", a single isolated rock formation, the whole rock fully in frame with margin, three-quarter view from slightly above, plain light grey studio background, soft even daylight, no ground, no shadow, no water, no plants, no other objects, photoreal, high detail, PBR texture reference"
1. ledge_long — "Long low outcrop of grey-brown stratified metamorphic rock, many thin flat layers stacked and tilted about 30 degrees, sharp stepped edges, rusty ochre streaks, like the rocky shore at Portland Head Light Maine"
2. ledge_block — "Big blocky sea-cliff chunk of dark grey layered slate-like rock, flat stacked sheets with broken angular steps, tilted strata, weathered tan and rust tones on top"
3. ledge_stack — "Tall jagged sea stack of dark layered metamorphic rock, steep stacked tilted slabs, broken angular top, wave-worn base, Maine coast"
4. ledge_low — "Low flat shore ledge of grey layered rock, a few broad stepped tilted sheets, smooth wave-washed surfaces with dark wet lower edge and patches of green weed"

STEP 2, 3D: for each image, Hyper3D Rodin v2.5 Fast image-to-3D, modelGroupId 634, quality "medium", input = that image's generationId (outputIndex 0), prompt = the same description. Quote with get_generation_cost first; each must be <= 300 credits, else stop. Generate with confirmCost true, poll get_generation_status (sleep 20 between polls), download_generation (prefer GLB), save with curl as ./<name>.glb. If a status says "result unavailable", wait and re-check or use download_generation / list_generations; never regenerate something already generated.

Then get_balance.
JSON: {"images":[{"name":..,"generationId":..,"credits":..}],"models":[{"name":..,"file":..,"credits":..}],"credits_total":..,"balance":..,"notes":".."}
