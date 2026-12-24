// The science behind the animated scenes: plain functions of time, shared by the renderer, the page builder and the tests.
// Nothing here is drawn "to look right"; every position and every number on screen comes from these equations.

export const G = 9.80665; // m/s², standard gravity
const TAU = Math.PI * 2, rad = (d) => (d * Math.PI) / 180;

/** Kepler's equation M = E − e·sin E, by Newton's method. */
export function eccentricAnomaly(M, e) {
  M = ((M % TAU) + TAU) % TAU;
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 30; i++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-12) break; }
  return E;
}
/** Planet on an ellipse with the star at a focus. a in AU, time in years: the period is a^1.5 (Kepler's third law for one solar mass). */
export function kepler({ a = 1, e = 0, phase = 0 }, years) {
  const period = a ** 1.5, E = eccentricAnomaly(TAU * (years / period + phase), e);
  return { x: a * (Math.cos(E) - e), y: a * Math.sqrt(1 - e * e) * Math.sin(E), r: a * (1 - e * Math.cos(E)), period };
}

/** Projectile without air resistance. */
export function projectile({ speed = 20, angle = 45, g = G, height = 0 }, t) {
  const vx = speed * Math.cos(rad(angle)), vy = speed * Math.sin(rad(angle));
  const flight = (vy + Math.sqrt(vy * vy + 2 * g * height)) / g, s = Math.min(Math.max(t, 0), flight);
  return { x: vx * s, y: Math.max(0, height + vy * s - (g * s * s) / 2), vx, vy: vy - g * s, flight, range: vx * flight, peak: height + (vy * vy) / (2 * g) };
}

/** Pendulum with the full sine (not the small-angle shortcut), fourth-order Runge–Kutta at 1/960 s. Returns angle(t) in radians. */
export function pendulum({ length = 1, angle = 40, g = G, seconds = 12 }) {
  const h = 1 / 960, n = Math.ceil(seconds / h) + 1, out = new Float64Array(n + 1), f = (th) => -(g / length) * Math.sin(th);
  let th = rad(angle), w = 0;
  for (let i = 0; i <= n; i++) {
    out[i] = th;
    const k1 = w, l1 = f(th), k2 = w + (h / 2) * l1, l2 = f(th + (h / 2) * k1), k3 = w + (h / 2) * l2, l3 = f(th + (h / 2) * k2), k4 = w + h * l3, l4 = f(th + h * k3);
    th += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4); w += (h / 6) * (l1 + 2 * l2 + 2 * l3 + l4);
  }
  return (t) => { const x = Math.min(n - 1, Math.max(0, t / h)), i = Math.floor(x); return out[i] + (out[i + 1] - out[i]) * (x - i); };
}
/** Exact period, through the arithmetic–geometric mean. */
export function pendulumPeriod({ length = 1, angle = 40, g = G }) {
  let a = 1, b = Math.cos(rad(angle) / 2);
  for (let i = 0; i < 20; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  return (TAU * Math.sqrt(length / g)) / a;
}

/** Two sources in phase: height of the surface at (x, z), sources at ±separation/2 on the x axis. */
export function interference({ wavelength = 1, separation = 3, speed = 1 }, x, z, t) {
  const k = TAU / wavelength, w = k * speed, f = (r) => Math.cos(k * r - w * t) / Math.sqrt(1 + r);
  return f(Math.hypot(x - separation / 2, z)) + f(Math.hypot(x + separation / 2, z));
}

// Molecules: measured bond lengths (pm) and angles (degrees), turned into coordinates in ångström.
const tetra = Math.acos(-1 / 3);
const pyramid = (n, len, angle, first = 0) => { // n equal bonds around the vertical axis with `angle` between neighbours
  const s = Math.sqrt((2 / 3) * (1 - Math.cos(angle))), c = Math.sqrt(1 - s * s);
  return Array.from({ length: n }, (_, i) => [len * s * Math.cos(first + (TAU * i) / n), -len * c, len * s * Math.sin(first + (TAU * i) / n)]);
};
const bent = (len, angle) => [1, -1].map((k) => [k * len * Math.sin(angle / 2), -len * Math.cos(angle / 2), 0]);
const star = (centre, others, el, order = 1) => ({ atoms: [[centre, 0, 0, 0], ...others.map((p) => [el, ...p])], bonds: others.map((_, i) => [0, i + 1, order]) });
export const MOLECULES = {
  water: { name: "Water", formula: "H₂O", fact: "H–O–H angle 104.5°", ...star("O", bent(0.9584, rad(104.45)), "H") },
  "carbon-dioxide": { name: "Carbon dioxide", formula: "CO₂", fact: "Straight: 180°", ...star("C", [[1.16, 0, 0], [-1.16, 0, 0]], "O", 2) },
  methane: { name: "Methane", formula: "CH₄", fact: "H–C–H angle 109.5°", ...star("C", [[0, 1.087, 0], ...pyramid(3, 1.087, tetra)], "H") },
  ammonia: { name: "Ammonia", formula: "NH₃", fact: "H–N–H angle 106.7°", ...star("N", pyramid(3, 1.017, rad(106.7)), "H") },
};
/** B-form DNA: 10.5 base pairs per turn, 3.4 Å between pairs, 10 Å radius, right-handed. */
export const DNA = { perTurn: 10.5, rise: 3.4, radius: 10 };
export const COMPLEMENT = { A: "T", T: "A", G: "C", C: "G" };

// ── functions for plots: a small parser, so an expression from a brief is never run as code ──
const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log10, sqrt: Math.sqrt, abs: Math.abs };
const CONSTS = { pi: Math.PI, e: Math.E };
/** "2*sin(x) + x^2" → (x) => number. Throws a readable error on anything else. */
export function expression(src) {
  const tokens = String(src).toLowerCase().match(/\d+(?:\.\d+)?|[a-z]+|\S/g) || [];
  if (tokens.length > 120) throw new Error("that function is too long");
  let i = 0;
  const peek = () => tokens[i], bad = () => { throw new Error(`cannot read the function "${src}" at "${peek() ?? "the end"}"`); }, eat = (t) => (peek() === t ? !!++i : false);
  const starts = (t) => t !== undefined && /^[\d a-z(]/.test(t);
  function sum() { let a = product(); for (;;) { if (eat("+")) { const l = a, r = product(); a = (x) => l(x) + r(x); } else if (eat("-")) { const l = a, r = product(); a = (x) => l(x) - r(x); } else return a; } }
  function product() { let a = unary(); for (;;) { if (eat("*") || eat("·")) { const l = a, r = unary(); a = (x) => l(x) * r(x); } else if (eat("/")) { const l = a, r = unary(); a = (x) => l(x) / r(x); } else if (starts(peek())) { const l = a, r = power(); a = (x) => l(x) * r(x); } else return a; } }
  function unary() { if (eat("-")) { const a = unary(); return (x) => -a(x); } eat("+"); return power(); }
  function power() { const a = atom(); if (eat("^")) { const b = unary(); return (x) => a(x) ** b(x); } return a; }
  function atom() {
    const t = peek();
    if (t === undefined) bad();
    if (/^\d/.test(t)) { i++; const n = Number(t); return () => n; }
    if (eat("(")) { const a = sum(); if (!eat(")")) bad(); return a; }
    if (t === "x") { i++; return (x) => x; }
    if (Object.hasOwn(CONSTS, t)) { i++; return () => CONSTS[t]; }
    if (Object.hasOwn(FUNCS, t)) { i++; if (!eat("(")) bad(); const a = sum(); if (!eat(")")) bad(); const f = FUNCS[t]; return (x) => f(a(x)); }
    bad();
  }
  const f = sum();
  if (i < tokens.length) bad();
  return f;
}
/** Samples of a function as separate runs, broken where it is undefined or jumps. */
export function samplePlot(fn, [x0, x1], [y0, y1], n = 400) {
  const runs = []; let run = [], last = null; const jump = (y1 - y0) * 1.5;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = fn(x);
    if (!Number.isFinite(y) || y < y0 - (y1 - y0) || y > y1 + (y1 - y0) || (last !== null && Math.abs(y - last) > jump)) { if (run.length > 1) runs.push(run); run = []; last = null; continue; }
    run.push([x, y]); last = y;
  }
  if (run.length > 1) runs.push(run);
  return runs;
}
