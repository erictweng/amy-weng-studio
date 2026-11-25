Use only the artlist MCP tools plus curl. Generate 5 texture images for a 3D landscape, one at a time.
Model: Z-Image Turbo via modelGroupId 329, aspect 1:1, 2K, 1 image each. Quote with get_generation_cost first; each must be <= 45 credits and the total must stay <= 225 credits, otherwise stop and report. Generate with confirmCost true (approved within those limits), wait with get_generation_status, then download_generation and save with curl into the current directory as <name>.png.

Common suffix to append to every prompt: ", seamless tileable texture, flat orthographic top-down view, soft even overcast daylight, no shadows, no perspective, no horizon, no objects, edge to edge, uniform coverage, photoreal, high detail, PBR albedo"

1. name: c_grass  — "Monterey California coastal bluff meadow grass, mix of fresh green and sun-bleached golden grass blades, short wind-swept coastal prairie"
2. name: c_iceplant — "Carpet of ice plant succulent groundcover (Carpobrotus) on the California coast, plump green fleshy leaves with reddish tips and a few magenta flowers"
3. name: c_sand — "Fine pale golden beach sand of Carmel / Monterey beach, soft natural ripples, tiny shell fragments"
4. name: c_granite — "Weathered coastal granite rock face of Point Lobos, warm grey and tan with pink feldspar speckles, salt-weathered cracks, faint orange lichen"
5. name: c_path — "Decomposed granite garden path, compacted warm tan gravel and fine grit, California coastal landscaping"

Finally call get_balance. Reply ONLY with JSON: {"files":[...], "credits_each":[...], "credits_total":..., "balance":..., "notes":"..."}
