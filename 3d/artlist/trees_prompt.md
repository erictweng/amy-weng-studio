Use only the artlist MCP tools plus curl. Two parts. Reply at the end ONLY with one JSON object.

PART A: quotes (no generation). Call list_models kind=model3d (and feature image-to-3d). For every image-to-3D model, call get_model_config and get_generation_cost for quality low, medium, high (use any small placeholder input if required by the quote; if the quote needs a real input, do part B first then quote with the first generated image). Report model names, ids/groupIds, credits per quality, max face count / polycount options, texture options, and output formats.

PART B: 5 reference images for image-to-3D, one tree each. Model: Z-Image Turbo via modelGroupId 329, aspect 3:4 (or 1:1 if 3:4 unsupported), 2K, 1 image each. Quote first; each <= 45 credits, total <= 225, else stop. Generate with confirmCost true, wait, download_generation, save with curl as ./<name>.png.

Common suffix: ", a single complete isolated tree, entire tree visible from the roots to the top of the crown, centered, side view, plain light grey studio background, soft even lighting, no ground, no shadows, no other objects, photoreal, high detail, natural proportions"

1. tree_cypress — "Tall Monterey cypress tree, dark green dense layered foliage pads, wind-shaped flat-topped crown, thick reddish-brown trunk"
2. tree_pine — "Tall Monterey pine tree, straight trunk, rough dark bark, irregular open crown of long-needled dark green clusters"
3. tree_redwood — "Tall slender coast redwood tree, straight fibrous red-brown trunk, narrow conical crown of dense dark green sprays"
4. tree_fir — "Tall Douglas fir tree, classic narrow pointed forest conifer, dense blue-green layered branches down most of the trunk"
5. tree_oak — "Tall mature coast live oak tree, thick twisting gray trunk, broad rounded dense evergreen crown of small dark green leaves"

Then get_balance.
JSON: {"models3d":[{"name":...,"modelId":...,"modelGroupId":...,"credits":{"low":...,"medium":...,"high":...},"notes":...}], "images":[{"name":...,"file":...,"generationId":...,"credits":...}], "balance":..., "notes":"..."}
