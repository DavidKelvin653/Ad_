// Films: the science is right, the expression reader is safe, every scene type validates, and scenes do not depend on their place.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { kepler, projectile, pendulum, pendulumPeriod, MOLECULES, expression, G } from "../templates/film/physics.mjs";
import { filmProblems, filmClaims, TYPES, SIMS, WORLDS } from "../templates/film/scenes.mjs";
import { validateBrief, BriefError, PKG_ROOT } from "../scripts/lib/brief.mjs";
import { build } from "../templates/film/build.mjs";

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what || ""} ${a} vs ${b}`);
test("the animations follow the equations", () => {
  near(kepler({ a: 1.524 }, 0).period * 365.25, 687, 1, "Mars year"); near(kepler({ a: 0.387, e: 0.206 }, 0).r, 0.387 * (1 - 0.206), 1e-9, "perihelion"); near(kepler({ a: 0.387, e: 0.206 }, 0.387 ** 1.5 / 2).r, 0.387 * 1.206, 1e-9, "aphelion");
  // equal areas in equal times
  const area = (t) => { let s = 0; for (let i = 0; i < 2000; i++) { const p = kepler({ a: 1, e: 0.6 }, t + i * 5e-5), q = kepler({ a: 1, e: 0.6 }, t + (i + 1) * 5e-5); s += (p.x * q.y - p.y * q.x) / 2; } return s; }; near(area(0), area(0.45), 1e-5, "areas");
  const p = projectile({ speed: 20, angle: 45 }, 0); near(p.range, 400 / G, 1e-6); near(projectile({ speed: 20, angle: 45 }, p.flight).y, 0, 1e-9); near(projectile({ speed: 20, angle: 45 }, p.flight / 2).y, p.peak, 1e-9);
  const T = pendulumPeriod({ length: 1, angle: 90 }); near(T / pendulumPeriod({ length: 1, angle: 0.001 }), 1.18034, 1e-4, "90° takes 18% longer"); near(pendulum({ length: 1, angle: 90, seconds: 5 })(T), Math.PI / 2, 1e-3, "back where it started");
  const angle = ([, a, b, c], [, d, e, f]) => (Math.acos((a * d + b * e + c * f) / Math.hypot(a, b, c) / Math.hypot(d, e, f)) * 180) / Math.PI, at = (m) => MOLECULES[m].atoms;
  near(angle(at("water")[1], at("water")[2]), 104.45, 0.01); near(angle(at("methane")[1], at("methane")[2]), 109.47, 0.01); near(angle(at("methane")[2], at("methane")[3]), 109.47, 0.01); near(angle(at("ammonia")[1], at("ammonia")[2]), 106.7, 0.01);
});
test("functions are read, never run", () => {
  near(expression("2sin(x) + x^2/4 - 1")(2), 2 * Math.sin(2), 1e-12); near(expression("-x^2")(3), -9, 0); near(expression("exp(-x/5)*cos(2x)")(1), Math.exp(-0.2) * Math.cos(2), 1e-12); near(expression("2^3^2")(0), 512, 0);
  for (const bad of ["process.exit()", "constructor(x)", "x;1", "sin x", "(x", "", "y+1", "__proto__", "x=1", "fetch(1)"]) assert.throws(() => expression(bad), /cannot read/, bad);
});
const film = (scenes, more = {}) => ({ projectId: "f-1", category: "film", brand: { name: "A", colors: ["#0a1420", "#ffffff", "#127c8a", "#f2a24b"] }, hook: "Hi", cta: { text: "Go" }, aspectRatio: "16:9", verifiedClaims: [], content: { scenes }, ...more });
test("a film is checked scene by scene, in words", () => {
  const b = validateBrief(film([{ type: "title", dur: 3, lines: ["Hello"] }, { type: "cta" }])); assert.equal(b.durationSeconds, 7, "as long as its scenes");
  const bad = [[{ type: "nope" }, /type must be/], [{ type: "title" }, /lines are required/], [{ type: "title", lines: ["a"], dur: 99 }, /dur/], [{ type: "title", lines: ["a"], world: "constructor" }, /world/], [{ type: "product" }, /needs a 3D model/], [{ type: "science", sim: { kind: "toString" } }, /sim.kind/], [{ type: "science", sim: { kind: "dna", sequence: "HELLO!" } }, /sequence/], [{ type: "plot", plot: { x: [0, 1], y: [0, 1], fns: [{ expr: "alert(1)" }] } }, /cannot read/], [{ type: "image", asset: "x" }, /picture/], [{ type: "title", lines: ["a"], id: 'x"><script>' }, /id:/]];
  for (const [s, re] of bad) assert.match(filmProblems({ scenes: [s] }).join("; "), re, JSON.stringify(s));
  assert.throws(() => validateBrief(film([{ type: "points", dur: 6, items: [{ title: "Cures everything" }] }])), (e) => e instanceof BriefError && /not listed in verifiedClaims/.test(e.message)); assert.deepEqual(filmClaims({ scenes: [{ type: "chart", items: [{ value: 88, unit: "%", label: "Reuse" }] }] }), ["88% Reuse"]);
  for (const f of fs.readdirSync(path.join(PKG_ROOT, "briefs/films"))) assert.ok(validateBrief(JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "briefs/films", f), "utf8"))));
  assert.equal(Object.keys(SIMS).length, 6); assert.equal(Object.keys(WORLDS).length, 8); assert.ok(TYPES.product);
});
test("hostile text stays text", () => {
  const evil = `'"></section><script>alert(1)</script>`, b = validateBrief(film([{ type: "title", dur: 6, lines: [evil.slice(0, 60)], text: evil }, { type: "science", sim: { kind: "orbits", bodies: [{ name: "<b>x</b>", a: 1 }] } }])), { html } = build(b, { media: {} });
  assert.ok(!html.includes("<script>alert")); assert.ok(!html.includes("<b>x</b>"));
});
