// "Living architecture model" (look B): the hub as the cousin's foam-board model come to life.
// Stacked-card contour terrain (tools/contours.mjs), poured-resin lake, model-maker trees that sway,
// the white foam building, a soft studio sky. Night (?night=1): the building's lights come on when you
// hover it. Data: assets/world.json + contours.bin (3d/scripts/export_model_world.py), the building and
// mountains from assets/building.glb + mountains.glb (cut from ../live/assets/world.glb), the camera/sun from ../live/assets/scene.json.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/meshopt_decoder.module.js";
import { Reflector } from "three/addons/Reflector.js";
import { BUILD, pickType } from "./trees.js?v=c2-97";
import { buildTree } from "./forest.js?v=c2-97";
import { cragGeo } from "./crag.js?v=c2-97";
import { slabGeo } from "./ledge.js?v=c2-97";
import { buildCottage } from "./cottage.js?v=c2-97";
import { buildLighthouse, buildSpray } from "./lighthouse.js?v=c2-97";
import { setupRealism, cardRealism, flockMaterial, flockShader } from "./realism.js?v=c2-97";
import { Sky } from "./lib/Sky.js?v=c2-97";

const Q = new URLSearchParams(location.search);
const ASSET_V = "c2-97";                                     // bump when an asset file changes (the local server sends no cache headers)
// ---- Live Monterey, CA (Eric: "Sync the weather and time of day with Monterey CA"). Time of day needs no service: the sun's height over
// Monterey is computed from the clock and drives the physical sky (see SKYP). Weather comes from the US National Weather Service's
// station at Monterey airport (see WX). ?live=0 = the fixed daytime look; ?time=<0..24, Monterey clock> previews a time; ?night forces night;
// ?wx=clear|cloudy|overcast|fog|rain|windy previews a weather; ?wxlabel=0 hides the caption.
const MRY = { lat: 36.6002, lon: -121.8947, tz: "America/Los_Angeles", station: "KMRY", name: "Monterey, CA" };
function sunElevation(date, lat, lon) {                               // degrees above the horizon (low-precision almanac formulae, good to ~0.1 deg)
  const d = date.getTime() / 86400000 + 2440587.5 - 2451545.0, r = Math.PI / 180;
  const g = (357.529 + 0.98560028 * d) * r, q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * r, e = (23.439 - 0.00000036 * d) * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = (gmst * 15 + lon) * r - ra;
  const el = Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(ha)) / r;
  sunElevation.az = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat * r) - Math.tan(dec) * Math.cos(lat * r)) / r + 180 + 360) % 360;   // compass bearing of the sun, clockwise from north
  return el;
}
const mryParts = (date) => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: MRY.tz, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(date).map((p) => [p.type, p.value]));
const mryHour = (date) => +mryParts(date).hour + +mryParts(date).minute / 60;
// ?timelapse=<hours per second> runs the clock fast (to watch the shadows swing and the lamps come on)
let TLAPSE = +(Q.get("timelapse") ?? 0), T_LOAD = Date.now(), T_OFF = Q.get("time") != null ? (+Q.get("time") - mryHour(new Date())) * 3600e3 : 0;
const liveDate = () => new Date(Date.now() + T_OFF + (Date.now() - T_LOAD) * TLAPSE * 3600);
const LIVE = Q.get("live") !== "0" && (Q.get("layout") || "flat") === "flat" && (Q.get("sky") || "phys") === "phys" && !Q.has("look");
const LIVE_T = LIVE && !Q.has("night") && Q.get("sunel") == null;      // the clock sets the sun
const liveEl = () => sunElevation(liveDate(), MRY.lat, MRY.lon);
const liveAz = () => (liveEl(), sunElevation.az);
const NIGHT = Q.has("night") || (LIVE_T && liveEl() < -1);
const REAL = Q.get("real") !== "0";
const PAINT = Q.get("paint") === "1";
// ?look=real | painted: surface-texture comparison for Eric (Higgsfield textures in assets/tex/). Default = the white model.
const LOOK = { white: 0, real: 1, painted: 2, garden: 3, coast: 4 }[Q.get("look")] ?? 4;   // Eric: Monterey coast, realistic; ?look=white | real | painted | garden to compare
const COAST = LOOK === 4;
const GARDEN = LOOK === 3 || COAST;          // the photo-texture landscape pipeline (garden or coast textures)
const texL = new THREE.TextureLoader();
const lookTex = (f) => { const t = texL.load(`assets/tex/${f}?v=${ASSET_V}`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
// ?bld=white|painted|real: the building's own look, whatever the landscape (default: follows ?look=, white on the coast/flat looks)
// pastel (Eric: "real pastel color on the building, with the warm cream plaster and soft wash + gentle shading") is the default on the flat layout.
// wood (Eric: "a wooden painted pastel color building that had a wood texture") = the pastel boards as painted timber: plank lines, grain and
// brushed paint from a real painted-plank scan (assets/tex/wood_d.jpg + wood_n.jpg, tools/wood_tex.py). Default on the flat layout; ?bld=pastel = smooth plaster.
// ?wood=<0..1.5> how strongly the wood shows (1), ?woodscale=<metres per texture tile> (5), ?woodbump=<relief> (1)
const BLOOK = { white: 0, real: 1, painted: 2, pastel: 3, wood: 4 }[Q.get("bld")] ?? (LOOK < 3 ? LOOK : (Q.get("layout") || "flat") === "flat" ? 1 : 0);   // Eric: the realistic (concrete) texture instead of pastel; ?bld=wood|pastel|painted|white keep the others
const COOL = +(Q.get("cool") ?? 0.85), BOUNCE = +(Q.get("bounce") ?? 1);   // ?bounce=<0..2>: light bounced up off the ground into undersides (0 = the old near-black)
const WOOD = +(Q.get("wood") ?? 1), WOOD_K = (1 / +(Q.get("woodscale") ?? 5)).toFixed(4), WOOD_BUMP = +(Q.get("woodbump") ?? 1);
// pastel palette: walls are mostly cream, with some boards in blush, peach, butter, sage, powder blue and lavender; roofs and
// floors a soft rose; cut edges stay white like painted trim. ?pastel=<0..1.5> strength of the colour (1), ?pastelmix=<0..1> share of coloured boards (0.55)
const PASTEL_SEED = +(Q.get("pastelseed") ?? 4);   // ?pastelseed=<n> reshuffles which boards get which colour
const PASTEL = +(Q.get("pastel") ?? 0),   // Eric: "just cream all around the building" -> 0 by default; ?pastel=1 = the random pastel boards
 PASTEL_MIX = +(Q.get("pastelmix") ?? 0.55);
const lin3 = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const PASTEL_GLSL = `
  vec3 pastelWall(float id){
    float k = fract(id * 7.31 + .13 + ${PASTEL_SEED.toFixed(3)} * .37), pick = fract(id * 3.77 + .41 + ${PASTEL_SEED.toFixed(3)} * .61);
    vec3 cream = ${lin3(0xf6ecd9)};
    if (k > ${PASTEL_MIX.toFixed(3)}) return cream;
    return pick < .24 ? ${lin3(0xf2c9c0)} : pick < .44 ? ${lin3(0xf6d3b0)} : pick < .58 ? ${lin3(0xf3e6b8)} : pick < .74 ? ${lin3(0xc6dbbd)} : pick < .9 ? ${lin3(0xbfd6e8)} : ${lin3(0xd8cce8)}; }
  vec3 pastelCol(float id, vec3 n, float edge){
    vec3 cream = ${lin3(0xf6ecd9)};
    vec3 c = mix(pastelWall(id), ${lin3(0xe9b3a6)}, smoothstep(.6, .85, n.y));        // tops: soft rose
    c = mix(c, ${lin3(0xe6dccb)}, smoothstep(-.6, -.85, n.y));                         // undersides: shaded cream
    c = mix(cream, c, ${PASTEL.toFixed(3)});
    return mix(c, vec3(.97, .96, .93), edge); }`;
const LOOK_U = { uLook: { value: LOOK }, uConcrete: { value: LOOK === 1 || BLOOK === 1 ? lookTex("concrete.jpg") : null }, uWash: { value: LOOK === 2 || BLOOK >= 2 ? lookTex("paint_wash.jpg") : null },
  uPM: { value: 0 }, uBLook: { value: BLOOK }, uBPM: { value: 0 },
  uWoodD: { value: null }, uWoodN: { value: null } };
if (BLOOK === 4) for (const [k, f] of [["uWoodD", "wood_d.jpg"], ["uWoodN", "wood_n.jpg"]]) { const t = lookTex(f); t.colorSpace = THREE.NoColorSpace; LOOK_U[k].value = t; }
// Kyoto spring garden (Higgsfield z_image photo textures, assets/tex/g_*.jpg; made seamless in 3d/higgsfield/tex).
// uGM eases 0 -> 1 as the world builds so the intro stays the white model.
// lighthouse layout (Eric: her building on a big rock out in the water, a lighthouse beside it, a boulder causeway to
// the beach, waves breaking on the rocks; inland kept open for a town later). assets/lighthouse.json from
// tools/terrain_lighthouse.py. ?lh=0 ignores it (the terrain itself is the island either way).
// headland layout (Eric's reference photo, Portland Head Light): her building where the lighthouse stands, layered
// ledge rock down to a pebble cove, a sea stack, cottages + a white fence, low camera on the cove's near shore,
// evening light. assets/headland.json from tools/terrain_headland.py. ?layout=lh = the lighthouse island version
// (needs its terrain back: assets/height_lighthouse.bin etc).
// Eric (reset): only a flat dirt landscape and her building. Default layout = "flat"; every earlier world is kept and switchable:
// ?layout=headland (the Portland Head scene), ?layout=lh (lighthouse island; needs its height/world files restored).
const LAYOUT = Q.get("layout") || "flat", FLAT = COAST && LAYOUT === "flat";
const HJ = COAST && LAYOUT === "headland" ? await fetch("assets/headland.json?v=" + ASSET_V).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
// ?ledges=art = the Artlist ledge boulders of the first headland version (assets/headland_boulders.json); default = procedural slabs (ledge.js)
// ?ledges=scan (default): photo-scanned rock (Poly Haven CC0, assets/rocks/scan_*.glb, HJ.scans); slabs: the procedural slabs (ledge.js); art: Artlist boulders
const LEDGE_MODE = HJ ? (Q.get("ledges") || (HJ.scans ? "scan" : "slabs")) : "";
// ?sky=photo (default): a real evening sky (Poly Haven evening_road_01_puresky, CC0) that also lights the scene; proc: painted cloud banks; wisps: thin streaks
// Flat layout: a physical sky (Eric #6). One sun position drives the sky colour, the sunlight, the fill light, the haze and the
// reflections, so day, dusk and night are the same model with the sun at a different height. ?sky=photo = the sky photograph;
// ?sunel=<deg> = the daytime sun height (default 38); ?skyk= sky brightness; ?turb= haze in the air.
const SKYP = FLAT && (Q.get("sky") || "phys") === "phys";
const SKY_MODE = (HJ || FLAT) && !NIGHT ? (Q.get("sky") || (FLAT ? "phys" : "photo")) : "";
// ?terrain=cards = the stacked 0.75 m cards; default on the headland: one smooth ground mesh from the baked heightfield (assets/hf.png)
const SMOOTH = !!(HJ && HJ.hf) && Q.get("terrain") !== "cards";
const HJ_ART = HJ && Q.get("ledges") === "art" ? await fetch("assets/headland_boulders.json?v=" + ASSET_V).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
const TOWER = Q.get("tower") === "1";                 // Eric removed the lighthouse tower; ?tower=1 brings it back
const LHJ = COAST && !HJ && !FLAT && Q.get("lh") !== "0" ? await fetch("assets/lighthouse.json?v=" + ASSET_V).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
const BIGSAND = COAST && Q.get("sand") === "1", SAND_CUT = +(Q.get("sandcut") ?? -34);   // see coastGround()
const zonesTex = HJ ? new THREE.TextureLoader().load("assets/zones.png?v=" + ASSET_V) : null;
if (zonesTex) { zonesTex.flipY = false; zonesTex.colorSpace = THREE.NoColorSpace; zonesTex.wrapS = zonesTex.wrapT = THREE.ClampToEdgeWrapping; }
const GU = { tZones: { value: zonesTex }, uGM: { value: 0 }, uWaterY: { value: -1e4 }, uTimeG: { value: 0 }, tSeaD: { value: null }, uBldC: { value: new THREE.Vector2(-3, 1.5) },
  // coast (Artlist Z-Image Turbo, 3d/artlist/coast_prompt.md): grass / granite / path / granite in the same slots + sand, ice plant
  uMoss: { value: GARDEN ? lookTex(COAST ? "c_grass.jpg" : "g_moss.jpg") : null }, uStone: { value: GARDEN ? lookTex(HJ ? "p_strata.jpg" : COAST ? "c_granite.jpg" : "g_stone.jpg") : null },   // headland: Poly Haven photo textures (layered rock, cobbles, straw, dry grass) in the stone / gravel / sand / ice slots
  uGravel: { value: GARDEN ? lookTex(HJ ? "p_cobble.jpg" : COAST ? "c_path.jpg" : "g_gravel.jpg") : null }, uGranite: { value: GARDEN ? lookTex(COAST ? "c_granite.jpg" : "g_granite.jpg") : null },
  uSand: { value: COAST ? lookTex(HJ ? "p_straw.jpg" : "c_sand.jpg") : null }, uIce: { value: COAST ? lookTex(HJ ? "p_drygrass.jpg" : "c_iceplant.jpg") : null } };
const GARDEN_GLSL = `
  uniform float uGM, uWaterY, uTimeG; uniform vec2 uBldC; uniform sampler2D tSeaD;
  // continuous depth below the water line (m; negative on land), from the baked heightmap: the card tops are flat
  // 0.75 m steps, so the swash can't use the card height
  uniform sampler2D tZones; const float HDM = ${HJ ? "1." : "0."};
  const float BIGSAND = ${BIGSAND ? "1." : "0."}, SAND_CUT = ${SAND_CUT.toFixed(1)}, LHM = ${LHJ ? "1." : "0."};
  const vec2 ISL_C = vec2(${LHJ ? LHJ.island.c.map((v) => v.toFixed(2)).join(", ") : "0., 0."}), ISL_H = vec2(${LHJ ? LHJ.island.h.map((v) => v.toFixed(2)).join(", ") : "1., 1."});
  const vec2 LH_PATH[5] = vec2[5](${LHJ && LHJ.path ? (TOWER ? LHJ.path : LHJ.path.slice(0, 3).concat([LHJ.path[2], LHJ.path[2]])).map((q) => `vec2(${q[0].toFixed(2)}, ${q[1].toFixed(2)})`).join(", ") : Array(5).fill("vec2(1e4)").join(", ")});
  const vec2 CW_A = vec2(${LHJ ? LHJ.causeway.a.join(", ") : "0., 0."}), CW_B = vec2(${LHJ ? LHJ.causeway.b.join(", ") : "1., 1."});
  float seaD(vec2 p){ vec2 t = (p + 400.) / 800.; return texture2D(tSeaD, clamp(t, 0., 1.)).r * 14. - 2.; } uniform sampler2D uMoss, uStone, uGravel, uGranite, uSand, uIce;
  vec3 gTex(sampler2D t, vec2 p){ return texture2D(t, p).rgb; }
  vec3 gTri(sampler2D t, vec3 p, vec3 n, float k){ vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z;
    return gTex(t, p.zy * k) * w.x + gTex(t, p.xz * k) * w.y + gTex(t, p.xy * k) * w.z; }
  float gN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5), b = fract(sin(dot(i + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5),
          c = fract(sin(dot(i + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5), d = fract(sin(dot(i + 1., vec2(127.1, 311.7))) * 43758.5);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
  // headland ledge rock, shared by the ground and the slab models (ledge.js): weathered grey, ochre and rust staining,
  // bedding lines on the side faces, dark and weedy at the waterline. tl: photo texture luminance (~1), ly: height in the bed
  vec3 rockWet(vec3 rc, vec3 wp){ vec2 p = wp.xz; float h = wp.y - uWaterY;
    rc *= mix(.4, 1., smoothstep(.3, 2.2 + .8 * gN(p * .3), h)) * mix(.75, 1., smoothstep(1.5, 5. + 2. * gN(p * .12), h));   // wet, then the dark splash zone
    return mix(rc, vec3(.07, .075, .05), (1. - smoothstep(.2, 1.1 + .5 * gN(p * .8), h)) * .75); }                           // weed at the tide line
  vec3 ledgeRock(vec3 wp, float tl, float side, float ly){
    vec2 p = wp.xz;
    float m = gN(p * .11) * .55 + gN(p * .47 + wp.y * .6) * .3 + gN(p * 1.9) * .15;
    vec3 rc = mix(vec3(.2, .185, .165), vec3(.36, .33, .29), smoothstep(.25, .75, m)) * (.5 + .5 * tl);
    rc = mix(rc, vec3(.5, .44, .35) * (.5 + .5 * tl), smoothstep(.55, .75, gN(p * .06 + 3.) * .7 + gN(p * .33) * .3) * .4);   // ochre
    rc = mix(rc, vec3(.4, .27, .19) * (.6 + .4 * tl), smoothstep(.74, .86, gN(p * .21 + 11.)) * .3);                        // rust
    float bed = gN(vec2(ly * 7. + gN(p * .35) * 1.2, dot(p, vec2(.7, .7)) * .22));
    rc *= mix(1., mix(.8, 1.05, smoothstep(.3, .62, bed)), side);
    return rockWet(rc, wp); }
  // cobble beach: river-pebble photo (uGravel slot), mostly grey, a big-scale tone drift so it doesn't tile, dark when wet
  vec3 cobbles(vec2 p, float y){
    vec2 pr = vec2(p.x * .8 - p.y * .6, p.x * .6 + p.y * .8);                 // a second, turned layer breaks the repeat
    vec3 t = mix(gTex(uGravel, p / 5.2), gTex(uGravel, pr / 7.3 + .4), smoothstep(.35, .65, gN(p * .21)));   // enlarged: river pebbles read as beach cobbles
    float big = dot(gTex(uGravel, p / 23. + .37), vec3(.33)) / .2;
    vec3 c = mix(vec3(.2), mix(vec3(dot(t, vec3(.33))), t, .4), .75) * vec3(.74, .76, .82) * (.75 + .25 * big) * (.85 + .3 * gN(p * .13));
    return c * mix(.45, 1., smoothstep(uWaterY + .1, uWaterY + 1.6 + .5 * gN(p * .2), y)); }
  // Monterey coast ground at a point: grass meadow (gm = how much fresh green), ice plant mats on the rise above the
  // beach, decomposed-granite court round her building, sand beach, wet sand at the waterline
  // p: ground position (masks), q: texture coordinates (= p on the flat; along-wall + height on a riser)
  vec3 coastGround(vec2 p, vec2 q, float y, float gm){
    // the tall rock beside her building stays a granite outcrop
    float rockK = step(-38., p.x) * step(p.x, -4.) * step(-18., p.y) * step(p.y, 22.) * smoothstep(.3, .9, y);
    float brk = gN(p * .045) * .6 + gN(p * .17) * .4;
    vec3 grass = gTex(uMoss, q / 5.) * (.85 + .3 * gTex(uMoss, q / 41. + .17).g / .5);
    grass = mix(grass * vec3(1.1, 1.02, .8), grass * vec3(.92, 1.05, .86), gm);
    float hAbove = y - uWaterY;
    float iceK = smoothstep(.36, .48, gN(p * .05) * .65 + gN(p * .19) * .35 + .3 * (1. - smoothstep(3., 8., hAbove)))
               * (1. - smoothstep(8., 9.2, hAbove)) * smoothstep(1.6, 2.6, hAbove);
    vec3 gc = mix(grass, gTex(uIce, q / 3.5) * 1.05, iceK);
    // forecourt (Eric: the old soft oval read as a spotlight): a crisp rounded-rectangle terrace of decomposed granite
    // round the building and the ground its facade sweeps when it opens, a weathered-steel edge, a band of low coastal
    // planting outside it, and a path winding down to the beach. Same shapes in assets/bare.json (no grass mats there).
    vec2 dq = abs(p - vec2(-.25, 3.25)) - vec2(21.75, 14.75) + 4.;
    float sdT = length(max(dq, 0.)) + min(max(dq.x, dq.y), 0.) - 4.;            // < 0 on the terrace
    float dP = 1e3;
    vec2 PP[6]; PP[0] = vec2(-11., 17.5); PP[1] = vec2(-15.5, 26.); PP[2] = vec2(-23., 33.); PP[3] = vec2(-28.5, 42.); PP[4] = vec2(-32.5, 52.); PP[5] = vec2(-36., 61.);
    for (int i = 0; i < 5; i++) { vec2 a = PP[i], b = PP[i + 1], ab = b - a;
      dP = min(dP, length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0., 1.))); }
    dP += .35 * (gN(p * .21) - .5);
    float planting = (1. - smoothstep(2.2 + 2.5 * gN(p * .09), 3.4 + 2.5 * gN(p * .09), sdT)) * step(0., sdT) * smoothstep(1.4, 2.6, dP);
    vec3 shrub = gTex(uIce, q / 2.2) * vec3(.62, .78, .6) * (.8 + .4 * gN(p * .6));
    if (BIGSAND < .5 && LHM < .5) gc = mix(gc, shrub, planting * .9);
    vec3 dg = mix(gTex(uGravel, q / 3.5) * vec3(.97, .93, .86), gTex(uGranite, q / 5.) * vec3(.95, .93, .9), .45) * (.93 + .14 * brk);   // pale granite gravel
    float court = 1. - smoothstep(-.06, .06, sdT);
    if (BIGSAND < .5 && LHM < .5) {
      gc = mix(gc, dg, max(court, 1. - smoothstep(1.05, 1.35, dP)));
      gc = mix(gc, vec3(.29, .2, .14), (1. - smoothstep(.1, .24, abs(sdT + .12))) * smoothstep(1.2, 1.6, dP));   // steel edge
    }
    float sandK = 1. - smoothstep(uWaterY + 1.3, uWaterY + 2.3 + .8 * gN(p * .05), y);
    vec3 sand = gTex(uSand, q / 4.) * (.96 + .08 * gN(p * .3));
    // Eric: the beach runs all the way up and past her building (it stands on sand); the sand ends in a ragged line
    // ~SAND_CUT m inland of it (along the sea direction), with dune grass / ice plant tufts thickening toward that edge.
    // Same line in assets/bare.json "sand" (no grass mats, no trees). ?sand=0 = the old terrace + path.
    float sIn = dot(p - vec2(-3.9, .45), vec2(-.451, .892));
    float sEdge = SAND_CUT + 7. * (gN(p * .03) - .5) + 3. * (gN(p * .11 + 3.) - .5);
    float duneK = BIGSAND * smoothstep(sEdge - 2.5, sEdge + 2.5, sIn);
    vec3 dry = gTex(uSand, q / 4.) * vec3(1.05, 1.03, .99) * (.95 + .08 * gN(p * .3));
    dry *= .98 + .035 * smoothstep(.3, .7, gN(vec2(dot(p, vec2(.892, .451)) * .55, dot(p, vec2(-.451, .892)) * .12)));   // soft wind ripples
    float clear = smoothstep(1.5, 5., sdT);                                       // keep the ground round the building clean
    // dune grass: small clumps (a few m), thick just inside the edge, a scatter further out; no flat mats (read as blobs)
    float tuft = smoothstep(.6, .72, gN(p * .45) * .55 + gN(p * 1.6) * .45) * (.35 + .65 * (1. - smoothstep(sEdge + 1., sEdge + 18., sIn))) * smoothstep(.3, .55, gN(p * .07 + 5.)) * clear;
    float mats = 0.;
    vec3 dune = gTex(uMoss, q / 3.) * vec3(1.02, .98, .74);                        // dry dune grass
    dry = mix(dry, dune * (.8 + .3 * gN(p * 3.)), tuft * .8);
    dry = mix(dry, gTex(uIce, q / 3.) * 1.05, mats * .9);
    gc = mix(gc, dry, duneK);
    // swash: each wave's thin sheet of water runs up the sand and slides back, leaving a dark wet band and a lace of foam
    float D = seaD(p);                                  // > 0 under water
    float sw = sin(uTimeG * .75 + gN(p * .02) * 6.) * .5 + .5;
    float reach = -(.15 + .6 * sw * sw);                // how far up the sand (in depth terms) this wave's sheet runs
    float wet = smoothstep(reach - .35 - .3 * gN(p * .07), reach, D);
    sand = mix(sand, sand * vec3(.64, .61, .56), max(wet, smoothstep(-.9, -.1, D) * .5));
    float lace = smoothstep(.1, 0., abs(D - reach)) * smoothstep(.4, .7, gN(p * 1.3 + uTimeG * .2) * .6 + gN(p * 5.1) * .4);
    sand = mix(sand, vec3(.95, .96, .94), lace * .8);
    gc = mix(gc, sand, sandK);
    vec3 granite = gTex(uGranite, q / 4.) * vec3(1.02, .98, .93);
    if (HDM > .5) {
      // the headland: zones baked by tools/terrain_headland.py (R ledge rock, G pebble cove, B dry grass top, A low shelf)
      vec4 zn = texture2D(tZones, clamp((p + 400.) / 800., 0., 1.));
      // ledge rock (the same rock as the slab models), dry-grass headland top with scrub and russet patches, cobble beach
      float tl = dot(gTex(uStone, q / 5.), vec3(.3, .5, .2)) / .1 * .7 + .3 * dot(gTex(uGranite, q / 3.), vec3(.33)) / .32;   // layered-rock photo
      float under = 1. - smoothstep(uWaterY - .6, uWaterY + .3, y);                                       // seabed
      vec3 slate = vec3(.3); if (zn.r + zn.a + under > .004 || zn.b > .004) slate = ledgeRock(vec3(p.x, y, p.y), tl, 0., y);   // (skipped where it can't show: perf)
      float gl = dot(grass, vec3(.33)) / .12; vec3 strawT = gTex(uSand, q / 4.5), dryT = gTex(uIce, q / 5.5) * (.8 + .4 * gTex(uIce, q / 37. + .21).g / .12);
      float scrub = smoothstep(.45, .7, gN(p * .07) * .6 + gN(p * .3) * .4);
      vec3 straw = strawT * vec3(.74, .66, .46) * (.85 + .3 * gN(p * .8));                                       // bleached dry grass
      vec3 top = mix(straw, dryT * vec3(1.35, 1.2, .85), smoothstep(.4, .7, gN(p * .045 + 2.) * .6 + gN(p * .19) * .4));   // straw and greener dry turf in drifts
      top = mix(top, grass * vec3(.8, .78, .55), scrub * .55);
      top = mix(top, vec3(.34, .18, .1) * (.6 + .5 * gl) * (.7 + .5 * gN(p * .9)), smoothstep(.52, .7, gN(p * .1 + 7.) * .7 + gN(p * .45) * .3) * .65);   // russet scrub
      top = mix(top, slate, smoothstep(.8, .9, gN(p * .16 + 20.) * .7 + gN(p * .6) * .3) * .55);                     // bare rock showing through
      vec3 peb = vec3(.2); if (zn.g + zn.a + under > .004) peb = cobbles(q, y);
      { float hs = -seaD(p);                                                                              // m above the water (continuous)
        float wr = (1. - smoothstep(.0, .5, abs(hs - 1.25 - .5 * (gN(p * .06) - .5)))) * smoothstep(.3, .6, gN(p * .45) * .6 + gN(p * 1.7) * .4);
        peb = mix(peb, vec3(.035, .032, .02) * (.6 + .8 * gN(p * 3.)), wr * .85 * zn.g);                   // dried kelp along the storm line
        peb *= mix(.6, 1., smoothstep(.2, .9, hs));                                                       // wet stones by the water
      }
      vec3 g2 = top;
      g2 = mix(g2, slate, zn.r);
      g2 = mix(g2, mix(slate, peb, .6 * smoothstep(.45, .7, gN(p * .15))), zn.a);
      g2 = mix(g2, peb, zn.g);
      g2 = mix(g2, mix(peb, slate, .5) * .8, under);
      return g2;
    }
    #define sd0(p) (y - uWaterY)
    if (LHM > .5) {
      // the island: granite, with turf and ice plant in the hollows of its top; the cliffs and the causeway bare rock
      vec2 iq = abs(p - ISL_C) / ISL_H; float ie = pow(pow(iq.x, 4.) + pow(iq.y, 4.), .25);
      vec2 ab = CW_B - CW_A; float cd = length(p - CW_A - ab * clamp(dot(p - CW_A, ab) / dot(ab, ab), 0., 1.));
      float islK = (1. - smoothstep(1.12, 1.3, ie)) + (1. - smoothstep(5., 7., cd)) * (1. - smoothstep(uWaterY + .8, uWaterY + 1.8, y) * step(1.3, ie) * 0.);
      float topK = smoothstep(-1.4, -.6, y) * (1. - smoothstep(.9, 1.02, ie + .05 * gN(p * .2)));
      float turf = smoothstep(.42, .6, gN(p * .08) * .55 + gN(p * .31) * .3 + gN(p * 1.3) * .15 + .45 * (1. - smoothstep(.6, .97, ie)) - .15);
      vec3 dry = grass * vec3(1.12, 1.02, .72);                                      // salt-burnt, thin grass toward the rim
      vec3 lush = mix(dry, grass * vec3(.95, 1., .85), smoothstep(.7, .45, ie + .15 * gN(p * .2)));
      vec3 itop = mix(granite * (.85 + .2 * gN(p * .5)), lush, turf);
      float ice = smoothstep(.6, .68, gN(p * .1 + 9.) * .7 + gN(p * .5) * .3) * smoothstep(.55, .9, ie) * turf;
      itop = mix(itop, gTex(uIce, q / 3.) * vec3(1.05, .95, 1.), ice);
      float dPa = 1e3;
      for (int i = 0; i < 4; i++) { vec2 a = LH_PATH[i], b = LH_PATH[i + 1], ab2 = b - a;
        dPa = min(dPa, length(p - a - ab2 * clamp(dot(p - a, ab2) / dot(ab2, ab2), 0., 1.))); }
      dPa += .5 * (gN(p * .4) - .5);
      itop = mix(itop, sand * vec3(.82, .76, .66) * (.9 + .2 * gN(p * 2.)), (1. - smoothstep(.6, 1.15, dPa)) * .9);   // worn footpath
      vec3 rk = mix(granite * vec3(.86, .85, .84), itop, topK);
      // sand drifted up against the foot of the mound and over the low causeway stones (Eric: blend beach and rock)
      float drift = 1. - smoothstep(uWaterY + 1.5, uWaterY + 2.8, y + 1.2 * (gN(p * .18) - .5));
      float rampK = smoothstep(.9, .99, ie + .03 * gN(p * .3)) * smoothstep(-.3, .15, dot(normalize(p - ISL_C), vec2(.451, -.892)));   // the sand ramp up the back
      rk = mix(rk, sand, max(drift, rampK) * step(-.2, sd0(p)));
      gc = mix(gc, rk, clamp(islK, 0., 1.));
      gc = mix(gc, sand * (.97 + .06 * gN(p * .4)), rampK * (1. - smoothstep(1.6, 1.85, ie)) * (1. - clamp(islK, 0., 1.)));   // the ramp beyond the rock zone
      rockK = 0.;
    }
    return mix(gc, granite, rockK);
  }`;   // paint mix: 0 during the white intro, eased to 1 as the world builds (stage())
// painted shading (per object, not a screen filter): light folded into 3 soft bands, shadows mauve/blue instead of
// grey, a broken brushy band edge, a soft wash of colour, and no specular. Used by the building and the props.
const PAINT_GLSL = `
  float pH(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float pN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(pH(i), pH(i + vec3(1,0,0)), f.x), mix(pH(i + vec3(0,1,0)), pH(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(pH(i + vec3(0,0,1)), pH(i + vec3(1,0,1)), f.x), mix(pH(i + vec3(0,1,1)), pH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 paintShade(vec3 base, vec3 lit, vec3 wp, float wash){
    float l = dot(lit, vec3(.299, .587, .114)) / max(dot(base, vec3(.299, .587, .114)), .05);   // how lit, 0..~1.5
    float brush = pN(wp * vec3(1.7, .35, 1.7)) * .5 + pN(wp * 4.1) * .3;                        // stroke-shaped jitter
    float t = clamp(l * .62 + (brush - .4) * .18, 0., 1.);
    float band = smoothstep(.18, .3, t) * .45 + smoothstep(.5, .62, t) * .4 + smoothstep(.8, .9, t) * .15;
    vec3 shadow = base * vec3(.7, .67, .74), mid = base * vec3(.94, .92, .92), light = base * vec3(1.06, 1.03, .96) + vec3(.03, .025, .0);
    vec3 c = band < .45 ? mix(shadow, mid, band / .45) : mix(mid, light, (band - .45) / .55);
    return c * (.9 + .2 * wash);
  }`;
// Paint any MeshStandard/Physical material in place (Eric: the whole landscape in the painted look). Adds a world
// position varying, nudges the colour toward the soft warm palette, lays the Higgsfield wash over it and folds the
// light into the soft painted bands; all mixed by uPM so the intro stays the white model. tone: palette push 0..1.
function paintify(sh, tone = 1, washK = 0.045) {
  if (LOOK !== 2) return;
  if (NIGHT) tone *= 0.25;                                          // no warm paper lift after dark
  Object.assign(sh.uniforms, { uWash: LOOK_U.uWash, uPM: LOOK_U.uPM });
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPaintP;")
    .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n#if defined(USE_SHADOWMAP) || defined(USE_ENVMAP)\nvPaintP = worldPosition.xyz;\n#else\nvPaintP = (modelMatrix * vec4(transformed, 1.)).xyz;\n#endif");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vPaintP; uniform sampler2D uWash; uniform float uPM;\n" + PAINT_GLSL)
    .replace("#include <opaque_fragment>", `
      if (uPM > .001) {
        vec3 b0 = diffuseColor.rgb; float l0 = max(dot(b0, vec3(.299, .587, .114)), .02);
        float wsh = texture2D(uWash, vPaintP.xz * ${washK.toFixed(4)} + vPaintP.y * .011).r;
        vec3 pc = mix(vec3(l0), b0, 1. - .18 * ${tone.toFixed(2)});                       // a little softer colour
        pc = mix(pc, pc * vec3(1.05, 1., .9) + vec3(.03, .022, .0), .6 * ${tone.toFixed(2)});   // warm, paper-white highs
        pc *= .93 + .14 * wsh;                                                             // the painted wash
        float l1 = max(dot(pc, vec3(.299, .587, .114)), .02);
        vec3 painted = paintShade(pc, outgoingLight * (l1 / l0), vPaintP, wsh);
        outgoingLight = mix(outgoingLight, painted, uPM);
      }
      #include <opaque_fragment>`);
}                                // off by default (Eric: looked ugly); ?paint=1 to see it
const PHONE = Math.min(screen.width, screen.height) < 600 || matchMedia("(pointer: coarse)").matches;
const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
// ---- resolution: start sharp, then hold 60 fps (Eric). On a Retina screen the full-res AO + MSAA passes ran ~35 fps,
// so the page measures itself and steps the render resolution down until frames fit in 1/60 s (never below 1x,
// and it doesn't climb back to a step that was too slow). ?pr=1.5 pins it.
const PR = { max: Math.min(devicePixelRatio, PHONE ? 1.75 : 2), min: Math.min(devicePixelRatio, 1), fixed: +Q.get("pr") || 0 };
PR.now = PR.fixed || PR.max; PR.bad = Infinity; PR.win = []; PR.good = 0; PR.wait = 1.2;
renderer.setPixelRatio(PR.now);
function adaptPR(dt) {
  if (PR.fixed || document.hidden) return;
  if ((PR.wait -= dt) > 0) return;                                  // let loading / shader compiles settle first
  PR.win.push(dt); if (PR.win.length < 30) return;
  const w = PR.win.sort((a, b) => a - b), med = w[w.length >> 1] * 1000; PR.win = [];
  let next = PR.now;
  if (med > 17.6 && PR.now > PR.min) { PR.bad = Math.min(PR.bad, PR.now); next = Math.max(PR.min, +(PR.now * Math.min(0.9, 0.9 * Math.sqrt(16.4 / med))).toFixed(3)); PR.good = 0; }   // cost ~ pixels: jump close in one go
  else if (med < 17.2 && ++PR.good >= 12 && PR.now < PR.max) { const up = Math.min(PR.max, +(PR.now * 1.08).toFixed(3)); if (up < PR.bad * 0.88) next = up; PR.good = 0; }
  if (next !== PR.now) { PR.now = next; renderer.setPixelRatio(next); dispatchEvent(new Event("resize")); PR.wait = 0.4; }
}
renderer.toneMapping = THREE.NeutralToneMapping;            // keeps the whites white
renderer.toneMappingExposure = +(Q.get("exp") || (NIGHT ? 1.0 : REAL ? 0.86 : 1.0));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const [S, W, CB] = await Promise.all([
  fetch("../live/assets/scene.json").then((r) => r.json()),
  fetch("assets/world.json?v=" + ASSET_V).then((r) => r.json()),
  fetch("assets/contours2.bin?v=" + ASSET_V).then((r) => r.arrayBuffer()),
]);
const scene = new THREE.Scene();
const col = (hex) => new THREE.Color(hex);
const BOARD = Q.get("board") || "chip";   // grey chipboard terrain under the white foam building: the classic contrast
const BOARDS = {   // [top face, cut core, face paper on the edge]
  white: [0xf2f0eb, 0xfaf9f6, 0xe9e5dc], chip: [0xb8ab96, 0xa69983, 0xb3a690], kraft: [0xd9c7a6, 0xe9dcc4, 0xcfbb98] };
const PAL = NIGHT ? {
  hor: col(0x1d2a44), zen: col(0x0b1222), fog: col(0x1a253c),
  top: col(BOARDS[BOARD][0]).multiplyScalar(0.92), wall: col(BOARDS[BOARD][1]).multiplyScalar(0.92), skin: col(BOARDS[BOARD][2]).multiplyScalar(0.92), resin: col(0x2e5560),
  leaf: [0x93a487, 0x86997a, 0xa3af93], lichen: [0x8f9a72, 0xa0a07a, 0x7f906c], pine: [0x748870, 0x6b7f69], trunk: col(0xcbb89a),
} : {
  hor: col(0xf1efe9), zen: col(0xc4d4e2), fog: col(0xeeede8),
  top: col(BOARDS[BOARD][0]), wall: col(BOARDS[BOARD][1]), skin: col(BOARDS[BOARD][2]), resin: col(0x9cc7c9),
  leaf: [0xa8b993, 0x98ad86, 0xb8c3a2], lichen: [0xa3ad7e, 0xb8b385, 0x91a275], pine: [0x86997e, 0x7c9177], trunk: col(0xcfbd9f),
};
if ((HJ || FLAT) && !NIGHT && SKY_MODE === "photo") Object.assign(PAL, { hor: col(0xdfe6ee), zen: col(0x7fa6d6), fog: col(Q.get("hazecol") ? parseInt(Q.get("hazecol"), 16) : 0xc3d0de) });   // the sky photo's own horizon tone
else if (HJ && !NIGHT) Object.assign(PAL, { hor: col(0xe6d8d2), zen: col(Q.get("sky") === "wisps" ? 0x77a5dc : 0x8db2dc), fog: col(0xd2d0d8) });   // evening: peach-lavender horizon, clear blue above
if (COAST) Object.assign(PAL, NIGHT ? {
  resin: col(0x24504a), leaf: [0x4b6040, 0x52664a], lichen: [0x4f6444, 0x5b6a48], pine: [0x2c4634, 0x34503a], trunk: col(0x4a3c30),
} : {
  resin: col(0x2f8296),
  leaf: [0x56743f, 0x648048, 0x4d6a3a],                               // coast live oak / scrub greens (placeholder trees)
  lichen: [0x5f7a44, 0x6d844c, 0x7a8a52],
  pine: [0x2d4a33, 0x345338, 0x28432f],                               // Monterey cypress / pine darks
  trunk: col(0x5b4535),
}); else if (GARDEN) Object.assign(PAL, NIGHT ? {
  resin: col(0x24504a), leaf: [0x4b6e3c, 0x587a44, 0x3f6436], lichen: [0x7a3a32, 0x5f7a40, 0x9a7a86], pine: [0x2c4634, 0x34503a], trunk: col(0x4a3c30),
} : {
  resin: col(0x2f8296),                                              // Monterey bay: deep blue-teal
  leaf: [0x6fae3f, 0x84bd4c, 0x5c9c3a, 0x98c85a],                     // fresh spring greens
  lichen: [0xc0432f, 0xe7b3c4, 0x8cc04a, 0xd8572f, 0xf0c6d2],         // Japanese maples (red), sakura (pink), a green maple
  pine: [0x2f5e3a, 0x3a6c40, 0x275232],                               // black pines
  trunk: col(0x5b4535),
});
scene.fog = new THREE.Fog(PAL.fog, 350, NIGHT ? 2200 : 3200);
if (!Q.has("view")) { scene.fog.near = 170; scene.fog.far = NIGHT ? 700 : 900; }
if (HJ) { scene.fog.near = NIGHT ? 260 : 140; scene.fog.far = NIGHT ? 1400 : +(Q.get("haze") ?? 1900); }   // ?haze=<m>: sea haze, smaller = thicker                   // a long hazy view out to sea   // the world fades into haze beyond the frame

// ---- camera (same view as the film's final frame; lens shift; cover-fit)
const C = S.camera;
const camera = new THREE.PerspectiveCamera(C.vfov_16x9, 16 / 9, 0.3, 60000);
const EYE = new THREE.Vector3(...C.pos), FWD = new THREE.Vector3(...C.fwd).normalize(), FWD_ = FWD;
camera.position.copy(EYE); camera.up.set(...C.up); camera.lookAt(EYE.clone().add(FWD));
if (Q.get("view") === "over") {                         // establishing shot: the whole model on its board
  const [bx0, bx1, bz0, bz1] = [-80, 125, -120, 105];
  camera.position.set(bx1 + 95, 105, bz1 + 120); camera.lookAt((bx0 + bx1) / 2, -10, (bz0 + bz1) / 2);
  C.shift_x = 0;
}
const BASE_Q = camera.quaternion.clone();
const BASE_Q_HUB = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(EYE, EYE.clone().add(FWD), new THREE.Vector3(...C.up)));
const HFOV = 2 * Math.atan(C.sensor_w_mm / 2 / C.lens_mm);
// ---- scroll intro: the page scrolls the camera from the model on its table down into the hub
const SCROLL = !Q.has("view") && Q.get("scroll") !== "0";
const DOWNCAM = !Q.has("view");               // the downward hub (Eric); ?view=eye for the old eye-level hub
const sm = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// u: 0..0.3 her building alone (name, about), 0.32..0.84 the world builds around it, ..1 settle into the hub.
// One downward 3/4 camera the whole way (Eric: generated around the building, angled down, that's it): close on
// the building at first, easing back a little as the world arrives, with a slow drift. The hub is the end pose.
// HUB_T: where the hub camera aims. Eric: same angle as before, but her building centred in the frame, so the hub
// aims at the building's middle (BC). ?hubsea=<m> slides the aim towards the sea (more ocean, building rides up).
const HUB_SEA = Q.has("hubsea") ? +Q.get("hubsea") : 0;
const HUB_PITCH = Q.has("hubpitch") ? +Q.get("hubpitch") : 30;   // Eric: 30 deg down (was 40, then 34)
const BC = new THREE.Vector3(-3.9, 14, 0.45), HUB_T = BC.clone().add(new THREE.Vector3(-0.8, -0.12, 0.6).multiplyScalar(HUB_SEA));
const A_H = Math.atan2(EYE.z - BC.z, EYE.x - BC.x);  // look from the old hub side (across the lake)
let DRIFT_T = 0;
const HUB_UP = +(Q.get("hubup") ?? 20);                          // Eric: the photo view, 20 deg higher (?hubup=0 = the photo's own low angle)
const HC = HJ ? (() => { const P = new THREE.Vector3(...HJ.camera.pos), T = new THREE.Vector3(...HJ.camera.target), o = P.clone().sub(T), r = o.length();
  return { T, r, pitch: THREE.MathUtils.radToDeg(Math.asin(o.y / r)) + HUB_UP, az: Math.atan2(o.z, o.x) }; })() : null;
function introPose(u, outPos, outQ) {
  const e = sm(0.3, 0.92, u);
  let az = A_H - 0.42 * (1 - u) + 0.035 * Math.sin(DRIFT_T * 0.07);
  let pitch = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(30, HUB_PITCH, e)), r = THREE.MathUtils.lerp(64, 128, e);
  let tgt = BC.clone().lerp(HUB_T, e);
  if (HC) {                                                          // land on the photo's view: low on the cove's near shore
    let a0 = A_H - 0.42 * (1 - u), d = HC.az - a0; d = Math.atan2(Math.sin(d), Math.cos(d));
    az = a0 + d * e + 0.006 * Math.sin(DRIFT_T * 0.07) * e;
    pitch = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(30, HC.pitch, e)); r = THREE.MathUtils.lerp(64, HC.r, e);
    tgt = BC.clone().lerp(HC.T, e);
  }
  outPos.set(Math.cos(az) * Math.cos(pitch), Math.sin(pitch), Math.sin(az) * Math.cos(pitch)).multiplyScalar(r).add(tgt);
  const lookAtP = tgt.clone();
  if (HC) { const k = e * THREE.MathUtils.clamp((1.25 - camera.aspect) / 0.6, 0, 1);   // portrait phones: turn to keep her building in frame
    lookAtP.lerp(new THREE.Vector3(BC.x, tgt.y + 4, BC.z), k); }
  outQ.setFromRotationMatrix(new THREE.Matrix4().lookAt(outPos, lookAtP, new THREE.Vector3(0, 1, 0)));
  return tgt;
}
function fit() {
  const w = innerWidth, h = innerHeight, a = w / h;
  renderer.setSize(w, h, false); camera.aspect = a;
  camera.fov = THREE.MathUtils.radToDeg(a >= 16 / 9 ? 2 * Math.atan(Math.tan(HFOV / 2) / a) : THREE.MathUtils.degToRad(C.vfov_16x9));
  HUB_SHIFT = 2 * C.shift_x * (a < 1 ? 0.35 : 1) * (a >= 16 / 9 ? 1 : (16 / 9) / a);
  applyProj();
}
let HUB_SHIFT = 0, SHIFT_E = 1;                     // lens shift blends in as the intro lands on the hub
function applyProj() {
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[8] += HUB_SHIFT * SHIFT_E;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
addEventListener("resize", fit); fit();

// ---- sky: soft studio gradient (+ a few stars at night)
const sky = new THREE.Mesh(new THREE.SphereGeometry(40000, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { hor: { value: PAL.hor.clone() }, zen: { value: PAL.zen.clone() }, night: { value: NIGHT ? 1 : 0 }, clouds: { value: 0 }, tSky: { value: null }, uSkyA: { value: new THREE.Vector3(0, 1, 1) } },   // clones: stage() lerps these from the studio grey (it used to overwrite PAL itself, so the sky stayed grey)
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w; }`,
  fragmentShader: `uniform vec3 hor, zen; uniform float night, clouds; varying vec3 vD; const float SKY_WISPS = ${SKY_MODE === "wisps" ? "1." : "0."}, SKY_PHOTO = ${SKY_MODE === "photo" ? "1." : "0."};
    uniform sampler2D tSky; uniform vec3 uSkyA;                    // photo sky: (sun azimuth, turn sense, gain)
    float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
    float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y); }
    float fb(vec2 p){ float a = 0., s = .5; for (int i = 0; i < 5; i++) { a += s * n2(p); p = p * 2.03 + 7.1; s *= .5; } return a; }
    void main(){ float y = max(vD.y, 0.); vec3 c = mix(hor, zen, smoothstep(clouds > .001 ? -.02 : 0., clouds > .001 ? .2 : .55, y));
      if (clouds > .001 && SKY_PHOTO > .5) {                         // the sky photo: its sun sits at u = .25, turned to the scene's sun
        float u = fract(.25 + uSkyA.y * (atan(vD.z, vD.x) - uSkyA.x) / 6.28318);
        float el = max(asin(clamp(vD.y, -1., 1.)), -.07);
        vec3 sk = texture2D(tSky, vec2(u, 1. - (.5 - el / 3.14159) / .5234375)).rgb * 2. * uSkyA.z;
        sk = mix(sk, hor * .95, (1. - smoothstep(.0, .07, el)) * .8);            // sea haze along the horizon (the photo's own horizon band is dark land)
        c = mix(c, sk, clamp(clouds, 0., 1.));
      } else
      if (clouds > .001 && SKY_WISPS < .5) {                       // soft evening cloud banks: high cirrus streaks + altocumulus, warm underlight low down
        vec2 cp = vD.xz / max(vD.y + .1, .03);
        vec2 sp = vec2(cp.x * .9 + cp.y * .45, -cp.x * .45 + cp.y * .9);
        float wsp = smoothstep(.5, .85, fb(sp * vec2(.22, 1.1)));                                   // long streaks along the wind
        float b1 = fb(sp * .5 + 3.), b2 = fb(sp * 1.4 + b1 * 1.5 + 11.);
        float bank = smoothstep(.46, .8, b1 * .7 + b2 * .3 + .1 * sin(sp.x * .35 + 1.));            // broad soft banks
        float puff = smoothstep(.5, .75, b2) * smoothstep(.35, .6, b1);                             // dappled altocumulus inside them
        float cov = clamp(bank * .75 + puff * .25 + wsp * .35, 0., 1.) * smoothstep(.0, .09, vD.y);
        float low = 1. - smoothstep(.04, .3, vD.y);
        vec3 lit = mix(vec3(1., .985, .97), vec3(1., .86, .74), low * .8);                          // white above, peach towards the horizon
        vec3 shd = mix(vec3(.7, .74, .83), vec3(.76, .68, .72), low);                               // blue-grey bases, mauve low down
        vec3 cc = mix(lit, shd, smoothstep(.55, 1., bank) * .6 + puff * .15);
        c = mix(c, cc, cov * .9 * clamp(clouds, 0., 1.5));
        c += vec3(.1, .06, .03) * low * low * clouds * (.5 + .5 * fb(sp * .3));                     // glow along the horizon
      }
      if (clouds > .001 && SKY_WISPS > .5) {                                         // wispy evening cirrus, streaked along the wind, warm-lit
        vec2 cp = vD.xz / max(vD.y + .08, .02);
        vec2 sp = vec2(cp.x * .9 + cp.y * .45, -cp.x * .45 + cp.y * .9) * vec2(.35, 1.6);
        float w = smoothstep(.6, .82, fb(sp * .55)) * smoothstep(.02, .12, vD.y);
        float band = smoothstep(.0, .06, vD.y) * (1. - smoothstep(.06, .25, vD.y));
        vec3 cc = mix(vec3(1., .93, .88), vec3(.98, .96, .99), smoothstep(.05, .3, vD.y));
        c = mix(c, cc, clamp(w * .8 + band * .2 * fb(sp * .2), 0., 1.) * clouds);
      }
      if (night > .5) { vec3 g = floor(vD * 520.); float s = step(.9975, h(g)) * smoothstep(.05, .3, y); c += vec3(s) * .8; }
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

// ---- light: soft sun (or moon) + sky fill
// key light: from the camera's front-left, ~38 deg up, so the cliff's cards and the building face it
// (the film's 13:15 sun sat behind the cliff and left the whole model in shade)
const fwdFlat = new THREE.Vector3(FWD_.x, 0, FWD_.z).normalize();
const SUN = HJ ? (() => { const B = new THREE.Vector3(HJ.B[0], 0, HJ.B[1]), Rr = new THREE.Vector3(HJ.R[0], 0, HJ.R[1]);
  return B.multiplyScalar(0.55).addScaledVector(Rr, -0.75).normalize().multiplyScalar(Math.cos(0.24)).setY(Math.sin(0.24)).normalize(); })()   // low evening sun from behind-left of the camera
  : fwdFlat.clone().negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.75).multiplyScalar(Math.cos(0.66)).setY(Math.sin(0.66)).normalize();
// photo sky: turn it so its sun stands where the scene's sun is, and so the cloud streaks drift into the hub view
const SKY_AZ = Math.atan2(SUN.z, SUN.x) + THREE.MathUtils.degToRad(+(Q.get("skyrot") ?? -45));
const SKY_SIGN = HJ ? (() => { const f = Math.atan2(-HJ.B[1], -HJ.B[0]); return Math.sin(f - Math.atan2(SUN.z, SUN.x)) >= 0 ? 1 : -1; })() : 1;
if (SKY_MODE === "photo") {
  const t = texL.load("assets/tex/sky_evening.jpg?v=" + ASSET_V); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter;          // (mipmaps would draw a seam where the azimuth wraps)
  sky.material.uniforms.tSky.value = t; sky.material.uniforms.uSkyA.value.set(SKY_AZ, SKY_SIGN, +(Q.get("skygain") ?? 1));
}
// ... and the same sky as the scene's ambient light (a 128 x 64 map, sqrt-encoded up to 16; resampled into three's equirect layout)
const SKY_ENV_DATA = SKY_MODE === "photo" && Q.get("skylight") !== "0" ? await fetch("assets/tex/sky_env.png?v=" + ASSET_V).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none" })).then((bm) => {
  const cv = new OffscreenCanvas(128, 64), cx = cv.getContext("2d"); cx.drawImage(bm, 0, 0); const d = cx.getImageData(0, 0, 128, 64).data, out = new Float32Array(128 * 64 * 4);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 128; i++) {
    const az = ((i + 0.5) / 128 - 0.5) * 2 * Math.PI, u = (((0.25 + SKY_SIGN * (az - SKY_AZ) / (2 * Math.PI)) % 1) + 1) % 1;
    const si = Math.min(127, Math.floor(u * 128)), sj = 63 - j, o = (j * 128 + i) * 4, q = (sj * 128 + si) * 4;
    for (let c = 0; c < 3; c++) out[o + c] = (d[q + c] / 255) ** 2 * 16; out[o + 3] = 1;
  }
  const t = new THREE.DataTexture(out, 128, 64, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}).catch((e) => { console.warn("sky env", e); return null; }) : null;
const sunL = new THREE.DirectionalLight(NIGHT ? 0x9fb4e0 : HJ ? 0xffd6a8 : 0xfff4e6, NIGHT ? 0.35 : 3.4);
sunL.castShadow = true; sunL.shadow.mapSize.setScalar(PHONE ? 2048 : 4096);
sunL.shadow.bias = -0.0003; sunL.shadow.normalBias = 0.4; sunL.shadow.radius = 4;
scene.add(sunL, sunL.target);
const hemi = new THREE.HemisphereLight(NIGHT ? 0x2a3a5c : 0xe6eef6, NIGHT ? 0x141820 : 0xc8bba3, NIGHT ? 0.55 : REAL ? 0.8 : 1.15);
scene.add(hemi);

// ---- terrain: stacked card layers
// contours2.bin (tools/contours.mjs): the card terrain in compact form; rebuilt here into the same buffers
// the old 8.5 MB contours.bin carried (tops: flat sheets, walls: cut edges, each vertex with its build key)
const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(CB, 4, new Uint32Array(CB, 0, 1)[0]).slice()).trim());
const part = (() => {
  let off = 4 + new Uint32Array(CB, 0, 1)[0]; const A = {};
  for (const [name, type, n] of hdr.parts) { const T = globalThis[type]; A[name] = new T(CB, off, n); off += n * T.BYTES_PER_ELEMENT; }
  const q = 1 / hdr.qxz, Y = (k) => hdr.lvl0 + k * hdr.step;
  const nTop = A.tileK.length * 4 + A.pv.length / 2, nTopTri = A.tileK.length * 2 + A.pn.reduce((s, c) => s + c - 2, 0);
  const tp = new Float32Array(nTop * 3), tk = new Float32Array(nTop * 2), ti = new Uint32Array(nTopTri * 3);
  let v = 0, t = 0;
  for (let n = 0; n < A.tileK.length; n++) {        // whole sheets: one quad, same winding the tool emits
    const x0 = A.tile[2 * n] * q, z0 = A.tile[2 * n + 1] * q, s = A.tileS[n], y = Y(A.tileK[n]), d = A.tileD[n] / 10;
    const P = [[x0, z0], [x0 + s, z0], [x0 + s, z0 + s], [x0, z0 + s]];
    for (const [x, z] of P) { tp.set([x, y, z], v * 3); tk.set([A.tileK[n], d], v * 2); v++; }
    const b = v - 4; ti.set([b, b + 2, b + 1, b, b + 3, b + 2], t); t += 6;
  }
  let pv = 0;
  for (let n = 0; n < A.pn.length; n++) {            // sheet pieces along the contour lines: fans
    const c = A.pn[n], y = Y(A.pk[n]), d = A.pd[n] / 10, b = v; let ar = 0;
    for (let k = 0; k < c; k++) {
      const x = A.pv[2 * (pv + k)] * q, z = A.pv[2 * (pv + k) + 1] * q, k2 = (k + 1) % c;
      ar += x * A.pv[2 * (pv + k2) + 1] * q - A.pv[2 * (pv + k2)] * q * z;
      tp.set([x, y, z], v * 3); tk.set([A.pk[n], d], v * 2); v++;
    }
    for (let k = 1; k < c - 1; k++) { ti.set(ar < 0 ? [b, b + k, b + k + 1] : [b, b + k + 1, b + k], t); t += 3; }
    pv += c;
  }
  const nW = A.wk.length, wp = new Float32Array(nW * 12), wn = new Float32Array(nW * 12), wk = new Float32Array(nW * 8), wi = new Uint32Array(nW * 6);
  for (let n = 0; n < nW; n++) {                      // cut edges: a quad from the card top down one step
    const px = A.wxz[4 * n] * q, pz = A.wxz[4 * n + 1] * q, qx = A.wxz[4 * n + 2] * q, qz = A.wxz[4 * n + 3] * q;
    const L = Y(A.wk[n]), away = A.wf[n] ? 1 : -1, ex = qx - px, ez = qz - pz, el = Math.hypot(ex, ez) || 1;
    const nx = ez / el * away, nz = -ex / el * away, b = n * 4;
    wp.set([px, L, pz, qx, L, qz, qx, L - hdr.step, qz, px, L - hdr.step, pz], n * 12);
    for (let r = 0; r < 4; r++) { wn.set([nx, 0, nz], n * 12 + r * 3); wk.set([A.wk[n], A.wd[n] / 10], n * 8 + r * 2); }
    wi.set(away > 0 ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2], n * 6);
  }
  return { "tops.pos": tp, "tops.idx": ti, "tops.key": tk, "walls.pos": wp, "walls.nrm": wn, "walls.idx": wi, "walls.key": wk, grass: A.grass };
})();
const STEP = hdr.step;
// ---- world-building animation: uBuild 0 -> 1 places every card by hand (bottom layers first, rippling out from
// the building), then trees, the resin pour and the mountain flats. Cards drop ~3 m and settle, fading in by dither.
const UB = { uBuild: { value: SCROLL ? 0 : 1 }, uKMax: { value: hdr.kMax || hdr.levels }, uSheets: { value: hdr.tile ? 1 : 0 } };
const BUILD_VS = `
  uniform float uBuild, uKMax, uSheets; attribute vec2 aKey; varying float vBp;
  // cards: 0 .. ~0.5. Sheets (16 m pieces near the building): laid outwards (the framed ground, ~170 m, over the first ~45%) while each
  // spot still stacks bottom-up; the old one-key-per-card files keep the old timing.
  float bT(vec2 k){ return uSheets > .5 ? .5 * (.55 * (k.x - 1.) / uKMax + .45 * min(k.y / 170., 1.))
                                        : .5 * ((k.x - 1.) + 1.5 * min(k.y / 220., 1.)) / uKMax; }`;
const BUILD_MOVE = `
  float bp = clamp((uBuild - bT(aKey)) / .06, 0., 1.); vBp = bp;
  if (bp <= 0.) transformed = vec3(0., -500., 0.);
  else transformed.y += 3. * pow(1. - bp, 3.);`;
const BUILD_FS = `varying float vBp;
  float bdh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`;
const BUILD_DISCARD = `if (vBp < 1. && bdh(floor(gl_FragCoord.xy)) > vBp * 1.7) discard;`;
function buildDepth(mat) {               // shadows must follow the animation too
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, UB);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + BUILD_VS).replace("#include <begin_vertex>", "#include <begin_vertex>\n" + BUILD_MOVE);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + BUILD_FS).replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + BUILD_DISCARD); };
  d.customProgramCacheKey = () => "builddepth"; return d;
}
const LAYER_GLSL = `
  uniform float uStep, uLvl0;
  float lh(float x){ return fract(sin(x * 91.17) * 437.585); }
  // every card a touch different (cut from different sheets), so the layers read even where flat
  float layerTint(float y){ return 1. + .012 * (lh(floor((y - uLvl0) / uStep + .5)) - .5); }`;
function cardMaterial(kind) {
  const m = new THREE.MeshStandardMaterial({ color: kind === "top" ? PAL.top : PAL.wall, roughness: 0.95, metalness: 0,
    side: THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uStep = { value: STEP }; sh.uniforms.uLvl0 = { value: hdr.lvl0 };
    sh.uniforms.uSkin = { value: PAL.skin }; Object.assign(sh.uniforms, UB);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;\n" + BUILD_VS)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + BUILD_MOVE)
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp; uniform vec3 uSkin;\n" + LAYER_GLSL + BUILD_FS)
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + BUILD_DISCARD)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float grain = fract(sin(dot(floor(vWp.xz * 9.), vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= .985 + .03 * grain;                          // fine card grain
        ${kind === "top" ? "diffuseColor.rgb *= layerTint(vWp.y);" : `
        // the cut edge, bottom to top: glue joint (dark hairline) | foam/board core | face paper | a lit top arris
        float g = fract((vWp.y - uLvl0) / uStep + 1e-3);           // 0 at the card below, 1 at this card's top
        float joint = 1. - smoothstep(.0, .07, g);
        float face = smoothstep(.86, .9, g);
        vec3 core = diffuseColor.rgb;
        diffuseColor.rgb = mix(core, uSkin, face);
        diffuseColor.rgb *= 1. - .45 * joint;
        diffuseColor.rgb += .06 * smoothstep(.95, 1., g);
        diffuseColor.rgb *= layerTint(vWp.y - .5 * uStep);`}`);
    if (REAL) cardRealism(sh, kind);
    if (kind === "top" && !Q.has("nograss")) grassShader(sh);
    paintify(sh, 1, kind === "top" ? 0.03 : 0.06);
    if (GARDEN) gardenCard(sh, kind);
  };
  m.customProgramCacheKey = () => "card_" + kind + REAL + LOOK;
  if (GARDEN) { m.roughness = 0.97; }
  return m;
}
// garden ground: moss carpets where the grass mats lie, pale raked gravel on the rest, stream stones under the
// water; card edges become stratified granite ledges (the cardboard layer lines go away with uGM).
function gardenCard(sh, kind) {
  Object.assign(sh.uniforms, GU);
  const hasGrass = kind === "top" && !Q.has("nograss");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + GARDEN_GLSL)
    .replace("#include <lights_physical_fragment>", `
      if (uGM > .001) {
        vec3 gn_ = normalize(cross(dFdx(vWp), dFdy(vWp)));
        vec3 gc;
        ${kind === "top" && COAST ? `
          gc = coastGround(vWp.xz, vWp.xz, vWp.y, ${hasGrass ? "clamp(gGrass * 1.1, 0., 1.)" : ".5"});` : kind === "top" ? `
          vec2 p = vWp.xz;
          float brk = gN(p * .045) * .6 + gN(p * .17) * .4;                     // break up tiling
          vec3 moss = gTex(uMoss, p / 6.5) * (.8 + .4 * gTex(uMoss, p / 37. + .31).g / .55);
          moss *= mix(vec3(.92, 1.02, .9), vec3(1.08, 1.06, .86), brk);       // sunlit yellow-green vs shaded
          vec3 grav = gTex(uGravel, p / 4.) * vec3(.98, .97, .94) * (.94 + .1 * brk);
          // moss carpets everywhere; where no grass mat lies the moss is older and darker. Raked gravel only in a
          // court around her building (a karesansui forecourt), with a soft mossy rim.
          vec3 oldMoss = moss * vec3(.86, .9, .7) * (.92 + .2 * gN(p * .09));
          ${hasGrass ? "moss = mix(oldMoss, moss, clamp(gGrass * 1.2, 0., 1.));" : ""}
          vec2 cq = (p - uBldC) / vec2(26., 19.);
          float court = 1. - smoothstep(.85, 1.05, length(cq) + .12 * (gN(p * .25) - .5));
          gc = mix(moss, grav, court);
          // beach (Eric: Monterey): pale sand up to the berm, darker wet sand at the waterline, seabed below
          float sandK = 1. - smoothstep(uWaterY + 1.3, uWaterY + 2.4 + .8 * gN(p * .05), vWp.y);
          vec3 sand = gTex(uGravel, p / 3.) * vec3(1.12, 1.0, .8) * (.95 + .1 * gN(p * .3));
          sand = mix(sand, sand * vec3(.72, .68, .6), 1. - smoothstep(uWaterY - .1, uWaterY + .5, vWp.y));
          gc = mix(gc, sand, sandK);` : `
          vec3 st = gTri(uStone, vWp, gn_, 1. / 7.);
          float g = fract((vWp.y - uLvl0) / uStep + 1e-3);
          st *= 1. - .12 * (1. - smoothstep(0., .1, g));                       // a soft ledge shadow under each layer
          ${COAST ? `
          // low cut banks: earth/sand near the beach, granite higher up; grass hangs over the lip
          // the 0.75 m card steps should vanish into the slope: each riser wears the ground of its card top,
          // a touch darker at the foot (soft step shading, not a hard ledge)
          vec2 wq = vec2(abs(gn_.x) > abs(gn_.z) ? vWp.z : vWp.x, vWp.y);      // texture runs along the riser, not smeared down it
          float onRock = step(-38., vWp.x) * step(vWp.x, -4.) * step(-18., vWp.z) * step(vWp.z, 22.) * step(.3, vWp.y);
          gc = coastGround(vWp.xz, wq, vWp.y - g * uStep + uStep, .5) * (.9 + .08 * g);
          gc = mix(gc, st * vec3(1.02, .98, .93), onRock);                     // the outcrop keeps its granite faces
          normal = normalize(mix(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz, .8 * uGM * (1. - onRock)));   // lit like the slope, not a wall` : `
          st = mix(st, st * vec3(.78, .9, .7), .35 * smoothstep(.75, 1., g) * gN(vWp.xz * .3 + vWp.y));   // moss creeping over the lip
          gc = st * .92;`}`}
        diffuseColor.rgb = mix(diffuseColor.rgb, gc, uGM);
        roughnessFactor = mix(roughnessFactor, .97, uGM);
      }
      #include <lights_physical_fragment>`);
}
function meshFrom(pos, idx, nrm, mat, key) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aKey", new THREE.BufferAttribute(key, 2));
  if (nrm) g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (!nrm) { const n = new Float32Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute("normal", new THREE.BufferAttribute(n, 3)); }
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = buildDepth(); m.frustumCulled = false; return m;
}
const BLD_XZ0 = hdr.bld || [-3.87, 0.45];
const tops = meshFrom(part["tops.pos"], part["tops.idx"], null, cardMaterial("top"), part["tops.key"]);
const walls = meshFrom(part["walls.pos"], part["walls.idx"], part["walls.nrm"], cardMaterial("wall"), part["walls.key"]);
scene.add(tops, walls);

// ---- ground heights: baked by tools/contours.mjs (the 4.7 MB height.bin is no longer downloaded)
W.trees.forEach((t, i) => { t.g = SMOOTH && t.y != null ? t.y : hdr.treeY[i]; });
const snap = (y) => hdr.lvl0 + Math.floor((y - hdr.lvl0) / STEP + 1e-4) * STEP;   // top of the card under a point
const gy = (y) => (SMOOTH ? y : snap(y));                                        // ground under a prop: the real height on the smooth terrain
// ---- smooth terrain (Eric: the stepped cards read as a sand table and left little walls on the beach). One ground mesh
// from the baked heightfield, finer round the cove; it rises out of the board in a wave from her building as the world
// builds, white at first like the model, then takes the ground textures. Her lot keeps the card level the building stands on.
let skin = null;
if (SMOOTH) {
  const { n, box, lo, hi } = HJ.hf;
  const bm = await fetch("assets/hf.png?v=" + ASSET_V).then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none" }));
  const cv = new OffscreenCanvas(n, n), cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(bm, 0, 0);
  const d = cx.getImageData(0, 0, n, n).data, Hh = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) Hh[i] = lo + ((d[4 * i] << 8) | d[4 * i + 1]) / 65535 * (hi - lo);
  const hAt = (x, z) => {
    const fx = THREE.MathUtils.clamp((x - box[0]) / (box[1] - box[0]) * (n - 1), 0, n - 1.001), fz = THREE.MathUtils.clamp((z - box[2]) / (box[3] - box[2]) * (n - 1), 0, n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, o = j * n + i;
    return (Hh[o] * (1 - a) + Hh[o + 1] * a) * (1 - b) + (Hh[o + n] * (1 - a) + Hh[o + n + 1] * a) * b;
  };
  const O = HJ.origin, Rv = HJ.R, Bv = HJ.B, L0 = snap(hdr.bldY);
  const lotK = (x, z) => { const u = (x - O[0]) * Rv[0] + (z - O[1]) * Rv[1], v = (x - O[0]) * Bv[0] + (z - O[1]) * Bv[1];
    const dd = Math.hypot(Math.max(Math.abs(u - 2) - 27, 0), Math.max(-26 - v, v - 27, 0)); return 1 - THREE.MathUtils.smoothstep(dd, 0, 5); };
  const G = PHONE ? 220 : +(Q.get("tgrid") ?? 340), [bx0, bx1, bz0, bz1] = hdr.box, cxw = O[0] + 15 * Rv[0] + 55 * Bv[0], czw = O[1] + 15 * Rv[1] + 55 * Bv[1];
  const warp = (s, c, a, b) => { const f = 0.3 * s + 0.7 * s * s * s; return f >= 0 ? c + f * (b - c) : c + f * (c - a); };   // cells ~0.7 m by the cove, ~5 m at the rim
  const pos = new Float32Array((G + 1) * (G + 1) * 3), aD = new Float32Array((G + 1) * (G + 1)), idx = new Uint32Array(G * G * 6);
  for (let j = 0, v = 0; j <= G; j++) for (let i = 0; i <= G; i++, v++) {
    const x = warp(i / G * 2 - 1, cxw, bx0, bx1), z = warp(j / G * 2 - 1, czw, bz0, bz1), k = lotK(x, z);
    pos[v * 3] = x; pos[v * 3 + 1] = hAt(x, z) * (1 - k) + L0 * k; pos[v * 3 + 2] = z; aD[v] = Math.hypot(x - BLD_XZ0[0], z - BLD_XZ0[1]);
  }
  for (let j = 0, t = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * (G + 1) + i, b = a + 1, c = a + G + 1, e = c + 1; idx.set([a, c, b, b, c, e], t); t += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aD", new THREE.BufferAttribute(aD, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals(); g.computeBoundingSphere();
  const SKIN_VS = `#include <begin_vertex>
      float e = clamp((uBuild - .26 * min(aD / 420., 1.)) / .1, 0., 1.); vE = e;
      transformed.y -= pow(1. - e, 3.) * 7.; if (e <= 0.) transformed.y = -500.;`;
  const m = new THREE.MeshStandardMaterial({ color: PAL.top, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GU, UB);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uBuild; attribute float aD; varying vec3 vWp, vWn; varying float vE;")
      .replace("#include <begin_vertex>", SKIN_VS).replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz; vWn = normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp, vWn; varying float vE;\nfloat sdh(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n" + GARDEN_GLSL)
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (vE < 1. && sdh(floor(gl_FragCoord.xy)) > vE * 1.7) discard;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        if (uGM > .001) {
          vec3 gc = coastGround(vWp.xz, vWp.xz, vWp.y, .5);
          float steep = 1. - smoothstep(.72, .9, normalize(vWn).y);                         // banks and breaks of slope: bare rock and soil
          float tl = dot(gTex(uStone, vec2(vWp.x + vWp.z, vWp.y * 2.) / 5.), vec3(.3, .5, .2)) / .1;
          gc = mix(gc, ledgeRock(vWp, tl, 1., vWp.y), steep * step(uWaterY + .4, vWp.y) * .85);
          diffuseColor.rgb = mix(diffuseColor.rgb, gc, uGM);
        }`).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .97, uGM);");
  };
  m.customProgramCacheKey = () => "skin";
  skin = new THREE.Mesh(g, m); skin.receiveShadow = true; skin.castShadow = true; skin.frustumCulled = false;
  skin.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  skin.customDepthMaterial.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, UB);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uBuild; attribute float aD; varying float vE;").replace("#include <begin_vertex>", SKIN_VS); };
  scene.add(skin); tops.visible = walls.visible = false;
}
const BLD_XZ = hdr.bld || [-3.87, 0.45];

// ---- grass mats (Eric: the flat ground read as a plain brown area). Model makers lay static-grass mats and
// flock patches on the flat parts of a contour model. The mask (flat within ~7 m, above the shore, clear of her
// building) is baked by tools/contours.mjs; the shader cuts it into irregular patches and lays them after the
// cards, outwards from the building.
const GR = (() => {
  const n = hdr.grassN, [x0, x1, z0, z1] = BOX_ALL();
  const tex = new THREE.DataTexture(part.grass, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return { tex, box: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) };
})();
function BOX_ALL() { const b = hdr.box || [W.x0, W.x1, W.z_at_row0, W.z_at_rowN]; return [b[0], b[1], b[2], b[3]]; }
const GRASS = NIGHT ? [0x55634a, 0x4c5a44, 0x66704f, 0x6b6a4c] : [0x95a072, 0x869664, 0xa5aa78, 0xb3ad7f];   // static grass + a straw tone
function grassShader(sh) {
  Object.assign(sh.uniforms, { uGrass: { value: GR.tex }, uGrassBox: { value: GR.box }, uBld2: { value: new THREE.Vector2(...BLD_XZ) },
    uG0: { value: col(GRASS[0]) }, uG1: { value: col(GRASS[1]) }, uG2: { value: col(GRASS[2]) }, uG3: { value: col(GRASS[3]) } });
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      uniform sampler2D uGrass; uniform vec4 uGrassBox; uniform vec2 uBld2; uniform vec3 uG0, uG1, uG2, uG3; uniform float uBuild;
      float gh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
      float gGrass, gTuft;`)
    .replace("#include <color_fragment>", `#include <color_fragment>
      {
        vec2 p = vWp.xz;
        float mask = texture2D(uGrass, (p - uGrassBox.xy) * uGrassBox.zw).r;
        float n = .55 * gn(p * .05) + .3 * gn(p * .14 + 7.) + .15 * gn(p * .45 + 3.);   // mat outlines: torn by hand
        float cutv = mask * .9 + n * .55 - .62;
        // laid after the cards, outwards from the building, a mat at a time (~4 m pieces)
        float born = .44 + .14 * min(length(p - uBld2) / 200., 1.) + .025 * gh(floor(p / 4.));
        float laid = smoothstep(born, born + .012, uBuild);
        gGrass = smoothstep(0., .035, cutv) * laid;
        float fib = gh(floor(p * 26.)), clump = gn(p * 1.3);
        gTuft = clump;
        vec3 g = mix(mix(uG0, uG1, clump), uG2, smoothstep(.55, .9, gn(p * .33 + 11.)));
        g = mix(g, uG3, .55 * smoothstep(.62, .95, gn(p * .2 + 5.)));                    // straw-coloured drifts
        g *= .82 + .3 * fib;                                                              // single static-grass fibres
        g *= 1. - .18 * (1. - smoothstep(0., .12, cutv));                                 // the mat edge thins out over the card
        diffuseColor.rgb = mix(diffuseColor.rgb, g, gGrass);
      }`)
    .replace("#include <emissivemap_fragment>", `
      if (gGrass > .01) {                                                                 // fuzzy, not paper: bumpy fibres, no sheen
        float e = .08; vec2 p = vWp.xz * 3.1;
        float h0 = gn(p), hx = gn(p + vec2(e, 0.)), hz = gn(p + vec2(0., e));
        vec3 nw = normalize(vec3(-(hx - h0) / e * .18, 1., -(hz - h0) / e * .18));
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(nw, 0.)).xyz), gGrass));
        roughnessFactor = mix(roughnessFactor, 1., gGrass);
      }
      #include <emissivemap_fragment>`);
}

// ---- model-maker trees: foam crowns on wire trunks, swaying from the base
const U = { uTime: { value: 0 }, uWind: { value: +(Q.get("wind") || 1) }, uBuild: UB.uBuild };
const TREE_VS = `uniform float uTime, uWind, uBuild; attribute float aH, aBorn;`;
const TREE_MOVE = `
        #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz;
        float sy = length(instanceMatrix[1].xyz), sx = length(instanceMatrix[0].xyz);
        float hf = clamp(position.y * sy / aH, 0., 1.); hf *= hf;          // height fraction of the WHOLE tree (trunk + crown agree)
        float ph = ip.x * .043 + ip.z * .037;
        float gust = .6 + .4 * sin(uTime * .33 + ip.x * .006) * sin(uTime * .21 + ip.z * .007 + 1.);
        float b = (sin(uTime * 1.05 + ph) + .3 * sin(uTime * 2.4 + ph * 1.7)) * gust * uWind;
        transformed.x += b * .024 * aH * hf / sx; transformed.z += b * .013 * aH * hf / sx;   // ~2.4% of the tree height at the top (Eric: a third of the 1.6x preview)
        float gr = clamp((uBuild - aBorn) / .05, 0., 1.);                // planted: pops up with a small overshoot
        float s_ = gr <= 0. ? 0. : 1. + 2.2 * pow(gr - 1., 3.) + 1.2 * pow(gr - 1., 2.);
        transformed *= s_;
        #endif`;

function swayMaterial(isTrunk = false) {
  const m = REAL ? flockMaterial(0xffffff, isTrunk) : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  if (GARDEN && m.sheen !== undefined) { m.sheen = isTrunk ? 0 : 0.25; m.sheenColor?.set(0xd8f0b0); }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + TREE_VS)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + TREE_MOVE);
    if (m.userData.flock) flockShader(sh);
    paintify(sh, 0.8, 0.12);
  };
  m.customProgramCacheKey = () => "sway" + !!m.userData.flock + LOOK;
  return m;
}
const BOX = hdr.box || [-1e9, 1e9, -1e9, 1e9], M = 1.5;   // board edges (metres); trees stay a little inside
const TREES = W.trees.filter((t) => Math.hypot(t.x - EYE.x, t.z - EYE.z) > t.r + 28
  && t.x - t.r > BOX[0] + M && t.x + t.r < BOX[1] - M && t.z - t.r > BOX[2] + M && t.z + t.r < BOX[3] - M);   // none overhead (the film kept them out of its frame, not out of the eye's space)
// Front-right of the hub (Eric: those trees were big and pulled the eye). Seen from the hub camera, trees in the
// right part of the frame and nearer than ~160 m are scaled to 0.68x and thinned: one whose crown would overlap a
// bigger kept neighbour's is left out (scale 0, so every other tree keeps its type, colour and size).
// ?trees_fr=0 for the old planting.
const FR = Q.get("trees_fr") !== "0";
{
  const hp = new THREE.Vector3(), hq = new THREE.Quaternion(); introPose(1, hp, hq);
  const hf = new THREE.Vector3(0, 0, -1).applyQuaternion(hq), hr = new THREE.Vector3(1, 0, 0).applyQuaternion(hq), tanH = Math.tan(HFOV / 2), d = new THREE.Vector3();
  for (const t of TREES) {
    d.set(t.x, t.g, t.z).sub(hp);
    const a = d.dot(hr) / Math.max(1e-3, d.dot(hf)) / tanH;                    // -1 .. 1 across the 16:9 frame
    t._fr = FR ? THREE.MathUtils.smoothstep(a, 0.2, 0.4) * (1 - THREE.MathUtils.smoothstep(d.length(), 160, 200)) : 0;
    t._shrink = 1 - 0.32 * t._fr; t._out = false;
  }
  const kept = [];
  TREES.filter((t) => t._fr > 0.3).sort((p, q) => q.r - p.r).forEach((t) => {
    if (kept.some((k) => Math.hypot(k.x - t.x, k.z - t.z) < 0.8 * (t.r * t._shrink + k.r * k._shrink))) t._out = true; else kept.push(t);
  });
}
const trees = new THREE.Group(); scene.add(trees);
const BLD = { x: (hdr.bld || [-3.87, 0.45])[0], z: (hdr.bld || [-3.87, 0.45])[1] };
const rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
const TYPE = Q.get("trees");                         // ?trees=foam|lichen|wire|pine to see one type everywhere
const groups = new Map();                            // "type:variant" -> trees
TREES.forEach((t, k) => {
  let [type, v] = pickType(t, k);
  if (TYPE && t.kind !== "pine") type = TYPE;
  const key = type + ":" + v; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(t);
});
const STEM = GARDEN ? { dowel: PAL.trunk, twig: PAL.trunk, wire: PAL.trunk } : { dowel: PAL.trunk, twig: new THREE.Color(NIGHT ? 0x6d5a45 : 0x8a6f52), wire: new THREE.Color(NIGHT ? 0x7d6a4c : 0xa88a5a) };
// ---- Monterey forest (Eric: tall forest trees, similar style, different species): procedural trees (forest.js)
// with Artlist foliage/bark photos. Species by place: wind-shaped Monterey cypress on the bluff near the sea, coast
// live oaks among the broadleaf spots, Monterey pine / Douglas fir / coast redwood (tallest, furthest inland) in the
// conifer stands. ?forest=0 for the old foam trees.
const FOREST = COAST && Q.get("forest") !== "0";
if (FOREST) {
  const texF = (f, srgb = true) => { const t = new THREE.TextureLoader().load(`assets/tex/${f}?v=${ASSET_V}`); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const leafTex = {}, barkTex = { red: texF("bark_red.jpg"), grey: texF("bark_grey.jpg") };
  for (const b of Object.values(barkTex)) { b.wrapS = b.wrapT = THREE.RepeatWrapping; }
  const SP = { redwood: "red", fir: "grey", pine: "grey", cypress: "red", oak: "grey" };
  const SEA = new THREE.Vector2(-0.45, 0.89).normalize();
  const byKey = new Map();
  TREES.forEach((t, k) => {
    const h1 = ((Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1 + 1) % 1;
    const s = (t.x - BLD.x) * SEA.x + (t.z - BLD.z) * SEA.y;           // seaward distance from her building (shore ~ +62 m)
    let sp = t.sp;                                                      // planted in species patches by tools/forest_scatter.py
    if (sp) ;
    else if (s > 15) sp = "cypress";
    else if (t.kind !== "pine") sp = h1 < 0.7 ? "oak" : "cypress";
    else sp = s < -110 && h1 < 0.55 ? "redwood" : h1 < 0.4 ? "pine" : h1 < 0.75 ? "fir" : "redwood";
    const key = sp + ":" + (k % 3); if (!byKey.has(key)) byKey.set(key, []); byKey.get(key).push(t);
  });
  const TALL = { redwood: 1.65, fir: 1.35, pine: 1.15, cypress: 0.85, oak: 0.8 };
  // per-tree tint over the foliage photo (white = the photo as is): small hue/brightness shifts so stands aren't clones
  const tint = { redwood: [0xe8f0d8, 0xd6e4c8], fir: [0xe0ece6, 0xf0f6ee], pine: [0xf2f6dc, 0xe4eed0], cypress: [0xd8e6cc, 0xe6eed8], oak: [0xf0f4d8, 0xe2ecc8] };
  // near trees (within ~170 m of her building) are full detail and cast shadows; far ones use the light version
  const split = new Map();
  for (const [key, list] of byKey) for (const t of list) {
    const far = Math.hypot(t.x - BLD.x, t.z - BLD.z) > 170 ? 1 : 0, k2 = key + ":" + far;
    if (!split.has(k2)) split.set(k2, []); split.get(k2).push(t);
  }
  for (const [key, list] of split) {
    const [sp, v, far] = key.split(":"); const G = buildTree(sp, +v + 1, +far);
    leafTex[sp] ??= texF(`leaf_${sp}.png`);
    const sway = (m, depth = false) => {
      m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + TREE_VS).replace("#include <begin_vertex>", "#include <begin_vertex>\n" + TREE_MOVE); };
      m.customProgramCacheKey = () => "forest" + (depth ? "d" : "") + (m.alphaTest > 0 ? "a" : ""); return m; };
    const leafMat = sway(new THREE.MeshStandardMaterial({ map: leafTex[sp], alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 }));
    const woodMat = sway(new THREE.MeshStandardMaterial({ map: barkTex[SP[sp]], roughness: 0.95, metalness: 0 }));
    const parts = [[G.leaves, leafMat, true], [G.wood, woodMat, false]];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), hs = [], born = [], mats = [];
    list.forEach((t) => {
      const y = gy(t.g) - 0.15;
      born.push(0.56 + 0.26 * Math.min(Math.hypot(t.x - BLD.x, t.z - BLD.z) / 180, 1) + 0.03 * rnd());
      const near = Math.min(1, Math.hypot(t.x - EYE.x, t.z - EYE.z) / 140);
      const h = Math.min(Math.max(t.h, 9) * TALL[sp], 34) * (0.7 + 0.3 * near) * (0.9 + 0.2 * rnd()) * t._shrink; hs.push(h);
      t._h = h; t._w = h * 0.5; t._y = y; t._type = sp;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      m4.compose(new THREE.Vector3(t.x, y, t.z), q, t._out ? new THREE.Vector3(1e-4, 1e-4, 1e-4) : new THREE.Vector3(h * (0.92 + 0.16 * rnd()), h, h * (0.92 + 0.16 * rnd())));
      mats.push(m4.clone());
    });
    for (const [geo, mat, isLeaf] of parts) {
      const im = new THREE.InstancedMesh(geo.clone(), mat, list.length);
      list.forEach((t, k) => { im.setMatrixAt(k, mats[k]); im.setColorAt(k, isLeaf ? c.set(tint[sp][k % 2]).multiplyScalar(1.05 + 0.2 * rnd()) : c.setRGB(1, 1, 1)); });
      im.geometry.setAttribute("aH", new THREE.InstancedBufferAttribute(new Float32Array(hs), 1));
      im.geometry.setAttribute("aBorn", new THREE.InstancedBufferAttribute(new Float32Array(born), 1));
      const dm = sway(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: isLeaf ? leafTex[sp] : null, alphaTest: isLeaf ? 0.45 : 0 }), true);
      im.customDepthMaterial = dm; im.frustumCulled = false; im.castShadow = far === "0"; im.receiveShadow = true; im.userData.treeType = sp; trees.add(im);
    }
  }
}
for (const [key, list] of FOREST ? [] : groups) {
  const [type, v] = key.split(":"); const G = BUILD[type](+v);
  const crownMat = swayMaterial(); if (G.doubleSide) crownMat.side = THREE.DoubleSide;
  const stemMat = swayMaterial(true); if (G.stemKind === "wire") { stemMat.roughness = 0.45; stemMat.metalness = 0.6; }
  const crown = new THREE.InstancedMesh(G.crown, crownMat, list.length);
  const stem = new THREE.InstancedMesh(G.stem, stemMat, list.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), hs = [], born = [];
  list.forEach((t, k) => {
    const y = gy(t.g);
    born.push(0.56 + 0.26 * Math.min(Math.hypot(t.x - BLD.x, t.z - BLD.z) / 180, 1) + 0.03 * rnd());   // planted after the terrain, rippling out from the building
    const near = Math.min(1, Math.hypot(t.x - EYE.x, t.z - EYE.z) / 140);
    const h = Math.min(t.h, 19) * (0.6 + 0.4 * near) * (0.92 + 0.16 * rnd()) * t._shrink; hs.push(h);
    const wdt = (t.kind === "pine" ? t.r * 2.1 : t.r * 2.0) * (0.6 + 0.4 * near) * (type === "wire" ? 1.15 : 1) * t._shrink;
    t._h = h; t._w = wdt; t._y = y; t._type = type;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
    m4.compose(new THREE.Vector3(t.x, y, t.z), q, t._out ? new THREE.Vector3(1e-4, 1e-4, 1e-4) : new THREE.Vector3(wdt, h, wdt));
    crown.setMatrixAt(k, m4); stem.setMatrixAt(k, m4);
    const pal = t.kind === "pine" ? PAL.pine : type === "lichen" ? PAL.lichen : PAL.leaf;
    crown.setColorAt(k, c.set(pal[(k + +v) % pal.length]).multiplyScalar(0.94 + 0.12 * rnd()));
    stem.setColorAt(k, STEM[G.stemKind]);
  });
  for (const im of [crown, stem]) {
    im.geometry = im.geometry.clone();
    im.geometry.setAttribute("aH", new THREE.InstancedBufferAttribute(new Float32Array(hs), 1));
    im.geometry.setAttribute("aBorn", new THREE.InstancedBufferAttribute(new Float32Array(born), 1));
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    dm.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + TREE_VS).replace("#include <begin_vertex>", "#include <begin_vertex>\n" + TREE_MOVE); };
    dm.customProgramCacheKey = () => "treedepth"; im.customDepthMaterial = dm; im.frustumCulled = false;
    im.castShadow = im.receiveShadow = true; im.userData.treeType = type; trees.add(im);
  }
}

// ---- the building (white foam) and the far range (pale card silhouettes)
// building_rig.glb (3d/scripts/export_building_rig.py): her 38 foam-board panels with the cousin's three chained
// hinges, so it can open and close on click. mountains.glb (0.76 MB, cut from the live hub's world.glb by
// tools/glb_subset.py) only where they're shown (?view=..., ?mtn); the default downward view has none.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Baked light (Eric #7): building_rig_lm.glb = the same panels plus lightmap UVs; assets/tex/building_lm.png = how much sky and bounced light
// reaches each point, baked in Blender Cycles for the closed and the open pose (3d/scripts/bake_building_light.py). ?lm=0 = without; ?lmk=<0..1.5> strength.
const LMK = +(Q.get("lm") ?? Q.get("lmk") ?? 1);
const glbs = await Promise.all([LMK > 0 ? "building_rig_lm" : "building_rig", ...(!DOWNCAM || Q.has("mtn") ? ["mountains"] : [])].map((n) => loader.loadAsync(`assets/${n}.glb?v=${ASSET_V}`)));
for (const g of glbs) { g.scene.scale.setScalar(100); g.scene.updateMatrixWorld(true); }
const take = (name) => { for (const g of glbs) { const o = g.scene.getObjectByName(name); if (o) return o.isMesh ? o : o.children.find((c) => c.isMesh); } return null; };
const building = glbs[0].scene;                                    // root group (x100): static panels + hinge_A > B > C
const bldMeshes = []; building.traverse((o) => { if (o.isMesh) bldMeshes.push(o); });
const HINGES = ["hinge_A", "hinge_B", "hinge_C"].map((n) => building.getObjectByName(n));
// hinge angles (deg, about the vertical, each relative to its parent). REST = the film's end pose, which the page
// has always shown; OPENED = the facade swung out flat to the right (the photo's pose). Eric: click opens, click closes.
const REST = [-90, 90, 35], OPENED = [0, 0, 0];
// Eric: the outer wing swings outwards while the building opens, all at once (the wing gets a small head start).
// Path checked in Blender with a BVH collision sweep (81 samples): no panel passes through another.
const bMat = new THREE.MeshStandardMaterial({ color: 0xf3f0e9, roughness: 0.82, metalness: 0, emissive: 0x000000 });
// foam board: 5 mm boards in the cousin's model (~0.63 m here). Per triangle: is it a cut edge (one side
// about one board thick)? and where across the thickness is each vertex (0..1) -> paper skins on the edge.
for (const mesh of bldMeshes) {
  let g = mesh.geometry; g = g.index ? g.toNonIndexed() : g; mesh.geometry = g; mesh.material = bMat;
  const P = g.attributes.position, n = P.count, edge = new Float32Array(n), across = new Float32Array(n), panel = new Float32Array(n);
  const sc = new THREE.Vector3(); mesh.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), sc);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], nn = new THREE.Vector3();
  const T = 0.9;                                                   // metres: anything this thin is a cut edge
  for (let t = 0; t < n; t += 3) {
    a.fromBufferAttribute(P, t).multiply(sc); b.fromBufferAttribute(P, t + 1).multiply(sc); c.fromBufferAttribute(P, t + 2).multiply(sc);
    e[0].subVectors(b, a); e[1].subVectors(c, b); e[2].subVectors(a, c);
    const L = e.map((v) => v.length()), hyp = L.indexOf(Math.max(...L)), legs = [0, 1, 2].filter((i) => i !== hyp);
    const short = L[legs[0]] < L[legs[1]] ? legs[0] : legs[1];
    const isEdge = L[short] < T ? 1 : 0, dir = e[short].clone().normalize();
    const verts = [a, b, c], base = Math.min(...verts.map((v) => v.dot(dir)));
    nn.crossVectors(e[0], e[2]).normalize();
    const id = Math.abs(Math.sin(Math.round(nn.x * 4) * 12.9 + Math.round(nn.y * 4) * 78.2 + Math.round(nn.z * 4) * 37.7 + Math.round(nn.dot(a) / 2) * 3.1 + bldMeshes.indexOf(mesh) * 1.7) * 43758.5) % 1;
    for (let k = 0; k < 3; k++) { edge[t + k] = isEdge; across[t + k] = isEdge ? (verts[k].dot(dir) - base) / L[short] : 0; panel[t + k] = id; }
  }
  // a long thin triangle inside a wall face also passes the "thin" test: only keep edges whose whole plane is edge strips
  const wallIds = new Set(); for (let t = 0; t < n; t += 3) if (!edge[t]) wallIds.add(panel[t]);
  for (let t = 0; t < n; t++) if (edge[t] && wallIds.has(panel[t])) { edge[t] = 0; across[t] = 0; }
  g.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1));
  g.setAttribute("aAcross", new THREE.BufferAttribute(across, 1));
  g.setAttribute("aPanel", new THREE.BufferAttribute(panel, 1));
  g.computeVertexNormals();
  mesh.castShadow = mesh.receiveShadow = true;
}
const BU = { uLM: { value: null }, uOpenT: { value: 0 }, uBounce: { value: 0 }, uGlow: { value: 0 }, uLampPos: { value: new THREE.Vector3() }, uBaseY: { value: 0 } };
bMat.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, BU, LOOK_U);
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aEdge, aAcross, aPanel; varying float vEdge, vAcross, vPanel; varying vec3 vBp, vBn; varying vec2 vLm;")
    .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvEdge = aEdge; vAcross = aAcross; vPanel = aPanel; vLm = uv; vBp = (modelMatrix * vec4(transformed, 1.)).xyz; vBn = normalize(mat3(modelMatrix) * objectNormal);");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      varying float vEdge, vAcross, vPanel; varying vec3 vBp, vBn; varying vec2 vLm; uniform float uGlow, uBaseY, uBounce, uOpenT; uniform vec3 uLampPos; uniform sampler2D uLM;
      float lmOcc = 1.;
      uniform float uLook, uPM, uBLook, uBPM; uniform sampler2D uConcrete, uWash, uWoodD, uWoodN;
      ${PAINT_GLSL}
      ${PASTEL_GLSL}
      vec3 tri(sampler2D t, vec3 p, vec3 n, float k){ vec3 w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z;
        return texture2D(t, p.zy * k).rgb * w.x + texture2D(t, p.xz * k).rgb * w.y + texture2D(t, p.xy * k).rgb * w.z; }
      float bh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`)
    .replace("#include <color_fragment>", `#include <color_fragment>
      diffuseColor.rgb *= .985 + .03 * vPanel;                           // each board a slightly different white
      if (vEdge > .5) {
        // the cut edge: bright foam core with fine bubbles between two cream paper skins
        float skin = 1. - smoothstep(.0, .12, vAcross) * smoothstep(1., .88, vAcross);
        vec3 foam = vec3(1.) * (.97 + .04 * bh(floor(vBp * 9.)));
        diffuseColor.rgb = mix(foam, diffuseColor.rgb * vec3(.97, .95, .9), skin);
      }
      diffuseColor.rgb *= 1. - .06 * smoothstep(1.2, 0., vBp.y - uBaseY);   // a little grime at the foot
      if (uBLook > .5 && uBLook < 1.5) {                                   // real: board-formed concrete everywhere
        vec3 cc = tri(uConcrete, vBp, normalize(vBn), 1. / 4.5);
        vec3 rc = cc * (.97 + .06 * vPanel) * 1.04;
        rc = mix(rc, vec3(dot(rc, vec3(.3, .55, .15))) * vec3(.95, .98, 1.03), ${COOL.toFixed(3)});   // Eric: a cooler, greyer concrete (?cool=0 = the warm beige)
        rc *= 1. - .1 * smoothstep(1.5, 0., vBp.y - uBaseY);                                   // damp foot, like real concrete
        diffuseColor.rgb = mix(diffuseColor.rgb, rc, uLook > .5 && uLook < 1.5 ? 1. : uBPM);   // on the flat layout the intro stays the white model
      } else if (uBLook > 1.5 && uBLook < 2.5) {                           // painted: warm cream plaster with a soft wash
        vec3 wsh = tri(uWash, vBp, normalize(vBn), 1. / 26.);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.97, .94, .88), wsh * vec3(1.02, .99, .95), .3) * (.985 + .03 * vPanel), uBPM);
      } else if (uBLook > 2.5) {                                         // pastel: coloured plaster boards under the same soft wash
        vec3 wsh = tri(uWash, vBp, normalize(vBn), 1. / 26.);
        vec3 pc = pastelCol(vPanel, normalize(vBn), step(.5, vEdge));
        if (uBLook > 3.5) {                                              // painted timber: planks run level along the walls
          vec3 wn = normalize(vBn), ww = pow(abs(wn), vec3(6.)); ww /= ww.x + ww.y + ww.z;
          float wd = texture2D(uWoodD, vBp.zy * ${WOOD_K}).r * ww.x + texture2D(uWoodD, vBp.xz * ${WOOD_K}).r * ww.y + texture2D(uWoodD, vBp.xy * ${WOOD_K}).r * ww.z;
          wd = clamp(wd * 2., .5, 1.2); wd = mix(wd, smoothstep(.5, 1.2, wd) * .7 + .5, .5);   // fresh paint: keep the plank gaps and grain, soften the worn patches
          pc *= mix(1., mix(wd, 1., .15) , ${(0.6 * WOOD).toFixed(3)} * (1. - .5 * step(.5, vEdge)));
          pc = mix(pc, pc * vec3(1.02, .99, .95), ${(0.3 * WOOD).toFixed(3)} * smoothstep(1., .6, wd));   // where the paint is thin the warm wood shows through
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, pc * mix(vec3(1.), wsh * vec3(1.04, 1.01, .97) / .8, .28), uBPM);
      }`)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      if (uBLook > 3.5) {                                                // plank relief from the scan's normal map, projected like the colour
        vec3 wn = normalize(vBn), ww = pow(abs(wn), vec3(6.)); ww /= ww.x + ww.y + ww.z;
        vec2 nx = texture2D(uWoodN, vBp.zy * ${WOOD_K}).xy * 2. - 1., ny = texture2D(uWoodN, vBp.xz * ${WOOD_K}).xy * 2. - 1., nz = texture2D(uWoodN, vBp.xy * ${WOOD_K}).xy * 2. - 1.;
        vec3 dW = vec3(0., nx.y, nx.x) * ww.x + vec3(ny.x, 0., ny.y) * ww.y + vec3(nz.x, nz.y, 0.) * ww.z;
        normal = normalize(normal + mat3(viewMatrix) * dW * ${(0.9 * WOOD_BUMP).toFixed(3)} * uBPM * (gl_FrontFacing ? 1. : -1.));
      }`)
    .replace("#include <lights_fragment_end>", `
      ${LMK > 0 ? `{ // baked light: irradiance from an even sky (with bounces) at this point, over what an open surface facing the same way would get
        vec2 lm = texture2D(uLM, vLm).rg; float E = pow(mix(lm.r, lm.g, uOpenT), 2.2) * 1.25;
        float ref = mix(.35, 1., .5 + .5 * normalize(vBn).y);
        lmOcc = mix(1., clamp(pow(E / ref, .8), .22, 1.3), ${LMK.toFixed(3)});
        irradiance *= lmOcc; iblIrradiance *= lmOcc; radiance *= min(lmOcc, 1.); }` : ""}
      #include <lights_fragment_end>`)
    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      // night: surfaces facing the lamp inside the building glow warm (light boxes behind vellum, as model makers do)
      { vec3 L = uLampPos - vBp; float d = length(L); float facing = max(dot(normalize(vBn), L / d), 0.);
        totalEmissiveRadiance += vec3(1., .66, .36) * uGlow * facing * smoothstep(26., 4., d); }
      { vec3 wN = inverseTransformDirection(normal, viewMatrix); float dn = clamp(.5 - .5 * wN.y, 0., 1.) * min(lmOcc, 1.);   // sunlit ground throws light back up: undersides are a soft grey, not black
        totalEmissiveRadiance += diffuseColor.rgb * vec3(.62, .6, .55) * dn * dn * ${(0.5 * BOUNCE * 1).toFixed(3)} * uBounce; }`);
};
bMat.onBeforeCompile = ((orig) => (sh) => { orig(sh);
  if (BLOOK === 1) bMat.roughness = 0.9;
  if (BLOOK >= 2) sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
      outgoingLight = mix(outgoingLight, paintShade(diffuseColor.rgb, outgoingLight, vBp, tri(uWash, vBp, normalize(vBn), 1. / 26.).r), uBPM);
      #include <opaque_fragment>`);
})(bMat.onBeforeCompile);
bMat.customProgramCacheKey = () => "foamboard" + BLOOK + LMK;
if (LMK > 0) { const t = texL.load(`assets/tex/building_lm.webp?v=${ASSET_V}`); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; BU.uLM.value = t; }
// ---- opening / closing: one progress value 0 (rest) .. 1 (open). All three hinges move together, eased in and out
// (a hand moving the model); the outer wing (B, C) leads slightly, the facade (A) follows. Closing runs it
// backwards. Clicking mid-way turns it round.
const OPEN = { t: 0, target: 0, dur: 0.97 };   // Eric: 0.97 s to open, 0.97 s to close
const HSPAN = [[0.12, 1], [0, 0.85], [0, 0.75]];
const easeIO = (x) => x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
function poseHinges(t) {
  HINGES.forEach((h, i) => {
    const [a, b] = HSPAN[i], k = easeIO(THREE.MathUtils.clamp((t - a) / (b - a), 0, 1));
    h.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(THREE.MathUtils.lerp(REST[i], OPENED[i], k)));
  });
  building.updateMatrixWorld(true);
}
poseHinges(0);
scene.add(building);
const mountains = take("mountains");
if (mountains && Q.has("mtn")) {
  const mm = new THREE.MeshStandardMaterial({ color: NIGHT ? 0x6f788c : 0xd9d1c2, roughness: 1, flatShading: true });
  mm.onBeforeCompile = (sh) => {      // terrace the far range into card layers too (coarser: 30 m)
    sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 wq = modelMatrix * vec4(transformed, 1.); float yq = floor(wq.y / 30.) * 30.; transformed.y += (yq - wq.y) / 100.;");
  };
  mm.fog = false; mm.color.multiplyScalar(NIGHT ? 1 : 0.92);   // fog washed them into clouds
  mountains.material = mm; mountains.castShadow = false; mountains.receiveShadow = false;
  const mw = mountains.matrixWorld.clone(); scene.add(mountains); mountains.matrixAutoUpdate = false; mountains.matrix.copy(mw);
}
// ---- the board: plinth under the cards + the table it sits on (studio sweep behind)
const PL = { h: 12, lip: 0.0 };
const plinthMat = new THREE.MeshStandardMaterial({ color: NIGHT ? 0x8d8170 : 0xd9c6a3, roughness: 0.8 });
plinthMat.onBeforeCompile = (sh) => {          // birch-ply edge: thin laminations
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp2;").replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWp2 = (modelMatrix * vec4(transformed, 1.)).xyz;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp2;")
    .replace("#include <color_fragment>", "#include <color_fragment>\nfloat ply = fract(vWp2.y / 1.3); diffuseColor.rgb *= .9 + .1 * smoothstep(.0, .18, ply) * smoothstep(1., .82, ply);");
};
const plinth = new THREE.Mesh(new THREE.BoxGeometry(BOX[1] - BOX[0], PL.h, BOX[3] - BOX[2]), plinthMat);
plinth.position.set((BOX[0] + BOX[1]) / 2, hdr.lvl0 - PL.h / 2, (BOX[2] + BOX[3]) / 2);
plinth.castShadow = plinth.receiveShadow = true; scene.add(plinth);
const table = new THREE.Mesh(new THREE.CircleGeometry(30000, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: PAL.hor, roughness: 1 }));
table.position.y = hdr.lvl0 - PL.h; table.receiveShadow = true; scene.add(table);

// ---- backdrop: the film's mountain ranges as cut-out card flats standing on the table behind the board.
// Each range's skyline is measured from the hub camera (azimuth -> max elevation) so the flats sit where the
// mountains sat in the film's frame; nearer flats darker, farther ones paler (aerial perspective in card).
const flats = new THREE.Group(); scene.add(flats);   // rises into view only near the hub pose (see tick)
if (mountains && !Q.has("mtn")) {
  const pos = mountains.geometry.attributes.position, mw = mountains.matrixWorld, v = new THREE.Vector3();
  const fwd = new THREE.Vector3(FWD.x, 0, FWD.z).normalize(), rgt = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const pts = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mw).sub(EYE);
    const f = v.dot(fwd); if (f < 50) continue;
    pts.push({ az: Math.atan2(v.dot(rgt), f), el: Math.atan2(v.y, Math.hypot(f, v.dot(rgt))), d: Math.hypot(f, v.dot(rgt)) });
  }
  const ds = pts.map((p) => p.d).sort((a, b) => a - b), q = (t) => ds[Math.floor(t * (ds.length - 1))];
  const bands = [[q(0), q(0.4)], [q(0.4), q(0.75)], [q(0.75), q(1) + 1]];
  const AZ = 1.25, NB = 220;                               // +-72 deg, plenty for the widest screens and parallax
  const tableY = hdr.lvl0 - PL.h; flats.position.y = tableY;
  const tones = NIGHT ? [0x4c5568, 0x5d6779, 0x707a8c] : [0xa3a49d, 0xbabdba, 0xd0d5d8];
  const DEPTH = [228, 262, 296];                           // metres in front of the eye, just past the board's back edge
  bands.forEach(([d0, d1], b) => {
    const top = new Float32Array(NB).fill(-1);
    for (const p of pts) if (p.d >= d0 && p.d < d1 && Math.abs(p.az) < AZ) { const k = Math.floor((p.az + AZ) / (2 * AZ) * NB); top[k] = Math.max(top[k], p.el); }
    // fill gaps, then smooth a little: a knife follows the line, not every vertex
    for (let k = 0; k < NB; k++) if (top[k] < -0.5) { let l = k, r = k; while (l > 0 && top[l] < -0.5) l--; while (r < NB - 1 && top[r] < -0.5) r++; top[k] = Math.max(top[l], top[r], -0.02); }
    const sm = top.map((_, k) => { let a = 0, n = 0; for (let j = -2; j <= 2; j++) { const t = top[Math.min(NB - 1, Math.max(0, k + j))]; a += t; n++; } return a / n; });
    const D = DEPTH[b], shape = new THREE.Shape();
    const X = (k) => D * Math.tan(-AZ + (k + 0.5) / NB * 2 * AZ), Y = (k) => EYE.y + Math.tan(sm[k]) * D / Math.cos(-AZ + (k + 0.5) / NB * 2 * AZ) - tableY;
    shape.moveTo(X(0), 0);
    for (let k = 0; k < NB; k += 2) shape.lineTo(X(k), Math.max(2, Y(k) + 4 * b));   // farther ranges stand a touch taller so they peek over
    shape.lineTo(X(NB - 1), 0); shape.lineTo(X(0), 0);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1.2, bevelEnabled: false, curveSegments: 1 });
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: tones[b], roughness: 0.95 }));
    m.material.fog = false;
    // place the flat facing the eye: local x -> right, y -> up, its face at depth D
    const basis = new THREE.Matrix4().makeBasis(rgt.clone().negate().negate(), new THREE.Vector3(0, 1, 0), fwd.clone().negate());
    m.matrixAutoUpdate = false;
    m.matrix.copy(basis).setPosition(new THREE.Vector3(EYE.x, 0, EYE.z).addScaledVector(fwd, D));
    m.castShadow = false; m.receiveShadow = true; flats.add(m);
  });
}

const bBox = new THREE.Box3().setFromObject(building), bC = bBox.getCenter(new THREE.Vector3());
// Eric: sink the base flush. By default the building stands straight on the card under it (lowered from the
// film's y=0 to that card's top) with no base plate; ?base=1 brings back the white plate it used to sit on.
const BASE = Q.get("base") === "1";
if (!BASE) {
  const drop = bBox.min.y - snap(hdr.bldY);
  building.position.y -= drop; building.updateMatrixWorld(true);
  bBox.setFromObject(building); bBox.getCenter(bC);
}
BC.copy(bC);
// the building's own base plate (her model sat on one); the world is built up around it
const plate = new THREE.Mesh(new THREE.BoxGeometry(bBox.max.x - bBox.min.x + 4, 0.6, bBox.max.z - bBox.min.z + 4), new THREE.MeshStandardMaterial({ color: 0xf1eee8, roughness: 0.85 }));
plate.position.set(bC.x, bBox.min.y - 0.3, bC.z); plate.castShadow = plate.receiveShadow = true; plate.visible = BASE; scene.add(plate);

// ---- night: lights inside the building (on by default after dark; brighter on hover)
const lamp = new THREE.PointLight(0xffb36b, 0, 38, 1.6);
lamp.castShadow = true; lamp.shadow.autoUpdate = false; lamp.shadow.needsUpdate = true; lamp.shadow.mapSize.setScalar(512); lamp.shadow.bias = -0.002; lamp.shadow.camera.near = 0.3;   // light leaves only through the openings
lamp.position.copy(bC); lamp.position.y = bBox.min.y + (bBox.max.y - bBox.min.y) * 0.35; scene.add(lamp);
const LAMP_ON = NIGHT || LIVE_T ? 160 : 0;
// Eric 4a: after dark the building was a black silhouette. Soft moonlight (?moon=) and warm ground lights washing up the walls (?uplights=).
const MOON = +(Q.get("moon") ?? 1.1), UPL = +(Q.get("uplights") ?? 1), upLights = [];
if ((NIGHT || LIVE_T) && FLAT && UPL > 0) for (const [dx, dz] of [[-9, 13], [7, 13], [-2, -13], [17, 1], [-22, 1]]) {
  const l = new THREE.PointLight(0xffd3a8, 0, 34, 1.5); l.position.set(bC.x + dx, bBox.min.y + 0.5, bC.z + dz); scene.add(l); upLights.push(l); }
BU.uLampPos.value.copy(lamp.position); BU.uBaseY.value = bBox.min.y;

// ---- resin lake: pale translucent tint over the stepped basin, ripples, a soft reflection
// Monterey ocean (Eric: "1 2 3 now"): rolling swell that lifts the surface, foam lines that roll in and break on the
// beach, deep blue-green out at sea -> clear turquoise over the sand. Depth comes from assets/sea_depth.png
// (tools/sea_depth.py: R = (water_y - ground + 2) / 14 over SEA_BOX). Swash up the sand is drawn by coastGround().
const SEA_BOX = new THREE.Vector4(-400, -400, 1 / 800, 1 / 800);
const SEA_IN = new THREE.Vector2(0.45, -0.89).normalize();          // the way the waves travel: towards the beach
const seaDepth = COAST ? new THREE.TextureLoader().load(`assets/sea_depth.png?v=${ASSET_V}`) : null;
if (seaDepth) { seaDepth.flipY = false; seaDepth.colorSpace = THREE.NoColorSpace; seaDepth.wrapS = seaDepth.wrapT = THREE.ClampToEdgeWrapping; }
const RRES = +(Q.get("rres") ?? (HJ ? 0.3 : 0.5));
const resin = new Reflector(new THREE.PlaneGeometry(BOX[1] - BOX[0], BOX[3] - BOX[2], COAST ? 300 : 1, COAST ? 300 : 1), {
  clipBias: 0.003, multisample: PHONE || (HJ && !Q.has("rms")) ? 0 : 4,   // headland: the sea only hints at the reflection (choppy, mostly sky), so a small unsampled mirror does (perf)
  textureWidth: Math.round(innerWidth * renderer.getPixelRatio() * RRES), textureHeight: Math.round(innerHeight * renderer.getPixelRatio() * RRES),
  shader: {
    name: "Resin",
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
      uTime: { value: 0 }, tint: { value: PAL.resin }, night: { value: NIGHT ? 1 : 0 }, uPM: LOOK_U.uPM, uGM: GU.uGM,
      uOcean: { value: COAST ? 1 : 0 }, tWN: { value: null }, tDepth: { value: seaDepth }, uSeaBox: { value: SEA_BOX }, uIn: { value: SEA_IN }, uSun: { value: new THREE.Vector3(0, 1, 0) } }]),
    vertexShader: `uniform mat4 textureMatrix; uniform float uTime; varying vec4 vUv; varying vec3 vW;
      uniform float uOcean; uniform sampler2D tDepth; uniform vec4 uSeaBox; uniform vec2 uIn;
      float depthAt(vec2 p){ vec2 t = (p - uSeaBox.xy) * uSeaBox.zw; if (any(lessThan(t, vec2(0.))) || any(greaterThan(t, vec2(1.)))) return 12.;
        return texture2D(tDepth, t).r * 14. - 2.; }
      // swell: a few long crests travelling shoreward (directions fanned around uIn), returns height + slope
      vec3 swell(vec2 p, float t){
        vec3 o = vec3(0.);
        vec2 d1 = uIn, d2 = normalize(uIn + vec2(.35, .1)), d3 = normalize(uIn - vec2(.3, -.2)), d4 = normalize(uIn + vec2(-.1, .5));
        float k1 = 6.283 / 38., k2 = 6.283 / 23., k3 = 6.283 / 15., k4 = 6.283 / 8.;
        float a1 = .32, a2 = .18, a3 = .09, a4 = .04;
        float f1 = dot(d1, p) * k1 - t * sqrt(9.8 * k1), f2 = dot(d2, p) * k2 - t * sqrt(9.8 * k2) + 1.3,
              f3 = dot(d3, p) * k3 - t * sqrt(9.8 * k3) + 2.1, f4 = dot(d4, p) * k4 - t * sqrt(9.8 * k4) + .7;
        o.x = a1 * sin(f1) + a2 * sin(f2) + a3 * sin(f3) + a4 * sin(f4);
        o.yz = a1 * k1 * cos(f1) * d1 + a2 * k2 * cos(f2) * d2 + a3 * k3 * cos(f3) * d3 + a4 * k4 * cos(f4) * d4;
        return o; }
      #include <fog_pars_vertex>
      void main(){ vUv = textureMatrix * vec4(position,1.); vec4 w = modelMatrix * vec4(position,1.);
        if (uOcean > .5) { float D = depthAt(w.xz); w.y += (swell(w.xz, uTime).x + .64) * smoothstep(.2, 5., D); }   // troughs never dip into the seabed cards (they showed as dark lines)
        vW = w.xyz;
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, night, uPM, uGM; uniform vec3 tint, uSun; varying vec4 vUv; varying vec3 vW;
      const float HDM_W = ${HJ ? "1." : "0."};
      uniform float uOcean; uniform sampler2D tDepth; uniform vec4 uSeaBox; uniform vec2 uIn;
      float depthAt(vec2 p){ vec2 t = (p - uSeaBox.xy) * uSeaBox.zw; if (any(lessThan(t, vec2(0.))) || any(greaterThan(t, vec2(1.)))) return 12.;
        return texture2D(tDepth, t).r * 14. - 2.; }
      // swell: a few long crests travelling shoreward (directions fanned around uIn), returns height + slope
      vec3 swell(vec2 p, float t){
        vec3 o = vec3(0.);
        vec2 d1 = uIn, d2 = normalize(uIn + vec2(.35, .1)), d3 = normalize(uIn - vec2(.3, -.2)), d4 = normalize(uIn + vec2(-.1, .5));
        float k1 = 6.283 / 38., k2 = 6.283 / 23., k3 = 6.283 / 15., k4 = 6.283 / 8.;
        float a1 = .32, a2 = .18, a3 = .09, a4 = .04;
        float f1 = dot(d1, p) * k1 - t * sqrt(9.8 * k1), f2 = dot(d2, p) * k2 - t * sqrt(9.8 * k2) + 1.3,
              f3 = dot(d3, p) * k3 - t * sqrt(9.8 * k3) + 2.1, f4 = dot(d4, p) * k4 - t * sqrt(9.8 * k4) + .7;
        o.x = a1 * sin(f1) + a2 * sin(f2) + a3 * sin(f3) + a4 * sin(f4);
        o.yz = a1 * k1 * cos(f1) * d1 + a2 * k2 * cos(f2) * d2 + a3 * k3 * cos(f3) * d3 + a4 * k4 * cos(f4) * d4;
        return o; }
      uniform sampler2D tWN; const float WN = ${Q.get("wn") === "0" ? "0." : "1."}, FOAM = ${(+(Q.get("foam") ?? 1)).toFixed(3)};
      const float CHOP = ${(+(Q.get("chop") ?? 0.5)).toFixed(3)}, REFL = ${(+(Q.get("refl") ?? 0.13)).toFixed(3)}, REFL_SKY = ${(+(Q.get("reflsky") ?? 0.55)).toFixed(3)};   // headland sea knobs: ?chop= ?refl= ?reflsky=
      float oh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float on(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(oh(i), oh(i + vec2(1, 0)), f.x), mix(oh(i + vec2(0, 1)), oh(i + vec2(1, 1)), f.x), f.y); }
      float chop(vec2 p, float t){ vec2 w = vec2(dot(p, uIn), dot(p, vec2(-uIn.y, uIn.x)));       // crests across the wind
        return on(w * vec2(.9, .38) + t * vec2(.55, .1)) * .6 + on(w * vec2(2.6, 1.3) - t * vec2(.3, .5) + 7.) * .4; }
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vW.xz;
        vec2 g = .5 * cos(p.x * .19 + p.y * .08 + uTime * .8) * vec2(.19, .08)
               + .35 * cos(-p.x * .12 + p.y * .27 + uTime * 1.15) * vec2(-.12, .27)
               + .2 * cos(p.x * .41 - p.y * .33 + uTime * 1.7) * vec2(.41, -.33);
        vec4 uv = vUv; uv.xy += g * uv.w * .012;
        vec3 refl = texture2DProj(tDiffuse, uv).rgb;
        vec3 V = normalize(cameraPosition - vW), N = normalize(vec3(-g.x * .5, 1., -g.y * .5));
        float F = .04 + .96 * pow(1. - max(dot(N, V), 0.), 5.);
        vec3 c = mix(tint * .85, refl, clamp(F * 1.1 + .2, 0., .9));
        float a = mix(.55, .92, F);                                   // see the stepped basin through the resin
        if (uGM > .001) {                                             // garden pond: deep jade, reflections only at grazing angles
          vec3 deep = mix(tint * .62, tint * 1.05, .5 + .5 * sin(p.x * .02 + p.y * .015));
          vec3 gw = mix(deep, refl * vec3(.86, .97, .93), clamp(F * 1.3, 0., .75));
          c = mix(c, gw, uGM); a = mix(a, mix(.82, .96, F), uGM);
        }
        if (uOcean > .5 && uGM > .001) {
          float D = depthAt(p);
          vec3 sw = swell(p, uTime) * smoothstep(.2, 5., D);
          // fine chop on top of the swell
          vec2 ch = g * .6 + vec2(on(p * .7 + uTime * .4) - .5, on(p * .7 - uTime * .37 + 9.) - .5) * (HDM_W > .5 ? .9 : .35);
          vec2 cn = vec2(0.); float far = length(cameraPosition.xz - p);
          if (HDM_W > .5 && WN > .5) {                                      // wind chop from a real water normal map: three layers drifting across each other
            vec2 a1 = texture2D(tWN, p * .037 + uTime * vec2(.011, .017)).xy - .5, a2 = texture2D(tWN, p * .093 - uTime * vec2(.021, -.012) + .37).xy - .5,
                 a3 = texture2D(tWN, p * .27 + uTime * vec2(-.034, .027) + .11).xy - .5;
            cn = (a1 * 1.5 + a2 * 1.1 + a3 * .8 / (1. + far * .02)) * CHOP * 1.6;
          } else if (HDM_W > .5) {                                          // (?wn=0: the older noise ripples)
            float e = .35, c0 = chop(p, uTime);
            cn = vec2(chop(p + vec2(e, 0.), uTime) - c0, chop(p + vec2(0., e), uTime) - c0) / e * (CHOP / (1. + far * .012));
          }
          vec3 Nw = normalize(vec3(-sw.y - ch.x * .4 - cn.x, 1., -sw.z - ch.y * .4 - cn.y));
          vec4 uv2 = vUv; uv2.xy += (Nw.xz) * uv2.w * (HDM_W > .5 ? .1 : .05);
          vec3 rf = texture2DProj(tDiffuse, uv2).rgb;
          if (HDM_W > .5) rf = mix(rf, vec3(.5, .55, .64), REFL_SKY);        // mostly open sky in the reflection, the building only a hint
          float Fw = .02 + .98 * pow(1. - max(dot(Nw, V), 0.), 5.);
          // colour by depth: clear turquoise over the sand -> teal -> deep Monterey blue
          vec3 shallow = vec3(.32, .68, .64), mid = vec3(.07, .4, .47), deep = vec3(.03, .18, .29);   // Monterey: cold teal, not Caribbean
          if (HDM_W > .5) { shallow = vec3(.1, .15, .17); mid = vec3(.06, .1, .135); deep = vec3(.04, .07, .105); }   // headland: dark grey-blue evening sea
          vec3 wc = mix(shallow, mid, smoothstep(.2, 1.6 + 1.6 * on(p * .05), D));
          wc = mix(wc, deep, smoothstep(3., 11., D));
          wc *= .9 + .25 * max(sw.x, 0.);                                   // light through the crests
          wc = mix(wc, wc * vec3(.16, .2, .3), night);                       // night: dark sea
          if (HDM_W > .5) wc *= .74 + .5 * smoothstep(-.3, .3, dot(cn, normalize(uSun.xz)));   // lit and shaded faces of the chop
          vec3 oc = mix(wc, rf * vec3(.92, .97, 1.), clamp(Fw * 1.2, 0., HDM_W > .5 ? mix(REFL, .42, smoothstep(60., 320., far)) : .6));
          // sun glint
          vec3 Rv = reflect(-V, Nw); oc += vec3(1., .95, .85) * pow(max(dot(Rv, normalize(uSun)), 0.), 220.) * 2.2 * (1. - night);
          // shore waves: crests follow the depth contours and roll in; they steepen, turn white and break in the shallows
          float ph = D * .42 + uTime * .16 + .35 * on(p * .03);
          float crest = fract(ph);
          float band = smoothstep(.9, .975, crest) * (1. - smoothstep(.985, 1., crest)) + smoothstep(.07, 0., crest) * .7;
          float breakZone = smoothstep(4.5, 1.6, D) * smoothstep(-.3, .25, D);
          float foamTex = smoothstep(.35, .75, on(p * vec2(1.6, 1.1) + uTime * .3) * .6 + on(p * 4.3 - uTime * .2) * .4);
          // exposure: shores facing the incoming swell (depth rising against the travel direction) take the surf
          vec2 gD = vec2(depthAt(p + vec2(1.5, 0.)) - depthAt(p - vec2(1.5, 0.)), depthAt(p + vec2(0., 1.5)) - depthAt(p - vec2(0., 1.5)));
          float expo = smoothstep(-.4, .6, dot(normalize(gD + 1e-4), -uIn));
          float patchy = smoothstep(.3, .65, on(p * .045 + uTime * .03) * .7 + on(p * .16 - uTime * .05) * .3);   // surf breaks in sets/patches
          float foam = band * breakZone * (.55 + .45 * foamTex) * mix(.35, 1., expo) * (.4 + .6 * patchy) * (HDM_W > .5 ? .3 * patchy : 1.);   // headland: no rings round the cove
          foam += smoothstep(.9, .1, D) * smoothstep(-.3, .1, D) * (.3 + .45 * foamTex) * (.5 + .5 * sin(uTime * .9 + D * 3.)) * mix(.35, 1., max(expo, patchy * .6));   // broken white water at the edge
          foam += smoothstep(.93, .99, on(p * .22 + uTime * .05)) * smoothstep(.55, .8, on(p * 1.4 - uTime * .1)) * smoothstep(3., 8., D) * .1;   // rare small whitecaps offshore
          if (HDM_W > .5) {                                                 // headland: white water washing round the rocks where the swell arrives, lace trailing off it
            float surge = .5 + .5 * sin(uTime * .8 + on(p * .04) * 6.283);
            float wash = smoothstep(1.6 + 1.2 * surge, .0, D) * smoothstep(-.3, .1, D);
            float lace = smoothstep(.42, .62, on(p * .9 + uTime * vec2(.12, .05)) * .55 + on(p * 2.7 - uTime * .15) * .45);
            foam += wash * lace * (.35 + .65 * surge) * mix(.25, 1., expo) * FOAM;
          }
          oc = mix(oc, vec3(.96, .97, .95), clamp(foam, 0., 1.) * (1. - .7 * night));
          float aw = mix(HDM_W > .5 ? .86 : .6, 1., smoothstep(.2, HDM_W > .5 ? 1.2 : 2.2, D));   // see the sand through the shallows only
          aw = max(aw, clamp(foam, 0., 1.)); aw = mix(aw, 1., Fw * .5);
          aw *= smoothstep(-1.2, -.2, D);                                    // fade out over the beach (no hard edge)
          c = mix(c, oc, uGM); a = mix(a, aw, uGM);
        }
        if (uPM > .001) {                                             // painted water: soft pale wash, blurred reflection tones in bands
          float lr = dot(refl, vec3(.33));
          vec3 pw = mix(vec3(.72, .82, .84), vec3(.93, .95, .92), floor(lr * 4. + .5 * fract(sin(dot(floor(p * .6), vec2(12.9, 78.2))) * 437.5)) / 4.);
          pw = mix(pw, vec3(.42, .46, .58), night);
          c = mix(c, pw, uPM * .75); a = mix(a, .88, uPM);
        }
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  },
});
resin.material.transparent = true; resin.material.fog = true;
resin.material.uniforms.uGM = GU.uGM; resin.material.uniforms.uPM = LOOK_U.uPM;   // merge() cloned them; share the live ones
if (HJ) { const t = texL.load("assets/tex/water_n.jpg?v=" + ASSET_V); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; resin.material.uniforms.tWN.value = t; }   // three.js examples' waternormals.jpg (MIT)
resin.material.uniforms.tDepth.value = seaDepth; GU.tSeaD.value = seaDepth; resin.material.uniforms.uSun.value.copy(SUN);
resin.rotation.x = -Math.PI / 2;
// centre the resin on the lowest ground near the eye (the lake)
// water_y (-9) is a whole number of card steps, so the shoreline card tops sit exactly in the resin plane and the two
// z-fight (the waterline flickers). Pour the resin 10 cm shy of that card top so the depth test always has a winner.
const RESIN_Y = W.water_y - 0.1;
resin.position.set((BOX[0] + BOX[1]) / 2, RESIN_Y, (BOX[2] + BOX[3]) / 2);
GU.uWaterY.value = RESIN_Y;   // the resin pour fills the board up to just under the waterline card
scene.add(resin);

// the open sea beyond the board, out to the horizon, and a few low islands far off (Eric's photo); fog hazes them
const horizonSea = new THREE.Mesh(new THREE.RingGeometry(560, 30000, 96, 1), new THREE.MeshBasicMaterial({ color: 0x4f6f86, fog: true }));
horizonSea.rotation.x = -Math.PI / 2; horizonSea.position.set(bC.x, RESIN_Y - 0.05, bC.z); horizonSea.visible = false; horizonSea.renderOrder = -0.5;
const islands = new THREE.Group(); islands.visible = false;
if (HJ) {
  scene.add(horizonSea, islands);
  const im = new THREE.MeshBasicMaterial({ color: 0x5c6a72, fog: true });
  const Fv = new THREE.Vector3(-HJ.B[0], 0, -HJ.B[1]), Rr = new THREE.Vector3(HJ.R[0], 0, HJ.R[1]);
  for (const [f, r, len, ht] of [[2600, 1500, 900, 18], [3400, 2300, 1400, 22], [2900, 2900, 500, 12], [4200, 600, 1700, 26]]) {
    const g = new THREE.SphereGeometry(1, 24, 8); g.scale(len / 2, ht, 60);
    const m = new THREE.Mesh(g, im); const c = bC.clone().addScaledVector(Fv, f).addScaledVector(Rr, r); c.y = RESIN_Y - ht * 0.3;
    m.position.copy(c); m.lookAt(c.clone().add(Rr)); m.rotateY(Math.PI / 2); islands.add(m);
  }
}
// shadows around the building / near ground
// Flat layout: only her building casts a shadow, so the map covers 150 m instead of 640 m (4 cm texels instead of 16 cm), and
// the sun's shadow is PCSS (percentage-closer soft shadows): crisp where a wall meets the ground, wider and softer the further the
// shadow falls from what casts it. ?shadows=pcf = the old even blur; ?sunsize=<deg> (2.6) = how soft.
const R = FLAT ? 75 : 320, SH_NEAR = FLAT ? 1300 : 1, SH_FAR = FLAT ? 1700 : 3000;
const PCSS = FLAT && Q.get("shadows") !== "pcf";
Object.assign(sunL.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: SH_NEAR, far: SH_FAR });
if (PCSS) {
  const K = ((SH_FAR - SH_NEAR) * Math.tan(THREE.MathUtils.degToRad(+(Q.get("sunsize") ?? 2.6))) / (2 * R)).toFixed(5);
  const NB = PHONE ? 8 : 12, NF = PHONE ? 12 : 20;
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment, at = "float getShadow(", br = "#elif defined( SHADOWMAP_TYPE_PCF_SOFT )";
  if (chunk.includes(at) && chunk.includes(br)) THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(at, `
	vec2 pcssDisk( float i, float n, float a ) { float r = sqrt( ( i + .5 ) / n ), t = i * 2.39996 + a; return r * vec2( cos( t ), sin( t ) ); }
	float pcssShadow( sampler2D shadowMap, vec2 mapSize, vec3 c ) {
		float a = 6.2832 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) );   // interleaved gradient noise turns the sample disk per pixel
		float sum = 0., cnt = 0.;
		for ( int i = 0; i < ${NB}; i ++ ) {                               // 1) how far away is whatever blocks the sun here?
			float d = unpackRGBAToDepth( texture2D( shadowMap, c.xy + pcssDisk( float( i ), ${NB}., a ) * .012 ) );
			if ( d < c.z ) { sum += d; cnt += 1.; } }
		if ( cnt < .5 ) return 1.;
		float pen = clamp( ( c.z - sum / cnt ) * ${K}, 1.2 / mapSize.x, .02 );                                     // 2) penumbra grows with that distance
		float lit = 0.;
		for ( int i = 0; i < ${NF}; i ++ ) lit += step( c.z, unpackRGBAToDepth( texture2D( shadowMap, c.xy + pcssDisk( float( i ), ${NF}., a ) * pen ) ) );
		return lit / ${NF}.; }
	` + at).replace(br, "#elif defined( SHADOWMAP_TYPE_PCF_SOFT )\n\t\t\tshadow = pcssShadow( shadowMap, shadowMapSize, shadowCoord.xyz );\n\t\t#elif defined( SHADOWMAP_NEVER )");
  else console.warn("PCSS: shadow chunk changed, keeping PCF");
}
sunL.shadow.camera.updateProjectionMatrix();
sunL.target.position.copy(bC); sunL.position.copy(bC).addScaledVector(NIGHT ? new THREE.Vector3(-0.4, 0.8, 0.45).normalize() : SUN, 1500);

const AO_EXTRA = [];                                                // alpha-cut cards (grass tufts): the AO pass would see them as solid quads
const aoSkip = COAST ? [sky, sky] : [resin, sky];   // the ocean is opaque: AO must see its surface, not the stepped seabed under it (dark contour lines)
const FX = REAL ? setupRealism({ renderer, scene, camera, night: NIGHT, phone: PHONE, skipInAO: aoSkip, aoScale: +(Q.get("aores") ?? (HJ || FLAT ? 0.5 : 1)), aoSamples: +(Q.get("aosamp") ?? (HJ || FLAT ? 8 : 16)), msaa: +(Q.get("msaa") ?? (HJ || FLAT ? 0 : 4)) }) : null;
const FOCUS = Q.get("view") === "over" ? new THREE.Vector3(20, -10, -5) : bC.clone().lerp(new THREE.Vector3(30, 5, 10), 0.5).lerp(EYE, 0.1);              // focus just in front of the building, like a macro shot of it
const BAND = Q.get("view") === "over" ? 0.22 : 0.2;
if (FX) { FX.focusOn(FOCUS, BAND); addEventListener("resize", () => FX.focusOn(FOCUS, BAND)); }

// ---- pointer: parallax + hover the building
const tip = document.getElementById("tip"), ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), look = new THREE.Vector2(), lookT = new THREE.Vector2();
let hoverB = false, lastXY = [0, 0], needPick = false;
addEventListener("pointermove", (e) => { ptr.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); if (e.pointerType === "mouse") lookT.copy(ptr); lastXY = [e.clientX, e.clientY]; needPick = true; });
function pick() {
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(bldMeshes, false).length > 0;
  if (hit) hintSeen = 1;
  if (hit !== hoverB) { hoverB = hit; canvas.style.cursor = hit ? "pointer" : ""; tip.classList.toggle("on", hit && !FOC.on); tip.textContent = "projects"; }
  if (hit) { tip.style.left = lastXY[0] + "px"; tip.style.top = lastXY[1] + "px"; }
}
// click (or tap) the building at the hub: open it; click again: close it. A drag (parallax/scroll) isn't a click.
let HUB_E = 0, downXY = null, CAM_HOLD = null;
canvas.addEventListener("pointerdown", (e) => { downXY = [e.clientX, e.clientY]; });
canvas.addEventListener("pointerup", (e) => {
  if (!downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 6 || HUB_E < 0.98) return;
  ptr.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ptr, camera);
  if (ray.intersectObjects(bldMeshes, false).length) setFocus(!FOC.on);   // the building: fly in (or back out)
  else if (FOC.on) setFocus(false);                                        // anywhere else: back out
});
function toggleOpen(v) { OPEN.target = (v ?? OPEN.target < 0.5) ? 1 : 0; hintSeen = 1; }
// ---- Eric: hover OR click opens the building. A brief hover still opens it fully, holds 0.97 s (Eric; was 3, then 1.2; ?hold=<s>), then closes.
// Clicking it also flies the camera round to face the building's front (+z side) and zooms in, turn and zoom
// in one move. Click again / click elsewhere / Esc / scroll: fly back to the hub.
const FOC_W = +(Q.get("fw") || 40), FOC_H = FOC_W / 1.94;
const HOLD_S = +(Q.get("hold") ?? 0.97), PITCH_F = +(Q.get("fpitch") || 4);   // Eric: low, facing the building straight on
const FOC = { on: false, f: 0, dur: 1.6, hold: 0 };
const FOC_T = new THREE.Vector3(2.5, 8.5, 0.7);                          // middle of the opened building (x -19..19, 0..33 m)
function setFocus(v) {
  if (v && HUB_E < 0.98) return;
  FOC.on = v; hintSeen = 1;
  if (v) { OPEN.target = 1; tip.classList.remove("on"); }
}
addEventListener("keydown", (e) => { if (e.key === "Escape" && FOC.on) setFocus(false); });
addEventListener("wheel", () => { if (FOC.on) setFocus(false); }, { passive: true });
const _fp = new THREE.Vector3(), _fq = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _up = new THREE.Vector3(0, 1, 0);
function focusPose(out) {                                           // straight-on, the open building filling the frame
  const vf = THREE.MathUtils.degToRad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
  // Eric's crop: close in on the opened building's lower front, left panels to the end section (~40 m across,
  // ~20 m tall, the top of the tower out of frame)
  const r = Math.max(FOC_W / 2 / Math.tan(hf / 2), FOC_H / 2 / Math.tan(vf / 2)), pitch = THREE.MathUtils.degToRad(PITCH_F);
  return out.set(0, Math.sin(pitch), Math.cos(pitch)).multiplyScalar(r).add(FOC_T);
}
const easeF = (x) => x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
function applyFocus(dt) {                                           // camera: hub pose (already set) -> front pose
  FOC.f = FOC.on ? Math.min(1, FOC.f + dt / FOC.dur) : Math.max(0, FOC.f - dt / FOC.dur);
  if (FOC.f <= 0) return 0;
  const e = easeF(FOC.f);
  // orbit about the building: azimuth, pitch and distance all blend together (turn + zoom in one move)
  const a = camera.position.clone().sub(FOC_T), b = focusPose(_fp).sub(FOC_T);
  const ra = a.length(), rb = b.length();
  const aza = Math.atan2(a.z, a.x), azb = Math.atan2(b.z, b.x), pa = Math.asin(a.y / ra), pb = Math.asin(b.y / rb);
  let daz = azb - aza; daz = Math.atan2(Math.sin(daz), Math.cos(daz));
  const az = aza + daz * e, pt = pa + (pb - pa) * e, r = ra * Math.pow(rb / ra, e);
  const hubQ = camera.quaternion.clone(); FOC.hubPos = camera.position.clone();   // put back at the next frame's start
  camera.position.set(Math.cos(az) * Math.cos(pt), Math.sin(pt), Math.sin(az) * Math.cos(pt)).multiplyScalar(r).add(FOC_T);
  _fq.setFromRotationMatrix(_m4.lookAt(camera.position, FOC_T, _up));
  camera.quaternion.copy(hubQ).slerp(_fq, e);
  return e;
}

const clock = new THREE.Clock(), hud = document.getElementById("hud");
const right = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
let fps = 0, fr = 0, ft = 0, lampNow = 0;
let loadT = 0, pS = 0;
const track = SCROLL ? document.getElementById("track") : null;
if (!SCROLL) { document.getElementById("track").remove(); document.body.classList.add("noscroll"); }
const scrollP = () => track ? THREE.MathUtils.clamp(scrollY / Math.max(1, track.offsetHeight - innerHeight), 0, 1) : 1;
const T_NAME = document.getElementById("t-name"), T_BIO = document.getElementById("t-bio"), T_HINT = document.getElementById("t-hint");
function texts(p, hubE) {
  const show = (el, o) => { if (!el) return; el.style.opacity = o.toFixed(3); el.style.transform = `translateY(${((1 - o) * 14).toFixed(1)}px)`; el.style.visibility = o > 0.01 ? "visible" : "hidden"; };
  show(T_NAME, (1 - sm(0.07, 0.13, p)) * sm(0, 0.3, loadT));
  show(T_BIO, sm(0.15, 0.2, p) * (1 - sm(0.28, 0.33, p)));
  show(T_HINT, hubE * (1 - sm(0, 1, hintSeen)));
}
// ---- real granite rocks made with Artlist (Eric: "the rocks look like clay potatoes"): 4 models, Z-Image reference
// photo -> Hyper3D Rodin image-to-3D (3d/artlist/rocks_prompt.md), cut to ~3k triangles + 1k webp maps
// (assets/rocks/*.glb). Used for the tor, the decor rocks, the island's cliffs/surf/outcrops and the causeway.
// Each is normalised to a 1 x 1 x 1 box, foot at y = 0. ?artrocks=0 = the procedural ones.
const ROCKG = COAST && Q.get("artrocks") !== "0" ? await Promise.all(["tall", "slab", "split", "low", "tall_lo", "slab_lo", "split_lo", "low_lo"].map((n) =>
  loader.loadAsync(`assets/rocks/${n}.glb?v=${ASSET_V}`).then((g) => {
    let mesh = null; g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    g.scene.updateMatrixWorld(true);
    const geo = mesh.geometry.clone();
    for (const [nm, at] of Object.entries(geo.attributes)) if (!(at.array instanceof Float32Array)) {   // meshopt-quantised (int16, normalised): to floats before baking the node transform
      const f = new Float32Array(at.count * at.itemSize), get = ["getX", "getY", "getZ", "getW"];
      for (let i2 = 0; i2 < at.count; i2++) for (let c = 0; c < at.itemSize; c++) f[i2 * at.itemSize + c] = at[get[c]](i2);
      geo.setAttribute(nm, new THREE.BufferAttribute(f, at.itemSize));
    }
    geo.applyMatrix4(mesh.matrixWorld);
    if (mesh.matrixWorld.determinant() < 0 && geo.index) { const ix = geo.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } }   // mirrored node: keep the faces facing out
    geo.computeBoundingBox();
    const b = geo.boundingBox, sz = b.getSize(new THREE.Vector3());
    geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); geo.scale(1 / sz.x, 1 / sz.y, 1 / sz.z);
    geo.computeBoundingSphere();
    return { name: n, geo, src: mesh.material };
  }))).catch((e) => { console.warn("rocks", e); return null; }) : null;
if (ROCKG && HJ) {                                                   // Artlist layered ledge rocks for the headland, if made
  ROCKG.ledges = await Promise.all(["ledge_long", "ledge_block", "ledge_stack", "ledge_low"].map((n) => loader.loadAsync(`assets/rocks/${n}.glb?v=${ASSET_V}`).then((g) => {
    g.scene.updateMatrixWorld(true); let mesh = null; g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    const geo = mesh.geometry.clone();
    for (const [nm, at] of Object.entries(geo.attributes)) if (!(at.array instanceof Float32Array)) {
      const f = new Float32Array(at.count * at.itemSize), get = ["getX", "getY", "getZ", "getW"];
      for (let i2 = 0; i2 < at.count; i2++) for (let c = 0; c < at.itemSize; c++) f[i2 * at.itemSize + c] = at[get[c]](i2);
      geo.setAttribute(nm, new THREE.BufferAttribute(f, at.itemSize));
    }
    geo.applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox();
    const b = geo.boundingBox, sz = b.getSize(new THREE.Vector3());
    geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); geo.scale(1 / sz.x, 1 / sz.y, 1 / sz.z); geo.computeBoundingSphere();
    return { name: n, geo, src: mesh.material };
  }))).catch(() => null);
}
function unitRock(g) {                                               // first mesh of a glb -> geometry in a 1 x 1 x 1 box, foot at y 0
  g.scene.updateMatrixWorld(true); let mesh = null; g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const geo = mesh.geometry.clone();
  for (const [nm, at] of Object.entries(geo.attributes)) if (!(at.array instanceof Float32Array)) {
    const f = new Float32Array(at.count * at.itemSize), get = ["getX", "getY", "getZ", "getW"];
    for (let i2 = 0; i2 < at.count; i2++) for (let c = 0; c < at.itemSize; c++) f[i2 * at.itemSize + c] = at[get[c]](i2);
    geo.setAttribute(nm, new THREE.BufferAttribute(f, at.itemSize));
  }
  geo.applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox();
  const b = geo.boundingBox, sz = b.getSize(new THREE.Vector3());
  geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); geo.scale(1 / sz.x, 1 / sz.y, 1 / sz.z); geo.computeBoundingSphere();
  return { geo, src: mesh.material };
}
// photo-scanned coastal rock (Poly Haven, CC0: coastal_cliff_04, namaqualand_cliff_02, rock_face_01/02, coast_rocks_05; Blender-decimated
// to 6k / 1.1k triangles, 1k webp colour + normal maps). The scans are tan sandstone: the shader regrades them to the photo's grey ledge.
const SCAN_N = ["cliff", "blocks", "face1", "face2", "outcrop"], SCAN_MEAN = [[.085, .064, .03], [.139, .095, .065], [.175, .133, .077], [.194, .144, .07], [.139, .098, .051]];
const SCANS = LEDGE_MODE === "scan" && HJ.scans ? await Promise.all(SCAN_N.flatMap((n) => [n, n + "_lo"]).map((n) => loader.loadAsync(`assets/rocks/scan_${n}.glb?v=${ASSET_V}`).then(unitRock)))
  .catch((e) => { console.warn("scans", e); return null; }) : null;
const scanMats = [];
function scanMat(i) {
  if (scanMats[i]) return scanMats[i];
  const src = SCANS[i * 2].src, mean = SCAN_MEAN[i];
  for (const t of [src.map, src.normalMap]) if (t) t.anisotropy = 4;
  const m = scanMats[i] = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGp;")
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vGp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGp;\n" + GARDEN_GLSL)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec3 n_ = normalize(cross(dFdx(vGp), dFdy(vGp)));
          vec3 t = diffuseColor.rgb / vec3(${mean.map((v) => v.toFixed(3)).join(", ")});        // ~1 on average
          float l = dot(t, vec3(.3, .5, .2));
          vec3 rc = mix(vec3(l), t, SCAN_SAT) * SCAN_TONE;                                        // sandstone -> weathered grey ledge
          rc = mix(rc, rc * vec3(1.16, 1., .78), smoothstep(.5, .75, gN(vGp.xz * .07 + 3.) * .7 + gN(vGp.xz * .4) * .3) * .5);   // ochre staining in patches
          float lich = smoothstep(.62, .8, gN(vGp.xz * .9 + vGp.y * .3) * .6 + gN(vGp.xz * 3.1) * .4) * smoothstep(.5, .9, abs(n_.y)) * smoothstep(uWaterY + 3., uWaterY + 6., vGp.y);
          rc = mix(rc, mix(vec3(.5, .46, .28), vec3(.11, .11, .1), step(.3, gN(vGp.xz * 1.7 + 4.))), lich * .4);
          rc = rockWet(rc, vGp);
          diffuseColor.rgb = mix(vec3(.66, .64, .6), rc, uGM);
        }`.replace(/SCAN_SAT/g, (+(Q.get("rocksat") ?? 0.6)).toFixed(3)).replace(/SCAN_TONE/g, `vec3(${(+(Q.get("rocktone") ?? 0.2)).toFixed(3)}) * vec3(1.03, 1., .95)`));   // (the photo's ledges are a warm brown-grey in the evening sun, not cool grey)
  };
  m.customProgramCacheKey = () => "scan" + i;
  return m;
}
const rockGlbMats = new Map();
function rockGlbMat(r, instanced) {                                  // the model's own photo maps + coast weathering
  const key = r.name + (instanced ? "i" : ""); if (rockGlbMats.has(key)) return rockGlbMats.get(key);
  const m = new THREE.MeshStandardMaterial({ map: r.src.map, normalMap: r.src.normalMap, roughnessMap: r.src.roughnessMap || r.src.metalnessMap,
    roughness: 0.95, metalness: 0, normalScale: new THREE.Vector2(1.2, 1.2) });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGp;")
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vGp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;
        #else
          vGp = (modelMatrix * vec4(transformed, 1.)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGp;\n" + GARDEN_GLSL)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec3 n_ = normalize(cross(dFdx(vGp), dFdy(vGp)));
          vec3 rc = diffuseColor.rgb;
          rc = mix(vec3(dot(rc, vec3(.33))), rc, .55);                                  // Monterey granite: grey
          ${r.name.startsWith("ledge") ? `{ float lum = dot(rc, vec3(.33)); rc *= mix(1., .5 / max(lum, .05), smoothstep(.55, .85, lum));   // seam texels / blown-out maps
            rc *= ${["ledge_long", "ledge_low"].includes(r.name) ? "vec3(.62, .58, .54)" : "vec3(1.75, 1.55, 1.25)"};
            rc = mix(rc, rc * vec3(1.12, .98, .82), smoothstep(.55, .75, gN(vGp.xz * .2 + vGp.y * .4)));   // ochre staining
          }` : ""}
          float lich = smoothstep(.64, .8, gN(vGp.xz * .9 + vGp.y * .3) * .6 + gN(vGp.xz * 3.1) * .4) * smoothstep(.5, .9, n_.y) * smoothstep(uWaterY + 2.5, uWaterY + 5., vGp.y);
          rc = mix(rc, mix(vec3(.78, .48, .18), vec3(.16, .15, .14), step(.5, gN(vGp.xz * 1.7 + 4.))), lich * .7);
          float wetB = 1. - smoothstep(uWaterY + .1, uWaterY + 1.1 + .5 * gN(vGp.xz * .5), vGp.y);
          rc *= mix(1.12, .5, wetB);
          diffuseColor.rgb = mix(vec3(.66, .64, .6), rc, uGM);
        }`);
  };
  m.customProgramCacheKey = () => "artrock" + r.name + (instanced ? "i" : "");
  rockGlbMats.set(key, m); return m;
}
// ---- rocks on the mound right of her building (Eric): faceted stones, model-maker style (carved foam, matte),
// set on the card top in two loose groups clear of the ground the facade sweeps when it opens
// (__model.sweptBox(): x up to 19.4 m; nothing here is closer than x 24). [x, z, width, height, depth, turn deg]
// World metres (same frame as sweptBox; the mound top is flat at the -0.75 m card here); ?rocks=0 hides them.
const ROCKS = Q.get("rocks") === "0" || HJ ? [] : [
  [31.0, -3.0, 9.0, 5.6, 7.2, 20], [26.8, 1.8, 4.6, 3.0, 3.8, 70], [34.6, 2.8, 3.6, 2.2, 3.0, 140],   // the main group
  [27.6, -7.8, 1.8, 1.0, 1.5, 10], [25.6, -2.4, 1.3, 0.8, 1.1, 95], [35.6, -6.4, 1.5, 0.9, 1.3, 210], [30.0, 4.6, 1.0, 0.6, 0.9, 30],
  [32.6, -13.6, 6.0, 3.8, 5.0, 300], [28.6, -16.2, 3.0, 1.8, 2.6, 40], [35.4, -10.6, 1.4, 0.8, 1.2, 160],  // a second group behind
];
const rocks = new THREE.Group(); scene.add(rocks);
const rockMat = new THREE.MeshStandardMaterial({ color: NIGHT ? 0x7f7b75 : 0xa8a195, roughness: 0.93, metalness: 0, flatShading: true, vertexColors: true });
rockMat.onBeforeCompile = (sh) => { paintify(sh, 1, 0.09); if (!GARDEN) return;
  Object.assign(sh.uniforms, GU);
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGp;")
    .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGp = (modelMatrix * vec4(transformed, 1.)).xyz;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGp;\n" + GARDEN_GLSL)
    .replace("#include <lights_physical_fragment>", `
      if (uGM > .001) {
        vec3 n_ = normalize(cross(dFdx(vGp), dFdy(vGp)));
        vec3 rc = gTri(uGranite, vGp, n_, 1. / 2.2) * vec3(.86, .87, .85);
        ${COAST ? `rc = mix(vec3(dot(rc, vec3(.33))), rc, .45) * vec3(.98, .98, 1.) * 1.02;          // grey granite, not tan
          float lich = smoothstep(.62, .78, gN(vGp.xz * .9 + vGp.y * .3) * .6 + gN(vGp.xz * 3.1) * .4) * smoothstep(.45, .85, n_.y) * smoothstep(uWaterY + 2.5, uWaterY + 5., vGp.y);
          rc = mix(rc, mix(vec3(.78, .48, .18), vec3(.16, .15, .14), step(.5, gN(vGp.xz * 1.7 + 4.))), lich * .75);   // orange + black lichen
          float wetB = 1. - smoothstep(uWaterY + .3, uWaterY + 2.2 + .6 * gN(vGp.xz * .5), vGp.y);
          rc *= mix(1., .45, wetB);` : "rc = mix(rc, gTex(uMoss, vGp.xz / 2.) * .9, smoothstep(.55, .9, n_.y) * .7);   // moss on the tops, like garden stones"}
        diffuseColor.rgb = mix(diffuseColor.rgb, rc, uGM);
      }
      #include <lights_physical_fragment>`);
};
rockMat.customProgramCacheKey = () => "rock" + LOOK;
function rockGeo(seed) {
  const r = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(seed * 7919 + 13);
  const g = new THREE.IcosahedronGeometry(1, 1), P = g.attributes.position, key = new Map(), v = new THREE.Vector3();
  const bumps = [0, 1, 2, 3, 4, 5].map(() => [new THREE.Vector3(r() - .5, r() - .2, r() - .5).normalize(), .35 + .4 * r()]);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i); const k = v.toArray().map((a) => a.toFixed(3)).join();
    if (!key.has(k)) {                                             // same corner, same push: no cracks
      let f = 0.86 + 0.16 * r(); for (const [d, a] of bumps) f -= a * Math.max(0, v.dot(d) - 0.45);   // a few flat cut faces
      const w = v.clone().multiplyScalar(f); w.y = Math.max(w.y, -0.25);                              // flat foot
      key.set(k, w);
    }
    P.setXYZ(i, ...key.get(k).toArray());
  }
  g.translate(0, 0.25, 0); g.scale(1 / 1.9, 1 / 1.25, 1 / 1.9);  // unit-ish box, foot at y 0
  const c = new Float32Array(P.count * 3), col = new THREE.Color();
  for (let t = 0; t < P.count; t += 3) {                           // each facet a touch lighter or darker
    col.setScalar(0.9 + 0.14 * r()); for (let k = 0; k < 3; k++) c.set([col.r, col.g, col.b], (t + k) * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
const rockBorn = [];
ROCKS.forEach(([x, z, w, h, d, turn], i) => {
  const r = ROCKG && ROCKG[[2, 3, 0, 3][i % 4]];
  const m = r ? new THREE.Mesh(r.geo, rockGlbMat(r, false)) : new THREE.Mesh(rockGeo(i + 1), rockMat);
  const y = snap(hdr.bldY) - 0.12 * h;                             // sits on the mound's top card, a little bedded in
  m.position.set(x, y, z); m.rotation.y = THREE.MathUtils.degToRad(turn);
  m.userData.s = new THREE.Vector3(w, h, d); m.scale.copy(m.userData.s);
  m.castShadow = m.receiveShadow = true; rocks.add(m);
  rockBorn.push(0.5 + 0.012 * i);                                  // set down just before the trees are planted
});
// the tall granite outcrop beside her building (Eric: keep the tall rock, but it read as a box of terrain cards; the
// cards are flattened now, tools/terrain_edit.py remove-rock, backup assets/height_boxrock.bin). A cluster of crags
// [x, z, width, height, depth, turn deg, seed]; keep x + width/2 < -19.5 (her building's west wall). ?crag=0 hides it.
const CRAGS = Q.get("crag") === "0" || HJ ? [] : [   // + [.., y offset m, boxiness, roughness]: a tor is a stack of rounded blocks
  [-27.5, 6.0, 13.0, 7.0, 11.0, 15, 3, 0, .4, .55], [-27.2, 5.8, 9.6, 7.2, 8.8, 38, 4, 4.0, .4, .5], [-27.8, 6.4, 7.2, 6.4, 6.8, 8, 5, 8.8, .4, .5],
  [-27.5, 6.1, 4.8, 5.6, 4.6, 62, 6, 13.2, .44, .55],
  [-33.6, 11.2, 8.0, 6.2, 7.0, 140, 7, 0, .4, .6], [-33.3, 11.5, 5.2, 5.0, 4.8, 172, 8, 3.8, .42, .55],
  [-23.0, 0.2, 6.0, 4.2, 5.4, 70, 9, 0, .42, .6], [-29.4, 15.0, 6.4, 3.6, 5.0, 30, 10, 0, .45, .6], [-34.6, 2.0, 5.0, 4.0, 5.0, 200, 11, 0, .42, .6],
  [-22.6, -3.4, 2.6, 1.7, 2.2, 20, 15, 0, .5, .8], [-37.4, 7.0, 2.4, 1.5, 2.0, 80, 17, 0, .5, .8], [-30.6, 19.0, 2.2, 1.3, 1.9, 160, 19, 0, .5, .8], [-25.6, -4.2, 1.8, 1.1, 1.6, 250, 21, 0, .5, .8],
];
const cragMat = new THREE.MeshStandardMaterial({ color: NIGHT ? 0x7f7b75 : 0xa8a195, roughness: 0.9, metalness: 0, vertexColors: true });
cragMat.onBeforeCompile = rockMat.onBeforeCompile; cragMat.customProgramCacheKey = () => "crag" + LOOK;
CRAGS.forEach(([x, z, w, h, d, turn, seed, yo, boxy, rough], i) => {
  const r = ROCKG && ROCKG[[0, 2, 0, 2, 3][i % 5]];
  const m = r ? new THREE.Mesh(r.geo, rockGlbMat(r, false)) : new THREE.Mesh(cragGeo(seed, { detail: w > 4 ? 16 : 8, boxy, rough }), cragMat);
  m.position.set(x, snap(hdr.bldY) - 0.35 + yo, z); m.rotation.y = THREE.MathUtils.degToRad(turn);
  m.userData.s = new THREE.Vector3(w, h, d); m.scale.copy(m.userData.s);
  m.castShadow = m.receiveShadow = true; rocks.add(m);
  rockBorn.push(0.42 + 0.01 * i);
});
// ---- lighthouse layout: boulders (instanced, a few shapes), the lighthouse tower, wave spray
const lh = new THREE.Group(); scene.add(lh);
let lhTower = null, spray = null;
if (LHJ) {
  const bMat = new THREE.MeshStandardMaterial({ color: NIGHT ? 0x7f7b75 : 0xa8a195, roughness: 0.9, metalness: 0, vertexColors: true });
  bMat.onBeforeCompile = (sh) => { rockMat.onBeforeCompile(sh);
    sh.vertexShader = sh.vertexShader.replace("vGp = (modelMatrix * vec4(transformed, 1.)).xyz;", "vGp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;"); };
  bMat.customProgramCacheKey = () => "boulder" + LOOK;
  const bySeed = new Map();
  for (const b of LHJ.boulders) { if (!bySeed.has(b[7])) bySeed.set(b[7], []); bySeed.get(b[7]).push(b); }
  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  // with the Artlist rocks: regroup by model (cliff/outcrop -> tall/split, surf -> low/split, causeway -> mix, walkway -> slab)
  if (ROCKG) {
    const byModel = new Map(), pick = (seed, i) => seed >= 42 ? 1 : seed >= 38 ? [1, 0, 3, 1, 2][i % 5] : seed >= 34 ? [3, 1, 2][i % 3] : [0, 1, 0, 2][i % 4];
    let i = 0; for (const [seed, list] of bySeed) for (const b of list) { const k = pick(seed, i++); if (!byModel.has(k)) byModel.set(k, []); byModel.get(k).push(b); }
    bySeed.clear(); for (const [k, list] of byModel) bySeed.set(1000 + k, list);
  }
  for (const [seed, list] of bySeed) {
    const flat = seed >= 42;                                         // the causeway's walkway stones: flat tops
    const art = seed >= 1000 ? ROCKG[seed - 1000 + 4] : null;
    const geo = art ? art.geo : cragGeo(seed, { detail: PHONE ? 4 : 6, boxy: flat ? 0.3 : 0.5, rough: flat ? 0.35 : 0.8 });
    const im = new THREE.InstancedMesh(geo, art ? rockGlbMat(art, true) : bMat, list.length);
    list.forEach(([x, y, z, w, h, d, turn], i) => {
      qq.setFromAxisAngle(up, THREE.MathUtils.degToRad(turn)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.sin(i * 7.1) * 0.12) * (flat ? 0.3 : 1), 0, Math.cos(i * 3.3) * 0.12 * (flat ? 0.3 : 1))));
      im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), qq, new THREE.Vector3(w, h, d)));
      const v = 0.78 + 0.32 * Math.abs(Math.sin(i * 12.9898 + seed * 4.1)), wm = Math.sin(i * 3.7 + seed);
      im.setColorAt(i, new THREE.Color(v * (1 + 0.04 * wm), v, v * (1 - 0.05 * wm)));
    });
    im.castShadow = (!art || seed - 1000 === 0) && Q.get("rs") !== "0"; im.receiveShadow = Q.get("rr") === "1"; lh.add(im);   // soft-shadow lookups on ~400 rocks cost ~2 fps at Retina   // only the tall blocks cast shadows (perf)
  }
  if (TOWER) lhTower = buildLighthouse({ night: NIGHT });
  if (lhTower) {
  lhTower.position.set(LHJ.lighthouse[0], snap(hdr.bldY) - 0.3, LHJ.lighthouse[1]); lhTower.rotation.y = 0.6;
  lhTower.userData.y0 = lhTower.position.y; lh.add(lhTower); }
  if (Q.get("spray") !== "0") { spray = buildSpray(LHJ.spray, W.water_y - 0.1, GU, { phone: PHONE }); spray.material.uniforms.uNight.value = NIGHT ? 1 : 0; scene.add(spray); }
  lh.userData.y0 = 0;
}
// ---- headland (Eric's photo): ledge rocks, keeper-style cottages, white fence, surf spray
const hd = new THREE.Group(); scene.add(hd);
let slabM = null;
let hdSpray = null;
if (HJ) {
  const LEDGES = HJ_ART && ROCKG && ROCKG.ledges;
  const RL = SCANS ? [] : HJ_ART ? HJ_ART.rocks : HJ.rocks, SLABS = !HJ_ART;
  const byM = new Map(); RL.forEach((r, i) => { const k = SLABS ? r[7] * 10 + (i % 3) : r[7]; if (!byM.has(k)) byM.set(k, []); byM.get(k).push(r); });
  const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const [k, list] of byM) {
    const art = SLABS ? null : LEDGES ? LEDGES[k] : ROCKG ? ROCKG[[1, 2, 0, 3][k]] : null, type = Math.floor(k / 10);
    const geo = SLABS ? slabGeo(k + 1, type) : art ? art.geo : cragGeo(k + 50, { detail: 6, boxy: 0.3, rough: 0.6 });
    const im = new THREE.InstancedMesh(geo, SLABS ? slabMat() : art ? rockGlbMat(art, true) : bMatShared(), list.length);
    list.forEach(([x, y, z, w, h, d, yaw, , dip, tone = 1], i) => {
      const tilt = SLABS ? (dip ?? 0.2) : k === 2 ? 0 : 0.26 + 0.08 * Math.sin(i * 2.3);
      qq.setFromAxisAngle(up, THREE.MathUtils.degToRad(-yaw)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0.1 * Math.sin(i * 1.7))));
      im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), qq, new THREE.Vector3(w, h, d)));
      const v = (SLABS ? 0.8 : 0.8) + (SLABS ? 0.24 : 0.3) * Math.abs(Math.sin(i * 12.9898 + k * 4.1)); im.setColorAt(i, SLABS ? new THREE.Color(v * 0.97 * tone, v * tone, v * (tone < 1 ? 0.92 : 1.04) * tone) : new THREE.Color(v * 1.03, v, v * 0.95));
    });
    im.castShadow = true; im.receiveShadow = true; hd.add(im);
  }
  if (SCANS) {
    const groups = new Map();                                          // big pieces use the 6k mesh, small ones the 1.1k mesh
    HJ.scans.forEach((r) => { const k = r[7] * 2 + (Math.max(r[3], r[5]) > (PHONE ? 30 : 13) ? 0 : 1); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
    const e3 = new THREE.Euler(), q3 = new THREE.Quaternion();
    for (const [k, list] of groups) {
      const im = new THREE.InstancedMesh(SCANS[k].geo, scanMat(k >> 1), list.length);
      list.forEach(([x, y, z, w, h, d, yaw, , pitch, roll, tone = 1], i) => {
        qq.setFromAxisAngle(up, THREE.MathUtils.degToRad(-yaw)).multiply(q3.setFromEuler(e3.set(pitch, 0, roll)));
        im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), qq, new THREE.Vector3(w, h, d)));
        const v = (0.82 + 0.3 * Math.abs(Math.sin(i * 12.9898 + k * 4.1))) * tone; im.setColorAt(i, new THREE.Color(v, v, v));
      });
      im.castShadow = (k & 1) === 0; im.receiveShadow = true; hd.add(im);
    }
  }
  // ground cover: dry grass tufts and shrubs (Poly Haven grass_medium_02 / searsia_lucida scans, rendered to cards in Blender) as
  // crossed photo cards, one instanced draw; driftwood (dead_tree_trunk, dry_branches_medium_01) on the storm line. ?plants=0
  if (HJ.plants && Q.get("plants") !== "0") {
    const GV = 0.6242, GH = 0.376, RECT = [[.03, GV, .105, GV + GH * .4], [.16, GV, .295, GV + GH * .42], [.31, GV, .495, GV + GH * .64], [.505, GV, .715, GV + GH * .72], [.715, GV, .985, .995],
      [.01, .0158, .32, .44], [.32, .0158, .665, .56], [.62, .0158, .985, .6]];
    const pt = texL.load("assets/tex/plants.webp?v=" + ASSET_V); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 4;
    const g = new THREE.BufferGeometry(), pos = [], uv = [], nor = [], idx = [];
    for (let k = 0; k < 2; k++) { const c = Math.cos(k * Math.PI / 2 + 0.4), s2 = Math.sin(k * Math.PI / 2 + 0.4), b = k * 4;
      pos.push(-.5 * c, 0, -.5 * s2, .5 * c, 0, .5 * s2, .5 * c, 1, .5 * s2, -.5 * c, 1, -.5 * s2); uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      for (let i = 0; i < 4; i++) nor.push(SUN.x * 0.8, 0.6, SUN.z * 0.8); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }   // lit like a soft clump facing the light, not a flat card
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const list = PHONE ? HJ.plants.filter((_, i) => i % 2 === 0) : HJ.plants, rect = new Float32Array(list.length * 4);
    const pm = new THREE.MeshStandardMaterial({ map: pt, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
    pm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, GU);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aRect; uniform float uTimeG;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvMapUv = mix(aRect.xy, aRect.zw, uv);")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          { vec3 ip = instanceMatrix[3].xyz; float gust = sin(uTimeG * 1.3 + ip.x * .21 + ip.z * .17) * .6 + sin(uTimeG * 2.9 + ip.x * .7) * .4;
            transformed.x += gust * .06 * uv.y * uv.y; transformed.z += gust * .04 * uv.y * uv.y; }   // sea breeze`);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uGM;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(.7, .69, .66), diffuseColor.rgb, uGM);");
    };
    const pim = new THREE.InstancedMesh(g, pm, list.length), c7 = new THREE.Color(), q7 = new THREE.Quaternion();
    list.forEach(([x, y, z, h, t], i) => {
      const r = RECT[t], asp = ((r[2] - r[0]) * 1024) / ((r[3] - r[1]) * 825), w = h * asp;
      q7.identity();                                                // (cards keep the baked light-facing normal; the two crossed quads give the turn)
      pim.setMatrixAt(i, m4.compose(new THREE.Vector3(x, gy(y) - 0.04 * h, z), q7, new THREE.Vector3(w, h, w)));
      rect.set(r, i * 4);
      const v = 0.75 + 0.35 * Math.abs(Math.sin(i * 5.13)), dry = Math.abs(Math.sin(i * 1.71));
      if (t < 5) pim.setColorAt(i, c7.setRGB(v * (1.15 + 0.3 * dry), v * (1.08 + 0.1 * dry), v * (0.72 - 0.12 * dry)));   // bleached straw .. olive
      else pim.setColorAt(i, c7.setRGB(v * 0.8, v * 0.85, v * 0.62));                                                     // dark coastal scrub
    });
    g.setAttribute("aRect", new THREE.InstancedBufferAttribute(rect, 4));
    pim.castShadow = false; pim.receiveShadow = true; pim.frustumCulled = false; hd.add(pim); AO_EXTRA.push(pim);
  }
  if (HJ.drift && Q.get("plants") !== "0") Promise.all(["drift_log", "drift_branches"].map((n) => loader.loadAsync(`assets/rocks/${n}.glb?v=${ASSET_V}`))).then((gl) => {
    for (const [x, y, z, L, yaw, m] of HJ.drift) {
      const o = gl[m].scene.clone(true), bb = new THREE.Box3().setFromObject(o), sz = bb.getSize(new THREE.Vector3()), k = L / Math.max(sz.x, sz.z);
      const holder = new THREE.Group(); o.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); holder.add(o);
      holder.scale.setScalar(k); holder.position.set(x, gy(y) + 0.02, z); holder.rotation.set(0.04, THREE.MathUtils.degToRad(yaw), 0.03);
      holder.traverse((c) => { if (c.isMesh) { c.castShadow = c.receiveShadow = true; c.material.color.setRGB(0.8, 0.8, 0.84); c.material.roughness = 0.95; c.material.metalness = 0; } });
      hd.add(holder);
    }
  }).catch((e) => console.warn("driftwood", e));
  // cottages: white clapboard walls, dark red roofs, chimneys, windows; [x, y, z, w, d, eaves, pitch deg, yaw deg, kind]
  const wallM = new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.8 }), brickM = new THREE.MeshStandardMaterial({ color: 0x9a4a35, roughness: 0.9 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x6e2420, roughness: 0.75 }), winM = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.3, metalness: 0.2 });
  const trimM = new THREE.MeshStandardMaterial({ color: 0x2f4a3a, roughness: 0.7 });
  if (Q.get("cottages") !== "box") {                                   // detailed cottages (cottage.js); ?cottages=box = the first plain boxes
    for (const [x, y, z, w, d, e, pitch, yaw, kind] of HJ.cottages) {
      if (kind === 2 && Q.get("oilhouse") !== "1") continue;          // Eric: the red brick building removed (?oilhouse=1 brings it back)
      const g = buildCottage({ w, d, e, pitch, kind, night: NIGHT });
      g.position.set(x, gy(y) - 0.05, z); g.rotation.y = THREE.MathUtils.degToRad(yaw); hd.add(g);
    }
  } else
  for (const [x, y, z, w, d, e, pitch, yaw, kind] of HJ.cottages) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, e, d), kind === 2 ? brickM : wallM); body.position.y = e / 2; g.add(body);
    const rh = Math.tan(THREE.MathUtils.degToRad(pitch)) * (d / 2 + 0.5);
    const shape = new THREE.Shape([new THREE.Vector2(-d / 2 - 0.6, 0), new THREE.Vector2(d / 2 + 0.6, 0), new THREE.Vector2(0, rh)]);
    const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: w + 0.8, bevelEnabled: false }), roofM);
    roof.rotation.y = Math.PI / 2; roof.position.set(-(w + 0.8) / 2, e, 0); g.add(roof);
    const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rh - 0.3)]), { depth: w - 0.02, bevelEnabled: false }), kind === 2 ? brickM : wallM);
    gable.rotation.y = Math.PI / 2; gable.position.set(-(w - 0.02) / 2, e, 0); g.add(gable);
    if (kind === 0) {                                                  // keeper's house: chimneys, a front gable, porch trim
      for (const cx of [-w * 0.32, w * 0.05, w * 0.36]) { const ch = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.2, 0.9), brickM); ch.position.set(cx, e + rh * 0.7 + 1.0, -d * 0.12); g.add(ch); }
      const fg = new THREE.Mesh(new THREE.BoxGeometry(6, e * 0.9, 1.2), wallM); fg.position.set(w * 0.18, e * 0.45, d / 2 + 0.5); g.add(fg);
      const fr = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-3.4, 0), new THREE.Vector2(3.4, 0), new THREE.Vector2(0, 3.6)]), { depth: 2.2, bevelEnabled: false }), roofM);
      fr.position.set(w * 0.18, e * 0.9, d / 2 - 1.0); g.add(fr);
      const porch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.45, 0.5, 2.2), trimM); porch.position.set(-w * 0.18, 2.6, d / 2 + 1.1); g.add(porch);
    }
    const nWin = Math.max(1, Math.round(w / 3.2)), rows = e > 6 ? 2 : 1;
    for (let r = 0; r < rows; r++) for (let i = 0; i < nWin; i++) for (const side of [1, -1]) {
      const wn = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.12), winM);
      wn.position.set(-w / 2 + (i + 0.5) * (w / nWin), 1.9 + r * 3.1, side * (d / 2 + 0.03)); g.add(wn);
    }
    g.position.set(x, snap(y) - 0.05, z); g.rotation.y = THREE.MathUtils.degToRad(yaw);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); hd.add(g);
  }
  // white post-and-rail fence along the headland edge
  const F = HJ.fence, fM = new THREE.MeshStandardMaterial({ color: 0xf3f1ea, roughness: 0.7 });
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 1.2, 0.16), fM, F.length);
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.1, 0.06), fM, Math.max(0, F.length - 1) * 2);
  const m5 = new THREE.Matrix4(); let ri = 0;
  F.forEach(([x, y, z], i) => {
    posts.setMatrixAt(i, m5.makeTranslation(x, gy(y) + 0.55, z));
    if (i + 1 < F.length) { const [x2, y2, z2] = F[i + 1], L = Math.hypot(x2 - x, z2 - z); if (L > 8) return;
      for (const hh of [0.55, 1.05]) { const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(z2 - z, x2 - x));
        rails.setMatrixAt(ri++, m5.compose(new THREE.Vector3((x + x2) / 2, (gy(y) + gy(y2)) / 2 + hh, (z + z2) / 2), q2, new THREE.Vector3(L, 1, 1))); } }
  });
  rails.count = ri; posts.castShadow = rails.castShadow = true; hd.add(posts, rails);
  if (HJ.pebbles && HJ.pebbles.length) {                               // cobbles on the storm beach in front of the camera
    const pg = cragGeo(77, { detail: 1, boxy: 0.6, rough: 0.5 });
    const pm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, vertexColors: true });
    const pi = new THREE.InstancedMesh(pg, pm, HJ.pebbles.length), m6 = new THREE.Matrix4(), q6 = new THREE.Quaternion(), c6 = new THREE.Color();
    HJ.pebbles.forEach(([x, y, z, sz], i) => {
      q6.setFromEuler(new THREE.Euler(Math.sin(i) * 0.4, i * 2.4, Math.cos(i * 1.3) * 0.4));
      pi.setMatrixAt(i, m6.compose(new THREE.Vector3(x, gy(y) - sz * 0.25, z), q6, new THREE.Vector3(sz * 1.3, sz * 0.7, sz)));
      const hh = Math.abs(Math.sin(i * 7.77)), h2 = Math.abs(Math.sin(i * 3.31 + 1)), v = 0.07 + 0.15 * hh;   // greys, some tan, some near-black
      if (h2 > 0.82) pi.setColorAt(i, c6.setRGB(v * 1.08, v, v * 0.9)); else if (h2 < 0.1) pi.setColorAt(i, c6.setRGB(0.045, 0.045, 0.05)); else pi.setColorAt(i, c6.setRGB(v * 0.92, v, v * 1.1));
    });
    pi.receiveShadow = true; hd.add(pi);
  }
  if (Q.get("spray") !== "0" && HJ.spray.length) { hdSpray = buildSpray(HJ.spray, W.water_y - 0.1, GU, { phone: PHONE, mist: true }); hdSpray.material.uniforms.uNight.value = NIGHT ? 1 : 0; scene.add(hdSpray); }
}
function slabMat() {                                                  // ledge.js slabs: the headland's ledge rock (ledgeRock GLSL), flat-shaded
  if (slabM) return slabM;
  const m = slabM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0, flatShading: true, vertexColors: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GU);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGp; varying float vLy;")
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        vGp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; vLy = position.y * length(instanceMatrix[1].xyz);`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGp; varying float vLy;\n" + GARDEN_GLSL)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec3 n_ = normalize(cross(dFdx(vGp), dFdy(vGp)));
          float tl = dot(gTri(uGranite, vGp, n_, 1. / 3.), vec3(.33)) / .32;
          vec3 rc = ledgeRock(vGp, tl, 1. - smoothstep(.45, .8, abs(n_.y)), vLy) * diffuseColor.rgb;
          float lich = smoothstep(.66, .8, gN(vGp.xz * .9 + vGp.y * .3) * .6 + gN(vGp.xz * 3.1) * .4) * smoothstep(.5, .9, n_.y) * smoothstep(uWaterY + 3., uWaterY + 6., vGp.y);
          rc = mix(rc, mix(vec3(.5, .46, .28), vec3(.13, .13, .12), step(.3, gN(vGp.xz * 1.7 + 4.))), lich * .45);   // lichen on the dry tops
          diffuseColor.rgb = mix(vec3(.66, .64, .6), rc, uGM);
        }`);
  };
  m.customProgramCacheKey = () => "slab";
  return m;
}
function bMatShared() { return new THREE.MeshStandardMaterial({ color: 0x8a8278, roughness: 0.9, flatShading: true }); }
function placeHD(b) {
  if (!HJ) return;
  const e = THREE.MathUtils.smoothstep(b, 0.38, 0.52);
  hd.visible = e > 0.001; hd.position.y = -(1 - e) * 4;
  if (hdSpray) { hdSpray.visible = b > 0.5; hdSpray.material.uniforms.uPx.value = renderer.getPixelRatio(); }
}
function placeLH(b) {
  placeHD(b);                                                // rocks come up with the world, the tower right after
  if (!LHJ) return;
  const e = THREE.MathUtils.smoothstep(b, 0.38, 0.5);
  lh.visible = e > 0.001; lh.position.y = -(1 - e) * 6;
  if (lhTower) { const k = THREE.MathUtils.smoothstep(b, 0.48, 0.56); lhTower.visible = k > 0.001; lhTower.scale.set(1, Math.max(k, 1e-3), 1); }
  if (spray) { spray.visible = b > 0.5; spray.material.uniforms.uPx.value = renderer.getPixelRatio(); }
}
function placeRocks(b) {
  placeLH(b);
  rocks.children.forEach((m, i) => {
    const k = THREE.MathUtils.clamp((b - rockBorn[i]) / 0.04, 0, 1), e = k * k * (3 - 2 * k);
    m.visible = k > 0.001; m.scale.copy(m.userData.s).multiplyScalar(Math.max(e, 1e-3));
    m.position.y = (m.userData.y0 ??= m.position.y) + (1 - e) * 2.5;   // lowered into place
  });
}

// ---- props made with Higgsfield (3d/higgsfield/: job json + raw GLB; textures cut to 1k webp + meshopt).
// [file, x, z, size (longest side, m), facing (deg: which way the front looks; 0 = +z, toward the lake/camera)]
// Each prop is set on the card under it and lowered into place with the rocks. ?props=0 hides them.
const PROPS = Q.get("props") === "0" ? [] : [
  ["bench", -8.5, 15.5, 1.8, 0],                                   // in front of her building, back to it, looking out
];
const props = new THREE.Group(); scene.add(props);
const propBorn = [];
await Promise.all(PROPS.map(async ([file, x, z, size, face], i) => {
  const g = (await loader.loadAsync(`assets/props/${file}.glb?v=${ASSET_V}`)).scene;
  const box = new THREE.Box3().setFromObject(g), sz = box.getSize(new THREE.Vector3());
  const k = size / Math.max(sz.x, sz.z);
  // which side is the front? the backrest is the tall part: its side is the back
  let bx = 0, bz = 0, n = 0; const v = new THREE.Vector3(), yTop = box.min.y + sz.y * 0.75;
  g.traverse((o) => { if (!o.isMesh) return; const P = o.geometry.attributes.position;
    for (let t = 0; t < P.count; t += 7) { v.fromBufferAttribute(P, t).applyMatrix4(o.matrixWorld); if (v.y > yTop) { bx += v.x; bz += v.z; n++; } } });
  const c = box.getCenter(new THREE.Vector3()), long = sz.x >= sz.z ? "x" : "z";
  const backDir = long === "x" ? new THREE.Vector2(0, Math.sign(bz / n - c.z) || 1) : new THREE.Vector2(Math.sign(bx / n - c.x) || 1, 0);
  const frontAng = Math.atan2(-backDir.x, -backDir.y);             // angle of the front direction about +y, from +z
  const holder = new THREE.Group(), inner = new THREE.Group(); holder.add(inner); inner.add(g);
  g.position.set(-c.x, -box.min.y, -c.z); inner.scale.setScalar(k);
  inner.rotation.y = THREE.MathUtils.degToRad(face) - frontAng;
  g.traverse((o) => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; const m = o.material; if (!m) return;
    m.envMapIntensity = 0.6;
    if (LOOK === 2) {                                                // painted: flatten the photo detail, painted shading
      m.normalScale?.set(0.15, 0.15); m.metalness = 0; m.roughness = 1; m.roughnessMap = m.metalnessMap = null; m.envMapIntensity = 0.15;
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, LOOK_U);
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPw;")
          .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvPw = (modelMatrix * vec4(transformed, 1.)).xyz;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vPw; uniform sampler2D uWash;\n" + PAINT_GLSL)
          .replace("#include <map_fragment>", `#ifdef USE_MAP
              vec4 sc = texture2D(map, vMapUv, 3.5);                     // blurred: grain becomes flat colour
              vec3 cc = sc.rgb; float lc = max(dot(cc, vec3(.33)), .02);
              float lq = (floor(lc * 6. + .5 * pN(vPw * 30.)) + .5) / 6.;                     // a few flat paint values, same hue
              cc = cc * (lq / lc);
              diffuseColor *= vec4(mix(sc.rgb, cc, .7), sc.a);
            #endif`)
          .replace("#include <opaque_fragment>", `outgoingLight = paintShade(diffuseColor.rgb, outgoingLight, vPw * 6., texture2D(uWash, vPw.xz * .3).r);
            #include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => "paintprop"; m.needsUpdate = true;
    }
  });
  holder.position.set(x, snap(hdr.bldY), z); holder.userData.y0 = holder.position.y;
  props.add(holder); propBorn[i] = 0.52 + 0.01 * i;
}));
function placeProps(b) {
  props.children.forEach((m, i) => {
    const kk = THREE.MathUtils.clamp((b - propBorn[i]) / 0.04, 0, 1), e = kk * kk * (3 - 2 * kk);
    m.visible = kk > 0.001; m.scale.setScalar(Math.max(e, 1e-3)); m.position.y = m.userData.y0 + (1 - e) * 1.5;
  });
}

// ---- flat layout: one dirt plain to the horizon (Poly Haven dry_ground_rocks, CC0: assets/tex/dirt.jpg + dirt_n.jpg), level with
// the foot of her building. It starts as the white studio table and turns to dirt as you scroll.
let dirt = null; const FLAT_HIDE = [];
const WINDU = { value: 1 }, WETU = { value: 0 }, WINDT = { value: 0 };                     // weather: wind in the grass; how wet the ground is (rain)                                          // how hard the wind blows the grass (weather)
const GSUN = { dir: { value: new THREE.Vector3(0, 1, 0) }, col: { value: new THREE.Color(1, 1, 1) } };   // the sun as the grass sees it (set in stage())
if (FLAT) {
  const dt = lookTex("dirt.jpg"), dn = lookTex("dirt_n.jpg"); dn.colorSpace = THREE.NoColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: dt, normalMap: dn, roughness: 1, metalness: 0 });
  m.userData.base = { value: new THREE.Color(0xeeedea) };
  const DSC = (1 / +(Q.get("dirtscale") ?? 9)).toFixed(4), DTONE = (+(Q.get("dirttone") ?? 1)).toFixed(3);   // ?dirtscale=<m per texture tile>, ?dirttone=<brightness>
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGM = GU.uGM; sh.uniforms.uBase = m.userData.base;
    sh.vertexShader = sh.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = position.xz * ${DSC}; vNormalMapUv = vMapUv;`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
        uniform float uGM; uniform vec3 uBase;
        float dh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float dn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(dh(i), dh(i + vec2(1, 0)), f.x), mix(dh(i + vec2(0, 1)), dh(i + 1.), f.x), f.y); }`)
      .replace("#include <map_fragment>", `
        // two turned layers at different sizes (hides the repeat), then broad, soft lighter and darker drifts
        vec2 uv2 = mat2(.8, -.6, .6, .8) * vMapUv * .37 + .21;
        vec3 dc = mix(texture2D(map, vMapUv).rgb, texture2D(map, uv2).rgb, .45);
        float drift = dn(vMapUv * .021 + 9.) * .6 + dn(vMapUv * .057) * .4;
        dc *= (.8 + .4 * drift) * ${DTONE};
        dc = mix(vec3(dot(dc, vec3(.3, .5, .2))), dc, .8);                              // a little less orange
        diffuseColor.rgb = mix(uBase, dc, uGM);`);
  };
  m.customProgramCacheKey = () => "dirt";
  // ---- grass (Eric: "a grass texture, similar to Bruno Simon but keeping Chloe Yan's aesthetic"): the ground is a hand-painted
  // gouache meadow (Artlist Z-Image, assets/tex/grass_paint_{a,b}.jpg via tools/grass_tex.py), and over it stands a field of
  // instanced blades the way Bruno Simon's folio does it: every blade takes the painted colour of the ground under its root
  // (darker at the foot, lighter at the tip), so paint and blades read as one surface, and wind rolls through in waves.
  // ?ground=dirt = the bare dirt plain; ?grass=b = the paler pastel painting; ?blades=<count> (0 = texture only); ?grasstone=
  const GROUND = Q.get("ground") || "grass";
  let gm = m;
  if (GROUND === "grass") {
    const gt = lookTex(`grass_paint_${Q.get("grass") === "b" ? "b" : "a"}.jpg`);
    const GSC = (1 / +(Q.get("grassscale") ?? 11)).toFixed(4), GTONE = (+(Q.get("grasstone") ?? 1.05)).toFixed(3);
    // Eric: "use dirt to circle the building. The grass should surround the building, giving it sufficient space for the building to open up".
    // A round dirt yard: the opening facade sweeps x -19..19.1, z -8..11.7 (measured), so the circle is centred on that and clears its
    // corners by ~5 m. Ragged edge; grass thins into it. ?clearing=<radius m> (27; 0 = grass right up to the walls)
    const CLR = +(Q.get("clearing") ?? 27), CLX = 0.05, CLZ = 1.85;
    // Eric: "don't make it a dirt patch, let's make it a concrete rectangle floor, and let's compare the two" -> ?yard=concrete (default) | dirt (the round dirt yard).
    // The slab clears the facade's sweep by ~4 m each side: ?slabw= (46 m wide) ?slabd= (27.7 m deep); poured in bays with joints (?slabbay= 5.75 m).
    const YARD = CLR > 0 ? (Q.get("yard") || "concrete") : "none", SLAB = YARD === "concrete";
    const SHX = +(Q.get("slabw") ?? 46) / 2, SHZ = +(Q.get("slabd") ?? 27.7) / 2, SBAY = +(Q.get("slabbay") ?? 15.3);   // 2a: one poured slab, three faint joints (was a 5.75 m grid that read as paving)
    const GRASS_GLSL = (lod) => `
      uniform sampler2D tD;
      float gdh0(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gdn0(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(gdh0(i), gdh0(i + vec2(1, 0)), f.x), mix(gdh0(i + vec2(0, 1)), gdh0(i + 1.), f.x), f.y); }
      float yardD(vec2 p){                                             // metres outside (+) or inside (-) the yard's edge
        vec2 q = p - vec2(${CLX.toFixed(2)}, ${CLZ.toFixed(2)});
        ${SLAB ? `vec2 d = abs(q) - vec2(${SHX.toFixed(2)}, ${SHZ.toFixed(2)}); return length(max(d, 0.)) + min(max(d.x, d.y), 0.);`
               : `return length(q) - ${CLR.toFixed(2)} - (gdn0(p * .13) - .5) * 5. - (gdn0(p * .45 + 7.) - .5) * 1.6;`} }
      uniform sampler2D tG; uniform float uGM; uniform vec3 uBase;
      float gdh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gdn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(gdh(i), gdh(i + vec2(1, 0)), f.x), mix(gdh(i + vec2(0, 1)), gdh(i + 1.), f.x), f.y); }
      #define GT(u) ${lod === null ? "texture2D(tG, u)" : `textureLod(tG, u, ${lod})`}
      vec3 grassCol(vec2 p){                                           // the painted meadow at a ground point (metres)
        vec2 uv = p * ${GSC}, uv2 = mat2(.8, -.6, .6, .8) * uv * .23 + .21;          // fine strokes underfoot + the same painting 4x larger: brush marks that still read from the hub
        vec3 c = mix(GT(uv).rgb, GT(uv2).rgb, .6);
        c = mix(c, vec3(.74, .84, .6), .22);                                           // lifted towards a pale sage: gouache, not lawn
        float d1 = gdn(p * .011 + 9.) * .65 + gdn(p * .034 + 2.) * .35, d2 = gdn(p * .05 + 3.);
        c *= mix(vec3(.9, .99, 1.06), vec3(1.1, 1.06, .88), smoothstep(.3, .7, d1));   // big soft washes: cool shade greens, warm sunny greens
        return c * (.9 + .2 * d2) * ${GTONE}; }
      vec3 yardCol(vec2 p){
        ${SLAB ? `// a pale poured-concrete floor: trowelled mottling, a joint between bays, a slightly darker worn rim
        vec2 q = p - vec2(${CLX.toFixed(2)}, ${CLZ.toFixed(2)}) + vec2(${SHX.toFixed(2)}, ${SHZ.toFixed(2)});
        vec3 c = mix(texture2D(tD, p * .16).rgb, texture2D(tD, mat2(.8, -.6, .6, .8) * p * .047 + .3).rgb, .5);
        c = mix(vec3(dot(c, vec3(.33))), c, .35) / .42 * vec3(.7, .71, .73);
        c = mix(c, vec3(dot(c, vec3(.33))) , .0) ; c = mix(vec3(.7, .71, .73), c, .55);            // smoother: less of the board pattern
        c *= .9 + .2 * gdn(p * .09 + 3.);
        vec2 bay = vec2(${(2 * SHX / Math.max(1, Math.round(2 * SHX / SBAY))).toFixed(3)}, ${(2 * SHZ / Math.max(1, Math.round(2 * SHZ / SBAY))).toFixed(3)});
        vec2 j = abs(fract(q / bay + .5) - .5) * bay;                                  // metres to the nearest joint
        c *= mix(.84, 1., smoothstep(.02, .06, min(j.x, j.y)));
        c *= .985 + .03 * gdh0(floor(q / bay));                                          // each bay a slightly different pour
        return c * ${(+(Q.get("yardtone") ?? 0.5)).toFixed(3)}; }`
        : `// packed earth, light warm brown (Eric: light brown, not grey). ?yardtone=<brightness>
        vec2 uv = p * ${DSC}, uv2 = mat2(.8, -.6, .6, .8) * uv * .37 + .21;
        vec3 c = mix(texture2D(tD, uv).rgb, texture2D(tD, uv2).rgb, .45) * (.85 + .3 * gdn(p * .06 + 5.));
        return mix(c, vec3(.74, .53, .33), .5) * ${(+(Q.get("yardtone") ?? 1.4)).toFixed(3)}; }`}`;
    const GUu = { tG: { value: gt }, tD: { value: SLAB ? lookTex("concrete.jpg") : dt }, uGM: GU.uGM, uBase: m.userData.base, uTimeG: GU.uTimeG, uWet: WETU };
    gm = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); gm.userData.base = m.userData.base;
    gm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, GUu);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vGxz;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGxz = position.xz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vGxz; uniform float uWet, uTimeG;" + GRASS_GLSL(null))
        .replace("#include <color_fragment>", `#include <color_fragment>
          float yd = yardD(vGxz); vec3 gcol = grassCol(vGxz);
          gcol = mix(gcol, gcol * vec3(.86, .84, .7), smoothstep(5., 0., yd));               // grass at the rim: trodden, a little dry
          vec3 ycol = yardCol(vGxz) * mix(1., .72, smoothstep(-1.6, -.1, yd));                 // the taller grass shades the dirt at its foot: reads as a step up
          diffuseColor.rgb = mix(uBase, mix(ycol, gcol * .9, ${CLR > 0 ? (SLAB ? "smoothstep(-.03, .05, yd)" : "smoothstep(-.6, .9, yd)") : "1."}), uGM);
          // rain (Eric: "ground should look wet"): darker, glossy, puddles on the floor that mirror the sky, and drops landing in rings
          float wetK = uWet * uGM, onYard = ${CLR > 0 ? "1. - smoothstep(-.05, .1, yd)" : "0."};
          float pud = smoothstep(.42, .6, gdn(vGxz * .19 + 3.) * .6 + gdn(vGxz * .57) * .4);
          vec2 rq = vGxz * 1.6, ri = floor(rq), rp = ri + .22 + .56 * vec2(gdh(ri), gdh(ri + 7.3)); float rph = fract(uTimeG * (.8 + .7 * gdh(ri + 3.1)) + gdh(ri + 1.7));
          float ring = smoothstep(.05, 0., abs(length(rq - rp) - rph * .4)) * (1. - rph) * onYard;
          diffuseColor.rgb *= mix(1., mix(.8, mix(.6, .45, pud), onYard), wetK);
          diffuseColor.rgb += vec3(.5, .56, .64) * ring * wetK * .25;`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(.6, mix(.3, .05, pud) + .25 * ring, onYard), wetK);");
    };
    gm.customProgramCacheKey = () => "grassground" + CLR + YARD;
    const NB = +(Q.get("blades") ?? (PHONE ? 40000 : 150000)), GTR = +(Q.get("grasslight") ?? 1);   // ?grasslight=<0..2>: light through the blades
    if (NB > 0) {
      // one tuft = 3 tapered blades (base, mid, tip), 1 m tall as modelled; instanced with (x, z, turn, height)
      const pos = [], uv = [], idx = [];
      for (let b = 0; b < 3; b++) {
        const a = b * 2.2 + 0.4, lean = 0.16 + 0.1 * b, w = 0.11, c = Math.cos(a), s2 = Math.sin(a), o = pos.length / 3, ox = 0.07 * Math.cos(a * 1.7), oz = 0.07 * Math.sin(a * 1.7), hh = 1 - 0.18 * b;
        const P2 = (t, side) => { const lx = side * w * (1 - 0.55 * t), lz = lean * t * t; pos.push(ox + lx * c - lz * s2, t * hh, oz + lx * s2 + lz * c); uv.push(side * 0.5 + 0.5, t); };
        P2(0, -1); P2(0, 1); P2(0.55, -1); P2(0.55, 1); P2(1, 0);
        idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
      }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
      const I = new Float32Array(NB * 4); let st = 4242; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
      const RF = 150, rc = new THREE.Raycaster(), dn3 = new THREE.Vector3(0, -1, 0), o3 = new THREE.Vector3();
      building.updateMatrixWorld(true);
      const inLot = (x, z) => {                                        // no blades where the building stands on the ground (grass does grow under its raised wings)
        if (x < bBox.min.x - 0.5 || x > bBox.max.x + 0.5 || z < bBox.min.z - 0.5 || z > bBox.max.z + 0.5) return false;
        for (const [dx, dz] of [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]) { rc.set(o3.set(x + dx, bBox.min.y + 1.4, z + dz), dn3); rc.far = 1.6; if (rc.intersectObjects(bldMeshes, false).length) return true; }
        return false; };
      for (let i = 0; i < NB;) {
        const rr = RF * Math.sqrt(r()), a = r() * 6.2832, x = bC.x + rr * Math.cos(a), z = bC.z + rr * Math.sin(a);
        if ((SLAB ? Math.abs(x - CLX) < SHX - 0.3 && Math.abs(z - CLZ) < SHZ - 0.3 : CLR > 0 ? Math.hypot(x - CLX, z - CLZ) < CLR - 4.5 : inLot(x, z)) || r() > 1 - 0.85 * THREE.MathUtils.smoothstep(rr, 35, RF)) continue;                    // thick near her building, thinning outwards
        I.set([x, z, r(), 0.55 + 0.75 * r() * r() + (r() < 0.04 ? 0.5 : 0)], i * 4); i++;
      }
      g.setAttribute("aI", new THREE.InstancedBufferAttribute(I, 4)); g.instanceCount = NB;
      const bm = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide });
      bm.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, GUu, { uBld: { value: new THREE.Vector2(bC.x, bC.z) }, uSunD: GSUN.dir, uSunC: GSUN.col, uWind: WINDU, uWet: WETU, uWindT: WINDT });
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aI; uniform float uTimeG; uniform vec2 uBld; uniform vec3 uSunD; uniform float uWind, uWindT; varying vec3 vBc; varying vec3 vTr;" + GRASS_GLSL("2."))
          .replace("#include <begin_vertex>", `
            float dB = length(aI.xy - uBld);
            float grow = smoothstep(0., 1., clamp(uGM * 1.5 - dB / ${RF.toFixed(1)} * .5, 0., 1.)) * (1. - smoothstep(${(RF * 0.8).toFixed(1)}, ${RF.toFixed(1)}, dB));   // sprouts outwards from her building as the world arrives
            float yd = yardD(aI.xy); grow *= ${CLR > 0 ? (SLAB ? "step(.2, yd)" : "step(fract(aI.z * 13.7) * 1.6 - .2, yd) * mix(.7, 1., smoothstep(0., 2.5, yd))") : "1."};   // none in the yard; sparse, short tufts along its rim
            float ca = cos(aI.z * 6.2832), sa = sin(aI.z * 6.2832), hgt = aI.w * grow * BLADE_H;
            vec3 transformed = vec3(position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca) * vec3(hgt * 1.5, hgt, hgt * 1.5);
            // wind: a slow swell plus gusts rolling across the field; blades bend more towards the tip
            float gust = gdn(aI.xy * .035 - uWindT * vec2(.22, .1)), swell = sin(uTimeG * 1.4 + aI.x * .11 + aI.y * .07 + aI.z * 3.);   // gust bands roll downwind
            float hard = smoothstep(1., 2.2, uWind), flut = sin(uTimeG * (7. + 5. * fract(aI.z * 3.3)) + aI.z * 40.) * .1 * hard;   // strong wind: the blades flutter
            float bend = uv.y * uv.y * hgt * (.1 * swell + .5 * (gust - .35) + .16 * hard + flut) * WIND;
            transformed.xz += vec2(.9, .42) * bend; transformed.y -= abs(bend) * .25;
            transformed.xz += aI.xy;
            vBc = grassCol(aI.xy) * mix(.62, 1.22, uv.y) * mix(vec3(1.), vec3(1.1, 1.08, .86), uv.y * .6) * (.9 + .2 * fract(aI.z * 7.13)) * (1. + min(.2 + .12 * uWind, .5) * smoothstep(.5, .85, gust) * uv.y);
            // light through the blades (Eric #10): looking towards the sun the thin tips glow a warm yellow-green; looking away, tips facing the sun catch a little sheen
            vec3 wP = vec3(transformed.x, transformed.y + ${(0).toFixed(1)}, transformed.z), tV = normalize(cameraPosition - wP);
            float back = pow(max(dot(-tV, uSunD) * .5 + .5, 0.), 3.), tipw = uv.y * uv.y;
            float sheen = pow(max(dot(normalize(tV + uSunD), normalize(vec3(.9 * bend, 1., .42 * bend))), 0.), 24.);
            vTr = vBc * vec3(1.25, 1.2, .55) * back * tipw * ${(1.1 * GTR).toFixed(3)} + vec3(1., .98, .9) * sheen * tipw * ${(0.1 * GTR).toFixed(3)};`
            .replace("BLADE_H", (+(Q.get("bladeh") ?? 1.6)).toFixed(3)).replace("WIND", "uWind"));
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vBc; varying vec3 vTr; uniform float uGM, uWet; uniform vec3 uBase, uSunC;")
          .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(uBase, vBc * mix(1., .8, uWet), uGM);")
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .55, uWet * uGM);")
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vTr * uSunC * uGM;")
          .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mat3(viewMatrix) * vec3(0., 1., 0.));");   // lit like the ground it grows from (no dark backs)
      };
      bm.customProgramCacheKey = () => "blades" + CLR + YARD;
      const blades = new THREE.Mesh(g, bm); blades.frustumCulled = false; blades.receiveShadow = true; blades.castShadow = false;
      blades.position.y = bBox.min.y - 0.03; scene.add(blades); AO_EXTRA.push(blades);
    }
  }
  dirt = new THREE.Mesh(new THREE.CircleGeometry(30000, 96).rotateX(-Math.PI / 2), gm);
  dirt.position.y = bBox.min.y - 0.02; dirt.receiveShadow = true; dirt.frustumCulled = false; scene.add(dirt);
  // ---- Eric (red line drawn round the edge of the tall grass): "Everything on the outskirts of the building following the redline (above
  // red line), please add the tree assets we have". The Monterey forest trees from the coast scene (forest.js: cypress, coast live oak,
  // Monterey pine, Douglas fir, redwood, with the Artlist foliage and bark photos) planted as a wood all round the meadow, starting where the
  // blades stop (150 m from her building) and running out into the haze. ?ring=0 = none; ?ringn=<count>; ?ringr=<start radius, m>;
  // ?ringall=1 also plants the part behind the camera (never in view).
  const RING_N = +(Q.get("ringn") ?? (Q.get("ring") === "0" ? 0 : PHONE ? 380 : 750)), RING_R = +(Q.get("ringr") ?? 150), RING_OUT = 470;
  if (RING_N > 0) {
    const texR = (f) => { const t = new THREE.TextureLoader().load(`assets/tex/${f}?v=${ASSET_V}`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const bark = { red: texR("bark_red.jpg"), grey: texR("bark_grey.jpg") }; for (const b of Object.values(bark)) b.wrapS = b.wrapT = THREE.RepeatWrapping;
    const BARK = { redwood: "red", fir: "grey", pine: "grey", cypress: "red", oak: "grey" }, HGT = { oak: [11, 15], cypress: [12, 17], pine: [17, 23], fir: [21, 27], redwood: [25, 33] };
    const TINT = { redwood: [0xe8f0d8, 0xd6e4c8], fir: [0xe0ece6, 0xf0f6ee], pine: [0xf2f6dc, 0xe4eed0], cypress: [0xd8e6cc, 0xe6eed8], oak: [0xf0f4d8, 0xe2ecc8] };
    let st = 9173; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
    const hsh = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
    const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
      return (hsh(i, j) * (1 - a) + hsh(i + 1, j) * a) * (1 - b) + (hsh(i, j + 1) * (1 - a) + hsh(i + 1, j + 1) * a) * b; };
    const list = [], ALL = Q.get("ringall") === "1";
    for (let tries = 0; list.length < RING_N && tries < RING_N * 60; tries++) {
      const a = r() * 6.2832, edge = RING_R + 16 * (vn(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 5) - 0.5) + 7 * (vn(Math.cos(a) * 7 + 1, Math.sin(a) * 7) - 0.5);   // the ragged inner edge (his line)
      const d = Math.pow(r(), 1.9) * (RING_OUT - edge), rr = edge + d, x = bC.x + rr * Math.cos(a), z = bC.z + rr * Math.sin(a);
      if (!ALL && z - bC.z > 118) continue;                                                // behind the camera in every view
      if (d > 55 && vn(x * 0.011 + 40, z * 0.011) < 0.3) continue;                       // glades further in; the front rank stays closed
      const deep = Math.min(1, d / 150), h1 = r();
      const sp = h1 < 0.36 - 0.26 * deep ? "oak" : h1 < 0.7 - 0.45 * deep ? "cypress" : h1 < 0.86 - 0.3 * deep ? "pine" : h1 < 0.95 - 0.12 * deep ? "fir" : "redwood";
      const h = HGT[sp][0] + (HGT[sp][1] - HGT[sp][0]) * r(), sep = h * 0.36;
      if (list.some((t) => Math.abs(t.x - x) < sep + t.sep && Math.hypot(t.x - x, t.z - z) < (sep + t.sep) * 0.62)) continue;
      list.push({ x, z, h, sp, sep, d, far: 1, v: list.length % 3 });   // all the light version: the nearest is 150 m from her building (the full one cost 4 fps at Retina)
    }
    const ring = new THREE.Group(); ring.name = "ringTrees"; const leafT = {}, by = new Map();
    for (const t of list) { const k = `${t.sp}:${t.v}:${t.far}`; if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
    const sway = (m, depth = false) => { m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + TREE_VS).replace("#include <begin_vertex>", "#include <begin_vertex>\n" + TREE_MOVE); };
      m.customProgramCacheKey = () => "ring" + m.type + (depth ? "d" : "") + (m.alphaTest > 0 ? "a" : ""); return m; };
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), gY = bBox.min.y - 0.2;
    const RM = Q.get("ringmat") === "std" ? THREE.MeshStandardMaterial : THREE.MeshLambertMaterial;   // far trees: the simple lighting model is enough and cheaper
    for (const [key, ts] of by) {
      const [sp, v, far] = key.split(":"), G = buildTree(sp, +v + 1, +far); leafT[sp] ??= texR(`leaf_${sp}.png`);
      const mats = ts.map((t) => { q.setFromAxisAngle(up, r() * 6.28); return m4.compose(new THREE.Vector3(t.x, gY, t.z), q, new THREE.Vector3(t.h * (0.92 + 0.16 * r()), t.h, t.h * (0.92 + 0.16 * r()))).clone(); });
      const hs = new Float32Array(ts.map((t) => t.h)), born = new Float32Array(ts.map((t) => 0.6 + 0.25 * Math.min(t.d / 200, 1) + 0.03 * r()));
      for (const [geo, mat, leaf] of [[G.leaves, sway(new RM({ map: leafT[sp], alphaTest: 0.45, side: THREE.DoubleSide })), true],
        [G.wood, sway(new RM({ map: bark[BARK[sp]], color: BARK[sp] === "red" ? 0x8f7f76 : 0xb8b4ac })), false]]) {
        const im = new THREE.InstancedMesh(geo, mat, ts.length);
        ts.forEach((t, k) => { im.setMatrixAt(k, mats[k]); im.setColorAt(k, leaf ? c.set(TINT[sp][k % 2]).multiplyScalar(0.92 + 0.22 * r()) : c.setRGB(1, 1, 1)); });
        geo.setAttribute("aH", new THREE.InstancedBufferAttribute(hs, 1)); geo.setAttribute("aBorn", new THREE.InstancedBufferAttribute(born, 1));
        im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.userData.treeType = sp; ring.add(im);   // (150 m out: beyond the shadow map)
      }
    }
    // the trees are beyond the shadow map: each gets a soft shadow patch on the grass, thrown away from the sun and longer when it is low
    { const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), I = new Float32Array(list.length * 4);
      list.forEach((t, k) => I.set([t.x, t.z, t.h, t.h * (t.sp === "oak" ? 0.42 : t.sp === "cypress" ? 0.34 : t.sp === "pine" ? 0.25 : 0.18)], k * 4));
      g.setAttribute("aT", new THREE.InstancedBufferAttribute(I, 4)); g.instanceCount = list.length;
      const sh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
        uniforms: { uD: { value: new THREE.Vector2(1, 0) }, uK: { value: 1 }, uA: { value: 0 }, uY: { value: bBox.min.y + 0.12 }, uFog: { value: new THREE.Vector2(170, 900) } },
        vertexShader: `attribute vec4 aT; uniform vec2 uD; uniform float uK, uY; varying vec2 vP; varying float vF;
          void main(){ vec2 pd = vec2(-uD.y, uD.x); float len = aT.w + aT.z * .3 * uK;                       // crown radius, stretched by the tree's height at a low sun
            vec2 c = aT.xy + uD * (aT.z * .55 * uK), xz = c + uD * position.x * len * 1.15 + pd * position.z * aT.w * 1.15;
            vec4 mv = viewMatrix * vec4(xz.x, uY, xz.y, 1.); vP = position.xz; vF = -mv.z; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform float uA; uniform vec2 uFog; varying vec2 vP; varying float vF;
          void main(){ float a = smoothstep(1., .35, length(vP)) * uA * (1. - smoothstep(uFog.x, uFog.y, vF)); if (a < .004) discard; gl_FragColor = vec4(vec3(.02, .05, .03), a); }` }));
      sh.frustumCulled = false; sh.renderOrder = 1; const _sd2 = new THREE.Vector3();
      sh.onBeforeRender = () => { const u = sh.material.uniforms; _sd2.copy(sunL.position).sub(bC).normalize();
        const hl = Math.hypot(_sd2.x, _sd2.z) || 1e-3; u.uD.value.set(-_sd2.x / hl, -_sd2.z / hl); u.uK.value = Math.min(hl / Math.max(_sd2.y, 0.05), 3.2);
        u.uA.value = 0.5 * Math.min(1, sunL.intensity / 2.6) * GU.uGM.value * sm(0.8, 0.95, UB.uBuild.value); u.uFog.value.set(scene.fog.near, scene.fog.far); };
      ring.add(sh); }
    ring.userData.count = list.length; scene.add(ring); AO_EXTRA.push(ring); window.__ring = ring;
  }
  FLAT_HIDE.push(...[tops, walls, trees, resin, rocks, props, flats, lh, hd, plinth, table, horizonSea, islands].filter(Boolean));
}
// ---- ?backdrop=1 (Eric: "and backdrop"): the hub view on a photo plate. His reference photo (lighthouse painted out,
// tools/backdrop_plate.py) is pinned behind her building at the spot the lighthouse stood, and the photo's own foreground
// (fence, grass, ledge) is laid back over the building's foot. The 3D world still builds during the intro and hands over to
// the plate as the camera lands; a click on the building fades back to the 3D world for the fly-round.
const BACKDROP = !!HJ && !NIGHT && Q.get("backdrop") === "1";
const BD = { a: 0, hidden: false, u: SCROLL ? 0 : 1, world: [] };
let bdPlate = null, bdFg = null;
if (BACKDROP) {
  const t = texL.load("assets/backdrop_headland.jpg?v=" + ASSET_V); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
  const PH = { asp: 3098 / 1300, anc: [1283 / 3098, 600 / 1300], z: +(Q.get("bdscale") ?? 1.2) };          // photo aspect; where the lighthouse stood (u, v from the top); plate height in screen heights
  const CREST = [[900, 572], [1115, 578], [1225, 590], [1345, 603], [1445, 611], [1545, 603], [1580, 626], [1650, 652], [1720, 730]].map(([x, y]) => new THREE.Vector2(x / 3098, y / 1300));
  const PU = { tP: { value: t }, uA: { value: 0 }, uAnc: { value: new THREE.Vector2() }, uS: { value: new THREE.Vector2() }, uPh: { value: new THREE.Vector2(...PH.anc) }, uCrest: { value: CREST } };
  const vs = `varying vec2 vN; void main(){ vN = position.xy; gl_Position = vec4(position.xy, 1., 1.); }`;
  const head = `uniform sampler2D tP; uniform float uA; uniform vec2 uAnc, uS, uPh, uCrest[${CREST.length}]; varying vec2 vN;
    vec2 puv(){ vec2 d = (vN - uAnc) * uS; return vec2(uPh.x + d.x, uPh.y - d.y); }                       // photo uv, v from the top
    vec3 photo(vec2 q){ return texture2D(tP, clamp(vec2(q.x, 1. - q.y), 0., 1.)).rgb * 1.12; }`;
  const tail = `
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  bdPlate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: PU, vertexShader: vs, depthTest: false, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,   // blended, but drawn with the opaque things (before her building)
    fragmentShader: head + `void main(){ gl_FragColor = vec4(photo(puv()), uA);` + tail }));
  bdFg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: PU, vertexShader: vs, depthTest: false, depthWrite: false, fog: false, transparent: true,
    fragmentShader: head + `void main(){ vec2 q = puv(); float yc = uCrest[0].y;
        for (int i = 0; i < ${CREST.length - 1}; i++) { vec2 a = uCrest[i], b = uCrest[i + 1]; if (q.x >= a.x && q.x <= b.x) yc = mix(a.y, b.y, (q.x - a.x) / (b.x - a.x)); }
        if (q.x > uCrest[${CREST.length - 1}].x) yc = uCrest[${CREST.length - 1}].y;
        gl_FragColor = vec4(photo(q), uA * smoothstep(yc - .0015, yc + .0015, q.y));` + tail }));
  for (const m of [bdPlate, bdFg]) { m.frustumCulled = false; m.layers.set(1); scene.add(m); AO_EXTRA.push(m); }   // layer 1: the main camera only (not the mirror, not the shadow maps)
  camera.layers.enable(1);
  bdPlate.renderOrder = 1; bdFg.renderOrder = 20; building.traverse((o) => { if (o.isMesh) o.renderOrder = 2; });
  BD.PH = PH; BD.PU = PU;
  BD.world = [skin, tops, walls, hd, trees, resin, hdSpray, horizonSea, islands, rocks, props, sky, plinth].filter(Boolean);
}
const bdV = new THREE.Vector3();
function backdropTick() {
  if (!BACKDROP) return;
  const landed = sm(0.93, 0.995, sm(0.3, 0.92, BD.u));
  BD.a = landed * (1 - easeF(Math.min(1, FOC.f)));
  const { PH, PU } = BD; PU.uA.value = BD.a;
  bdV.set(bC.x, bBox.min.y, bC.z).project(camera); PU.uAnc.value.set(bdV.x, bdV.y);
  PU.uS.value.set(0.5 * camera.aspect / (PH.asp * PH.z), 0.5 / PH.z);
  bdPlate.visible = bdFg.visible = BD.a > 0.002;
  const hide = BD.a > 0.999;
  if (hide !== BD.hidden) { BD.hidden = hide;                       // fully on the plate: stop drawing the 3D world
    for (const o of BD.world) { if (hide) { o.userData.bdV = o.visible; o.visible = false; } else o.visible = o.userData.bdV; }
    if (!hide) lastB = -1; }
  if (FX) FX.lens.uniforms.soft.value = Math.max(FX.lens.uniforms.soft.value * 0, BD.a);   // no print contrast on the photo plate
}
let hintSeen = 0;
// ---- staging of the build: board slides out, studio light turns to day, resin pours, flats fold up
const CLOUDS = +(Q.get("clouds") ?? 1), GRADE = +(Q.get("grade") ?? 1);   // ?grade=0..1.5: the photo colour grade (0 = off)
const ROOM_ENV = scene.environment, ROOM_ENV_I = scene.environmentIntensity;
const SKY_ENV = SKY_ENV_DATA && ROOM_ENV ? new THREE.PMREMGenerator(renderer).fromEquirectangular(SKY_ENV_DATA).texture : null;
const ENV_I = +(Q.get("envi") ?? 0.45), HEMI0 = hemi.intensity, HEMI_SKY = +(Q.get("hemi") ?? 0.35);
// Eric: at night the name and About screens were dark too. The intro is now always the bright white studio; night (sky, moonlight,
// lamp, ground lights) arrives while you scroll from About into the world. ?nightintro=dark = the old dark studio.
const NIGHT_IN = NIGHT && Q.get("nightintro") !== "dark";
const STUDIO = NIGHT && !NIGHT_IN ? { hor: col(0x2a2d33), zen: col(0x1b1d22) } : { hor: col(0xeeedea), zen: col(0xdcdbd7) };
const DAYLIGHT = { sun: col(0xfff4e6), sky: col(0xe6eef6), gnd: col(0xc8bba3) }, NIGHTLIGHT = { sun: col(0x9fb4e0), sky: col(0x2a3a5c), gnd: col(0x141820) };
const MOON_DIR = new THREE.Vector3(-0.4, 0.8, 0.45).normalize(), _sd = new THREE.Vector3();
// ---- physical sky (Preetham model, three's Sky): see SKYP
const SUN_AZ = Math.atan2(SUN.z, SUN.x);
// Eric: "its compass direction shouldn't be fixed, shadows should swing through the day". The sun's real bearing turns the light round her
// building: due south (solar noon) is the direction the scene was composed for, so morning light comes from one side and evening light
// from the other. ?north=<deg> turns the whole compass.
const NORTH = THREE.MathUtils.degToRad(+(Q.get("north") ?? 0)), azScene = (azDeg) => SUN_AZ + THREE.MathUtils.degToRad(azDeg - 180) + NORTH;
let AZ_NOW = LIVE_T ? azScene(liveAz()) : SUN_AZ, EL_NOW = 90;
const DEF_EL = THREE.MathUtils.radToDeg(Math.asin(SUN.y));
let DAY_EL = Q.get("sunel") != null ? +Q.get("sunel") : LIVE_T && !NIGHT ? Math.max(liveEl(), -1) : DEF_EL;
let DUSK_EL = LIVE_T && NIGHT ? THREE.MathUtils.clamp(liveEl(), -14, -1.01) : -14;   // (just after sunset the page lands in twilight, not full night)
// Eric: "it's important that the building's lamps come on if it gets dark". Day or night is no longer fixed when the page loads: NN follows
// the sun while the page is open, and the lamps, ground lights, stars and moonlight fade in as the sun goes down (and out again at dawn).
let NN = NIGHT, NNIN = NIGHT_IN;
const PALD = { hor: col(0xf1efe9), zen: col(0xc4d4e2), fog: col(0xeeede8) }, PALN = { hor: col(0x1d2a44), zen: col(0x0b1222), fog: col(0x1a253c) };
const PX = () => (LIVE_T ? (NN ? PALN : PALD) : PAL);
function liveSun() {                                                  // the clock moved: where is the sun now?
  if (!LIVE_T) return;
  const el = liveEl(); AZ_NOW = azScene(sunElevation.az);
  const n = el < -1; if (n !== NN) { NN = n; NNIN = NN && Q.get("nightintro") !== "dark"; }
  if (NN) { DUSK_EL = THREE.MathUtils.clamp(el, -14, -1.01); DAY_EL = DEF_EL; } else DAY_EL = Math.max(el, -1);
  lastB = -1;
}
const sunDir = (elDeg, out) => { const e = THREE.MathUtils.degToRad(elDeg); return out.set(Math.cos(e) * Math.cos(AZ_NOW), Math.sin(e), Math.cos(e) * Math.sin(AZ_NOW)); };
// light by sun height: [deg, sun colour, sun strength, fill-from-sky colour, fill-from-ground colour, fill strength]
const LKEYS = [[-12, 0x9fb4e0, 0, 0x2a3a5c, 0x141820, 0.55], [-4, 0xff8a5a, 0, 0x6a5f8c, 0x3a3038, 0.6], [1, 0xff8a50, 1.4, 0xb48aa0, 0x7a5c4c, 0.42],
  [6, 0xffc08a, 2.4, 0xe0c8c4, 0xb89c80, 0.36], [14, 0xffe6c8, 3.0, 0xe4e6ea, 0xc4b49c, 0.35], [30, 0xfff4e6, 3.4, 0xe6eef6, 0xc8bba3, 0.35]].map(([e, a, i, b, c, h]) => ({ e, sun: col(a), I: i, sky: col(b), gnd: col(c), hI: h }));
const LNOW = { sun: col(0xffffff), I: 0, sky: col(0xffffff), gnd: col(0xffffff), hI: 0 };
function lightAt(el) {
  let i = 0; while (i < LKEYS.length - 2 && el > LKEYS[i + 1].e) i++;
  const a = LKEYS[i], b = LKEYS[i + 1], t = THREE.MathUtils.clamp((el - a.e) / (b.e - a.e), 0, 1);
  LNOW.sun.copy(a.sun).lerp(b.sun, t); LNOW.sky.copy(a.sky).lerp(b.sky, t); LNOW.gnd.copy(a.gnd).lerp(b.gnd, t);
  LNOW.I = THREE.MathUtils.lerp(a.I, b.I, t); LNOW.hI = THREE.MathUtils.lerp(a.hI, b.hI, t); return LNOW;
}
let psky = null, pskyEnv = null, pskyLastEl = 1e9, pskyLastAz = 1e9; const pskyFog = col(0xc3d0de);
const PS = SKYP ? (() => {
  psky = new Sky(); psky.scale.setScalar(30000); psky.renderOrder = -5; psky.frustumCulled = false;
  const m = psky.material, u = m.uniforms;
  u.turbidity.value = +(Q.get("turb") ?? 3.2); u.rayleigh.value = +(Q.get("rayleigh") ?? 1.3); u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
  u.uK = { value: +(Q.get("skyk") ?? 0.55) }; u.uA = { value: 0 }; u.uCov = { value: 0 }; u.uCT = { value: new THREE.Vector2() }; u.uDark = { value: 0 };
  m.fragmentShader = `uniform float uK, uA, uCov, uDark; uniform vec2 uCT;
    float ch(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + 1.), f.x), f.y); }
    float cfbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * cn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
    ` + m.fragmentShader.replace("gl_FragColor = vec4( retColor, 1.0 );", `
    { // weather: cloud cover from the Monterey station. 0 = clear .. 1 = overcast (a flat grey lid)
      vec3 dC = normalize( vWorldPosition - cameraPosition ); float lum = dot( retColor, vec3( .3, .5, .2 ) ), day = clamp( vSunDirection.y * 5. + .25, .12, 1. );
      retColor = mix( retColor, vec3( lum ) * vec3( .97, 1., 1.04 ), uCov * uCov * .7 );
      if ( uCov > .003 && dC.y > -.03 ) {
        vec2 cu = dC.xz / ( max( dC.y, 0. ) + .17 ) * 1.15 + uCT; float n = cfbm( cu ) * .75 + cfbm( cu * 2.7 + 9. ) * .25;
        float th = mix( .68, .16, uCov ), c = smoothstep( th, th + .2, n ), dens = smoothstep( th, th + .45, n );
        vec3 lit = mix( vec3( 1., .66, .5 ) * ( .3 + lum ), vec3( 1. ), vSunfade ) * ( .3 + .85 * day );
        lit = mix( lit, vec3( .2, .225, .3 ) * ( .75 + .5 * n ), uDark );                   // after dark: a moonlit blue-grey lid
        lit *= mix( 1., .58, dens * ( .4 + .6 * uCov ) );                               // thicker cloud: grey underside
        retColor = mix( retColor, lit, c * smoothstep( -.03, .12, dC.y ) * .96 ); } }
    gl_FragColor = vec4( retColor * uK, uA );`);
  m.transparent = true; m.depthWrite = false; m.fog = false; m.needsUpdate = true;
  scene.add(psky);
  // the same sky on its own: lights the scene (reflections and soft fill) and is sampled at the horizon for the haze colour
  const sc = new THREE.Scene(), twin = new THREE.Mesh(psky.geometry, m); twin.scale.setScalar(30000); sc.add(twin);
  const pm = new THREE.PMREMGenerator(renderer), cam = new THREE.PerspectiveCamera(16, 1, 1, 60000);
  cam.lookAt(fwdFlat.x, Math.tan(THREE.MathUtils.degToRad(1.5)), fwdFlat.z);
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, depthBuffer: false }), px = new Float32Array(64);
  return { update(el) {
    if (Math.abs(el - pskyLastEl) < 0.75 && Math.abs(AZ_NOW - pskyLastAz) < 0.05) return; pskyLastEl = el; pskyLastAz = AZ_NOW;
    const a0 = u.uA.value, t0 = renderer.getRenderTarget(); u.uA.value = 1;
    const old = pskyEnv; pskyEnv = pm.fromScene(sc, 0, 1, 60000).texture; if (old) old.dispose();
    try { renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.readRenderTargetPixels(rt, 0, 0, 4, 4, px);
      let r = 0, g = 0, b = 0; for (let i = 0; i < 64; i += 4) { r += px[i]; g += px[i + 1]; b += px[i + 2]; }
      if (r + g + b > 0) pskyFog.setRGB(r / 16, g / 16, b / 16); } catch (e) { /* no float readback: keep the last haze colour */ }
    renderer.setRenderTarget(t0); u.uA.value = a0;
  } };
})() : null;
let nightK = NIGHT ? 1 : 0; const _fc = new THREE.Color();
// ---- WX: Monterey's weather now. cloud 0..1, fog 0..1, rain 0..1, wind = how hard the grass moves (1 = a light breeze)
const WX = { cloud: 0, fog: 0, rain: 0, wind: 1, tempF: null, text: "" }, WXN = { cloud: 0, fog: 0, rain: 0, wind: 1 };
const WX_PRESET = { clear: { text: "Clear" }, cloudy: { cloud: 0.5, text: "Partly cloudy" }, overcast: { cloud: 1, text: "Overcast" }, fog: { cloud: 1, fog: 1, wind: 0.5, text: "Fog" },
  rain: { cloud: 1, rain: 1, wind: 1.7, text: "Rain" }, windy: { cloud: 0.3, wind: 2.5, text: "Windy" } };
const WX_ON = LIVE && SKYP;
function readStation(p) {                                              // one NWS observation -> WX
  const v = (k) => (p[k] && p[k].value != null ? p[k].value : null), txt = p.textDescription || "";
  const amt = { CLR: 0, SKC: 0, FEW: 0.2, SCT: 0.45, BKN: 0.75, OVC: 1, VV: 1 };
  let cloud = Math.max(0, ...(p.cloudLayers || []).map((l) => amt[l.amount] ?? 0));
  if (!(p.cloudLayers || []).length) cloud = /overcast/i.test(txt) ? 1 : /mostly cloudy/i.test(txt) ? 0.75 : /partly/i.test(txt) ? 0.45 : /cloud/i.test(txt) ? 0.6 : 0;
  const vis = v("visibility"), wet = (p.presentWeather || []).map((w) => `${w.intensity || ""} ${w.weather || ""}`).join(" ") + " " + txt;
  const fog = /fog/i.test(wet) || (vis != null && vis < 1000) ? 1 : /mist|haze/i.test(wet) || (vis != null && vis < 5000) ? 0.5 : 0;
  const rain = /rain|drizzle|shower|thunder/i.test(wet) ? (/heavy/i.test(wet) ? 1 : /light|drizzle/i.test(wet) ? 0.45 : 0.7) : 0;
  const kmh = v("windSpeed"), tc = v("temperature");
  Object.assign(WX, { cloud: Math.max(cloud, fog, rain ? 0.9 : 0), fog, rain, wind: kmh == null ? 0.7 : THREE.MathUtils.clamp(kmh / 12, 0.35, 2.6), tempF: tc == null ? null : Math.round(tc * 9 / 5 + 32), text: txt });
}
let WXM = false;                                                      // the weather sliders are in charge (not the station)
async function fetchWeather() {
  if (!WX_ON || WXM) return;
  if (WX_PRESET[Q.get("wx")]) { Object.assign(WX, { cloud: 0, fog: 0, rain: 0, wind: 1 }, WX_PRESET[Q.get("wx")]); return; }
  try {
    const r = await fetch(`https://api.weather.gov/stations/${MRY.station}/observations/latest`, { headers: { Accept: "application/geo+json" } });
    if (r.ok) readStation((await r.json()).properties);
  } catch (e) { /* offline: keep the last weather (clear at first) */ }
  if (Q.get("cloud") != null) WX.cloud = +Q.get("cloud") / 100;
}
const T_WX = WX_ON && Q.get("wxlabel") !== "0" ? (() => { const el = document.createElement("div"); el.id = "t-wx";
  el.style.cssText = "position:fixed;z-index:2;left:max(18px,3vw);top:max(16px,3vh);font:500 11px/1.4 'Avenir Next','Helvetica Neue',Helvetica,Arial,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#fff;text-shadow:0 1px 8px #0007;pointer-events:none;opacity:0;visibility:hidden";
  document.body.appendChild(el); return el; })() : null;
function wxCaption() {
  if (!T_WX) return;
  const t = new Intl.DateTimeFormat("en-US", { timeZone: MRY.tz, hour: "numeric", minute: "2-digit" }).format(liveDate());
  T_WX.textContent = [MRY.name, LIVE_T ? t : null, WX.tempF != null && !WXM ? `${WX.tempF}\u00b0F` : null, WX.text || null].filter(Boolean).join(" \u00b7 ");
}
// ---- Eric: "Add a slider to control the time and the weather so I can see it". A small panel (bottom-left, with the world): a time slider
// over Monterey's 24 hours, a button that plays the day fast, and sliders for clouds, fog, rain and wind. "Live" hands each back to the real
// clock / the real station. Only with ?controls=1 (the Studio's views).
const PANEL = WX_ON && Q.get("controls") === "1" ? (() => {   // Eric: a testing tool, only in the Studio (which adds ?controls=1); never on the public page
  const el = document.createElement("div"); el.id = "wx-panel";
  const st = document.createElement("style"); st.textContent = `
    #wx-panel { position: fixed; z-index: 3; left: max(14px, 3vw); bottom: max(34px, 4vh); width: 252px; padding: 10px 12px 12px; border-radius: 12px; background: #14161cd9; color: #fff;
      font: 500 11px/1.3 'Avenir Next','Helvetica Neue',Helvetica,Arial,sans-serif; box-shadow: 0 6px 24px #0005; opacity: 0; visibility: hidden; user-select: none; -webkit-user-select: none; touch-action: manipulation; }
    #wx-panel.min .body { display: none; } #wx-panel.min { width: auto; padding: 7px 10px; }
    #wx-panel .head { display: flex; align-items: center; justify-content: space-between; gap: 10px; letter-spacing: .16em; text-transform: uppercase; cursor: pointer; }
    #wx-panel .body { margin-top: 8px; } #wx-panel .row { display: grid; grid-template-columns: 46px 1fr 58px; align-items: center; gap: 8px; height: 26px; }
    #wx-panel .row span:last-child { text-align: right; font-variant-numeric: tabular-nums; opacity: .85; }
    #wx-panel input[type=range] { width: 100%; margin: 0; accent-color: #f2c078; height: 22px; }
    #wx-panel .bar { display: flex; flex-wrap: wrap; gap: 5px; margin: 4px 0 6px; }
    #wx-panel button { font: inherit; color: #fff; background: #ffffff1f; border: 0; border-radius: 999px; padding: 4px 9px; cursor: pointer; }
    #wx-panel button.on { background: #f2c078; color: #1b1b1b; } #wx-panel hr { border: 0; border-top: 1px solid #ffffff26; margin: 7px 0 5px; }
    #wx-panel .off { opacity: .4; pointer-events: none; }
    @media (max-width: 520px) { #wx-panel { left: 10px; right: 10px; width: auto; bottom: 30px; } }`;
  document.head.appendChild(st);
  el.innerHTML = `<div class="head"><span>Time &amp; weather</span><span class="tog">\u2013</span></div><div class="body">
    <div class="row${LIVE_T ? "" : " off"}"><span>Time</span><input type="range" data-k="time" min="0" max="24" step="0.05"><span data-v="time"></span></div>
    <div class="bar${LIVE_T ? "" : " off"}"><button data-a="tlive" class="on">Live</button><button data-a="play">\u25b6 Play day</button></div><hr>
    <div class="row"><span>Clouds</span><input type="range" data-k="cloud" min="0" max="1" step="0.01"><span data-v="cloud"></span></div>
    <div class="row"><span>Fog</span><input type="range" data-k="fog" min="0" max="1" step="0.01"><span data-v="fog"></span></div>
    <div class="row"><span>Rain</span><input type="range" data-k="rain" min="0" max="1" step="0.01"><span data-v="rain"></span></div>
    <div class="row"><span>Wind</span><input type="range" data-k="wind" min="0.35" max="2.6" step="0.01"><span data-v="wind"></span></div>
    <div class="bar"><button data-a="wlive" class="on">Live</button>${Object.keys(WX_PRESET).map((k) => `<button data-p="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div></div>`;
  document.body.appendChild(el);
  const q = (x) => el.querySelector(x), inp = (k) => q(`input[data-k=${k}]`), out = (k) => q(`[data-v=${k}]`);
  const hourNow = () => mryHour(liveDate()), fmtT = () => new Intl.DateTimeFormat("en-US", { timeZone: MRY.tz, hour: "numeric", minute: "2-digit" }).format(liveDate());
  const setLapse = (v) => { T_OFF += (Date.now() - T_LOAD) * TLAPSE * 3600; T_LOAD = Date.now(); TLAPSE = v; q("[data-a=play]").classList.toggle("on", v > 0); q("[data-a=play]").textContent = v > 0 ? "\u275a\u275a Pause" : "\u25b6 Play day"; };
  const wxText = () => (WX.rain > 0.05 ? (WX.rain > 0.75 ? "Heavy rain" : WX.rain < 0.5 ? "Light rain" : "Rain") : WX.fog > 0.6 ? "Fog" : WX.fog > 0.2 ? "Mist" : WX.cloud > 0.85 ? "Overcast" : WX.cloud > 0.6 ? "Mostly cloudy" : WX.cloud > 0.3 ? "Partly cloudy" : WX.cloud > 0.1 ? "Mostly clear" : "Clear") + (WX.wind > 1.9 ? ", windy" : "");
  const sync = () => {                                               // show what the scene is using
    if (document.activeElement !== inp("time")) inp("time").value = hourNow(); out("time").textContent = fmtT();
    for (const k of ["cloud", "fog", "rain"]) { if (document.activeElement !== inp(k)) inp(k).value = WX[k]; out(k).textContent = Math.round(WX[k] * 100) + "%"; }
    if (document.activeElement !== inp("wind")) inp("wind").value = WX.wind; out("wind").textContent = Math.round(WX.wind * 12 / 1.609) + " mph";
    q("[data-a=wlive]").classList.toggle("on", !WXM); q("[data-a=tlive]").classList.toggle("on", T_OFF === 0 && !TLAPSE);
  };
  el.addEventListener("input", (e) => { const k = e.target.dataset.k, v = +e.target.value; if (!k) return;
    if (k === "time") { if (TLAPSE) setLapse(0); T_OFF = (v - mryHour(new Date())) * 3600e3; T_LOAD = Date.now(); liveSun(); }
    else { WXM = true; WX[k] = v; if (k === "rain" && v > 0.05) WX.cloud = Math.max(WX.cloud, 0.9); WX.text = wxText(); }
    sync(); wxCaption(); });
  el.addEventListener("click", (e) => { const d = e.target.dataset || {};
    if (e.target.closest(".head")) { el.classList.toggle("min"); q(".tog").textContent = el.classList.contains("min") ? "+" : "\u2013"; return; }
    if (d.a === "tlive") { setLapse(0); T_OFF = 0; liveSun(); }
    else if (d.a === "play") { setLapse(TLAPSE ? 0 : +(Q.get("playspeed") ?? 1.5)); }
    else if (d.a === "wlive") { WXM = false; fetchWeather().then(() => { sync(); wxCaption(); }); }
    else if (d.p) { WXM = true; Object.assign(WX, { cloud: 0, fog: 0, rain: 0, wind: 1 }, WX_PRESET[d.p]); }
    else return;
    sync(); wxCaption(); });
  for (const t of ["pointerdown", "pointerup", "wheel", "touchstart"]) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
  if (PHONE) { el.classList.add("min"); q(".tog").textContent = "+"; }
  return { el, sync };
})() : null;
// rain: streaks falling through a box round her building
// Eric: "There's no rain animation, add the rain animation and wind animation". The first rain was 1-pixel GL lines in a box round the
// building: next to nothing on a Retina screen. Now: real streak quads (always at least ~1.3 px wide) in two volumes, one that travels with
// the camera (close, big, fast drops across the whole picture) and one round her building (depth). The wind slants them and gusts sweep
// through. Wind itself shows as the grass rolling downwind and, when it blows hard, pale wind streaks curling across the field (?windlines=0).
const WDIR = new THREE.Vector2(0.9, 0.42).normalize();
let rainM = null, rainF = null, windM = null;
function rainMesh(N, box, seed) {
  const pos = new Float32Array(N * 12), cr = new Float32Array(N * 8), rnd = new Float32Array(N * 8), idx = new Uint32Array(N * 6); let st = seed; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) { const x = r(), y = r(), z = r(), a = r(), c = r();
    for (let k = 0; k < 4; k++) { pos.set([x, y, z], i * 12 + k * 3); cr.set([k & 1 ? 1 : -1, k >> 1], i * 8 + k * 2); rnd.set([a, c], i * 8 + k * 2); }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aC", new THREE.BufferAttribute(cr, 2)); g.setAttribute("aR", new THREE.BufferAttribute(rnd, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uI: { value: 0 }, uL: { value: 1 }, uWv: { value: new THREE.Vector2() }, uC: { value: new THREE.Vector3() }, uB: { value: box }, uPx: { value: 0.001 }, uGy: { value: 0 } },
    vertexShader: `attribute vec2 aC, aR; uniform float uT, uI, uPx, uGy; uniform vec2 uWv; uniform vec3 uC, uB; varying float vA;
      void main(){ float sp = 19. + 9. * aR.x;
        float gs = .75 + .5 * sin(uT * .7 + position.x * 9. + position.z * 7.) * sin(uT * .31 + position.z * 5.);          // gusts: the slant comes and goes
        vec3 vel = vec3(uWv.x * gs, -sp, uWv.y * gs), w = position * uB + vel * uT, p = mod(w - uC, uB) - uB * .5 + uC, e = (p - uC) / uB;
        vec3 dir = normalize(vel); p -= dir * aC.y * (.7 + 1.1 * aR.y);                                                   // the streak trails behind the drop
        float dist = length(p - cameraPosition), wid = max(.011, dist * uPx * .65);
        p += normalize(cross(dir, p - cameraPosition)) * aC.x * wid;
        vA = step(fract(aR.x * 7.7 + aR.y * 3.1), uI) * smoothstep(.5, .36, abs(e.x)) * smoothstep(.5, .36, abs(e.z)) * smoothstep(2.5, 9., dist) * step(uGy, p.y)
          * clamp(.011 / (dist * uPx * .65), .45, 1.) * (.55 + .45 * aR.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uA, uL; varying float vA; void main(){ if (vA * uA < .004) discard; gl_FragColor = vec4(vec3(.8, .85, .92) * uL, vA * uA); }` }));
  m.frustumCulled = false; m.visible = false; m.renderOrder = 5; scene.add(m); return m;
}
if (WX_ON && Q.get("rainfx") !== "0") {
  rainM = rainMesh(PHONE ? 2200 : 5200, new THREE.Vector3(64, 44, 64), 77);          // travels with the camera
  rainF = rainMesh(PHONE ? 3000 : 9000, new THREE.Vector3(110, 46, 110), 1234);      // round her building
}
if (WX_ON && Q.get("windlines") !== "0") {                                            // wind streaks: thin pale ribbons that curl downwind and fade
  const R = PHONE ? 9 : 16, S = 28, pos = new Float32Array(R * (S + 1) * 6), sd = new Float32Array(R * (S + 1) * 4), idx = []; let st = 99; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < R; i++) { const a = r(), b2 = r(), c = r();
    for (let j = 0; j <= S; j++) for (let k = 0; k < 2; k++) { const v = i * (S + 1) * 2 + j * 2 + k; pos.set([a, b2, c], v * 3); sd.set([j / S, k ? 1 : -1], v * 2); }
    for (let j = 0; j < S; j++) { const v = i * (S + 1) * 2 + j * 2; idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aS", new THREE.BufferAttribute(sd, 2)); g.setIndex(idx);
  windM = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uWT: { value: 0 }, uA: { value: 0 }, uL: { value: 1 }, uC: { value: new THREE.Vector3() }, uD: { value: WDIR }, uPx: { value: 0.001 } },
    vertexShader: `attribute vec2 aS; uniform float uWT, uPx; uniform vec2 uD; uniform vec3 uC; varying float vA;
      vec3 path(float u, float sd){ vec2 pd = vec2(-uD.y, uD.x); float loop = smoothstep(.35, .5, u) * (1. - smoothstep(.5, .65, u)), an = (u - .35) / .3 * 6.2832;   // a curl half way
        vec2 xz = uD * (u - .5) * 120. + pd * (sin(u * 5. + sd * 20.) * 5. + sin(an) * 4. * loop);
        return vec3(xz.x, sin(u * 7. + sd * 9.) * 1.6 + (1. - cos(an)) * 2.4 * loop, xz.y); }
      void main(){ float sd = position.x, ph = fract(uWT * (.05 + .035 * position.z) + position.y), len = .13 + .07 * position.z, u = ph * (1. + len) - len + aS.x * len;
        vec3 org = uC + vec3((position.x - .5) * 150. * -uD.y, 4. + 16. * position.z, (position.x - .5) * 150. * uD.x) + vec3(uD.x, 0., uD.y) * (position.y - .5) * 60.;
        vec3 p = org + path(u, sd), t = normalize(path(u + .004, sd) - path(u - .004, sd));
        float dist = length(p - cameraPosition), wid = max(.2, dist * uPx * 1.5) * sin(aS.x * 3.1416);
        p += normalize(cross(t, p - cameraPosition)) * aS.y * wid;
        vA = sin(aS.x * 3.1416) * smoothstep(0., .12, ph) * smoothstep(1., .8, ph) * step(0., u) * step(u, 1.) * smoothstep(10., 30., dist);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `uniform float uA, uL; varying float vA; void main(){ gl_FragColor = vec4(vec3(1.) * uL, vA * uA); }` }));
  windM.frustumCulled = false; windM.visible = false; windM.renderOrder = 4; scene.add(windM);
}
const _rf = new THREE.Vector3();
let tlCap = 0;
function wxTick(dt) {                                                  // ease towards the station's weather; drift the clouds; fall the rain
  if (!WX_ON) return;
  if (TLAPSE) { liveSun(); if ((tlCap += dt) > 0.25) { tlCap = 0; wxCaption(); if (PANEL) PANEL.sync(); } }
  const e = 1 - Math.exp(-dt * (WXM ? 3.5 : 0.9)); let moved = 0;
  for (const k of ["cloud", "fog", "rain", "wind"]) { const d = (WX[k] - WXN[k]) * e; WXN[k] += d; moved += Math.abs(d); }
  WINDU.value = +(Q.get("wind") ?? 1) * WXN.wind; WETU.value = sm(0, 0.35, WXN.rain); WINDT.value += dt * (0.35 + 1.1 * WXN.wind); U.uWind.value = +(Q.get("wind") || 1) * Math.min(WXN.wind, 2.2);
  if (psky) { psky.material.uniforms.uCT.value.x += dt * 0.006 * WXN.wind; psky.material.uniforms.uCT.value.y += dt * 0.0028 * WXN.wind; }
  if (moved > 2e-4) { lastB = -1; if (Math.abs(WXN.cloud - wxEnvAt) > 0.06 || Math.abs(WXN.fog - wxFogAt) > 0.06) { wxEnvAt = WXN.cloud; wxFogAt = WXN.fog; pskyLastEl = 1e9; } }
  const day = SKYP ? sm(-7, 3, EL_NOW) : 1, px = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / innerHeight;
  if (rainM) { const a = WXN.rain * GU.uGM.value; camera.getWorldDirection(_rf);
    for (const m of [rainM, rainF]) { const u = m.material.uniforms; m.visible = a > 0.01; if (!m.visible) continue;
      u.uT.value = (u.uT.value + dt) % 3600; u.uI.value = 0.25 + 0.75 * a; u.uA.value = (m === rainM ? 0.5 : 0.62) * sm(0, 0.12, a) * (0.6 + 0.4 * day); u.uL.value = 0.45 + 0.55 * day;   // after dark the rain only catches a little light
      u.uWv.value.copy(WDIR).multiplyScalar(5.5 * WXN.wind); u.uPx.value = px; u.uGy.value = bBox.min.y; }
    rainM.material.uniforms.uC.value.copy(camera.position).addScaledVector(_rf, 26);
    rainF.material.uniforms.uC.value.set(bC.x, bBox.min.y + 22, bC.z); }
  if (windM) { const a = sm(0.9, 2.1, WXN.wind) * GU.uGM.value, u = windM.material.uniforms; windM.visible = a > 0.01;
    u.uWT.value += dt * (0.5 + 0.8 * WXN.wind); u.uA.value = 0.5 * a * (0.5 + 0.5 * day); u.uL.value = 0.5 + 0.5 * day; u.uPx.value = px; u.uC.value.set(bC.x, bBox.min.y, bC.z); }
}
let wxEnvAt = 0, wxFogAt = 0; const _fc2 = new THREE.Color(); const _sdS = new THREE.Vector3();
const wxShow = () => { wxCaption(); if (PANEL) PANEL.sync(); };
if (WX_ON) { fetchWeather().then(wxShow); wxShow(); setInterval(() => fetchWeather().then(wxShow), 10 * 60e3);
  setInterval(() => {                                                 // the sun keeps moving while the page is open
    liveSun(); wxShow(); }, 60e3); }
const tableY = hdr.lvl0 - PL.h;
let lastB = -1;
function stage(b) {
  if (b === lastB) return; lastB = b;
  UB.uBuild.value = b; placeRocks(b); placeProps(b);
  // Eric: the intro stays the white "photographed model"; as the world is generated it all turns to soft paint
  if (FX && FX.setPaint) FX.setPaint(PAINT ? sm(0.3, 0.75, b) : 0);
  LOOK_U.uPM.value = LOOK === 2 ? sm(0.3, 0.75, b) : 0; LOOK_U.uBPM.value = BLOOK >= 1 ? sm(0.3, 0.75, b) : 0;
  GU.uGM.value = GARDEN ? (FLAT ? sm(0.1, 0.6, b) : SMOOTH ? sm(0.14, 0.5, b) : sm(0.3, 0.75, b)) : 0;   // painted surfaces arrive with the world; the intro stays the white model
  const pe = sm(0, 0.06, b);
  plinth.visible = !DOWNCAM && pe > 0.001;
  plinth.scale.set(0.08 + 0.92 * pe, 1, 0.08 + 0.92 * pe);
  plinth.position.x = THREE.MathUtils.lerp(bC.x, (BOX[0] + BOX[1]) / 2, pe); plinth.position.z = THREE.MathUtils.lerp(bC.z, (BOX[2] + BOX[3]) / 2, pe);
  table.position.y = THREE.MathUtils.lerp(bBox.min.y - (BASE ? 0.6 : 0.02), DOWNCAM ? hdr.lvl0 - 0.4 : tableY, sm(0, 0.04, b));
  const we = SMOOTH ? sm(0.1, 0.34, b) : sm(0.3, 0.55, b);
  resin.visible = we > 0.001; resin.position.y = THREE.MathUtils.lerp(SMOOTH ? RESIN_Y - 4.5 : hdr.lvl0, RESIN_Y, we);
  const fe = sm(0.86, 1, b); flats.scale.y = Math.max(fe, 1e-3); flats.visible = !DOWNCAM && fe > 0.01;
  const k = sm(0.05, 0.7, b);
  const kk = NNIN ? sm(0.3, 0.8, b) : k;                         // how far the sky and light have turned (night: only after the About screen)
  nightK = NNIN ? kk : NN ? 1 : 0;
  sky.material.uniforms.hor.value.copy(STUDIO.hor).lerp(PX().hor, kk); sky.material.uniforms.zen.value.copy(STUDIO.zen).lerp(PX().zen, kk);
  sky.material.uniforms.night.value = NN ? kk : 0;
  table.material.color.copy(sky.material.uniforms.hor.value); scene.fog.color.copy(STUDIO.hor).lerp(PX().fog, kk);
  sunL.intensity = THREE.MathUtils.lerp(NN && !NNIN ? 0.6 : 2.2, NN ? (FLAT ? MOON : 0.35) : HJ ? 3.0 : 3.4, kk);
  if (NNIN || LIVE_T) {                                             // studio daylight hands over to moonlight
    const nt = NN ? kk : 0;
    sunL.color.copy(DAYLIGHT.sun).lerp(NIGHTLIGHT.sun, nt); hemi.color.copy(DAYLIGHT.sky).lerp(NIGHTLIGHT.sky, nt); hemi.groundColor.copy(DAYLIGHT.gnd).lerp(NIGHTLIGHT.gnd, nt);
    hemi.intensity = THREE.MathUtils.lerp(REAL ? 0.8 : 1.15, 0.55, nt);
    sunL.position.copy(bC).addScaledVector(_sd.copy(SUN).lerp(MOON_DIR, nt).normalize(), 1500);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.16, 0.04, nt);
    if (!Q.get("exp")) renderer.toneMappingExposure = THREE.MathUtils.lerp(REAL ? 0.86 : 1, 1, nt);
    if (FX) { FX.ao.blendIntensity = THREE.MathUtils.lerp(0.75, 0.5, nt); FX.paint.uniforms.uNight.value = nt; }
  }
  if (SKYP) {                                                       // everything from the sun's height
    const kn = NNIN ? kk : 1;                                    // the sun drops fast to golden hour, lingers through sunset, then night falls
    const el = !NN ? DAY_EL : kn < 0.3 ? THREE.MathUtils.lerp(DAY_EL, 9, kn / 0.3) : kn < 0.75 ? THREE.MathUtils.lerp(9, -3, (kn - 0.3) / 0.45) : THREE.MathUtils.lerp(-3, DUSK_EL, (kn - 0.75) / 0.25);
    const L = lightAt(el), up = el > -1; EL_NOW = el;
    sunDir(el, _sd); psky.material.uniforms.sunPosition.value.copy(_sd);
    if (up) { _sd.y = Math.max(_sd.y, 0.26); _sd.normalize(); } else _sd.copy(MOON_DIR);       // (a very low sun would throw shadows off the shadow map)
    if (LIVE_T) _sd.copy(_sdS.copy(SUN).lerp(_sd, k)).normalize();        // the intro keeps its studio light (white model lit from the front); the real sun direction arrives with the world
    sunL.position.copy(bC).addScaledVector(_sd, 1500);
    sunL.color.copy(DAYLIGHT.sun).lerp(up ? L.sun : NIGHTLIGHT.sun, k);
    const cv = WXN.cloud, fg = WXN.fog, dim = (1 - 0.8 * Math.pow(cv, 1.5)) * (1 - 0.6 * fg);     // cloud and fog take the sun away and spread it into the sky's fill
    sunL.intensity = THREE.MathUtils.lerp(2.2, (up ? L.I : MOON * sm(-1, -9, el)) * dim, k);
    if (up) sunL.color.lerp(_fc.setScalar(0.9), 0.5 * cv * k);
    hemi.color.copy(DAYLIGHT.sky).lerp(L.sky, k); hemi.groundColor.copy(DAYLIGHT.gnd).lerp(L.gnd, k); hemi.intensity = THREE.MathUtils.lerp(HEMI0, L.hI * (1 + 1.3 * cv + 0.5 * fg), k);
    psky.material.uniforms.uCov.value = Math.max(cv, fg);
    scene.fog.near = THREE.MathUtils.lerp(170, 25, fg * k); scene.fog.far = THREE.MathUtils.lerp(NN ? 700 : 900, 430, fg * k) * (1 - 0.15 * cv * k) * (1 - 0.3 * WXN.rain * k);   // rain: a veil over the distance
    const dark = sm(-5, -12, el);                                   // the painted night sky (stars) takes over once the sun is well down
    const rc = Math.max(cv, fg) * sm(0.02, 0.3, WXN.rain);              // Eric: clouds stay at night if it's raining (a dark lid instead of stars)
    psky.material.uniforms.uA.value = (NNIN ? sm(0.02, 0.2, kk) : k) * Math.max(1 - dark, rc); psky.visible = psky.material.uniforms.uA.value > 0.003; psky.material.uniforms.uDark.value = dark;
    if (k > 0.01) PS.update(el);
    scene.fog.color.copy(STUDIO.hor).lerp(_fc.copy(pskyFog).lerp(PX().fog, NN ? dark * (1 - rc) : 0).lerp(_fc2.copy(hemi.color).multiplyScalar(NN ? 0.5 + 0.5 * (1 - dark) : 0.92), 0.85 * fg), NNIN ? sm(0.02, 0.2, kk) : k);
    const on = k > 0.5 && pskyEnv; scene.environment = on ? pskyEnv : ROOM_ENV;
    scene.environmentIntensity = on ? ENV_I * (2 * k - 1) * THREE.MathUtils.lerp(1, 0.5, dark) : ROOM_ENV_I * (1 - 2 * Math.min(k, 0.5));
  }
  GSUN.dir.value.copy(sunL.position).sub(sunL.target.position).normalize(); GSUN.col.value.copy(sunL.color).multiplyScalar(sunL.intensity / 3.4);
  for (const l of upLights) l.intensity = NN ? 40 * UPL * sm(0.78, 1, kk) * (SKYP ? sm(-1, -4.5, EL_NOW) : 1) : 0;   // the ground lights come on last
  BU.uBounce.value = k * (NN ? THREE.MathUtils.lerp(1, 0.1, kk) : 1);
  if (HJ) { horizonSea.visible = islands.visible = k > 0.3; sky.material.uniforms.clouds.value = NN ? 0 : k * (SKY_MODE === "photo" ? 1 : CLOUDS); }
  if (FLAT) {                                                       // nothing but the dirt and her building
    for (const o of FLAT_HIDE) o.visible = false;
    sky.material.uniforms.clouds.value = NN ? 0 : k;
    dirt.material.userData.base.value.copy(sky.material.uniforms.hor.value); dirt.material.normalScale.setScalar(1.2 * GU.uGM.value);
  }
  if (FX && FX.lens.uniforms.grade) FX.lens.uniforms.grade.value = HJ && !NN ? k * GRADE * (1 - BD.a) : 0;
  if (SKY_ENV) {                                                   // the studio's soft box hands over to the real sky as the world arrives
    const on = k > 0.5; scene.environment = on ? SKY_ENV : ROOM_ENV; scene.environmentIntensity = on ? ENV_I * (2 * k - 1) : ROOM_ENV_I * (1 - 2 * k);
    hemi.intensity = THREE.MathUtils.lerp(HEMI0, HEMI_SKY, k);
  }
  // the AO pass can't see the build animation: leave the unfinished world out of it
  aoSkip.length = 2; aoSkip.push(...AO_EXTRA); if (b < 0.999) aoSkip.push(tops, walls, trees); if (skin && b < 0.999) aoSkip.push(skin);
}
function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  adaptPR(dt);
  if (FOC.hubPos) { camera.position.copy(FOC.hubPos); FOC.hubPos = null; }   // the focus move is drawn on top of the hub pose
  U.uTime.value += dt; resin.material.uniforms.uTime.value = U.uTime.value; GU.uTimeG.value = U.uTime.value; wxTick(dt);
  look.lerp(lookT, 1 - Math.exp(-dt * 2.5));
  let hubE = 1;
  if (SCROLL) {
    loadT = Math.min(1, loadT + dt / 2.0);                                      // 2 s load-in settle
    const pT = scrollP(); pS += (pT - pS) * (1 - Math.exp(-dt * 5));
    DRIFT_T += dt;
    const u = 0.04 * (1 - (1 - loadT) ** 3) + 0.96 * pS; BD.u = u;
    const tgt = introPose(u, camera.position, BASE_Q);
    hubE = sm(0.9, 1, u); SHIFT_E = 0; applyProj();
    stage(THREE.MathUtils.clamp((u - 0.32) / 0.52, 0, 1));
    if (FX) FX.focusOn(HJ ? bC : tgt, HJ ? 4 : 0.2);
    document.body.style.setProperty("--p", pS.toFixed(4));
    texts(pS, hubE);
  }
  right.set(1, 0, 0).applyQuaternion(BASE_Q);
  const pe = hubE * (1 - 0.8 * easeF(FOC.f));
  if (T_WX) { const o = (hubE * 0.85).toFixed(2); if (T_WX.style.opacity !== o) { T_WX.style.opacity = o; T_WX.style.visibility = +o > 0.01 ? "visible" : "hidden"; } }   // the Monterey caption arrives with the world
  if (PANEL) { const o = hubE.toFixed(2); if (PANEL.el.style.opacity !== o) { PANEL.el.style.opacity = o; PANEL.el.style.visibility = +o > 0.5 ? "visible" : "hidden"; } }
  qa.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -look.x * 0.021 * pe); qb.setFromAxisAngle(right, look.y * 0.01 * pe);
  camera.quaternion.copy(BASE_Q).premultiply(qb).premultiply(qa);
  HUB_E = hubE;
  if (FOC.on && hubE < 0.98) setFocus(false);                         // scrolled away from the hub
  // open while hovered or focused; once nobody's on it, finish opening, hold HOLD_S, then close
  if (hoverB || FOC.on) { OPEN.target = 1; FOC.hold = 0; }
  else if (OPEN.target === 1 && OPEN.t >= 1) { FOC.hold += dt; if (FOC.hold >= HOLD_S && FOC.f <= 0) { OPEN.target = 0; FOC.hold = 0; } }
  if (OPEN.t !== OPEN.target) {                                    // opening / closing
    OPEN.t = OPEN.target > OPEN.t ? Math.min(OPEN.target, OPEN.t + dt / OPEN.dur) : Math.max(OPEN.target, OPEN.t - dt / OPEN.dur);
    poseHinges(OPEN.t); lamp.shadow.needsUpdate = true;
  }
  if (needPick && hubE > 0.98 && FOC.f <= 0) { needPick = false; pick(); } else if (hubE <= 0.98 && hoverB) { hoverB = false; tip.classList.remove("on"); canvas.style.cursor = ""; }
  if (!SCROLL) stage(1);
  if (!SCROLL && DOWNCAM) { DRIFT_T += dt; const tgt = introPose(1, camera.position, BASE_Q); SHIFT_E = 0; applyProj(); if (FX) FX.focusOn(HJ ? bC : tgt, HJ ? 4 : 0.2); }   // headland: everything sharp, like the photo
  const fe = applyFocus(dt);                                       // click: fly round to the front and zoom in
  if (FX && fe > 0) FX.focusOn(FOC_T, 0.35);
  // building: lit from inside after dark, brighter while hovered; a faint warm glow on the foam
  const target = NN ? Math.max((hoverB ? LAMP_ON * 1.6 : LAMP_ON * 0.12) * sm(0.72, 1, nightK) * (SKYP ? sm(-1, -4.5, EL_NOW) : 1), hoverB ? 25 : 0) : (hoverB ? 25 : 0);   // dark until you point at it
  lampNow += (target - lampNow) * (1 - Math.exp(-dt * 4));
  lamp.intensity = lampNow;
  bMat.emissive.setRGB(1, 0.62, 0.3).multiplyScalar(NN ? 0 : hoverB ? 0.03 : 0);
  BU.uGlow.value = NN ? 0.9 * lampNow / LAMP_ON : 0; BU.uOpenT.value = OPEN.t;   // inner faces glow with the lamp
  backdropTick();
  if (CAM_HOLD) { camera.position.copy(CAM_HOLD[0]); camera.lookAt(CAM_HOLD[1]); if (FX) FX.focusOn(CAM_HOLD[1], 0.6); }   // test hook
  if (FX) FX.render(U.uTime.value); else renderer.render(scene, camera);
  fr++; ft += dt; if (ft > 1) { fps = Math.round(fr / ft); fr = ft = 0; if (Q.has("hud")) hud.textContent = `${fps} fps · ${renderer.info.render.triangles} tris · ${renderer.info.render.calls} calls`; }
  requestAnimationFrame(tick);
}
tick();
document.getElementById("load").classList.add("done");
window.__model = { scene, camera, renderer, fps: () => fps, info: () => ({ ...renderer.info.render }), trees: TREES.length, layers: hdr.levels,
  setHover: (v) => { hoverB = v; },
  open: (v = true) => toggleOpen(v), openState: () => ({ t: +OPEN.t.toFixed(3), target: OPEN.target, focus: FOC.on, f: +FOC.f.toFixed(3), hover: hoverB }),
  focus: (v = true) => setFocus(v), pr: () => PR.now,
  holdCam: (pos, at) => { CAM_HOLD = pos ? [new THREE.Vector3(...pos), new THREE.Vector3(...at)] : null; C.shift_x = 0; fit(); },
  setOpenT: (t) => { OPEN.t = OPEN.target = t; poseHinges(t); lamp.shadow.needsUpdate = true; },
  sweptBox: () => {                                              // ground the moving panels pass over, whole path
    const b = new THREE.Box3(), t0 = OPEN.t;
    for (let i = 0; i <= 60; i++) { poseHinges(i / 60); b.expandByObject(HINGES[0]); }
    poseHinges(t0); return [b.min.toArray(), b.max.toArray()];
  },
  bldBox: () => { const b = new THREE.Box3().setFromObject(building); return [b.min.toArray(), b.max.toArray()]; },
  baseProbe() {   // building foot vs the card tops under its footprint
        return { bMin: bBox.min.toArray(), bMax: bBox.max.toArray(), plateTop: plate.position.y + 0.3, ground: snap(hdr.bldY), step: STEP };
  },
  // test hook: every planted tree with its size and where it lands on screen from the current camera
  treeProbe() {
    camera.updateMatrixWorld(true); const v = new THREE.Vector3();
    return TREES.filter((t) => t._h && !t._out).map((t, i) => { v.set(t.x, t._y + t._h * 0.5, t.z).project(camera);
      return { i, x: +t.x.toFixed(1), z: +t.z.toFixed(1), h: +t._h.toFixed(1), w: +t._w.toFixed(1), type: t._type, kind: t.kind,
        sx: +((v.x * 0.5 + 0.5) * innerWidth).toFixed(0), sy: +((0.5 - v.y * 0.5) * innerHeight).toFixed(0), dcam: +camera.position.distanceTo(new THREE.Vector3(t.x, t._y, t.z)).toFixed(1) }; });
  },
  // test hook: frame the n-th leafy tree (or pine) up close
  frameBuilding(dist = 1) {
    const s_ = bBox.getSize(new THREE.Vector3()).length() * 1.1 * dist;
    camera.position.copy(bC).add(new THREE.Vector3(EYE.x - bC.x, 0, EYE.z - bC.z).normalize().multiplyScalar(s_)).add(new THREE.Vector3(0, s_ * 0.35, 0));
    camera.lookAt(bC); BASE_Q.copy(camera.quaternion); C.shift_x = 0; fit(); if (FX) FX.focusOn(bC, 0.35);
    return { size: bBox.getSize(new THREE.Vector3()).toArray(), c: bC.toArray() };
  },
  frameTree(n = 0, kind = "leafy", dist = 2.4) {
    const list = TREES.filter((t) => t.kind === kind).sort((a, b) => Math.hypot(a.x - EYE.x, a.z - EYE.z) - Math.hypot(b.x - EYE.x, b.z - EYE.z));
    const t = list[n % list.length], y = gy(t.g), d = Math.max(t.h, 8) * dist;
    camera.position.set(t.x + d * 0.7, y + Math.max(t.h, 8) * 0.55, t.z + d * 0.7); camera.lookAt(t.x, y + t.h * 0.4, t.z);
    BASE_Q.copy(camera.quaternion); C.shift_x = 0; fit(); if (FX) FX.focusOn(new THREE.Vector3(t.x, y + t.h * 0.4, t.z), 0.3);
    return t;
  } };
