// Film runtime (bundled into world.min.js by `npm run build:3d`). One WebGL canvas behind the page draws whichever scene is
// on. A scene knows only its own settings and its own time, never its place in the film: the same scene moved elsewhere on
// the timeline gives the same pictures, which is what lets the renderer reuse it.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { geoCentroid, geoContains, geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from "d3-geo";
import { feature, mesh as borderLines } from "topojson-client";
import { collide, lean } from "./collide.mjs";
import { kepler, projectile, pendulum, pendulumPeriod, interference, MOLECULES, DNA } from "./physics.mjs";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k;
const smooth = (x) => { x = clamp(x); return x * x * x * (x * (6 * x - 15) + 10); }, out3 = (x) => 1 - (1 - clamp(x)) ** 3;
const rng = (seed) => { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function noise2(seed) { // smooth value noise from a seeded lattice
  const r = rng(seed), g = Array.from({ length: 4096 }, r), at = (x, y) => g[((x & 63) << 6) | (y & 63)];
  const n = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j); return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v); };
  return (x, y) => n(x, y) * 0.55 + n(x * 2.1 + 9, y * 2.1) * 0.3 + n(x * 4.3, y * 4.3 + 5) * 0.15;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const QUAD = "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }";
const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false });

// ───────────── effects: one bloom chain, one focus blur, one final pass ─────────────
const LEVELS = { lite: { samples: 0, focus: false, reflect: false, detail: 0.6 }, standard: { samples: 4, focus: true, reflect: true, detail: 1 }, full: { samples: 4, focus: true, reflect: true, detail: 1.4 } };
class Effects {
  constructor(renderer, W, H, level) {
    this.r = renderer; this.level = level;
    const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(2, Math.round(w)), Math.max(2, Math.round(h)), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
    this.main = rt(W, H, { samples: level.samples, depthBuffer: true, ...(level.focus ? { depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) } : {}) });
    this.b1 = rt(W / 4, H / 4); this.b2 = rt(W / 4, H / 4); this.f1 = rt(W / 2, H / 2); this.f2 = rt(W / 2, H / 2); this.sum = null; this.make = () => rt(W, H);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.cam = new THREE.Camera(); this.sc = new THREE.Scene(); this.sc.add(this.quad);
    this.bright = pass("uniform sampler2D t; varying vec2 v; void main(){ vec3 c = min(texture2D(t, v).rgb, vec3(12.)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(.75, 1.6, l), 1.); }", { t: { value: null } });
    this.blur = pass("uniform sampler2D t; uniform vec2 d; varying vec2 v; void main(){ vec3 c = texture2D(t, v).rgb * .227; c += (texture2D(t, v + d * 1.385).rgb + texture2D(t, v - d * 1.385).rgb) * .316; c += (texture2D(t, v + d * 3.231).rgb + texture2D(t, v - d * 3.231).rgb) * .0703; gl_FragColor = vec4(c, 1.); }", { t: { value: null }, d: { value: new THREE.Vector2() } });
    // circle of confusion from depth, then a 12-tap gather; sharp things never smear into blurred ones
    this.coc = pass("uniform sampler2D t, z; uniform float near, far, focus, range; varying vec2 v; void main(){ float d = near * far / (far - texture2D(z, v).r * (far - near)); float c = clamp((abs(d - focus) - range) / (range * 3.), 0., 1.) * step(texture2D(z, v).r, .99999); gl_FragColor = vec4(min(texture2D(t, v).rgb, vec3(8.)), c); }", { t: { value: null }, z: { value: null }, near: { value: 1 }, far: { value: 1 }, focus: { value: 1 }, range: { value: 1 } });
    this.gather = pass("uniform sampler2D t; uniform vec2 px; uniform float size; varying vec2 v; void main(){ vec4 c = texture2D(t, v); vec4 s = vec4(c.rgb, 1.); float a = 0.; for (int i = 0; i < 12; i++) { a += 2.39996; float r = sqrt((float(i) + .5) / 12.) * size * c.a; vec4 k = texture2D(t, v + vec2(cos(a), sin(a)) * r * px); s += vec4(k.rgb, 1.) * max(k.a, .02); } gl_FragColor = vec4(s.rgb / s.a, c.a); }", { t: { value: null }, px: { value: new THREE.Vector2(1 / W, 1 / H) }, size: { value: H / 60 } });
    this.last = pass(`uniform sampler2D t, b, f; uniform float bloom, vig, grain, ca, focus, exposure, zoom, frame, aspect; uniform vec4 cover; varying vec2 v;
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 pick(vec2 u){ vec3 c = texture2D(t, u).rgb; if (focus > 0.) { vec4 g = texture2D(f, u); c = mix(c, g.rgb, smoothstep(.02, .25, g.a)); } return c; }
      void main(){ vec2 d = v - .5; vec3 c;
        if (zoom > .001) { c = vec3(0.); float j = h(gl_FragCoord.xy + frame); for (int i = 0; i < 20; i++) c += pick(.5 + d * (1. - zoom * (float(i) + j) / 20.)); c /= 20.; }
        else if (ca > 0.) c = vec3(pick(v - d * ca * dot(d, d)).r, pick(v).g, pick(v + d * ca * dot(d, d)).b);
        else c = pick(v);
        c += texture2D(b, v).rgb * bloom;
        c = aces(c * exposure * .8); c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
        vec2 e = d * vec2(mix(1., aspect, .5), 1.); c *= 1. - vig * smoothstep(.12, .75, dot(e, e) * 1.6);
        c += (h(gl_FragCoord.xy + mod(frame, 97.) * 13.7) - .5) * grain;
        gl_FragColor = vec4(mix(c, cover.rgb, cover.a), 1.); }`,
      { t: { value: null }, b: { value: null }, f: { value: null }, bloom: { value: 0.5 }, vig: { value: 0.35 }, grain: { value: 0.03 }, ca: { value: 0 }, focus: { value: 0 }, exposure: { value: 1 }, zoom: { value: 0 }, frame: { value: 0 }, aspect: { value: W / H }, cover: { value: new THREE.Vector4(0, 0, 0, 0) } });
    this.copy = new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: "uniform sampler2D t; uniform float k; varying vec2 v; void main(){ gl_FragColor = vec4(texture2D(t, v).rgb * k, 1.); }", uniforms: { t: { value: null }, k: { value: 1 } }, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  }
  run(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.sc, this.cam); }
  /** `shots`: one or more {scene, camera} makers; several are averaged, which is motion blur. */
  render(steps, look, s) {
    let src = this.main.texture, view;
    for (const [i, step] of steps.entries()) {
      view = step(); this.r.setRenderTarget(this.main); this.r.render(view.scene, view.camera);
      if (steps.length > 1) { this.sum ??= this.make(); if (!i) { this.r.setRenderTarget(this.sum); this.r.setClearColor(0, 1); this.r.clear(); } this.copy.uniforms.t.value = this.main.texture; this.copy.uniforms.k.value = 1 / steps.length; const a = this.r.autoClear; this.r.autoClear = false; this.run(this.copy, this.sum); this.r.autoClear = a; }
    }
    if (steps.length > 1) src = this.sum.texture;
    if (look.bloom) {
      this.bright.uniforms.t.value = src; this.run(this.bright, this.b1);
      for (const k of [1, 2.4]) { this.blur.uniforms.t.value = this.b1.texture; this.blur.uniforms.d.value.set(k / this.b1.width, 0); this.run(this.blur, this.b2); this.blur.uniforms.t.value = this.b2.texture; this.blur.uniforms.d.value.set(0, k / this.b1.height); this.run(this.blur, this.b1); }
    }
    const focus = this.level.focus && view.focus && steps.length === 1;
    if (focus) {
      const u = this.coc.uniforms; u.t.value = src; u.z.value = this.main.depthTexture; u.near.value = view.camera.near; u.far.value = view.camera.far; u.focus.value = view.focus.at; u.range.value = view.focus.range; this.run(this.coc, this.f1);
      this.gather.uniforms.t.value = this.f1.texture; this.run(this.gather, this.f2);
    }
    const u = this.last.uniforms; Object.assign(u.t, { value: src }); u.b.value = this.b1.texture; u.f.value = this.f2.texture; u.focus.value = focus ? 1 : 0;
    u.bloom.value = look.bloom; u.vig.value = look.vignette; u.grain.value = look.grain; u.ca.value = look.aberration; u.exposure.value = look.exposure * (view.exposure ?? 1); u.zoom.value = s.zoom; u.frame.value = s.frame; u.cover.value.set(...s.cover);
    this.run(this.last, null);
  }
}

// ───────────── procedural worlds ─────────────
const backdrop = (env, seed, strength = 1) => { // slow light behind everything, drawn small and enlarged: it has no fine detail to lose
  const rt = new THREE.WebGLRenderTarget(240, Math.round(240 / env.aspect), { type: THREE.HalfFloatType, depthBuffer: false });
  const m = pass(`uniform float t, s, k, asp; uniform vec3 a, b, c; varying vec2 v;
    float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
    float fbm(vec2 p){ return n(p) * .5 + n(p * 2.03 + 7.) * .3 + n(p * 4.1 - 3.) * .2; }
    void main(){ vec2 p = vec2(v.x * asp, v.y) * 1.7 + s; vec2 w = vec2(fbm(p + t * .10), fbm(p + 4.2 - t * .08)); float f = fbm(p + w * 1.8), g = fbm(p * .7 - w + t * .05);
      vec3 col = mix(a, b, smoothstep(.42, .82, f) * .55 * k); col = mix(col, c, smoothstep(.55, .9, g) * .35 * k); gl_FragColor = vec4(col, 1.); }`,
    { t: { value: 0 }, s: { value: (seed * 7.31) % 50 }, k: { value: strength }, asp: { value: env.aspect }, a: { value: env.dark }, b: { value: env.accent }, c: { value: env.accent2 } });
  return { texture: rt.texture, draw: (t) => { m.uniforms.t.value = t; env.fx.run(m, rt); } };
};
/** Bright stages: a coloured wall lit from behind the subject, or a low sun. `at`: where the subject stands, 0-1 from the top left. */
const STAGE = {
  studio: "vec2 e = p * vec2(.8, 1.); float r = length(e), w = atan(p.y, p.x); vec3 col = mix(a * 1.3, b * 1.15, .22 + .78 * exp(-r * r * 1.9)); col += mix(b, c, .55) * .75 * exp(-r * r * 7.); col += mix(b, c, .3) * .22 * (.5 + .5 * sin(w * 9. + t * .35 + s) * sin(w * 4. - t * .22)) * smoothstep(1.3, .15, r);",
  sunrise: "float y = v.y; vec3 col = mix(mix(b, c, .3) * .6, a * 1.2, smoothstep(.0, .95, y)); col = mix(col, b * .8, .45 * smoothstep(.95, .3, abs(y - .75) * 2.)); float r = length(p) / min(1., asp * 1.05), disc = smoothstep(.40, .39, r); col = mix(col, mix(mix(b, c, .8), mix(b, c, .3) * .8, smoothstep(.35, -.4, p.y)), disc); col += mix(b, c, .6) * .4 * exp(-max(0., r - .38) * 3.2) * (1. - disc);",
};
// a bare wall in the darkest brand colour, nearly grey, with one soft light drifting over it: words are all there is to see
STAGE.plain = "vec3 g = mix(vec3(dot(a, vec3(.3, .6, .1))), a, .3); vec2 e = p - vec2(.22 * sin(t * .16 + s), .1 + .05 * cos(t * .13)); vec3 col = g * .55 + (g + .018) * 1.5 * vec3(1.08, 1., .92) * exp(-dot(e, e) * 2.2);";
const stage = (env, kind, seed) => {
  const rt = new THREE.WebGLRenderTarget(Math.round(960 * Math.min(1, env.aspect)), Math.round(960 / Math.max(1, env.aspect)), { type: THREE.HalfFloatType, depthBuffer: false }), at = env.place?.at || [0.5, 0.5];
  const m = pass(`uniform float t, s, asp; uniform vec2 o; uniform vec3 a, b, c; varying vec2 v; void main(){ vec2 p = (v - o) * vec2(asp, 1.); ${STAGE[kind]} gl_FragColor = vec4(max(col, 0.), 1.); }`, { t: { value: 0 }, s: { value: seed % 7 }, asp: { value: env.aspect }, o: { value: new THREE.Vector2(at[0], 1 - at[1]) }, a: { value: env.dark }, b: { value: env.accent }, c: { value: env.accent2 } });
  return { texture: rt.texture, draw: (t) => { m.uniforms.t.value = t; env.fx.run(m, rt); } };
};
/** Glossy beads in front of and behind the subject. They turn with the camera move, which is what makes a move feel deep. */
function beads(env, seed, wide = 1) {
  const r = rng(seed + 5), n = Math.round(46 * env.level.detail), M = new THREE.Matrix4(), g = new THREE.SphereGeometry(1, 24, 16), group = new THREE.Group();
  const sets = [env.accent2, env.light, env.accent].map((color) => { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.18, metalness: 0.15 }), Math.ceil(n / 3)); m.frustumCulled = false; group.add(m); return m; });
  const L = Array.from({ length: Math.ceil(n / 3) * 3 }, () => { const a = r() * 6.283, d = 0.62 + r() * 1.5; return { a, d, y: (r() - 0.5) * 2.4, s: (0.01 + 0.042 * r() ** 3) * wide, w: r() * 6.283 }; });
  return { group, step(t, turn = 0) { L.forEach((b, i) => { const a = b.a + turn * 0.55 + t * 0.05; const x = Math.cos(a) * b.d, z = Math.sin(a) * b.d, k = Math.max(1e-4, b.s * (z > 0 ? smooth((Math.abs(x) - 0.22) / 0.2) : 1)); /* none passes in front of the subject */ M.makeScale(k, k, k).setPosition(x * wide, (((b.y + 1.2 + t * 0.07 + 0.03 * Math.sin(t + b.w)) % 2.4) - 1.2) * wide, z * wide); sets[i % 3].setMatrixAt(Math.floor(i / 3), M); }); for (const m of sets) m.instanceMatrix.needsUpdate = true; } };
}
const openStage = (kind) => (c, env) => { // the same stages without a product, for words
  const scene = new THREE.Scene(), camera = cam(env, 30), bg = stage(env, kind, c.seed), air = beads(env, c.seed, 1.5); scene.background = bg.texture; scene.environment = lightRoom(env); scene.environmentIntensity = 1.1; scene.add(air.group);
  return { scene, camera, step(t) { bg.draw(t); air.step(t, 1.2 * out3(t / 1.6) + t * 0.12); camera.position.set(0, 0, lerp(5.2, 4.3, out3(t / 1.6)) - t * 0.05); camera.lookAt(0, 0, 0); return { focus: { at: 4.4, range: 0.5 } }; } };
};
const cam = (env, fov = 38) => new THREE.PerspectiveCamera(fov, env.aspect, 0.05, 200);
const WORLDS = {
  studio: openStage("studio"), sunrise: openStage("sunrise"),
  plain(c, env) { const scene = new THREE.Scene(), camera = cam(env), bg = stage(env, "plain", c.seed); scene.background = bg.texture; return { scene, camera, step(t) { bg.draw(t); return {}; } }; },
  aurora(c, env) {
    const scene = new THREE.Scene(), camera = cam(env), bg = backdrop(env, c.seed), r = rng(c.seed), n = Math.round(90 * env.level.detail); scene.background = bg.texture;
    const pts = Array.from({ length: n }, () => ({ x: (r() - 0.5) * 14, y: (r() - 0.5) * 9, z: -2 - r() * 9, s: 0.02 + r() * 0.05, w: r() * 6.28 }));
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: env.glow(2) }), n), M = new THREE.Matrix4(); m.frustumCulled = false; scene.add(m);
    return { scene, camera, step(t) { bg.draw(t); pts.forEach((p, i) => { M.makeScale(p.s, p.s, p.s).setPosition(p.x + Math.sin(t * 0.3 + p.w) * 0.3, p.y + ((t * 0.12 + p.w) % 1) * 0.6, p.z); m.setMatrixAt(i, M); }); m.instanceMatrix.needsUpdate = true; camera.position.set(Math.sin(t * 0.15) * 0.4, 0, 3 - t * 0.08); camera.lookAt(0, 0, -4); return { focus: { at: 7, range: 1.6 } }; } };
  },
  terrain(c, env) {
    const scene = new THREE.Scene(), camera = cam(env, 45), bg = backdrop(env, c.seed, 0.8), n = noise2(c.seed), q = Math.round(110 * env.level.detail); scene.background = bg.texture; scene.fog = new THREE.Fog(env.dark, 6, 24);
    const g = new THREE.PlaneGeometry(44, 60, q, Math.round(q * 1.4)); g.rotateX(-Math.PI / 2); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, (n(x * 0.22 + 20, z * 0.22 + 30) - 0.35) * 5.2 * smooth((Math.abs(x) - 0.8) / 7) - 0.4); }
    g.computeVertexNormals();
    const land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: env.dark.clone().lerp(env.accent, 0.12), roughness: 0.9 })), wire = new THREE.LineSegments(new THREE.WireframeGeometry(g), new THREE.LineBasicMaterial({ color: env.glow(1.4), transparent: true, opacity: 0.55 })); wire.position.y = 0.015;
    const sun = new THREE.DirectionalLight(env.accent2, 2.5); sun.position.set(-4, 3, -10); scene.add(land, wire, sun, new THREE.AmbientLight(env.light, 0.25));
    return { scene, camera, step(t) { bg.draw(t); const z = 20 - t * 1.6; camera.position.set(Math.sin(t * 0.2) * 0.8, 1.5 + Math.sin(t * 0.3) * 0.12, z); camera.lookAt(0, 0.9, z - 9); return {}; } };
  },
  city(c, env) {
    const scene = new THREE.Scene(), camera = cam(env, 42), n = noise2(c.seed), r = rng(c.seed), S = Math.round(26 * Math.sqrt(env.level.detail)), N = S * S; scene.background = env.dark.clone().multiplyScalar(0.8); scene.fog = new THREE.Fog(scene.background, 9, 34);
    const mat = new THREE.ShaderMaterial({ fog: false, uniforms: { a: { value: env.dark.clone().lerp(env.light, 0.05) }, b: { value: env.glow(1.7) }, c: { value: env.glow2(1.5) }, bg: { value: scene.background } },
      vertexShader: "varying vec3 w, nn; varying float id, dist; void main(){ vec4 p = instanceMatrix * vec4(position, 1.); w = p.xyz; nn = normal; id = instanceMatrix[3].x * 13.1 + instanceMatrix[3].z * 7.7; vec4 q = viewMatrix * modelMatrix * p; dist = -q.z; gl_Position = projectionMatrix * q; }",
      fragmentShader: "uniform vec3 a, b, c, bg; varying vec3 w, nn; varying float id, dist; float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } void main(){ vec3 col = a * (.55 + .45 * max(0., nn.y) + .2 * abs(nn.x)); if (nn.y < .5) { vec2 g = vec2((abs(nn.x) > .5 ? w.z : w.x) * 7., w.y * 7.), f = fract(g), k = floor(g); float lit = step(.72, h(k + id)); float box = step(.25, f.x) * step(f.x, .78) * step(.3, f.y) * step(f.y, .72); col += (h(k + id + 3.) > .8 ? c : b) * lit * box * (.35 + .65 * h(k - id)); } gl_FragColor = vec4(mix(col, bg, smoothstep(9., 34., dist)), 1.); }" });
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat, N), M = new THREE.Matrix4(); m.frustumCulled = false; scene.add(m);
    for (let i = 0; i < N; i++) { const x = (i % S) - S / 2 + 0.5, z = -Math.floor(i / S), street = Math.abs(x) < 1.2, h = street ? 0.02 : 0.4 + n(x * 0.3 + 11, z * 0.3 + 40) ** 2 * 9 * (0.5 + r()), w = 0.62 + r() * 0.24; M.makeScale(w, h, w).setPosition(x * 1.15, 0, z * 1.15); m.setMatrixAt(i, M); }
    return { scene, camera, step(t) { camera.position.set(Math.sin(t * 0.25) * 0.5, 2.1 + t * 0.1, 5 - t * 0.9); camera.lookAt(0, 2.1, -8 - t * 0.9); return { focus: { at: 9, range: 5 } }; } };
  },
  tunnel(c, env) {
    const scene = new THREE.Scene(), camera = cam(env, 60), N = 34, r = rng(c.seed), tw = r() * 2 + 0.6; scene.background = env.dark.clone().multiplyScalar(0.6); scene.fog = new THREE.Fog(scene.background, 4, 26);
    const g = new THREE.TorusGeometry(2.1, 0.028, 8, c.sides || [6, 48, 4][Math.floor(r() * 3)]), mats = [env.glow(2.2), env.glow2(1.8), new THREE.Color(env.light).multiplyScalar(0.35)].map((color) => new THREE.MeshBasicMaterial({ color }));
    const rings = Array.from({ length: N }, (_, i) => { const o = new THREE.Mesh(g, mats[i % 5 === 0 ? 1 : i % 2 ? 2 : 0]); o.position.z = -i * 0.95; o.rotation.z = i * 0.11 * tw; scene.add(o); return o; });
    return { scene, camera, step(t) { const z = 1.5 - t * 1.5; rings.forEach((o, i) => { o.rotation.z = i * 0.11 * tw + t * 0.12; const base = -i * 0.95, len = N * 0.95; o.position.z = base - len * Math.floor((base - z - 1 + len) / len); }); camera.position.set(Math.sin(t * 0.4) * 0.25, Math.cos(t * 0.33) * 0.18, z); camera.rotation.z = t * 0.03; return {}; } };
  },
  particles(c, env) {
    const scene = new THREE.Scene(), camera = cam(env), bg = backdrop(env, c.seed, 0.5), r = rng(c.seed), n = Math.round(4200 * env.level.detail), pos = new Float32Array(n * 3), w = new Float32Array(n * 2); scene.background = bg.texture;
    for (let i = 0; i < n; i++) { const a = r() * 6.283, b = r() * 6.283, R = 2.4 + 0.75 * Math.cos(b) * Math.sqrt(r()); pos.set([R * Math.cos(a), Math.sin(b) * 0.7 * Math.sqrt(r()), R * Math.sin(a)], i * 3); w.set([r(), r()], i * 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("w", new THREE.BufferAttribute(w, 2));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, px: { value: env.H / 1080 }, a: { value: env.glow(1.5) }, b: { value: env.glow2(1.5) } },
      vertexShader: "uniform float t, px; attribute vec2 w; varying float k; void main(){ vec3 p = position; float a = t * (.18 + .14 * w.x); p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz; p.y += .16 * sin(t * .9 + w.y * 6.283 + p.x * 1.4); k = w.y; vec4 q = modelViewMatrix * vec4(p, 1.); gl_PointSize = px * (5. + 16. * w.x * w.x) * 4. / -q.z; gl_Position = projectionMatrix * q; }",
      fragmentShader: "uniform vec3 a, b; varying float k; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(mix(a, b, k) * smoothstep(.5, 0., d) * .6, 1.); }" });
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.rotation.x = 0.35; scene.add(o);
    return { scene, camera, step(t) { bg.draw(t); m.uniforms.t.value = t; camera.position.set(0, 0.5, 6.4 - t * 0.12); camera.lookAt(0, 0, 0); return {}; } };
  },
  cells(c, env) {
    const scene = new THREE.Scene(), camera = cam(env), bg = backdrop(env, c.seed, 0.9), r = rng(c.seed), n = Math.round(44 * env.level.detail); scene.background = bg.texture;
    const skin = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { a: { value: env.accent }, b: { value: env.glow2(1.2) } }, vertexShader: "varying float f; void main(){ vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vec3 n = normalize(mat3(modelViewMatrix * instanceMatrix) * normal); f = 1. - abs(dot(n, normalize(-p.xyz))); gl_Position = projectionMatrix * p; }", fragmentShader: "uniform vec3 a, b; varying float f; void main(){ gl_FragColor = vec4(mix(a * .5, b, pow(f, 2.5)), .10 + .75 * pow(f, 2.)); }" });
    const body = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 4), skin, n), core = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: env.accent2.clone().multiplyScalar(0.9) }), n), M = new THREE.Matrix4(); body.frustumCulled = core.frustumCulled = false; scene.add(core, body);
    const L = Array.from({ length: n }, () => ({ x: (r() - 0.5) * 11, y: (r() - 0.5) * 7, z: -r() * 9, s: 0.25 + r() * 0.65, w: r() * 6.28 })).sort((a, b) => a.z - b.z);
    return { scene, camera, step(t) { bg.draw(t); L.forEach((p, i) => { const x = p.x + Math.sin(t * 0.35 + p.w) * 0.35, y = p.y + Math.cos(t * 0.3 + p.w * 2) * 0.3, b = 1 + 0.04 * Math.sin(t * 2 + p.w); M.makeScale(p.s * b, p.s / b, p.s).setPosition(x, y, p.z); body.setMatrixAt(i, M); M.makeScale(p.s * 0.3, p.s * 0.3, p.s * 0.3).setPosition(x + p.s * 0.15 * Math.sin(p.w), y + p.s * 0.1, p.z); core.setMatrixAt(i, M); }); body.instanceMatrix.needsUpdate = core.instanceMatrix.needsUpdate = true; camera.position.set(0, 0, 4.4 - t * 0.1); camera.lookAt(0, 0, -3); return { focus: { at: 7, range: 1.4 } }; } };
  },
};

// ───────────── product stage ─────────────
let room = null; // the same lights serve every scene
function lightRoom(env) { // soft boxes in a dark room: long highlights on edges, as in product photography
  if (room) return room;
  const s = new THREE.Scene(); s.background = new THREE.Color(0x05060a);
  const box = (w, h, x, y, z, k, color = 0xffffff) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  box(2.4, 7, 5, 1, 2, 9); box(1, 7, -5, 0.5, 1.5, 7); box(8, 2.5, 0, 6, 0, 5); box(1.5, 5, -2.5, 0.5, -5, 10, env.accent2); box(6, 1, 0, -4, 3, 0.8); box(3, 3, 3, 2, -5, 1.6, env.accent);
  return (room = env.pmrem.fromScene(s, 0.02).texture);
}
// camera moves: angles in radians, distance as a multiple of "fills its area"
const SHOTS = {
  orbit: (p) => ({ yaw: -0.7 + 2.0 * p, pitch: 0.14, dist: 1.05 }),
  push: (p) => ({ yaw: -0.5 + 0.35 * p, pitch: 0.1, dist: lerp(1.75, 0.92, p) }),
  hero: (p) => ({ yaw: 0.55 - 0.45 * p, pitch: -0.06 + 0.03 * p, dist: lerp(1.12, 0.98, p) }),
  top: (p) => ({ yaw: -0.9 + 1.1 * p, pitch: lerp(1.15, 0.22, p), dist: lerp(1.35, 1.05, p) }),
  macro: (p) => ({ yaw: lerp(-0.85, -0.25, p), pitch: 0.12, dist: lerp(0.5, 0.42, p), up: lerp(0.3, 0.2, p), focus: true }),
  sweep: (p) => ({ yaw: -0.35 + 0.3 * p, pitch: 0.05, dist: 1.02, light: lerp(0.3, 1, smooth(p * 1.6)), turn: lerp(-2.2, 2.4, p) }),
  // fast in, then a slow drift: the eye is caught first and can read afterwards
  fly: (p, t) => { const e = 1 - (1 - clamp(t / 1.5)) ** 4; return { yaw: lerp(-2.9, 0.1, e) + 0.09 * t, pitch: lerp(-0.25, 0.08, e), dist: lerp(0.4, 0.92, e) - 0.012 * t, roll: lerp(0.5, 0, e), up: lerp(0.35, 0, e), lean: 0.14 }; },
  rise: (p, t) => { const e = 1 - (1 - clamp(t / 1.3)) ** 4; return { yaw: lerp(2.8, 0.25, e) - 0.1 * t, pitch: 0.06, dist: 0.95 - 0.012 * t, up: lerp(1.5, 0, e), lean: -0.12 }; },
  tour: (p, t) => ({ yaw: -0.4 + 0.16 * t, pitch: 0.12, dist: 1.05, open: true }),
  explode: (p, t) => ({ yaw: -0.5 + 0.07 * t, pitch: 0.18, dist: 1.05, open: true }),
};
function product(c, env) {
  const scene = new THREE.Scene(), camera = cam(env, 26), lit = Object.hasOwn(STAGE, c.world || ""), bg = lit ? stage(env, c.world, c.seed) : backdrop(env, c.seed, c.shot === "sweep" ? 0.25 : 0.6), air = lit ? beads(env, c.seed) : null; if (air) scene.add(air.group); scene.background = bg.texture; scene.environment = lightRoom(env);
  const key = new THREE.DirectionalLight(0xfff3e6, 1.4), rim = new THREE.DirectionalLight(env.accent2, 2.2); key.position.set(2, 3, 3); rim.position.set(-3, 1.6, -2.5); scene.add(key, rim);
  const model = env.model.clone(true), box = new THREE.Box3().setFromObject(model), size = box.getSize(V()), mid = box.getCenter(V()), k = 1 / Math.max(size.x, size.y, size.z);
  const rig = new THREE.Group(), turn = new THREE.Group(); model.scale.multiplyScalar(k); model.position.sub(mid).multiplyScalar(k); rig.add(model); turn.add(rig); scene.add(turn); scene.updateMatrixWorld(true);
  const dim = size.multiplyScalar(k), radius = Math.hypot(dim.x, dim.z);
  // named parts become movable blocks along the model's height; everything unnamed stays together
  const parts = c.parts || [], blocks = [], mats = [];
  if (parts.length) {
    const found = parts.map((p) => model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(p.node))); if (found.some((f) => !f)) throw new Error("a part named in the film is not in the model");
    found.forEach((obj, i) => { rig.attach(obj); blocks.push({ obj, part: i }); }); const rest = []; model.traverse((o) => { if (o.isMesh) rest.push(o); }); if (rest.length > 12) blocks.push({ obj: model, part: -1 }); else for (const o of rest) { rig.attach(o); blocks.push({ obj: o, part: -1 }); } // unlabelled pieces move on their own, unless there are many
    scene.updateMatrixWorld(true); for (const b of blocks) { const bb = new THREE.Box3().setFromObject(b.obj); b.c = bb.getCenter(V()); b.s = bb.getSize(V()); b.home = b.obj.position.clone(); }
    const gap = 0.09; blocks.sort((a, b) => b.c.y + b.s.y / 4 - (a.c.y + a.s.y / 4)); blocks.total = blocks.reduce((s, b) => s + b.s.y, 0) + gap * (blocks.length - 1); let y = blocks.total / 2; for (const b of blocks) { b.shift = y - b.s.y / 2 - b.c.y; y -= b.s.y + gap; }
    for (const b of blocks) { const l = []; b.obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); l.push({ m: o.material, e: o.material.emissive?.clone() }); } }); mats.push(l); }
  }
  const floor = !lit && !parts.length && c.shot !== "macro", ground = -dim.y / 2;
  if (floor) {
    if (env.level.reflect) { const m = turn.clone(true); const mirror = new THREE.Group(); mirror.scale.y = -1; mirror.position.y = 2 * ground; mirror.add(m); mirror.userData.turn = m; scene.add(mirror); scene.userData.mirror = mirror; }
    const disc = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { d: { value: env.dark }, r: { value: radius / 2 } }, vertexShader: "varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "uniform vec3 d; uniform float r; varying vec2 q; void main(){ float l = length(q); float shade = 1. - smoothstep(r * .5, r * 1.5, l); gl_FragColor = vec4(d * mix(.75, .12, shade), mix(mix(.86, .97, shade), 0., smoothstep(1.1, 2.6, l))); }" });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), disc); f.rotation.x = -Math.PI / 2; f.position.y = ground + 0.001; scene.add(f);
  }
  let word = null; // one huge word behind the product
  if (c.word) {
    const el = document.createElement("canvas"), x = el.getContext("2d"), font = '900 400px "ACS Inter"'; x.font = font; const w = Math.ceil(x.measureText(c.word).width * 0.96) + 40; el.width = w; el.height = 420; x.font = font; x.letterSpacing = "-14px"; x.fillStyle = "#fff"; x.textBaseline = "alphabetic"; x.textAlign = "center"; x.fillText(c.word, w / 2, 356);
    const map = new THREE.CanvasTexture(el); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; word = new THREE.Mesh(new THREE.PlaneGeometry(w / 420, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: env.light.clone().multiplyScalar(1.3) })); word.userData.ratio = w / 420; scene.add(word);
  }
  const P = V(), glow = env.accent2, n = Math.max(1, parts.length), at = env.place, keys = (c.keys || []).slice().sort((a, b) => a.t - b.t);
  const keyed = (name, t, value) => { const l = keys.filter((x) => Number.isFinite(x[name])); if (!l.length) return value; if (t <= l[0].t) return l[0][name]; for (let i = 1; i < l.length; i++) if (t <= l[i].t) return lerp(l[i - 1][name], l[i][name], smooth((t - l[i - 1].t) / (l[i].t - l[i - 1].t || 1))); return l.at(-1)[name]; };
  // a tour: how near the camera goes to each part, and how far along the way to it. Where the words are above the product, the parts above the one shown leave the picture.
  const tan0 = Math.tan((camera.fov * Math.PI) / 360), above = env.aspect < 1.2, tour = (c.stops || []).map((_, i) => { const b = blocks.find((x) => x.part === i), w = Math.hypot(b.s.x, b.s.z); return { b, y: b.c.y + b.shift, near: Math.max((b.s.y * 1.35 + w * 0.3) / at.fill[1], (w * 1.12) / env.aspect / at.fill[0]) / (2 * tan0) + w / 2 }; });
  const visit = (t, dur) => ({ k: tour.map((_, i) => smooth((t - c.stops[i] + 0.3) / 0.6)), back: smooth((t - dur + 0.85) / 0.75) });
  return { scene, camera, step(t, dur) {
    bg.draw(t);
    const s = SHOTS[c.shot](smooth((t / dur) * 0.9 + 0.05), t), open = s.open ? out3((t - 0.3) / 1.2) * (1 - smooth((t - dur + 0.7) / 0.7)) : 0, span = (dur - 1.8) / n;
    const yaw = keyed("yaw", t, s.yaw), pitch = keyed("pitch", t, s.pitch), dist = keyed("dist", t, s.dist), light = keyed("light", t, s.light ?? 1);
    turn.rotation.y = yaw; turn.rotation.z = lit ? s.lean || 0 : 0; air?.step(t, yaw); if (scene.userData.mirror) scene.userData.mirror.userData.turn.rotation.y = yaw;
    scene.environmentIntensity = (lit ? 1.15 : 0.9) * light; scene.environmentRotation.y = (s.turn ?? 0.15 * t); key.intensity = 1.4 * light;
    const trip = visit(t, dur); blocks.forEach((b, i) => { b.obj.position.copy(b.home); b.obj.position.y += b.shift * open; if (above) b.obj.position.y += (1 - trip.back) * tour.reduce((v, x, j) => lerp(v, x.b !== b && b.c.y + b.shift > x.y ? x.near * tan0 * 1.3 : 0, trip.k[j]), 0); const from = 0.9 + b.part * span, on = b.part < 0 ? 0 : c.stops ? clamp((t - c.stops[b.part]) / 0.3) * clamp(((c.stops[b.part + 1] ?? dur - 0.7) - t) / 0.3) : clamp((t - from) / 0.3) * clamp((from + span - t) / 0.3); for (const { m, e } of mats[i]) if (e) m.emissive.copy(e).lerp(glow, (lit ? 0.05 : 0.16) * on); });
    const h = lerp(dim.y, blocks.total || dim.y, open) + radius * Math.abs(Math.sin(pitch)); const tan = Math.tan((camera.fov * Math.PI) / 360), whole = (Math.max(h / at.fill[1], radius / env.aspect / at.fill[0]) / (2 * tan) + radius / 2) * dist; let d = whole, up = (s.up ?? 0) * dim.y, ax = 0, az = 0, tilt = pitch;
    if (c.stops) { // look at each part in turn, as near as its size allows
      const { k, back } = trip, cs = Math.cos(yaw), sn = Math.sin(yaw);
      tour.forEach(({ b, near }, i) => { d = lerp(d, Math.max(near, whole * 0.22), k[i]); up = lerp(up, b.c.y + b.shift * open, k[i]); ax = lerp(ax, b.c.x * cs + b.c.z * sn, k[i]); az = lerp(az, b.c.z * cs - b.c.x * sn, k[i]); tilt = lerp(tilt, i % 2 ? 0.06 : 0.34, k[i]); });
      d = lerp(d, whole, back); up *= 1 - back; ax *= 1 - back; az *= 1 - back; tilt = lerp(tilt, pitch, back);
    }
    camera.position.set(ax, up + Math.sin(tilt) * d, az + Math.cos(tilt) * d); camera.lookAt(ax, up, az); if (s.roll) camera.rotateZ(s.roll); camera.near = d * 0.1; camera.far = d + 12;
    if (word) { const back = 0.75, far = d / dist + back, wide = 2 * tan * far * env.aspect, size = Math.min((wide * 0.86) / word.userData.ratio, 2 * tan * far * 0.62), e = out3((t - 0.15) / 0.7); word.scale.setScalar(size); word.position.set((0.5 - at.at[0]) * wide, (at.at[1] - 0.46) * 2 * tan * far + (1 - e) * -0.25, -back); word.material.opacity = e; }
    camera.setViewOffset(env.W, env.H, (0.5 - keyed("x", t, at.at[0])) * env.W, (0.5 - keyed("y", t, at.at[1])) * env.H, env.W, env.H);
    const labels = {}; for (const b of blocks) if (b.part >= 0) { scene.updateMatrixWorld(true); camera.updateMatrixWorld(); P.copy(b.c); P.y += b.shift * open; labels[b.part] = P.clone().applyMatrix4(turn.matrixWorld).project(camera); }
    return { focus: s.focus ? { at: d - radius * 0.42, range: 0.05 } : lit ? { at: d, range: 0.34 } : undefined, leaders: labels };
  } };
}

// ───────────── science ─────────────
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.05, ...o });
const tube = (pts, r, color) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(16, pts.length * 2), r, 6), new THREE.MeshBasicMaterial({ color }));
const ELEMENT = { H: [0xf4f6fa, 0.3], C: [0x3b4252, 0.42], O: [0xe5383b, 0.4], N: [0x3a6df0, 0.4] };
const rod = (a, b, r, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 14), mat); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); return m; };
const f1 = (x, d = 1) => (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toFixed(d);
// each returns { group, size: [w, h] to frame, step(t) → { reads, labels } , view: camera direction }
const SIMS = {
  orbits(s, env) {
    const group = new THREE.Group(), big = Math.max(...s.bodies.map((b) => b.a * (1 + (b.e || 0)))), k = 2 / big, sun = new THREE.Mesh(new THREE.SphereGeometry(0.16, 32, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(2.6) })), light = new THREE.PointLight(0xfff0d0, 22); group.add(sun, light);
    const pal = [env.accent2, env.accent, env.light, new THREE.Color(0xe07a5f), new THREE.Color(0x81b29a)], bodies = s.bodies.map((b, i) => { const pts = Array.from({ length: 161 }, (_, j) => { const p = kepler({ ...b, phase: 0 }, (j / 160) * b.a ** 1.5); return V(p.x * k, 0, -p.y * k); }); group.add(tube(pts, 0.006, env.light.clone().multiplyScalar(0.28))); const m = new THREE.Mesh(new THREE.SphereGeometry(b.size || 0.07, 28, 18), std(b.color ? new THREE.Color(b.color) : pal[i % 5])); group.add(m); return m; });
    return { group, size: [4.3, 2.5], view: [0, 0.75, 1], step(t) { const years = t * (s.yearsPerSecond ?? 0.4), labels = {}; s.bodies.forEach((b, i) => { const p = kepler(b, years); bodies[i].position.set(p.x * k, 0, -p.y * k); labels[i] = bodies[i].position.clone().add(V(0, (b.size || 0.07) + 0.09, 0)); }); return { labels, reads: { time: `${f1(years)} years` } }; } };
  },
  waves(s, env) {
    const group = new THREE.Group(), q = Math.round(110 * env.level.detail), g = new THREE.PlaneGeometry(8, 8, q, q).rotateX(-Math.PI / 2), p = g.attributes.position, col = new Float32Array(p.count * 3); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    group.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1, side: THREE.DoubleSide }))); const lo = env.dark.clone().lerp(env.accent, 0.35), hi = env.accent2, c = new THREE.Color();
    const src = [-1, 1].map((d) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 14), new THREE.MeshBasicMaterial({ color: env.glow2(1.6) })); m.position.x = (d * s.separation) / 2; group.add(m); return m; });
    return { group, size: [8.4, 5], view: [0.25, 0.62, 1], step(t) { for (let i = 0; i < p.count; i++) { const h = interference(s, p.getX(i), p.getZ(i), t); p.setY(i, h * 0.16); c.copy(lo).lerp(hi, clamp(0.5 + h * 0.42)); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; } p.needsUpdate = true; g.attributes.color.needsUpdate = true; g.computeVertexNormals(); src.forEach((m) => (m.position.y = 0.35)); return { reads: { wavelength: `${f1(s.wavelength)} units` } }; } };
  },
  projectile(s, env) {
    const full = projectile(s, 0), k = 4 / Math.max(full.range, full.peak * 1.4), X = (x) => (x - full.range / 2) * k, Y = (y) => (y - full.peak / 2) * k, group = new THREE.Group(), ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 28, 18), std(env.accent2)); group.add(ball);
    const N = 72, dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.026, 10, 8), new THREE.MeshBasicMaterial({ color: env.glow(1.3) }), N), M = new THREE.Matrix4(); dots.frustumCulled = false; group.add(dots); const base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.02, 1), std(env.dark.clone().lerp(env.light, 0.2))); base.position.y = Y(0) - 0.11; group.add(base);
    const arrow = new THREE.ArrowHelper(V(1, 0, 0), V(), 0.6, env.accent, 0.16, 0.1); group.add(arrow);
    return { group, size: [4.8, Math.max(2.4, full.peak * k + 0.8)], view: [0.22, 0.12, 1], step(t) { const rate = s.rate ?? 1, now = Math.min(t * rate, full.flight), p = projectile(s, now); ball.position.set(X(p.x), Y(p.y), 0); for (let i = 0; i < N; i++) { const a = (i / (N - 1)) * full.flight, d = projectile(s, a), on = a <= now ? 1 : 0; M.makeScale(on, on, on).setPosition(X(d.x), Y(d.y), 0); dots.setMatrixAt(i, M); } dots.instanceMatrix.needsUpdate = true; const v = V(p.vx, p.vy, 0), len = v.length(); arrow.position.copy(ball.position); arrow.setDirection(v.normalize()); arrow.setLength(0.25 + (0.6 * len) / s.speed, 0.14, 0.09); arrow.visible = now < full.flight; return { reads: { time: `${f1(now, 2)} s`, height: `${f1(p.y)} m`, distance: `${f1(p.x)} m`, speed: `${f1(len)} m/s` } }; } };
  },
  pendulum(s, env, dur) {
    const angle = pendulum({ ...s, seconds: dur + 1 }), period = pendulumPeriod(s), L = 2.4, group = new THREE.Group(), pivot = new THREE.Group(); pivot.position.y = L / 2; const bob = new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 20), std(env.accent2, { metalness: 0.6, roughness: 0.25 })); bob.position.y = -L; pivot.add(rod(V(0, 0, 0), V(0, -L, 0), 0.014, std(env.light)), bob); group.add(pivot);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.07, 0.3), std(env.light)); cap.position.y = L / 2; group.add(cap); const a0 = (s.angle * Math.PI) / 180, arc = Array.from({ length: 41 }, (_, i) => { const a = -a0 + (2 * a0 * i) / 40; return V(L * Math.sin(a), L / 2 - L * Math.cos(a), -0.05); }); group.add(tube(arc, 0.008, env.glow(0.9)));
    return { group, size: [Math.max(2.6, 2 * L * Math.sin(a0) + 0.8), L + 1], view: [0.2, 0.05, 1], step(t) { const a = angle(t); pivot.rotation.z = a; return { reads: { time: `${f1(t, 1)} s`, angle: `${f1((a * 180) / Math.PI, 0)}°`, period: `${f1(period, 2)} s` } }; } };
  },
  molecule(s, env) {
    const m = MOLECULES[s.molecule], inner = new THREE.Group(), group = new THREE.Group(), pts = m.atoms.map(([, x, y, z]) => V(x, y, z)), mid = pts.reduce((a, p) => a.add(p), V()).divideScalar(pts.length), grey = std(0xb9c1cf); pts.forEach((p) => p.sub(mid)); group.add(inner);
    m.atoms.forEach(([el], i) => { const a = new THREE.Mesh(new THREE.SphereGeometry(ELEMENT[el][1], 40, 28), std(ELEMENT[el][0], { roughness: 0.22 })); a.position.copy(pts[i]); inner.add(a); }); for (const [a, b, order] of m.bonds) for (const o of order === 2 ? [-0.1, 0.1] : [0]) inner.add(rod(pts[a].clone().add(V(0, o, 0)), pts[b].clone().add(V(0, o, 0)), 0.07, grey));
    const reach = Math.max(...pts.map((p) => p.length())) + 0.45; return { group, size: [reach * 2.2, reach * 2.1], view: [0, 0.15, 1], step(t) { inner.rotation.y = -0.6 + t * 0.45; return { reads: {} }; } };
  },
  dna(s, env) {
    const seq = s.sequence, group = new THREE.Group(), inner = new THREE.Group(), k = 0.085, R = DNA.radius * k, rise = DNA.rise * k, n = seq.length, col = { A: 0x4cc38a, T: 0xf2a541, G: 0x5b8def, C: 0xe5686d }, pair = { A: "T", T: "A", G: "C", C: "G" }, strands = [[], []]; group.add(inner);
    // the two backbones are not opposite each other: about 150° apart, which makes the wide and the narrow groove
    [...seq].forEach((b, i) => { const a = (i / DNA.perTurn) * Math.PI * 2, y = (i - (n - 1) / 2) * rise, p = [0, (150 * Math.PI) / 180].map((o) => V(R * Math.cos(a + o), y, -R * Math.sin(a + o))); p.forEach((q, j) => strands[j].push(q)); const c = p[0].clone().add(p[1]).multiplyScalar(0.5); inner.add(rod(p[0], c, 0.05, std(col[b])), rod(p[1], c, 0.05, std(col[pair[b]]))); });
    strands.forEach((l, j) => inner.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l), n * 8, 0.09, 10), std(j ? env.accent : env.accent2, { roughness: 0.25 }))));
    inner.rotation.z = 0.35; const tall = n * rise; return { group, size: [Math.max(2.4, tall * 0.42), tall * 0.92], view: [0, 0.06, 1], step(t) { inner.rotation.y = t * 0.5; return { reads: { pairs: `${n}`, turns: f1(n / DNA.perTurn) } }; } };
  },
};
/** A disc that fades out towards its edge. */
const round = () => { const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), f = g.createRadialGradient(128, 128, 0, 128, 128, 128); f.addColorStop(0, "#fff"); f.addColorStop(0.55, "#ddd"); f.addColorStop(1, "#000"); g.fillStyle = f; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c); };
/** Solid things on a floor that takes their shadows. The camera sees the whole of it, a little from above, and drifts around. */
function solids(kind) {
  return (s, env, dur, seed) => {
    const own = kind === "rain" || s.product ? env.model : null, whole = own && new THREE.Box3().setFromObject(own), span = whole?.getSize(V()), run = collide({ product: span?.toArray(),  kind, count: s.count, g: s.g, bounce: s.bounce, seed, seconds: dur }), group = new THREE.Group(), r = rng(seed + 3), paint = [env.accent2, env.accent, env.light.clone().multiplyScalar(0.62), env.accent2.clone().lerp(env.light, 0.4).multiplyScalar(0.8), env.accent.clone().lerp(env.dark, 0.35)].map((c, i) => std(c, { roughness: 0.32 + 0.1 * (i % 3), metalness: 0.05 }));
    const heavy = std(env.light.clone().lerp(env.dark, 0.35), { metalness: 0.85, roughness: 0.22 }), rim = std(env.dark.clone().lerp(env.light, 0.22), { roughness: 0.5 });
    const L = run.bodies.map((b, i) => { if (b.part === "product") { const g = new THREE.Group(), m = own.clone(true), k = (Math.max(...b.box) * 2) / Math.max(...span); m.position.sub(whole.getCenter(V())).multiplyScalar(k); m.scale.multiplyScalar(k); m.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); g.add(m); group.add(g); return g; } const m = new THREE.Mesh(b.ball ? new THREE.SphereGeometry(b.ball, b.part ? 40 : 26, b.part ? 26 : 16) : new RoundedBoxGeometry(b.box[0] * 2, b.box[1] * 2, b.box[2] * 2, 2, Math.min(...b.box) * 0.22), b.part === "ball" ? heavy : b.part === "tray" ? rim : paint[kind === "dominoes" ? (Math.floor((i / run.bodies.length) * 3) % 3) : Math.floor(r() * paint.length)]); m.castShadow = m.receiveShadow = true; group.add(m); return m; });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2), std(env.dark.clone().lerp(env.accent, 0.16).lerp(env.light, 0.03), { roughness: 0.55, transparent: true, alphaMap: round() })); floor.receiveShadow = true; floor.scale.setScalar(Math.max(...run.size) * 1.25); group.add(floor); group.position.y = -run.mid;
    const ball = run.bodies.findIndex((b) => b.part === "ball" || (kind === "tower" && b.part === "product")), boxes = run.bodies.map((b, i) => (b.part && !(kind === "fall" && b.part === "product") ? -1 : i)).filter((i) => i >= 0), start = run.at(0), wide = Math.max(...run.size);
    return { group, size: run.size, view: kind === "tower" ? [0.62, 0.42, 1] : kind === "rain" ? [0.25, 0.32, 1] : kind === "dominoes" ? [0.2, 0.85, 1] : [0.3, 0.5, 1], shadow: wide, turn: kind === "fall" ? 0.5 : 0.22, step(t) {
      const now = run.at(t); L.forEach((m, i) => { m.position.set(...now.p[i]); m.quaternion.set(...now.q[i]); });
      return { reads: { time: `${f1(t, 2)} s`, gravity: `${f1(s.g, 2)} m/s²`, landed: `${boxes.filter((i) => now.p[i][1] < 1.1).length} of ${boxes.length}`, fallen: `${boxes.filter((i) => lean(now.q[i]) > 0.35).length} of ${boxes.length}`, down: `${boxes.filter((i) => start.p[i][1] - now.p[i][1] > 0.12 || Math.hypot(start.p[i][0] - now.p[i][0], start.p[i][2] - now.p[i][2]) > 0.12).length} of ${boxes.length}`, ball: ball < 0 ? "" : `${f1(run.speed(ball, t))} m/s` } };
    } };
  };
}
for (const k of ["fall", "rain", "dominoes", "tower"]) SIMS[k] = solids(k);
function science(c, env, dur) {
  const sim = SIMS[c.sim.kind](c.sim, env, dur, c.seed), scene = new THREE.Scene(), camera = cam(env, 30), bg = backdrop(env, c.seed, 0.45), at = env.place; scene.background = bg.texture; scene.environment = lightRoom(env); scene.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(3, 5, 4); scene.add(sim.group, key); if (sim.shadow) { const w = sim.shadow * 0.8; key.position.set(2.2, 5, 1.8); key.intensity = 2; key.castShadow = true; key.shadow.mapSize.set(1536, 1536); Object.assign(key.shadow.camera, { left: -w, right: w, top: w, bottom: -w, near: 0.1, far: 30 }); key.position.setLength(12); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 5; env.shadows(); } const dir = V(...sim.view).normalize(), tan = Math.tan((camera.fov * Math.PI) / 360), d0 = Math.max(sim.size[1] / at.fill[1], sim.size[0] / env.aspect / at.fill[0]) / (2 * tan);
  return { scene, camera, step(t) {
    bg.draw(t); const r = sim.step(t), d = d0 * lerp(1.1, 1, out3(t / 2.5)); camera.position.copy(dir); if (sim.turn) camera.position.applyAxisAngle(V(0, 1, 0), sim.turn * (t / dur - 0.5)); camera.position.multiplyScalar(d); camera.lookAt(0, 0, 0); camera.near = d * 0.1; camera.far = d * 4 + 10; camera.setViewOffset(env.W, env.H, (0.5 - at.at[0]) * env.W, (0.5 - at.at[1]) * env.H, env.W, env.H); camera.updateMatrixWorld();
    const labels = {}; for (const [k, p] of Object.entries(r.labels || {})) labels[k] = p.clone().project(camera); return { labels, reads: r.reads };
  } };
}

// ───────────── maps ─────────────
// The globe is drawn as lines and areas, not as a picture, so a coast is as sharp from close by as from far away. The camera
// goes from place to place along the shortest way over the sphere and rises for long distances.
let earth = null;
const DEG = 180 / Math.PI, land = () => { if (earth) return earth; const t = window.ACSGeo; const all = { land: feature(t, t.objects.land), borders: borderLines(t, t.objects.countries, (a, b) => a !== b), countries: feature(t, t.objects.countries).features };
  // from far away a coast needs no point closer than about a pixel to the last one, and an islet smaller than that is not seen
  const ring = (l, d, closed) => { const o = [l[0]]; for (const p of l) { const q = o.at(-1); if (Math.abs(p[1] - q[1]) + Math.abs(p[0] - q[0]) * Math.cos(p[1] / DEG) >= d) o.push(p); } if (closed && o.length < 4) return null; o.push(l.at(-1)); return o; }, polys = (g) => (g.type === "GeometryCollection" || g.type === "FeatureCollection" ? (g.features || g.geometries).flatMap((x) => polys(x.geometry || x)) : g.type === "Feature" ? polys(g.geometry) : g.type === "Polygon" ? [g.coordinates] : g.coordinates);
  const rough = (d) => ({ land: { type: "MultiPolygon", coordinates: polys(all.land).map((p) => p.map((l) => ring(l, d, true)).filter(Boolean)).filter((p) => p.length) }, borders: { type: "MultiLineString", coordinates: all.borders.coordinates.map((l) => ring(l, d)) } });
  const near = polys(all.land).map((p) => ({ p, box: geoCentroid({ type: "Polygon", coordinates: p }) })); for (const x of near) x.r = Math.max(...x.p[0].map((q) => geoDistance(q, x.box))); // close by, only what can be in the picture is worked out
  const lines = all.borders.coordinates.map((l) => { const m = l[l.length >> 1]; return { l, m, r: Math.max(...l.map((q) => geoDistance(q, m))) }; });
  return (earth = { ...all, far: rough(0.35), middle: rough(0.12), close: (c, reach) => ({ land: { type: "MultiPolygon", coordinates: near.filter((x) => geoDistance(x.box, c) < x.r + reach).map((x) => x.p) }, borders: { type: "MultiLineString", coordinates: lines.filter((x) => geoDistance(x.m, c) < x.r + reach).map((x) => x.l) } }) }); };
const ease2 = (x) => { x = clamp(x); return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
function map(c, env, dur) {
  const { W, H } = env, E = land(), sheet = document.createElement("canvas"), g = sheet.getContext("2d"), tex = new THREE.CanvasTexture(sheet), scene = new THREE.Scene(), at = env.place, u = Math.min(W, H); sheet.width = W; sheet.height = H;
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; scene.background = tex;
  const css = (x, a = 1) => `rgba(${x.clone().convertLinearToSRGB().toArray().map((v) => Math.round(255 * clamp(v))).join()},${a})`, mix = (x, y, k) => { const p = x.clone().convertLinearToSRGB(), q = y.clone().convertLinearToSRGB(); return p.lerp(q, k).convertSRGBToLinear(); };
  const S = c.map.stops, n = S.length, half = (Math.min(at.fill[0] * W, at.fill[1] * H) / 2) * 0.96, near = (i) => Math.min(...S.filter((_, j) => Math.abs(j - i) === 1).map((p) => geoDistance([p.lon, p.lat], [S[i].lon, S[i].lat]) * DEG));
  const view = S.map((p, i) => ({ at: [p.lon, p.lat], r: p.r ? clamp(p.r * 1.25, 3, 60) : clamp(n > 1 ? near(i) * 0.7 : 9, 2.5, 9) }));
  const first = { at: [S[0].lon - 38, clamp(S[0].lat * 0.4, -40, 40)], r: 90 }, keys = [first, ...view]; let mid = null;
  if (n > 1) { // the whole way at the end: the middle of all places, far enough to see them
    const v = S.reduce((a, p) => { const x = p.lon / DEG, y = p.lat / DEG; return [a[0] + Math.cos(y) * Math.cos(x), a[1] + Math.cos(y) * Math.sin(x), a[2] + Math.sin(y)]; }, [0, 0, 0]); mid = [Math.atan2(v[1], v[0]) * DEG, Math.atan2(v[2], Math.hypot(v[0], v[1])) * DEG]; keys.push({ at: mid, r: clamp(Math.max(...S.map((p) => geoDistance([p.lon, p.lat], mid) * DEG)) * 1.35, 4, 90) });
  }
  // time: way in, then for each place a stay and a flight; all in proportion to the length of the scene
  const moves = [1.5, ...S.slice(1).map(() => 1.3), ...(mid ? [1.2] : [])], stays = [...S.map(() => 0.9), ...(mid ? [1.4] : [])], k = dur / (moves.reduce((a, b) => a + b) + stays.reduce((a, b) => a + b)), legs = []; let T = 0; moves.forEach((m, i) => { legs.push({ from: T, to: T + m * k }); T += (m + stays[i]) * k; });
  const size = (r) => Math.log(half / Math.sin(Math.min(90, r) / DEG)), ways = keys.slice(1).map((b, i) => { const a = keys[i], d = geoDistance(a.at, b.at) * DEG, flat = (size(a.r) + size(b.r)) / 2; return { go: geoInterpolate(a.at, b.at), a: size(a.r), b: size(b.r), up: i ? Math.max(0, flat - size(clamp(d * 0.62, 1, 80))) : 0 }; });
  const rnd = rng(c.seed), stars = Array.from({ length: 130 }, () => [rnd() * W, rnd() * H, (0.3 + rnd() * 0.9) * u * 0.0011, 0.1 + rnd() * 0.45]);
  const sea = mix(env.dark, env.accent, 0.22), deep = mix(env.dark, env.accent, 0.05), ground = mix(env.dark, env.light, 0.27), hit = S.map((p) => (p.country != null ? [p.country] : E.countries.flatMap((f, i) => (geoContains(f, [p.lon, p.lat]) ? [i] : [])))), pro = geoOrthographic().clipAngle(90), path = geoPath(pro, g);
  const area = (o, fill) => { g.beginPath(); path(o); g.fillStyle = fill; g.fill(); }, line = (o, stroke, w) => { g.beginPath(); path(o); g.strokeStyle = stroke; g.lineWidth = w; g.stroke(); }, shape = (o) => { const p = new Path2D(); path.context(p)(o); path.context(g); return p; }, net = geoGraticule10();
  return { scene, camera: cam(env), step(t) {
    let i = legs.findLastIndex((l) => t >= l.from); i = Math.max(0, i); const p = ease2((t - legs[i].from) / (legs[i].to - legs[i].from)), w = ways[i], centre = w.go(p), R = Math.exp(lerp(w.a, w.b, p) - 4 * p * (1 - p) * w.up) * (1 + 0.012 * Math.max(0, t - legs[i].to)), X = at.at[0] * W, Y = at.at[1] * H;
    pro.scale(R).translate([X, Y]).rotate([-centre[0], -centre[1]]).clipExtent([[-20, -20], [W + 20, H + 20]]);
    g.globalAlpha = 1; g.fillStyle = css(deep); g.fillRect(0, 0, W, H); for (const [x, y, s, a] of stars) { g.fillStyle = css(env.light, a); g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
    const air = g.createRadialGradient(X, Y, R * 0.98, X, Y, R * 1.14); air.addColorStop(0, css(env.accent, 0.55)); air.addColorStop(0.35, css(env.accent, 0.16)); air.addColorStop(1, css(env.accent, 0)); g.fillStyle = air; g.beginPath(); g.arc(X, Y, R * 1.14, 0, 7); g.fill();
    const o = g.createRadialGradient(X - R * 0.35, Y - R * 0.4, R * 0.05, X, Y, R); o.addColorStop(0, css(mix(sea, env.accent, 0.12))); o.addColorStop(1, css(deep)); g.fillStyle = o; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill();
    const far = Math.hypot(W, H) / R, degree = (R / DEG) / (u / 1080), D = degree * 0.35 < 3.2 ? E.far : degree * 0.12 < 3 ? E.middle : E.close(centre, Math.asin(Math.min(1, far)) + 0.02), coast = shape(D.land); line(net, css(env.light, 0.06), u * 0.001); g.fillStyle = css(ground); g.fill(coast);
    const seen = (j) => clamp((t - lerp(legs[j].from, legs[j].to, 0.7)) / (0.5 * Math.min(1, k)));
    for (const x of c.map.colour) area(E.countries[x], css(env.accent, 0.55)); S.forEach((s, j) => { const a = seen(j); if (a) for (const x of hit[j]) if (!c.map.colour.includes(x)) area(E.countries[x], css(env.accent, (s.country != null ? 0.75 : 0.42) * a)); });
    line(D.borders, css(env.light, 0.3), u * 0.0012); g.strokeStyle = css(env.light, 0.42); g.lineWidth = u * 0.0014; g.stroke(coast);
    const shade = g.createRadialGradient(X - R * 0.3, Y - R * 0.35, R * 0.35, X, Y, R); shade.addColorStop(0, css(deep, 0)); shade.addColorStop(1, css(deep, 0.72)); g.fillStyle = shade; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill();
    if (c.map.route) for (let j = 1; j < n; j++) { const q = ease2((t - legs[j].from) / (legs[j].to - legs[j].from)); if (q <= 0) break; const go = geoInterpolate([S[j - 1].lon, S[j - 1].lat], [S[j].lon, S[j].lat]), way = { type: "LineString", coordinates: Array.from({ length: 49 }, (_, m) => go((q * m) / 48)) }; g.lineCap = g.lineJoin = "round"; line(way, css(env.accent2, 0.28), u * 0.013); line(way, css(env.accent2), u * 0.0045);
      if (q < 1) { const h = pro(go(q)); g.fillStyle = css(env.light); g.beginPath(); g.arc(h[0], h[1], u * 0.0075, 0, 7); g.fill(); } }
    const boxes = []; g.font = `700 ${u * 0.034}px "ACS Inter"`; g.textBaseline = "middle"; g.textAlign = "center";
    S.forEach((s, j) => { const a = seen(j), ll = [s.lon, s.lat]; if (!a || geoDistance(ll, centre) > 1.45) return; const [x, y] = pro(ll), d = u * 0.0085; if (x < 0 || y < 0 || x > W || y > H) return; const ring = (t - legs[j].to) / 1.4; g.globalAlpha = a;
      if (s.country == null) { if (ring > 0 && ring < 1) { g.globalAlpha = a * (1 - ring); g.strokeStyle = css(env.accent2); g.lineWidth = u * 0.003; g.beginPath(); g.arc(x, y, d * (1 + 5 * out3(ring)), 0, 7); g.stroke(); g.globalAlpha = a; } g.fillStyle = css(env.light); g.beginPath(); g.arc(x, y, d * 1.45, 0, 7); g.fill(); g.fillStyle = css(env.accent2); g.beginPath(); g.arc(x, y, d, 0, 7); g.fill(); }
      const wide = g.measureText(s.name).width + u * 0.034, high = u * 0.058, gap = s.country == null ? d * 2.2 + high / 2 : 0, free = (b) => !boxes.some((q) => Math.abs(q[0] - b[0]) < (q[2] + b[2]) / 2 && Math.abs(q[1] - b[1]) < high * 1.06), spots = [[x, y - gap], [x, y + gap], [x + wide / 2 + d * 2.4, y], [x - wide / 2 - d * 2.4, y], [x, y - gap - high * 1.1], [x, y + gap + high * 1.1]].map(([p, q]) => [clamp(p, wide / 2 + u * 0.03, W - wide / 2 - u * 0.03), clamp(q, high, H - high), wide]), b = spots.find(free) || spots[0]; boxes.push(b);
      g.fillStyle = css(mix(env.dark, env.accent, 0.08), 0.86); g.beginPath(); g.roundRect(b[0] - wide / 2, b[1] - high / 2 + (1 - out3(a)) * u * 0.015, wide, high, u * 0.012); g.fill(); g.fillStyle = css(env.light); g.fillText(s.name, b[0], b[1] + (1 - out3(a)) * u * 0.015); });
    g.globalAlpha = 1; tex.needsUpdate = true; return {};
  } };
}

// ───────────── the page ─────────────
async function mount({ canvas, fps, colors, level, look, model }) {
  const root = document.getElementById("root"), W0 = root.clientWidth, H0 = root.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(W0 * dpr), H = Math.round(H0 * dpr);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }); renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  const L = LEVELS[level] || LEVELS.standard, [dark, light, accent, accent2] = colors.map((c) => new THREE.Color(c)), bright = (c) => (k) => c.clone().lerp(new THREE.Color(0xffffff), 0.15).multiplyScalar(k);
  const base = { W, H, aspect: W / H, level: L, dark, light, accent, accent2, glow: bright(accent), glow2: bright(accent2), shadows: () => { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }, fx: new Effects(renderer, W, H, L), pmrem: new THREE.PMREMGenerator(renderer), model: model ? (await new GLTFLoader().loadAsync(model)).scene : null };
  await Promise.all(["900", "700"].map((w) => document.fonts.load(`${w} 100px "ACS Inter"`))); // a word in the picture is drawn with it
  const scenes = [...root.querySelectorAll("section[data-film]")].map((el) => ({ el, start: parseFloat(el.dataset.start), dur: parseFloat(el.dataset.duration), c: JSON.parse(el.dataset.film), leaders: [...el.querySelectorAll(".lead line")], cards: [...el.querySelectorAll(".pt")], labs: [...el.querySelectorAll("[data-lab]")], reads: [...el.querySelectorAll("[data-read]")], counts: [...el.querySelectorAll("[data-count]")] }));
  for (const s of scenes) if (s.c.from) { s.ghost = { c: s.c.from, dur: s.c.from.dur }; s.sheet = s.el.querySelector("canvas.ghost"); s.sheet.width = W; s.sheet.height = H; }
  let shown = [], last = "";
  const world = (s, keep) => { // built when first needed; only one is kept, two during a dissolve, so a long film needs no more memory than a short one
    const have = shown.find((x) => x.s === s); shown = shown.filter((x) => { if (x === have || x.s === keep) return true; x.w.scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLineSegments) && !x.s.c.usesModel) o.geometry.dispose(); }); return false; });
    if (have) return have.w;
    const env = { ...base, place: s.c.place }, w = s.c.type === "product" ? product(s.c, env) : s.c.type === "science" ? science(s.c, env, s.c.full || s.dur) : s.c.type === "map" ? map(s.c, env, s.c.full || s.dur) : WORLDS[s.c.world](s.c, env); shown.push({ s, w }); return w;
  };
  function draw(T) {
    const s = scenes.findLast((x) => T >= x.start - 1e-4) || scenes[0], frame = Math.round((T - s.start) * fps), t = clamp(frame / fps, 0, s.dur), now = `${s.el.id}:${frame}`; if (now === last) return; last = now; // the renderer may ask for a frame more than once
    const n = look.motionBlur ? 4 : 1; let state;
    const picture = (x, w, at, o) => base.fx.render(Array.from({ length: n }, (_, i) => () => { state = { exposure: x.c.dim, ...w.step(Math.max(0, at + (x.c.skip || 0) - ((n - 1 - i) / n) * (0.5 / fps)), x.c.full || x.dur) }; return { scene: w.scene, camera: w.camera, ...state }; }), look, o);
    const mixing = s.ghost && t < s.c.inD ? s.ghost : null; // the scene before goes on for a moment: drawn first and copied to a sheet above, which the timeline fades
    if (mixing) { picture(mixing, world(mixing, s), mixing.dur + t, { frame: frame + Math.round(mixing.dur * fps), cover: [0, 0, 0, 0], zoom: 0 }); s.sheet.getContext("2d").drawImage(canvas, 0, 0); }
    const point = (i, p) => { const line = s.leaders[i], card = s.cards[i], o = card.offsetParent; line.setAttribute("x2", ((p.x + 1) / 2) * W0); line.setAttribute("y2", ((1 - p.y) / 2) * H0); line.setAttribute("x1", o.offsetLeft + card.offsetLeft - W0 * 0.006); line.setAttribute("y1", o.offsetTop + card.offsetTop + card.offsetHeight / 2); };
    if (s.c.leads) s.leaders.forEach((_, i) => { const l = s.c.leads.at[i], x = Math.min(l.length - 1.001, Math.max(0, (t + (s.c.leads.from || 0)) / s.c.leads.step)), k = Math.floor(x); point(i, { x: lerp(l[k][0], l[k + 1][0], x - k), y: lerp(l[k][1], l[k + 1][1], x - k) }); });
    if (s.c.covered && !(s.c.in === "dissolve" && t < s.c.inD)) return; // a clip or picture fills the frame: nothing behind it is seen
    const w = world(s, mixing), left = s.dur - t;
    // half of a cut's effect belongs to the scene before it and half to the scene after
    const a = clamp(1 - t / s.c.inD), b = clamp(1 - (left - 1 / fps) / s.c.outD), cover = [0, 0, 0, 0], tint = (c, k) => { cover[0] = c[0]; cover[1] = c[1]; cover[2] = c[2]; cover[3] = Math.max(cover[3], k); };
    for (const [kind, k] of [[s.c.in, a], [s.c.out, b]]) { if (kind === "fade") tint([0, 0, 0], k); if (kind === "flash") tint([1, 1, 1], k ** 3); }
    const zoom = Math.max(s.c.in === "zoom" ? a : 0, s.c.out === "zoom" ? b : 0) ** 2 * 0.45;
    picture(s, w, t, { frame, cover, zoom });
    const place = (el, p) => { el.style.left = `${((p.x + 1) / 2) * W0}px`; el.style.top = `${((1 - p.y) / 2) * H0}px`; };
    for (const el of s.labs) if (state.labels?.[el.dataset.lab]) place(el, state.labels[el.dataset.lab]);
    for (const el of s.reads) el.textContent = state.reads?.[el.dataset.read] ?? "";
    for (const el of s.counts) { const v = Number(el.dataset.count) * out3((t - Number(el.dataset.at || 0.4)) / 1.2); el.textContent = `${el.dataset.pre || ""}${v.toLocaleString("en-US", { minimumFractionDigits: +el.dataset.dp || 0, maximumFractionDigits: +el.dataset.dp || 0 })}${el.dataset.post || ""}`; }
    if (!s.c.leads) s.leaders.forEach((_, i) => { const p = state.leaders?.[i]; if (p) point(i, p); });
  }
  window.addEventListener("hf-seek", (e) => draw(e.detail.time));
}
window.ACSFilm = { mount };
