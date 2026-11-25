Use only the artlist MCP tools plus curl/ls/file/sleep. Make 4 granite rock 3D models. Reply at the end ONLY with one JSON object.

STEP 1, images: Z-Image Turbo via modelGroupId 329, aspect 1:1, 2K, 1 image each. Quote first (each must be <= 45 credits). Generate with confirmCost true, wait, download_generation, save with curl as ./<name>.png. Common suffix: ", a single isolated rock, the whole rock fully in frame with margin, three-quarter view from slightly above, plain light grey studio background, soft even daylight, no ground, no shadow, no water, no other objects, photoreal, high detail, PBR texture reference"
1. rock_tall — "Tall angular weathered grey granite boulder from the Monterey coast, broken into sharp blocky fractured faces and vertical joints, patches of orange and black lichen on top, darker wet base"
2. rock_slab — "Broad low flat-topped grey granite slab rock, roughly rectangular with chipped broken edges, a walkable flat top surface, Point Lobos coast, light lichen patches"
3. rock_split — "Large blocky grey granite coastal boulder split by deep cracks into three angular chunks, sharp edges, salt-weathered surface, orange lichen spots"
4. rock_low — "Low wide wave-worn grey granite shore rock, rounded on the sea side and fractured on top, speckled granite texture, dark wet lower half with barnacles"

STEP 2, 3D: for each image, Hyper3D Rodin v2.5 Fast image-to-3D, modelGroupId 634, quality "medium", input = that image's generationId (outputIndex 0), prompt = the same rock description. Quote with get_generation_cost first; each must be <= 300 credits, else stop. Generate with confirmCost true, then poll get_generation_status (it can take minutes; sleep 20 between polls). Then download_generation (prefer the GLB link) and save with curl as ./<name>.glb. If a status says "result unavailable", wait and re-check or try download_generation / list_generations; never regenerate something already generated.

Then get_balance.
JSON: {"images":[{"name":..,"generationId":..,"credits":..}],"models":[{"name":..,"file":..,"credits":..}],"credits_total":..,"balance":..,"notes":".."}
