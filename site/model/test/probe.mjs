import { createRequire } from "module";
const require = createRequire("/Users/aibert/projects/quest-coder-seed/package.json");
const { chromium } = require("playwright-core");
const b = await chromium.launch({ channel: "chrome", headless: false, args: ["--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto("http://127.0.0.1:4510/model/?hud=1");
await p.waitForFunction(() => window.__model, null, { timeout: 60000 });
const r = await p.evaluate(async () => {
  const THREE = await import("three");
  const { scene, camera } = window.__model; const out = [];
  camera.updateMatrixWorld(true);
  out.push({ cam: camera.position.toArray().map((v) => +v.toFixed(2)), fov: camera.fov });
  for (const [x, y] of [[0, 0.6], [-0.6, 0.6], [0.6, 0.8], [0.5, -0.4]]) {
    const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(x, y), camera);
    const h = rc.intersectObjects(scene.children, true).filter((i) => i.object.type !== "Mesh" || i.object.geometry.type !== "SphereGeometry" || i.distance < 30000)[0];
    out.push({ at: [x, y], hit: h && { name: h.object.name || h.object.type, inst: !!h.object.isInstancedMesh, col: h.object.material.color && h.object.material.color.getHexString(), tri: h.faceIndex, n: h.face && h.face.normal.toArray().map((v) => +v.toFixed(2)), mat: h.object.material.type, d: +h.distance.toFixed(1), p: h.point.toArray().map((v) => +v.toFixed(1)) } });
  }
  out.push(scene.children.map((c) => (c.name || c.type) + (c.isMesh ? ":" + c.geometry.type : "")));
  return out;
});
console.log(JSON.stringify(r, null, 0));
await b.close();
