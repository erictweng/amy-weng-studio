# Plan: landscape redesign (Eric, 2026-11-24)

**Theme changed: Monterey CA beach** (was golden hour California hills). Terrain shape done first (bcc40c8, `tools/terrain_beach.py`): sea front-left, sand beach, exponential rise to a coastal terrace, building on the terrace, hills behind; plinth removed, tall rock kept. Phase 1 landscape DONE as Monterey coast (ee6e766, `?look=coast`, 200 credits): coastal grass, ice plant, sand, granite, DG path. Water DONE early at Eric's request (ocean waves, shore foam, depth colour). Next: phase 2 trees (Monterey cypress, coast live oak, Monterey pine, + shrubs), phase 3 water (seabed stripes show through the water now). Surfaces / trees / water below were written for golden hills; re-theme (sand, ice plant, granite outcrops, Monterey cypress) once Eric approves the shape.

## Original plan (golden hills)

Theme prompt (Eric's pick, replaces the Kyoto garden):
> "Photoreal landscape at golden hour, rolling green and gold grassy hills, scattered coast live oaks, warm sandstone rocks, calm lake reflecting a peach and blue sky, long soft shadows, vibrant warm light, cinematic, high detail"

Rules
- Order is fixed: **1 landscape → 2 trees → 3 water**. Eric approves each phase (screenshots) before the next starts.
- Generator: **Artlist** (Eric's paid plan, AI Starter ~16,500 credits/mo) via the Artlist MCP. Higgsfield free account only as a fallback (0.9 credits left).
- Check the credit cost before every generation and report spend in the reply.
- Unchanged: the white intro, the building (white, open/close rig, hover/click focus), the bench, 60 fps on Retina, the `?look=` switch (add `?look=hills`; keep `garden`, `painted`, `real`, `white` for comparison).
- New look fades in with the world build (same `uGM`-style uniform), so the intro stays the white model.
- Trees are NOT generated in phase 1. Water is NOT touched until phase 3.

## Phase 0: Artlist connection
- [x] Artlist MCP lives in Claude Code (Hermes OAuth client is rejected by Artlist). Drive it with `claude -p ... --allowedTools "mcp__artlist__*"`. Connected 2026-11-24, plan AI Suite 16500.
- [x] 51 tools: generate_image, generate_3d_model (GLB, quality low/medium/high), get_generation_cost, get_balance, download_generation, ...; every generate needs a cost quote + confirmCost.
- [x] Test: Z-Image Turbo 2K, 40 credits, downloaded to `3d/artlist/test_dry_grass.png`.

## Phase 1: Landscape (ground, ledges, rocks, light)
Textures (Artlist image model, seamless, flat top-down, no shadows; made tileable like `3d/higgsfield/tex`):
- [ ] green spring grass (lush, slightly blue-green) for low/shaded flats
- [ ] golden dry grass (oat/wild-rye gold) for upper slopes and sunny flats
- [ ] warm sandstone ledge face (layered, tan/ochre) for the card edges
- [ ] sandstone boulder surface for the decor rocks
- [ ] dry dirt / decomposed-granite path for the forecourt round the building (replaces the gravel court)
Shader (`?look=hills`, default once approved):
- [ ] grass mix by height + slope + noise: green in hollows and near the lake, gold on crests (rolling green-and-gold)
- [ ] card edges → sandstone ledges, rocks → sandstone
- [ ] golden-hour light: low warm sun (long soft shadows), peach horizon → blue zenith sky, warm haze/fog
- [ ] check the building stays clean white under warm light (slight warm cast only)
- Verify: hub, mid-build, intro (white), focus, night; perf2 at 1512×945@2x; loadcheck via Tailscale. Screenshots to Eric.

## Phase 2: Trees (4–5 species, each generated once, then planted many times)
Species (California hills):
1. Coast live oak: broad, dense, dark-green, the hero tree (most instances)
2. Valley oak: tall, open, lighter green, spreading limbs
3. California sycamore: pale mottled trunk, near the water
4. Monterey pine or cypress: dark, vertical accent on ridges
5. Manzanita / toyon shrub: low red-bark shrub for the understory and the mound
Per species:
- [ ] reference image (Artlist image model, single tree on plain background, full tree visible)
- [ ] image→3D (textured GLB), check cost first; shrink (1k webp + meshopt, ~5–15k faces)
- [ ] Eric approves the species before planting
Planting:
- [ ] replace the foam crowns with InstancedMeshes per species at the existing `W.trees` positions; species by rule (oaks on slopes, sycamore by the water, pines on ridges, shrubs filling gaps); random scale ±20% and rotation
- [ ] keep the build-in pop-up and gentle sway; keep clear of the building's open sweep (`bare.json`) and the rocks
- [ ] far trees: cheaper version (lower-poly/LOD) to hold 60 fps
- Verify as phase 1 plus a tree count/fps note.

## Phase 3: Water
- [ ] calm lake reflecting the peach-and-blue sky (real reflections, less tint), soft ripples, warm sun glint
- [ ] shoreline: wet darker sandstone/dirt band, a few reeds optional (ask Eric)
- Verify as phase 1.

## After each phase
Commit (bump `ASSET_V` + `model.js?v=`), update `studio/agent_prompt.md`, reply with link + screenshots + commit + credits spent.
