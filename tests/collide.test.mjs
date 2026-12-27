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
