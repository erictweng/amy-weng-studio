import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto("http://127.0.0.1:4510/model/?real=0");
await p.waitForFunction(() => window.__model, null, { timeout: 60000 });
const r = await p.evaluate(async () => {
  const THREE = await import("three");
  const { scene, camera } = window.__model; camera.updateMatrixWorld(true);
  const objs = []; scene.traverse((o) => o.isMesh && o.geometry.type !== "SphereGeometry" && o.name !== "Reflector" && objs.push(o));
  const rows = [];
  for (let y = 0.95; y >= -0.95; y -= 0.1) { const row = [];
    for (let x = -0.95; x <= 0.96; x += 0.19) { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(x, y), camera);
      const h = rc.intersectObjects(objs, false)[0];
      row.push(h ? (h.object.name === "mountains" ? "M" : h.object.name === "building" ? "B" : `${Math.round(h.point.x)},${Math.round(h.point.z)}`) : "-"); }
    rows.push(row.join(" ")); }
  return { cam: camera.position.toArray(), rows };
});
console.log(JSON.stringify(r.cam)); r.rows.forEach((l) => console.log(l));
await b.close();
