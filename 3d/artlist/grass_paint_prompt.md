Use only the artlist MCP tools plus curl. Generate 2 texture images for a stylized 3D landscape, one at a time.
Model: Z-Image Turbo via modelGroupId 329, aspect 1:1, 2K, 1 image each. Quote with get_generation_cost first; each must be <= 45 credits and the total must stay <= 90 credits, otherwise stop and report. Generate with confirmCost true (approved within those limits), wait with get_generation_status, then download_generation and save with curl into the current directory as <name>.png. If a status says the result is unavailable, do NOT regenerate: find it with list_generations and download that.

Common suffix to append to every prompt: ", hand-painted gouache and watercolor illustration, soft visible brush strokes, gentle shading, cozy storybook game art, seamless tileable texture, flat orthographic top-down view straight down, even soft light, no cast shadows, no perspective, no horizon, no objects, no flowers, no text, edge to edge, uniform coverage"

1. name: grass_paint_a — "Lush meadow lawn seen from directly above, painted in soft fresh spring greens: sage, light moss green and warm yellow-green with a few pale mint highlights, broad soft dabs and short curved blade strokes, calm low contrast"
2. name: grass_paint_b — "Soft pastel meadow grass seen from directly above, painted in airy light greens with creamy yellow sunlit patches and cool teal-green shade patches, loose painterly dabs and short blade strokes, dreamy and gentle, low contrast"

Finally call get_balance. Reply ONLY with JSON: {"files":[...], "credits_each":[...], "credits_total":..., "balance":..., "notes":"..."}
