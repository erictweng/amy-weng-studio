# Spec — Scroll-Video Websites (Blender blocking → AI video → scroll site)

**Status:** v1.2 (M0, M1 done; next M2) · **Path:** `~/projects/scroll-video-sites` · **Date:** 2026-10-30
**Source:** a YouTube walkthrough (sponsored by Higgsfield) showing Blender + Higgsfield + Claude + Seedance 2.5 used to make scroll-driven hero videos for websites.

## 1. What the video's workflow does
1. Install the **Higgsfield Blender plugin** and the **Higgsfield Bridge MCP** in Claude.
2. Prompt the plugin's Scene Builder to block a **low-poly scene with a keyframed camera**, e.g. "private jet window → pan down → Big Ben, 10s". It takes about 10 min.
3. Render a **playblast** at 1080p MP4.
4. Give the playblast to **Claude**, which writes a **second-by-second Seedance 2.5 prompt**.
5. Paste that into **Seedance 2.5** (on Higgsfield) with optional reference images (product, character). Render at 10–12s, 1080p, 16:9.
6. Put the clip on a site as a **scroll-scrubbed** hero or section.

Four concepts were demoed: plane window → London; window → mountain → clouds → white; exploded VR headset; samurai orbit with left/right framing for feature columns.

**Why it works:** the 3D blocking removes the guesswork about camera, pacing and composition before you spend money on generations.

## 2. Does it need Higgsfield? No.
- Higgsfield is a **reseller with a UI**. Seedance 2.5 is ByteDance's model and is sold directly (BytePlus ModelArk) and through OpenRouter, Replicate, fal and kie.ai.
- The Blender "scene builder" is an LLM writing Blender Python. **We already have this:** Hermes' Blender MCP (Blender 5.2.2, `execute_blender_code` + `look`) does the same job for free.
- **Improvement on the video's method:** don't only turn the playblast into *text*. Pass the clay render to the model **as a video reference** (Seedance 2.5 takes up to 10 reference clips, and ByteDance's own examples use white-model/clay references). Even better, use video-to-video models that restyle the render itself, so the camera *cannot* drift (Runway Aleph, Luma Modify, LTX/Wan depth control). A reference clip beats a camera prompt.

## 3. Options compared (list prices checked Oct 2026; verify at checkout)
Costs are for **one 10-second clip at 1080p** unless noted.

| Option | Price | ~10s 1080p | Camera control from the Blender render | Benefits | Drawbacks |
|---|---|---|---|---|---|
| **Higgsfield (Seedance 2.5)**, the video's choice | Plans $19 / $59 / $129 per month; API from $0.144–0.206/s | ≈ $5–8 in credits (Plus) | Video/image references, plus the Blender plugin | One UI, every model, plugin + MCP, 7-day free trial for new users (Oct 29) | Subscription; credit math; a markup over direct prices |
| **Seedance 2.5 direct** (BytePlus / OpenRouter / Replicate) | $0.103 (480p) / $0.231 (720p) / $0.569 (1080p) per second | **≈ $5.69**; 480p draft ≈ $1.03 | Up to 10 reference clips + first/last frame; **Draft mode** (480p preview → 1080p final, ~57% saving) | Same model, no subscription, pay per clip, up to 30s | Video input adds cost; need API code (easy) |
| **Seedance 2.5 via kie.ai** (*our key is already set up*) | 480p $0.085–0.14/s · 1080p $0.475–0.79/s | ≈ $7.90 (with a 10s reference ≈ $9.50) | Same as direct | Already wired into the scroll-craft scripts; one balance across many models | 1080p costs more than BytePlus |
| **Kling 3.0** (Omni / Motion Control) | $0.112/s at 1080p (official); kie.ai from $0.07–0.10/s | **≈ $0.90–1.70** | Reference video for camera/motion; motion control | **Cheapest strong option**; good motion; 4K available | 15s max; reference behaviour varies by tier |
| **Runway Aleph 2.0** (video-to-video) | 28 credits/s = $0.28/s; plans from $12/month | ≈ $2.80 | **Restyles the actual render, so the camera is exact** | Exact framing for site layouts; editing tools | Input ≤30s; can look "filtered" if the clay is too crude |
| **Luma Ray 3.2 Modify** (video-to-video) | 5s: $1.08 (720p) / $2.16 (1080p) | ≈ $4.32 | Exact camera, keyframe + character reference | HDR + EXR output; v2v up to 20s | Pricier per second |
| **Google Veo 3.1** | $0.20/s silent; Fast $0.10–0.12/s | 8s max: $1.60 (Fast ≈ $0.90) | First/last frame only, no video reference | Top photoreal look | Camera by prompt only, so it drifts; 8s cap |
| **LTX-2.5** (open weights) + Union Control | Free weights; hosted Pro $0.17/s at 1080p | ≈ $1.70 hosted / GPU-hours self-hosted | **Depth/canny/pose taken from the Blender render**, so structure is exact | No per-clip fees at scale; can fine-tune a client style | Needs an NVIDIA GPU (rent); 10s cap on Pro |
| **Wan 2.2 + VACE** (open) / Wan API | API $0.015/s (480p) – $0.036/s (720p) | ≈ $0.36 at 720p | VACE depth/pose control video | **Cheapest drafts** | Lower top-end quality; local on this Mac is impractical (a benchmark shows ~82 min per 2s clip on an M1 Max) |
| **Hailuo 2.3 Pro** | $0.49 per ~6s at 1080p | ≈ $0.80 | Image/text only | Very cheap | No camera reference |
| ~~Sora 2~~ | API shut down in 2026 | n/a | n/a | n/a | Not available |

**Blender side:** Higgsfield plugin (needs a sub) vs **Hermes Blender MCP (free, already installed)** vs doing it by hand.

## 4. Recommended stack
1. **Blocking:** Blender + Hermes Blender MCP. Clay/gray-box scene, keyframed camera, 1920×1080 playblast. Free.
2. **Look-dev drafts:** Seedance 2.5 **Draft (480p)** with the playblast as video reference + 1 style frame, or Kling 3.0 Omni. About $0.85–1.40 per 10s attempt.
3. **Final:** Seedance 2.5 1080p direct (≈ $5.69/10s). Switch to **Runway Aleph / Luma Modify** when the framing must match the site layout exactly (feature columns, product callouts).
4. **Site:** the `scroll-craft` skill (dense-GOP encode for scrubbing, canvas/image-sequence scrub, mobile cut, Playwright scroll verification).

**Budget estimate for a 3-shot site** (4 drafts + 1 final per shot): about **$29 of generation**, vs a $59/mo Higgsfield Plus plan. That's an estimate from list prices; the bake-off in M1 will give real numbers.

## 5. Deliverable (v1 demo site)
- A one-page product site with **3 scroll-video sections** that reuse the video's patterns:
  - a **window reveal** hero
  - an **exploded product** section
  - an **orbit with left/right framing** that leaves room for feature columns
- Each shot ships with: a `.blend` + playblast, the prompt, the chosen model + cost, and the final clip (desktop 16:9 + mobile 9:16).
- `COSTS.md`: every generation logged (model, resolution, seconds, $).

## 6. Milestones (each has a check)
- **M0 · Setup:** project, Blender MCP check, provider keys (kie.ai done; BytePlus/OpenRouter optional). *Check:* one 5s 480p Seedance test clip comes back.
- **M1 · Bake-off:** one Blender blocking clip (window → city, 10s) run through Seedance 2.5 direct, Kling 3.0, Runway Aleph and LTX/Wan. *Check:* side-by-side contact sheet, scored on camera match, quality and $; pick the default.
- **M2 · Shot library:** block all 3 shots, then draft → final. *Check:* camera paths within the playblast framing; finals at 720p (1080p for the hero if budget allows).
- **M3 · Site:** scroll-craft build with brief, grammar and peak. *Check:* the Playwright scroll sheet for desktop, mobile and reduced motion is clean.
- **M4 · Package as a toolkit:** a reusable template + skill ("Blender blocking → video → scroll site"), a short how-it-works doc, and a portfolio entry.

## 7. Risks
- **Model drift:** generated detail inside exploded products can be wrong. Use real product photos as references, or v2v.
- **Licensing:** check each provider's commercial-use terms. Seedance via kie.ai is marked commercial use; Runway/Luma are fine on paid tiers.
- **Price churn:** prices change monthly, so re-check before quoting a client.
- **Scrub performance:** 10s 1080p clips are heavy. Use image sequences or dense-GOP encodes plus a mobile cut (scroll-craft handles this).

## 8. Decisions (Eric, 2026-10-30)
1. **Purpose: a learning toolkit, not a client piece.** The goal is a reusable pipeline Eric can learn from and point at any website he wants to build. So the demo subject is a made-up product (no client approvals, no licensing questions), and M4 shifts from "price sheet for clients" to "template + skill + a short how-it-works doc".
2. **Budget: $25/month cap on generation.** Enforced by `scripts/gen.mjs`: it refuses any job that would push the month (UTC) over $25 and logs the real cost (kie credit delta × $0.005) to `costs.csv`.
3. **BytePlus/OpenRouter key: approved.** Add one when kie.ai's 1080p markup starts to matter (finals). Drafts stay on kie.ai.
4. **GPU rental: approved if needed.** Only rent for LTX/Wan if the bake-off shows hosted v2v isn't good enough; one session ≈ a few dollars, counted against the $25.

### Budget re-plan (the old $29 estimate exceeds the cap)
- M1 bake-off, one 10s shot × 4 routes: ≈ $7 (Seedance 480p ≈ $1.40, Kling ≈ $1.50, Runway Aleph ≈ $2.80, LTX hosted ≈ $1.70).
- M2, 3 shots × 2 drafts at 480p (≈ $1.03–1.40 each): ≈ $7.
- M2 finals: 720p for all 3 (≈ $2.31 each direct) ≈ $7, and 1080p only for the hero if it earns it.
- Total ≈ $21–23 for month one. If a month runs out, finals roll to the next month.

## 8b. Direction change (Eric, 2026-10-30, later)
- **Subject:** an architecture portfolio site for Eric's cousin, built around her/his physical foam-board model (7 photos + a 27s phone video in `source/cousin-model/`, gitignored, private until the cousin OKs publishing).
- **Pipeline:** rebuild the model in Blender first (`3d/scripts/build_model.py`, headless and reproducible), render it, then use AI video for atmosphere, not for the model itself (AI drifts the geometry, and in an architecture portfolio the design must stay exactly the cousin's).
- **Mode:** Eric watches; Hermes builds each milestone and explains why each step works.
- **Budget:** Eric is adding $10 to kie.ai.

### New milestones
- **M1 · Blender rebuild:** ✅ done 2026-10-30 (v8, `724975a`). Model built from 38 panels, with three chained hinges (A: tall right wall, B: lower right panel, C: cluster) and three positions (closed / open / folded). `--collide` finds 0 collisions in every position. Reviewer scores: closed 7.5/10 against the photo, folding motion 8/10 against the video.
  - Carry-over (not blocking): the cluster could be 0.6–0.8× the panel's width and reach down to z≈0.06 (needs a clearance re-check). The lower window height is still uncertain (photo and video disagree); a ruler measurement from the model would settle it.
- **M2 · Camera + renders:** orbit and scroll-camera paths, clean renders (exact, free). *Check:* 10s orbit plays, frames match the model.
- **M3 · AI look-dev:** first/last-frame transitions such as "foam model → imagined built building at dusk" (Seedance 2.5 480p drafts). *Check:* geometry stays recognisable; cost logged.
- **M4 · Site:** scroll-craft portfolio (brief interview about the cousin first). *Check:* Playwright sheets for desktop, mobile and reduced motion.
- **M5 · Toolkit:** the template + how-it-works doc so Eric can reuse it for any site.

## 9. M0 result (2026-10-30)
- Blender MCP: connected (Blender 5.2.2 LTS, addon 1.8, protocol 14).
- scroll-craft doctor: ready (node 26, full ffmpeg, Chrome). playwright-core gets installed in M3.
- kie.ai: `bytedance/seedance-2-5`, text-to-video, 5s, 480p, no audio. Came back in 213s, 864×496, **140 credits = $0.70**. Matches the list price of 28 credits/s.
- Budget guard: a $30 job was refused (exit 4) and the $0.80 job ran and was logged.
- Remaining kie balance after the test: ≈ 699 credits (≈ $3.50). That is not enough for M1 (≈ $7).

## Sources (checked 2026-10-30)
- Higgsfield pricing and blog (plans, Seedance 2.5 credits, Blender plugin/MCP); open.higgsfield.ai/pricing
- laozhang.ai Seedance 2.5 API pricing (BytePlus $0.103/$0.231/$0.569); docs.comfy.org Seedance 2.5 Draft mode; IT之家 (Draft −57%)
- kie.ai/seedance-2-5 and kie.ai/pricing (Kling 3.0 from $0.07/s, motion control $0.10/s)
- seedrouter.ai / anglr.co (Kling 3.0 official API rates)
- dev.runway.com / flowith.io (Aleph 2.0 28 credits/s)
- lumalabs.ai/api, fal.ai (Ray 3.2 V2V)
- quickveed.com (Veo 3.1, Google Cloud rates)
- docs.ltx.io (LTX-2.5 open weights, Union Control IC-LoRA); fal.ai (LTX-2.5 Pro $0.17/s)
- vidirect.org (Wan API rates); lilting.ch (Wan on M1 Max benchmark)
- perkstack.co (Hailuo 2.3 Pro); costgoat.com (Sora 2 shutdown)
- cozyclay.org, seedance.tv (clay/white-model references for camera control)

## Rules from Eric (2026-10-30)
- No kie.ai/AI generation until Eric approves the Blender blocking. Blender first, always.
- Site layout: keep the right side of the hero free for a "Let's build" contact bar (building stays left of ~0.6 frame width from B4 on).
- Opening beat (B3, ~9-12 s): camera pans clockwise (right to left) in sync with the opening. Then textures (B5), then terrain + descent (B6-B8, 8 m ledge).
- Update (Eric, 2026-10-30 late): NO right-side contact bar any more. Final frame: lake left, viewer on right shore, rock in lake, building on 8 m ledge with bark mounts, flowering bush, apple tree on grass right of the cliff 10 m from the viewer. These 4 are the clickables.
- Reference (Eric, 2026-10-31): AI ending try 4 (`gen/m3/end_try4.mp4`, film v8) is the kept reference. No further AI tests now; next = interactive ending E1 (Blender plates + passes).

## Decisions (Eric, 2026-10-31)
- Camera faces roughly north-west (sunset to the left): confirmed for the real site.
- Phones: first tap writes the label, second tap opens the page: confirmed.
- Phones (portrait): swipe sideways to pan the final scene.
- Rain: live Monterey weather, plus a forced-rain switch for demos.
- Film: five lighting versions (dawn 07:00, day 13:15, golden 18:45, dusk 19:45, night), chosen by Monterey's sun altitude; each version's last frame == its plate (diff 0).
- Scroll page `site/index.html`: scroll scrubs the film; the last 8% hands off to the live ending (exact current-time plates fade in over the final frame); hover only at the bottom.
