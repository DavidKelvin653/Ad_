// Solid things: they fall, topple and get knocked down, and always in the same way.
import test from "node:test";
import assert from "node:assert/strict";
import { collide, lean } from "../templates/film/collide.mjs";
import { filmProblems } from "../templates/film/scenes.mjs";
import { editByPrompt } from "../app/prompt.mjs";

test("a push runs through the whole row of dominoes, one after another, for any number and gravity", () => {
  for (const [count, g] of [[3, 9.8], [24, 9.8], [60, 9.8], [12, 1.62]]) {
    const run = collide({ kind: "dominoes", count, g, bounce: 0.05, seed: 2, seconds: 10 }), down = (t) => run.at(t).q.map((q) => lean(q) > 0.35); assert.equal(down(0.55).filter(Boolean).length, 0, "they stand until the push"); assert.ok(down(10).every(Boolean), `${count} at ${g}: ${down(10).filter(Boolean).length} fell`);
    const when = run.bodies.map((_, i) => { let t = 0; while (t < 10 && lean(run.at(t).q[i]) <= 0.35) t += 0.05; return t; }); if (count === 24) assert.ok(when[6] < when[12] && when[12] < when[20], when.map((x) => x.toFixed(2)).join());
  }
});
test("a wall stands until the ball hits it; things land and nothing sinks through the floor", () => {
  const wall = collide({ kind: "tower", count: 30, g: 9.8, bounce: 0.1, seed: 1, seconds: 6 }), off = (t) => wall.bodies.filter((b, i) => b.box && Math.hypot(...wall.at(t).p[i].map((v, j) => v - wall.at(0).p[i][j])) > 0.1).length; assert.equal(off(1), 0); assert.ok(off(3) > 12, `${off(3)} moved`);
  for (const [count, bounce] of [[24, 0.3], [60, 0.9]]) { const run = collide({ kind: "fall", count, g: 9.8, bounce, seed: 5, seconds: 8 }); for (const t of [2, 5, 8]) for (const [x, y, z] of run.at(t).p) assert.ok(y > 0 && Number.isFinite(x + z), `${count}: ${[x, y, z]}`); }
  const drop = (g) => { const run = collide({ kind: "fall", count: 3, g, bounce: 0, seed: 1, seconds: 2 }), i = run.bodies.findIndex((b) => !b.part); return run.at(0).p[i][1] - run.at(0.5).p[i][1]; }; assert.ok(Math.abs(drop(9.80665) - 1.226) < 0.05, `half a second of falling is 1.23 m, not ${drop(9.80665)}`); assert.ok(Math.abs(drop(1.62) - 0.2025) < 0.02);
});
test("the same scene gives the same course, another seed another one", () => {
  const go = (seed, seconds = 4) => JSON.stringify([0.7, 1.9, 3.3].map((t) => collide({ kind: "fall", count: 20, seed, seconds }).at(t))); assert.equal(go(3), go(3)); assert.equal(go(3), go(3, 6), "a longer scene begins alike"); assert.notEqual(go(3), go(4));
});
test("simulations by sentence", async () => {
  const film = { scenes: [{ id: "a", type: "title", dur: 3, lines: ["Hi"] }, { id: "z", type: "cta", dur: 3 }], assets: [] }, run = (p, f = film) => editByPrompt(f, p, { sel: "a" }), sim = (r) => r.film.scenes.find((s) => s.sim)?.sim;
  let r = await run('add 40 dominoes at the end with the words "One push"'); assert.deepEqual(sim(r), { kind: "dominoes", count: 40 }); assert.deepEqual(r.film.scenes[1].lines, ["One push"]); assert.deepEqual(filmProblems(r.film), []); const has = r.film;
  assert.deepEqual(sim(await run("add falling blocks on the moon")), { kind: "fall", g: 1.62 }); assert.equal(sim(await run("add a wrecking ball")).kind, "tower"); for (const p of ["add a pendulum", "add the solar system", "add DNA", "add a thrown ball", "show two waves"]) { r = await run(p); assert.ok(sim(r), p); assert.deepEqual(filmProblems(r.film), [], p); }
  assert.equal(sim(await run("make it 30 dominoes", has)).count, 30); assert.equal(sim(await run("put the dominoes on mars", has)).g, 3.71); assert.equal(sim(await run("delete the dominoes", has)), undefined); assert.match((await run("add 200 dominoes")).missed[0].why, /3 to 60/);
  assert.match(filmProblems({ scenes: [{ type: "science", dur: 6, sim: { kind: "fall", count: 4.5 } }] }).join(), /whole number/);
});

test("your own 3D product falls, stands in the rain or hits the wall, and only when there is one", async () => {
  const product = [0.35, 1, 0.35], rain = collide({ kind: "rain", count: 40, bounce: 0.35, seed: 4, seconds: 8, product }), i = rain.bodies.findIndex((b) => b.part === "product"); assert.deepEqual(rain.at(8).p[i], rain.at(0).p[i], "it stands still"); for (const p of rain.at(8).p) assert.ok(p[1] > 0);
  const near = rain.at(8).p.filter((p, k) => k !== i && Math.hypot(p[0], p[2]) < 3).length; assert.ok(near >= 25, `${near} of 40 stay near it`);
  const fall = collide({ kind: "fall", count: 12, seed: 2, seconds: 6, product }); assert.equal(fall.bodies.filter((b) => b.part === "product").length, 12); assert.ok(fall.at(6).p.every((p) => p[1] > 0));
  const wall = collide({ kind: "tower", count: 30, seed: 2, seconds: 5, product }); assert.equal(wall.bodies.at(-1).part, "product"); assert.ok(wall.at(5).p.filter((p, k) => Math.hypot(...p.map((v, j) => v - wall.at(0).p[k][j])) > 0.1).length > 12);
  const film = { scenes: [{ id: "a", type: "title", dur: 3, lines: ["Hi"] }, { id: "z", type: "cta", dur: 3 }], assets: [{ role: "model", path: "assets/demo/nordlys-flask.glb" }] }, run = async (p, f = film) => { const r = await editByPrompt(f, p, { sel: "a" }); return { ...r, sim: r.film.scenes.find((s) => s.sim)?.sim }; };
  for (const [say, sim] of [["add falling products", { kind: "fall", product: true }], ["drop 15 of my product on the moon", { kind: "fall", product: true, count: 15, g: 1.62 }], ["add balls raining around the product", { kind: "rain" }], ["throw the product into a wall of blocks", { kind: "tower", product: true }], ["add falling blocks", { kind: "fall" }]]) { const r = await run(say); assert.deepEqual(r.sim, sim, say); assert.deepEqual(filmProblems(r.film, { parts: [] }), []); }
  assert.match((await run("add falling products", { ...film, assets: [] })).missed[0].why, /3D model/); assert.match((await run("drop 40 products")).missed[0].why, /24/); assert.equal((await run("drop the music")).sim, undefined);
  const bad = (sim, parts = []) => filmProblems({ scenes: [{ type: "science", dur: 6, sim }] }, { parts }).join(); assert.match(bad({ kind: "rain" }, null), /3D model/); assert.match(bad({ kind: "fall", product: true, count: 30 }), /24/); assert.match(bad({ kind: "dominoes", product: true }), /fall and tower/); assert.match(bad({ kind: "fall", product: "yes" }), /true or false/);
});
