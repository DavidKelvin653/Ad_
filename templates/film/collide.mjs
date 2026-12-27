// Solid things that fall, roll and knock each other over. The whole course is worked out once, in fixed steps (cannon-es), and kept;
// a frame only looks up its moment. So the same scene always gives the same pictures, wherever the film is entered.
import { Body, Box, ContactMaterial, Cylinder, Material, Plane, SAPBroadphase, Sphere, Vec3, World } from "cannon-es";

const RATE = 60, STEPS = 4; // moments kept for each second; steps worked out for each of them
const rng = (seed) => { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** The row the dominoes stand on winds inwards: [x, z, direction] of each, the first one outside. */
const row = (n) => { const gap = 0.26, b = 0.5 / 6.283, out = []; let a = 0; for (let i = 0; i < n; i++) { const r = 0.75 + b * a; out.push([r * Math.cos(a), r * Math.sin(a), a]); a += gap / Math.hypot(r, b); } const turn = 2.3 - out.at(-1)[2]; return out.reverse().map(([x, z, a]) => [x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn), Math.PI / 2 - a - turn]); };
const SETS = {
  fall(s, world, add) { // into a shallow tray, one after another
    const r = rng(s.seed), n = s.count, half = 1.35, rim = 0.42; for (const [x, z, a, b] of [[half + 0.05, 0, 0.05, half + 0.1], [-half - 0.05, 0, 0.05, half + 0.1], [0, half + 0.05, half, 0.05], [0, -half - 0.05, half, 0.05]]) add({ box: [a, rim / 2, b], at: [x, rim / 2, z], mass: 0, part: "tray" });
    if (s.product) { const z = 0.88 * Math.min(1, Math.sqrt(12 / n)); for (let i = 0; i < n; i++) add({ ...form(s.product, z), at: [(r() - 0.5) * 1.3, 3 + i * Math.min(0.75, 14 / n), (r() - 0.5) * 1.3], turn: [r() * 6, r() * 6, r() * 6], mass: 1 }); return { size: [3.3, 3], mid: 1 }; }
    const k = Math.min(1, Math.sqrt(30 / n)); for (let i = 0; i < n; i++) { const ball = r() < 0.5, size = (0.14 + 0.1 * r()) * k, at = [(r() - 0.5) * 1.5, 3 + i * Math.min(0.5, 14 / n), (r() - 0.5) * 1.5]; add({ ...(ball ? { ball: size } : { box: [size * 0.9, size * (0.6 + 0.5 * r()), size * 0.9] }), at, turn: [r() * 6, r() * 6, r() * 6], mass: size ** 3 * 200 }); }
    return { size: [3.3, 3], mid: 1 };
  },
  rain(s, world, add) { // the product stands still; small things rain down around it and roll off
    const r = rng(s.seed), n = s.count, f = form(s.product, 1.5), wide = Math.max(f.box[0], f.box[2]); add({ ...f, at: [0, f.box[1], 0], mass: 0 });
    for (let i = 0; i < n; i++) { const size = 0.08 + 0.07 * r(), a = r() * 6.283, d = Math.sqrt(r()) * (wide + 0.75), at = [d * Math.cos(a), 2.6 + i * Math.min(0.3, 12 / n), d * Math.sin(a)]; add({ ...(r() < 0.6 ? { ball: size } : { box: [size * 0.85, size * 0.85, size * 0.85] }), at, turn: [r() * 6, r() * 6, r() * 6], mass: size ** 3 * 200 }); }
    return { size: [Math.max(2.6, wide * 2 + 1.7), f.box[1] * 2 + 0.5], mid: f.box[1] };
  },
  dominoes(s, world, add) {
    const l = row(s.count); l.forEach(([x, z, a], i) => add({ box: [0.025, 0.25, 0.12], at: [x, 0.251, z], yaw: a, mass: 0.3, ...(i ? {} : { push: [Math.cos(a), -Math.sin(a)] }) })); const R = Math.max(...l.map(([x, z]) => Math.hypot(x, z))); return { size: [2 * R + 0.7, 1.7 * R + 0.7], mid: 0.1 };
  },
  tower(s, world, add) { // a wall of blocks and a heavy ball
    const wide = Math.ceil(Math.sqrt(2 * s.count + 0.25) - 0.5), a = 0.16, h = 0.12; let left = s.count, y = 0; for (let k = 0; left > 0; k++, y++) { const m = Math.min(left, wide - k); /* each row one shorter, or its ends would hang over and drop off */ for (let i = 0; i < m; i++) add({ box: [a, h, a], at: [(i - (m - 1) / 2) * (2 * a + 0.004), h + y * 2 * h, 0], mass: 0.6 }); left -= m; }
    const f = s.product && form(s.product, 0.9); add({ ...(f || { ball: 0.26 }), at: [-0.6, (f ? f.box[1] : 0.26) + 0.01, 4], mass: 9, throw: { at: 0.7, v: [0.6 / 0.52, (y * h * 1.25 - 0.27) / 0.52 + 0.26 * s.g, -7.5] }, part: f ? "product" : "ball" }); return { size: [wide * 0.32 + 0.9, Math.max(1.8, y * 2 * h + 0.7)], mid: Math.max(0.55, y * h * 0.85) };
  },
};
/** The product as a solid of `size` metres at its longest: a cylinder where it is as wide as it is deep, otherwise a box. */
const form = ([x, y, z], size) => { const k = size / Math.max(x, y, z) / 2; return { box: [x * k, y * k, z * k], round: Math.abs(x - z) < 0.12 * Math.max(x, z), part: "product" }; };
/** Everything that happens in `seconds`. `count` things, gravity `g` in m/s², `bounce` 0 to 0.9; `product` [width, height, depth] of the 3D model where it takes part.
 * @returns {{bodies: {ball?, box?, part?}[], size, mid, at(t): {p: number[][], q: number[][]}, speed(i, t)}} */
export function collide({ kind, count = 24, g = 9.80665, bounce = 0.3, seed = 1, seconds, product = null }) {
  const world = new World({ gravity: new Vec3(0, -g, 0), allowSleep: true }), stuff = new Material("stuff"), ground = new Material("ground"), bodies = [], things = [], N = Math.ceil(seconds * RATE) + 2, data = new Float32Array(N * 7 * (count + 6)); world.broadphase = new SAPBroadphase(world); world.solver.iterations = 14;
  // the library takes friction from the weight, not from how hard two things touch: any between dominoes would hold them up
  world.addContactMaterial(new ContactMaterial(stuff, stuff, { friction: kind === "dominoes" ? 0 : 0.42, restitution: bounce, contactEquationStiffness: 1e7, contactEquationRelaxation: 4 }));
  world.addContactMaterial(new ContactMaterial(stuff, ground, { friction: kind === "dominoes" ? 0.7 : 0.5, restitution: bounce, contactEquationStiffness: 1e7, contactEquationRelaxation: 4 }));
  const floor = new Body({ mass: 0, material: ground, shape: new Plane() }); floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0); world.addBody(floor);
  const plan = SETS[kind]({ count, g, seed, product }, world, (o) => { const b = new Body({ mass: o.mass, material: stuff, shape: o.ball ? new Sphere(o.ball) : o.round ? new Cylinder(Math.max(o.box[0], o.box[2]), Math.max(o.box[0], o.box[2]), o.box[1] * 2, 16) : new Box(new Vec3(...o.box)), position: new Vec3(...o.at), linearDamping: kind === "rain" ? 0.12 : 0.02, angularDamping: kind === "rain" ? 0.97 : o.ball ? 0.45 : 0.05, allowSleep: kind !== "dominoes", sleepSpeedLimit: 0.12, sleepTimeLimit: 0.6 }); if (o.turn) b.quaternion.setFromEuler(...o.turn); if (o.yaw != null) b.quaternion.setFromAxisAngle(new Vec3(0, 1, 0), o.yaw); world.addBody(b); bodies.push(b); things.push(o); });
  const pushed = things.findIndex((o) => o.push), thrown = things.findIndex((o) => o.throw); if (thrown >= 0) bodies[thrown].type = Body.KINEMATIC; const n = bodies.length;
  for (let f = 0; f < N; f++) {
    bodies.forEach((b, i) => { const o = (f * n + i) * 7, { x, y, z } = b.position, q = b.quaternion; data.set([x, y, z, q.x, q.y, q.z, q.w], o); });
    if (pushed >= 0 && f === Math.round(0.6 * RATE)) { const b = bodies[pushed], [x, z] = things[pushed].push; b.wakeUp(); b.angularVelocity.set(z * 3.2, 0, -x * 3.2); b.velocity.set(x * 0.8, 0, z * 0.8); }
    if (thrown >= 0 && f === Math.round(things[thrown].throw.at * RATE)) { const b = bodies[thrown]; b.type = Body.DYNAMIC; b.wakeUp(); b.velocity.set(...things[thrown].throw.v); }
    for (let k = 0; k < STEPS; k++) world.step(1 / RATE / STEPS);
  }
  const cell = (f, i) => data.subarray((f * n + i) * 7, (f * n + i) * 7 + 7);
  return { bodies: things.map(({ ball, box, part }) => ({ ball, box, part })), size: plan.size, mid: plan.mid,
    at(t) { const x = Math.min(N - 1.001, Math.max(0, t * RATE)), f = Math.floor(x), k = x - f, p = [], q = []; for (let i = 0; i < n; i++) { const a = cell(f, i), b = cell(f + 1, i), s = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1; p.push([0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * k)); const w = [3, 4, 5, 6].map((j) => a[j] + (s * b[j] - a[j]) * k), l = Math.hypot(...w) || 1; q.push(w.map((v) => v / l)); } return { p, q }; },
    speed(i, t) { const f = Math.min(N - 2, Math.max(0, Math.floor(t * RATE))), a = cell(f, i), b = cell(f + 1, i); return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * RATE; } };
}
/** How far a thing leans from standing upright, 0 to 1. */
export const lean = ([x, , z]) => 1 - Math.abs(1 - 2 * (x * x + z * z));
