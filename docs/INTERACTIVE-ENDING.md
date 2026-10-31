# Interactive ending: hover hotspots + time-of-day lighting + live weather

**Status:** proposal (2026-10-30), not built yet. Builds on the B6–B8 ending in `3d/scripts/hero_film.py`: the building on the 8 m rock ledge, the river, trees and plants, and the B8 hold.

## Core idea: the last section stops being video
A baked video can't change per visitor, so when the scroll reaches the end it hands off to a **live plate**. That's a still frame from the *exact same Blender camera* as the video's last frame, with interaction and weather layered on top in the browser. Because the camera matches, the handoff can't be seen.

Blender gives us more than a picture. From the same camera it renders free **passes** that the browser can use:
- **Object-ID / Cryptomatte:** one flat colour per object (building, each rock group, each plant group). These are the hover hotspots, pixel-exact.
- **Depth (Z):** fog and mist that get thicker with distance, and rain that falls behind the building.
- **Normals:** surfaces facing up get snow, and wet surfaces get darker in rain.
- **Sky mask:** swap or animate clouds and the stars at night.

## The three layers

### 1. Lighting = pre-rendered states, crossfaded (free, Blender only)
- Render the B8 frame in **4 lighting states**: dawn, day, golden hour and night (interior lights on behind the fins, moonlight). Same camera, only the sun angle, sky and lamps change.
- The page picks the visitor's **sun altitude** (SunCalc, from time + location) and **crossfades between the two nearest states**. So 5:40 pm is a blend of day and golden, not a hard switch.
- Cost is $0: these are Blender renders. If we later want the AI-realism look, we restyle the 4 *stills* (image models cost cents) only after you approve the Blender version.

### 2. Weather = real-time effects on top (no extra renders)
WebGL/canvas shaders driven by the Blender passes:
- **Clear / cloudy:** cloud layer drifting in the sky mask; cloud cover dims the plate.
- **Rain:** rain streaks (depth-sorted), darker wet ground and rock from the normal pass, ripples on the river mask.
- **Storm:** heavier rain plus a short lightning flash that lights up the plate.
- **Snow:** flakes, plus white on up-facing surfaces (ledge top, roof edges, ground) from the normal pass.
- **Fog:** depth-based haze; the building fades into it.
- **Wind** (from the API) sets the speed of the rain slant and of plant sway. Sway is a small wobble inside the plant masks only.

The two axes are independent, so 4 lighting states × 6 weather types need only **4 renders**, not 24 videos.

### 3. Hover → navigate
- Load the ID pass into an offscreen canvas. On `pointermove`, read the pixel under the cursor, which tells us the object.
- **Highlight:** a soft outline glow traced from that mask's edge, a slight brighten, and a small label (e.g. "Projects"). Click → the page.
- **Accessibility:** each hotspot is also a real `<a>` (an SVG polygon traced from the mask), so Tab and screen readers work. Under reduced motion the particles are turned off.
- **Mobile has no hover:** the first tap shows the label and glow, the second tap navigates. Mobile gets its own portrait camera render + masks, because the phone composition differs.

## Where time and weather come from
- **Time:** the visitor's clock (`new Date()`) + location → sun position (SunCalc).
- **Weather:** **Open-Meteo** (free, no API key): `weather_code`, `cloud_cover`, `precipitation`, `wind_speed`, `is_day`, mapped to the 6 states above.
- **Location:**
  - Recommended: **approximate city from IP** in an edge function (Vercel/Cloudflare headers give lat/lon). No permission popup, cached for 15 min.
  - Browser geolocation is more accurate, but a permission prompt on a portfolio feels bad.
- **Fallback:** if anything fails → "day, clear".
- **Testing / demo:** `?time=dusk&weather=snow` URL overrides, so we (and your cousin) can show every state.

## Alternatives considered
- **Full real-time 3D (three.js, glTF export):** live sun, real shadows, native raycast hover. Fully dynamic, but it looks clearly less polished than Cycles or the AI plates, and it's heavy on phones. Only worth it if you want the camera to move after the handoff.
- **AI video for every lighting × weather combo:** 20+ clips, burns the $25 cap, and the clips won't match each other. Not recommended.

## Milestones (Blender first, no kie.ai spend until approved)
- **E1 · Blender:** B8 frame in 4 lighting states, plus ID, depth, normal and sky passes; portrait camera for mobile. *Check:* contact sheet + mask overlay lines up 1:1.
- **E2 · Prototype page:** plate crossfade, hover masks, labels and links, `?time=` override. *Check:* Playwright hover screenshots on every hotspot.
- **E3 · Weather shaders:** rain, snow, fog, storm, cloud, wind sway. *Check:* `?weather=` sheet of all 6 states × 4 times.
- **E4 · Live data:** IP location + Open-Meteo + SunCalc, cached, with fallback. *Check:* mocked responses for each weather code.
- **E5 · Handoff:** the scroll video's last frame crossfades into the live plate. *Check:* frame diff at the handoff ≈ 0.

## Open questions for Eric
1. **Whose time and weather:** the visitor's, or the cousin's studio city ("it's raining in Seattle right now")?
2. **Links:** which page does each hotspot open (e.g. building → Projects, plants → About, rock → Contact)? How many hotspots: one per plant group, or all plants → one page?
3. **Ending look:** keep the clean Blender render for the interactive plate, or AI-restyle the 4 stills after Blender is approved? This decides whether the scroll video must also end on that exact look.
4. **Mobile:** is tap-once-to-preview, tap-twice-to-go OK?
