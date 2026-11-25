# Master prompt: Amy's 3D portfolio page, headland scene (continue the work)

Paste this into a fresh agent session (Claude Code or Hermes) on the Mac mini.

---

You are continuing work on **Amy Weng's interactive 3D portfolio page**, a three.js scene in the repo
`~/projects/scroll-video-sites` (local git only, no remote). Eric (Discord: RiceBoy) is the client. Read this
whole brief before touching anything.

## Goal
Make the live scene match Eric's reference photo: `docs/plans/ref/headland_reference.png` (Portland Head Light,
Maine, at evening). **Amy's white building stands where the lighthouse is.** Same camera angle as the photo,
similar landscape: layered grey ledge rock stepping down from a grassy headland to the water, a cobble cove in the
foreground, a sea stack right of the point, open sea and faint islands to the right, keeper-style cottages with dark
red roofs and a white fence beside the building, soft evening light with wispy clouds.

## Where things are
- Live page: `https://aiberts-mac-mini.tail276d06.ts.net:4510/model/` (Tailscale only). Local: `http://127.0.0.1:4510/model/`.
- Studio (Eric's prompt-to-edit tool): `:4512/`. Both served by `studio/server.py`. **Never touch `site/live/` or `/?ai=1`.**
- Main code: `site/model/model.js` (~1600 lines; terrain shader `coastGround()` in `GARDEN_GLSL`, ocean shader,
  camera `introPose()`, headland props block "headland (Eric's photo)"). Helpers: `lighthouse.js` (spray), `crag.js`,
  `forest.js`, `realism.js` (post FX).
- Terrain generator for this layout: `site/model/tools/terrain_headland.py`. It works in a camera-local frame
  (u = screen-right, v = toward the camera, origin = her building) and writes `assets/height.bin`, `world.json`
  (trees), `headland.json` (camera pos/target, rocks, pebbles, spray, cottages, fence), `zones.png` (shader zones:
  R ledge rock, G pebbles, B grass top, A low shelf) and `zones.bin` (grass-mat mask).
- **Rebuild order after any terrain change:**
  ```
  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/terrain_headland.py
  SIMP=0.3 BOX=-590,590,-590,590 TILE=16 node site/model/tools/contours.mjs
  ~/.hermes/hermes-agent/venv/bin/python site/model/tools/sea_depth.py
  ```
- Rock models (Artlist): `site/model/assets/rocks/{tall,slab,split,low}{,_lo}.glb` (granite) and
  `ledge_{long,block,stack,low}.glb` (layered). Sources and prompts in `3d/artlist/`.
- Previous layouts are backed up and switchable: `?layout=lh` (lighthouse island; needs `height_lighthouse.bin` /
  `world_lighthouse.json` restored), `?tower=1`, `?artrocks=0`, `?spray=0`, `?look=white|real|painted|garden`.
- Last commit: `b781555` (ASSET_V `c2-66`). Always run `git log --oneline -5` first: the studio commits to `main` as `Studio: …`.

## Must not break
- The intro starts on the **white model** and the world builds around it as you scroll; it lands on the photo view.
- Hover/click on the building opens it (~0.97 s, holds 3 s, closes); a click also flies the camera to its front and zooms in.
- On a portrait phone the building stays visible and centred (introPose turns toward it).
- **60 fps at Retina** (test at 1512x945, deviceScaleFactor 2), loads with no errors **through the Tailscale URL**.

## Next work, in priority order (Eric's open list)
1. **Rocks don't read like the photo.** Artlist's ledges came out rounded, brown and banded. The goal is flat,
   stacked, grey tilted slabs forming **one continuous rock shelf**, not separate boulders. Options: grey them and
   flatten their scale in code; build the shelf procedurally (stepped strata on the terrain with a strong rock
   shader, plus fewer rocks on top); or new Artlist models with stricter prompts. Ask Eric before spending credits.
2. **The cove looks like a pool.** It should be the photo's darker grey-blue sea, with less mirror and a weaker
   reflection of the building, and textured chop.
3. **Ground.** The flat brown streaky ground under the cobbles should become a cobble beach, and the flat green
   strip on the headland top should become a scrubby, dry-grass slope with russet patches like the photo.
4. **Cottages are plain boxes.** Add clapboard texture, white trim, porches, window frames and a red roof texture.
5. **The sky is weak.** Make soft, glowing evening clouds (warm underlit cirrus/altocumulus) instead of faint streaks.
6. **Mid-intro, the half-built world looks like a flat sand table.**

## Every change: the loop
1. `git log --oneline -5`. Back up any asset you are about to regenerate (scratch: `~/.hermes/cache/scratch/amy/`).
2. Edit. **Bump the version:** replace every `c2-NN` string in `model.js` (ASSET_V and the `?v=` on its local
   imports) and `index.html` all at once. Unversioned imports once left Eric's browser stuck on "building the model…".
3. Run `node --check --input-type=module < site/model/model.js` (and any new module).
4. Take screenshots: `SHOTS='[["hub","scroll=0",""],["s0","","scroll0"],["s50","","scroll0.5"],["focus","scroll=0","focus"],["night","scroll=0&night=1",""]]' OUT=<dir> node ~/.hermes/cache/scratch/amy/paintshot.mjs`.
   For close-ups use `window.__model.holdCam([x,y,z],[tx,ty,tz])` in a Playwright script (playwright-core from
   `~/projects/quest-coder-seed`, channel chrome, headless false). **Look at every image yourself** and compare it with the reference photo.
5. Run the tests: `WAIT=6000 VP=1512,945,2 node ~/.hermes/cache/scratch/amy/perf2.mjs`, `node site/model/test/focus.mjs`,
   `node site/model/test/openanim.mjs`, `node ~/.hermes/cache/scratch/amy/loadcheck.mjs`, plus a 390x844 phone shot.
6. Commit with a descriptive message (author: Eric's noreply, already set in the repo). Keep each shell call under 600 s.

## Artlist (paid AI Suite, ~12,760 credits left, renews on the 25th)
Artlist works only through Claude Code's MCP. Drive it headless:
`cd 3d/artlist && claude -p "$(cat <prompt>.md)" --allowedTools "mcp__artlist__*" "Bash(curl:*)" "Bash(ls:*)" "Bash(file:*)" "Bash(sleep:*)" --output-format text`.
Flow: quote → generate (confirmCost) → poll status → download → curl. Costs: Z-Image Turbo 2K image = 40 credits
(modelGroupId 329); Rodin Fast image-to-3D = 300 (group 634). Rules:
- Quote first and report what was spent plus the remaining balance.
- Never regenerate after "result unavailable": find the result with list_generations instead.
- AI 3D trees come out as blobs, so don't buy them. Rodin rocks come out rounded.

GLB prep: shrink with Blender DECIMATE collapse (gltf-transform simplify tears holes), then resize to 1k webp, then
meshopt. In the page, convert meshopt int16 attributes to Float32 **before** `applyMatrix4`.

## Pitfalls already hit
- Shader uniforms must not hold PAL colours by reference (`stage()` lerps them; the sky got stuck grey). Clone them.
- At a near-horizontal camera, fine-noise ground textures streak. Use instanced pebbles/rocks for the foreground.
- Any ground region lives in three places: the shader zones, the contours grass mask, and the tree scatter. Change all three.
- Hundreds of instanced rocks cost frames: use `_lo` meshes and turn off receiveShadow on the small ones.
- The studio agent can only edit files in `site/model/`. Binary assets and terrain are rebuilt by you.

## How to work with Eric
- He iterates fast and reverses often. Make each choice a reversible switch (query param, list, backup file), and
  don't argue for the previous version.
- For big redesigns, ask clarifying questions first (several in one go, as pickable choices), then build.
- When he asks "what's off?", give a ranked art-director critique, then offer numbered fixes. He replies like `1 2 3`.
- For framing tweaks, ship a query param with a range (e.g. `?hubpitch=`) and he picks a default.
- Replies should be short, plain and non-technical: what changed, what was tested, credits, known flaws as a
  numbered list, the link, screenshots, and the commit hash.
- If he says "answer, don't do anything", reply only, with no edits.
- If he reports "not loading", first test through Tailscale and on a phone viewport, then suspect a stale cached module.

## First step
Open the reference photo and a fresh `hub` screenshot side by side, list the gaps, then start with item 1 (rocks),
item 2 (water) and item 3 (ground). Show Eric before/after screenshots from the same camera.
