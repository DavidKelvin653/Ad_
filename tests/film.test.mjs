// Films: the science is right, the expression reader is safe, every scene type validates, and scenes do not depend on their place.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { promises } from "../app/claims.mjs";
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
  assert.equal(Object.keys(SIMS).length, 10); assert.equal(Object.keys(WORLDS).length, 9); assert.ok(TYPES.product);
});
test("a tour stops when the voice names each part; messages land faster and faster, each with a sound", async () => {
  const parts = [{ title: "Someone joins", cue: "form", box: [0.1, 0.1, 0.3, 0.1] }, { title: "New Lead", box: [0.5, 0.5, 0.2, 0.1] }], shot = { id: "a", type: "screen", asset: "pic", dur: 6, lines: ["Look"], parts, say: "Look. They fill in the form, and become a new lead right away." }, pile = { id: "b", type: "alerts", dur: 4, items: ["One", "Two", "Three", "Four"].map((title) => ({ title })) };
  const ctx = { media: { pic: "p.png" }, sizes: { pic: { w: 1920, h: 900 } }, captions: [{ scene: "a", start: 0.3, dur: 4.4, text: shot.say }], audio: null }, b = { ...film([{ type: "title", lines: ["x"] }, { type: "cta" }]), aspectRatio: "9:16", render: { fps: 30 } }, make = (scenes, c = ctx) => build({ ...b, content: { scenes } }, c), cfg = (html, id) => JSON.parse(new RegExp(`<section id="${id}"[^>]*data-film='([^']*)'`).exec(html)[1].replaceAll("&quot;", '"'));
  const out = make([shot, pile, { type: "cta" }]), [one, two] = cfg(out.html, "a").stops; assert.ok(one > 1.4 && one < 2.2 && two > one + 0.5 && two < 3.9, `${one} ${two}`); assert.equal(cfg(make([shot, pile, { type: "cta" }], { ...ctx, captions: [] }).html, "a").stops[0], 1.1, "without a voice the stops are spread evenly");
  for (const [z, x, y] of cfg(out.html, "a").views) assert.ok(z >= 1 && x <= 0 && y <= 0 && x >= -100 * (z - 1) - 0.01, "the window never shows past the edge of the picture");
  const t = out.timeline.b.dings; assert.equal(t.length, 4); assert.ok(t[0] > 6 && t[3] < 10 && t[1] - t[0] > t[3] - t[2]);
  const bad = (s, re) => assert.match(filmProblems({ scenes: [s] }, { assets: { pic: "image" } }).join("; "), re); bad({ ...shot, asset: "none" }, /picture/); bad({ ...shot, parts: [{ title: "x", box: [0.9, 0, 0.5, 0.1] }] }, /box/); bad({ ...shot, dur: 2 }, /dur/); bad({ ...pile, items: Array(9).fill({ title: "x" }) }, /1-8/); bad({ ...pile, done: "a stamp that is too long" }, /done/); assert.deepEqual(filmProblems({ scenes: [shot, pile] }, { assets: { pic: "image" } }), []);
  assert.deepEqual(filmClaims({ scenes: [shot, pile] }), ["Someone joins", "New Lead"], "what a screenshot is said to show must be confirmed"); assert.deepEqual(promises({ scenes: [{ ...pile, items: [{ title: "You earned $500" }] }] }).map((x) => x.text), ["You earned $500"]);
  const { pictureSize } = await import("../engine/film.mjs"), dir = fs.mkdtempSync(path.join(os.tmpdir(), "size-")); try { for (const f of ["a.png", "a.jpg", "a.webp"]) { ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=322x178", "-frames:v", "1", path.join(dir, f)]); assert.deepEqual(pictureSize(path.join(dir, f)), { w: 322, h: 178 }, f); } } finally { fs.rmSync(dir, { recursive: true }); }
});
test("hostile text stays text", () => {
  const evil = `'"></section><script>alert(1)</script>`, b = validateBrief(film([{ type: "title", dur: 6, lines: [evil.slice(0, 60)], text: evil }, { type: "science", sim: { kind: "orbits", bodies: [{ name: "<b>x</b>", a: 1 }] } }])), { html } = build(b, { media: {} });
  assert.ok(!html.includes("<script>alert")); assert.ok(!html.includes("<b>x</b>"));
});
