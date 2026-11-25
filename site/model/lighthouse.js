// Lighthouse layout pieces (Eric: her building on a big rock out in the water, a classic white lighthouse with a red
// lantern top beside it, a causeway of piled boulders to the beach, waves breaking on the rocks with white spray).
// Positions come from assets/lighthouse.json (tools/terrain_lighthouse.py).
import * as THREE from "three";

// classic tower: tapered white shaft, black gallery + rail, glazed lantern, red cap. Foot at y = 0, ~36 m tall.
export function buildLighthouse({ night = false } = {}) {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.62, metalness: 0 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.5, metalness: 0.4 });
  const red = new THREE.MeshStandardMaterial({ color: 0xa8261d, roughness: 0.45, metalness: 0.1 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xd8e2e0, roughness: 0.08, metalness: 0.2, emissive: 0xffd58a, emissiveIntensity: night ? 2.4 : 0.15, transparent: true, opacity: 0.85 });
  const H = 29;
  const prof = [];                                       // the shaft: flared foot, gentle taper, a lip under the gallery
  for (let i = 0; i <= 24; i++) { const y = (i / 24) * H; prof.push(new THREE.Vector2(3.5 - 1.15 * Math.pow(y / H, 0.9) + (y < 1.2 ? 0.45 * (1 - y / 1.2) : 0), y)); }
  prof.push(new THREE.Vector2(2.9, H + 0.25), new THREE.Vector2(0.01, H + 0.25));
  const shaft = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), white); g.add(shaft);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.6, 1.1, 40), white); base.position.y = 0.55; g.add(base);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.0, 0.5, 40), black); deck.position.y = H + 0.4; g.add(deck);
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.55, 1.0, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide, wireframe: false, transparent: true, opacity: 0.85 }));
  rail.position.y = H + 1.15; g.add(rail);
  const railTop = new THREE.Mesh(new THREE.TorusGeometry(3.55, 0.07, 6, 48), black); railTop.rotation.x = Math.PI / 2; railTop.position.y = H + 1.65; g.add(railTop);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.8, 32), red); plinth.position.y = H + 1.05; g.add(plinth);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 3.0, 24), glass); lantern.position.y = H + 2.95; g.add(lantern);
  for (let k = 0; k < 8; k++) {                         // lantern astragals
    const a = (k / 8) * Math.PI * 2, bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.0, 0.12), black);
    bar.position.set(Math.cos(a) * 1.87, H + 2.95, Math.sin(a) * 1.87); g.add(bar);
  }
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.35, 2.3, 32), red); cap.position.y = H + 5.6; g.add(cap);
  const vent = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), red); vent.position.y = H + 6.9; g.add(vent);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6), black); rod.position.y = H + 7.9; g.add(rod);
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.7 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.4), dark); door.position.set(0, 2.3, 3.45); g.add(door);
  for (const [y, a] of [[8, 0.4], [14.5, 2.6], [21, 0.9]]) {   // a few small windows spiralling up the stair
    const r = 3.5 - 1.15 * Math.pow(y / H, 0.9), w = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.1, 0.3), dark);
    w.position.set(Math.sin(a) * r, y, Math.cos(a) * r); w.rotation.y = a; g.add(w);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.lantern = lantern;
  return g;
}

// wave spray: bursts of white water thrown up where swells hit the rocks. All motion on the GPU (one draw call).
// sites: [x, z, nx, nz, phase]; waterY: sea level.
export function buildSpray(sites, waterY, uniforms, { perSite = 130, phone = false, mist = false } = {}) {   // mist: many small faint droplets (a haze of spray, not cotton puffs)
  const n = sites.length * (phone ? 28 : mist ? 320 : perSite);
  const pos = new Float32Array(n * 3), dir = new Float32Array(n * 3), rnd = new Float32Array(n * 4);
  let k = 0;
  let st = 12345; const r = () => (st = (st * 16807) % 2147483647) / 2147483647;
  for (const [x, z, nx, nz, ph] of sites) for (let i = 0; i < n / sites.length; i++, k++) {
    pos.set([x + (r() - 0.5) * 5 * -nz, waterY, z + (r() - 0.5) * 5 * nx], k * 3);
    dir.set([nx, nz, ph], k * 3);
    rnd.set([r(), r(), r(), r()], k * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aDir", new THREE.BufferAttribute(dir, 3));
  g.setAttribute("aRnd", new THREE.BufferAttribute(rnd, 4));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTimeG, uGM: uniforms.uGM, uPx: { value: 1 }, uNight: { value: 0 } },
    transparent: true, depthWrite: false,
    vertexShader: `
      uniform float uTime, uPx; attribute vec3 aDir; attribute vec4 aRnd; varying float vA;
      void main(){
        float T = 5.5 + 3. * fract(aDir.z * 7.31);                 // each site has its own wave rhythm
        float t = fract(uTime / T + aDir.z) * T - aRnd.w * .35;    // the burst, particles leaving over ~0.35 s
        float life = 1.6 + 1.1 * aRnd.x;
        float on = step(0., t) * step(t, life);
        float big = step(.55, fract(floor(uTime / T + aDir.z) * .618 + aDir.z * 3.1));   // every other wave is a big one
        vec3 v = vec3(aDir.x * (1. + 3. * aRnd.y) + (aRnd.z - .5) * 2.5 * -aDir.y, (4. + 7. * aRnd.y) * (.55 + .45 * big),
                      aDir.y * (1. + 3. * aRnd.y) + (aRnd.z - .5) * 2.5 * aDir.x);
        vec3 p = position + v * t + vec3(0., -4.9 * t * t, 0.);
        p.y = max(p.y, position.y);
        vA = on * pow(1. - clamp(t / life, 0., 1.), 1.4) * (.55 + .45 * big);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = on * (.7 + 2.2 * t + (aRnd.z > .8 ? 2.2 : .6) * aRnd.z) * uPx * ${mist ? "150." : "300."} / -mv.z;
      }`,
    fragmentShader: `
      uniform float uGM, uNight; varying float vA;
      void main(){
        vec2 c = gl_PointCoord - .5; float d = dot(c, c);
        float a = smoothstep(.25, ${mist ? ".0" : ".05"}, d) * vA * uGM * ${mist ? ".3" : "1."};
        if (a < .01) discard;
        gl_FragColor = vec4(mix(vec3(.97, .98, 1.), vec3(.32, .38, .46), uNight), a * .9);
      }`,
  });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 3;
  return pts;
}
