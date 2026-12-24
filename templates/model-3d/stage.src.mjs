// 3D stage for the model-3d template (bundled into stage.min.js by `npm run build:3d`). Every frame is a pure function
// of timeline time, so frames may be drawn in any order and a scene re-renders identically.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const clamp = (x) => Math.min(1, Math.max(0, x)), lerp = (a, b, k) => a + (b - a) * k;
const ease = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); };

async function mount({ canvas, url, S, E, parts, view, accent, leaders }) {
  const root = document.getElementById("root"), W = root.clientWidth, H = root.clientHeight;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(W, H, false); // 4K is drawn in 4K
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, W / H, 0.01, 100);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  const key = new THREE.DirectionalLight(0xfff1e0, 2.2), rim = new THREE.DirectionalLight(new THREE.Color(accent), 3);
  key.position.set(2, 3, 3); rim.position.set(-3, 1.5, -2.5); scene.add(key, rim);

  const model = (await new GLTFLoader().loadAsync(url)).scene;
  // normalise: centred, tallest side = 1
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const k = 1 / Math.max(size.x, size.y, size.z), rig = new THREE.Group(), turn = new THREE.Group();
  model.scale.multiplyScalar(k); model.position.sub(mid).multiplyScalar(k);
  rig.add(model); turn.add(rig); scene.add(turn); scene.updateMatrixWorld(true);
  const fit = new THREE.Box3().setFromObject(rig); rig.position.sub(fit.getCenter(new THREE.Vector3())); scene.updateMatrixWorld(true);
  const dim = fit.getSize(new THREE.Vector3());

  // named parts become movable blocks; everything unnamed stays together as one more block
  const nodeNames = parts.map((p) => THREE.PropertyBinding.sanitizeNodeName(p.node || ""));
  const blocks = [];
  if (parts.length && parts[0].node) {
    const found = nodeNames.map((n) => model.getObjectByName(n));
    if (found.some((f) => !f)) throw new Error("a part named in the brief is not in the model");
    found.forEach((obj, i) => { rig.attach(obj); blocks.push({ obj, part: i }); });
    if (!new THREE.Box3().setFromObject(model).isEmpty()) blocks.push({ obj: model, part: -1 });
    scene.updateMatrixWorld(true);
    for (const b of blocks) { const bb = new THREE.Box3().setFromObject(b.obj); b.c = bb.getCenter(new THREE.Vector3()); b.s = bb.getSize(new THREE.Vector3()); b.home = b.obj.position.clone(); }
    // line the blocks up along the model's height, in their own order, with clear gaps
    const gap = 0.09; blocks.sort((a, b) => b.c.y + b.s.y / 4 - (a.c.y + a.s.y / 4));
    const total = blocks.reduce((s, b) => s + b.s.y, 0) + gap * (blocks.length - 1);
    let y = total / 2; for (const b of blocks) { b.shift = y - b.s.y / 2 - b.c.y; y -= b.s.y + gap; }
    blocks.total = total;
  }
  const mats = blocks.map((b) => { const l = []; b.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); l.push({ m: o.material, e: o.material.emissive?.clone() }); } }); return l; });
  const glow = new THREE.Color(accent), P = new THREE.Vector3();

  const radius = Math.hypot(dim.x, dim.z);
  const dist = (h, w, fill) => { const t = Math.tan((camera.fov * Math.PI) / 360); return Math.max(h / fill[1], w / camera.aspect / fill[0]) / (2 * t) + radius / 2; };
  const span = (E.parts - S.parts - 1.6) / Math.max(1, parts.length);

  function state(t) {
    const hook = ease((t - S.hook) / (E.hook - S.hook)), rev = ease((t - S.reveal) / (E.reveal - S.reveal)), cta = ease((t - S.cta) / 0.9);
    const open = blocks.length ? ease((t - S.parts) / 1.1) * (1 - ease((t - E.parts + 0.75) / 0.75)) : 0;
    const toParts = ease((t - S.parts) / 0.9), toReveal = ease((t - S.reveal) / 0.8);
    const at = (key, i) => lerp(lerp(lerp(view.hook[key][i], view.reveal[key][i], toReveal), view.parts[key][i], toParts), view.cta[key][i], cta);
    return { open, x: at("at", 0), y: at("at", 1), fill: [at("fill", 0), at("fill", 1)], light: lerp(0.05, 0.35, hook) + 0.65 * toReveal, yaw: -0.9 + 0.5 * hook + rev * Math.PI * 2 + 0.5 * toParts + 0.05 * Math.max(0, t - S.parts), pitch: lerp(0.06, 0.16, toParts) - 0.06 * cta, env: 0.25 * t + 2.2 * hook };
  }
  function draw(t) {
    const s = state(t);
    turn.rotation.y = s.yaw;
    renderer.toneMappingExposure = 0.25 + 0.75 * s.light; scene.environmentIntensity = 0.75 * s.light; scene.environmentRotation.y = s.env; key.intensity = 2.2 * s.light; rim.intensity = 3 + 2 * (1 - s.light);
    blocks.forEach((b, i) => {
      b.obj.position.copy(b.home); b.obj.position.y += b.shift * s.open;
      const from = S.parts + 0.8 + b.part * span, on = b.part < 0 ? 0 : clamp((t - from) / 0.3) * clamp((from + span - t) / 0.3);
      for (const { m, e } of mats[i]) if (e) m.emissive.copy(e).lerp(glow, 0.22 * on);
    });
    const d = dist(lerp(dim.y, blocks.total || dim.y, s.open) + radius * Math.sin(s.pitch), radius, s.fill);
    camera.position.set(0, Math.sin(s.pitch) * d, Math.cos(s.pitch) * d); camera.lookAt(0, 0, 0);
    camera.setViewOffset(W, H, (0.5 - s.x) * W, (0.5 - s.y) * H, W, H);
    renderer.render(scene, camera);
    // leader lines follow each part on screen
    if (leaders) for (const b of blocks) if (b.part >= 0) {
      const line = leaders[b.part], card = document.getElementById(`pt-${b.part}`);
      P.copy(b.c); P.y += b.shift * s.open; P.applyMatrix4(turn.matrixWorld).project(camera);
      line.setAttribute("x2", ((P.x + 1) / 2) * W); line.setAttribute("y2", ((1 - P.y) / 2) * H);
      const box = card.offsetParent; line.setAttribute("x1", box.offsetLeft + card.offsetLeft - W * 0.006); line.setAttribute("y1", box.offsetTop + card.offsetTop + card.offsetHeight / 2);
    }
  }
  renderer.compile(scene, camera);
  window.addEventListener("hf-seek", (e) => draw(e.detail.time));
  draw(0);
}
window.ACSStage = { mount };
