# Interactive ending: hover hotspots + time-of-day lighting + live weather

**Status:** proposal (2026-10-30), not built yet. Builds on the final frame (600) of the 3-stage film in `3d/scripts/hero_film.py`: lake on the left, viewer on its right shore, the building on the 8 m ledge with rock mounts, one rock in the lake, a flowering bush, and an apple tree 10 m from the viewer.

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
- **E4 · Live data:** Monterey Open-Meteo + SunCalc (fixed coords), cached, with fallback. *Check:* mocked responses for each weather code.
- **E5 · Handoff:** the scroll video's last frame crossfades into the live plate. *Check:* frame diff at the handoff ≈ 0.

## Decisions (Eric, 2026-10-30)
1. **Time and weather are Monterey's**, the studio city: lat 36.60, lon −121.89, `America/Los_Angeles`.
   - The sun position is computed for Monterey at the current UTC time, so a visitor in New York at 9 pm sees Monterey at 6 pm.
   - Weather is one fixed-coordinate Open-Meteo call, cached for 15 min. This removes the IP/geolocation step entirely.
   - Optional caption: "Monterey · 4:12 PM · fog".
   - Fog will be the most common state (the marine layer), so it gets the most polish.
2. **Hotspots (updated 2026-10-31, final scene has exactly 4):**
   - Building → **Projects**.
   - Apple tree → **Bio** (contact info, form, etc.).
   - Flowering bush → **Blog**.
   - Rock in the lake → **Hobbies**.
   - (Updated by Eric 2026-10-31; supersedes Contact/Hobbies/placeholder.)
3. **Hover lettering (Eric):** on hover, the label is hand-written on top of the object in a scribe-like hand (printed handwriting, not joined cursive), animated as if being written. Prototype: Kalam font, outline traced + left-to-right pen wipe, then ink fills; soft glow on the object.
3. **Restyle so it matches the AI video.** Approach: **"the still comes first, the video lands on it"** (below).

## Alignment: still first, video second
The problem: the AI video drifts from Blender, so Blender's masks won't line up with the video's last frame. The fix is to make the last frame something we control *before* generating the video.

1. **Blender B8 render** (geometry truth) + ID/depth/normal passes.
2. **Restyle the Blender still into the "day" plate** with an image model, structure-locked by giving it the Blender render (and depth) as input. Images cost cents. We approve this plate before any video is generated.
3. **Generate the other lighting plates as edits of the day plate** ("same image, golden hour / dawn / night with interior lights"), so all 4 share geometry.
4. **Generate the ending video with the day plate as its LAST FRAME.** Seedance 2.5 and Kling support first/last-frame mode, and the Blender clay render is the motion reference. The video is forced to land on our plate.
5. **Verify, then correct:**
   - Frame-diff the video's last frame against the plate. Any leftover difference is hidden by a 0.3 s crossfade at the handoff.
   - Check the masks against each plate: segment the plate (SAM) seeded by the Blender masks, and require IoU ≥ 0.9 per hotspot.
   - Where a plate drifted slightly, warp its masks to it (OpenCV ECC/optical flow) instead of regenerating.

Result: the hover masks, the 4 lighting plates and the end of the video all describe the same pixels. All of this happens after Eric approves the Blender blocking (standing rule).

## Updates (Eric, 2026-10-31)
- **No cloudy state.** Weather layers: rain (precipitation > 0) and wind (speed + direction) only; clear otherwise.
- **The sun moves the shadows:** replace the 4 lighting stills with a **sun-path time-lapse** of the final camera: Monterey's real sun path, one frame per 15 min dawn to dusk (~56) + 2-3 night frames (interior lights on). The page shows the frame for Monterey's current time and blends to the next. For realism, run the time-lapse through Seedance once as one clip (consistent with itself) instead of restyling stills one by one.
- **Hover:** glow outline from the ID mask + pointer cursor + a text card next to the object; click opens the page.
- **Weather location:** Monterey live (Open-Meteo, fixed coords), confirmed.

## Open questions for Eric (remaining)
1. **Hover card text** for each of the 4 objects (short line each).
2. **The rock's** eventual destination.
3. **Mobile:** is tap-once-to-preview, tap-twice-to-go OK?

## Hover labels (Eric, 2026-10-31, latest)
- No glow. The hand-written label is the only hover indicator.
- All lower case, informal: building = "projects", tree = "me" (bio: contact info, form), bush = "blog", rock = "-> fun stuff" (hobbies).
- Lettering 25% smaller than the first prototype.
