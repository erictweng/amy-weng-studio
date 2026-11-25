Use only the artlist MCP tools plus curl. Generate 7 images, one at a time.
Model: Z-Image Turbo via modelGroupId 329, aspect 1:1, 2K, 1 image each. Quote first; each <= 45 credits, total <= 315, else stop. Generate with confirmCost true, wait, download_generation, save with curl as ./<name>.png.

Foliage prompts get this suffix: ", isolated on a pure white background, flat lay photographed straight from above, the whole sprig fully inside the frame with white margin all round, sharp focus, even soft light, no shadow, photoreal, high detail"
1. leaf_pine — "a dense spray of long green Monterey pine needles in bundles on a short twig, filling most of the frame"
2. leaf_cypress — "a dense flat spray of dark green Monterey cypress scale-leaf foliage, filling most of the frame"
3. leaf_redwood — "a flat spray of coast redwood foliage, rows of short flat dark green needles along several twigs, filling most of the frame"
4. leaf_fir — "a dense flat spray of blue-green Douglas fir needles on branching twigs, filling most of the frame"
5. leaf_oak — "a cluster of many small glossy dark green coast live oak leaves on twigs, filling most of the frame"

Bark prompts get this suffix: ", seamless tileable texture, flat orthographic photo, even soft light, no shadows, edge to edge, photoreal, high detail, PBR albedo"
6. bark_red — "coast redwood bark, deep vertical fibrous red-brown furrows"
7. bark_grey — "rough dark grey-brown pine bark with deep plates and furrows"

Then get_balance. Reply ONLY with JSON: {"files":[...],"credits_total":...,"balance":...,"notes":"..."}
