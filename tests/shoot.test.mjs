// Product scenes filmed in Blender. The parts around it are tested always; the real shoot only where the cinema camera is installed.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, validateBrief } from "../scripts/lib/brief.mjs";
import { cinemaPython } from "../scripts/lib/tools.mjs";
import { ffmpeg, probe } from "../adapters/media/ffmpeg.mjs";
import { filmBriefs } from "../engine/film.mjs";
import { shootJob, withShoots, testPicture, testFile } from "../engine/shoot.mjs";
import { filmProblems, SETS, MOVES } from "../templates/film/scenes.mjs";
import { editByPrompt } from "../app/prompt.mjs";

const film = (shoot, more = {}) => ({ mood: "none", assets: [{ role: "model", path: "assets/demo/nordlys-flask.glb" }], scenes: [{ id: "a", type: "product", dur: 3, lines: ["Hello"], shoot, ...more }, { id: "z", type: "cta", dur: 6, in: "dissolve", inFor: 1 }] });
const brief = (shoot, more, aspect = "16:9") => filmBriefs({ id: "t-shoot", name: "Nordlys", film: film(shoot, more), aspects: [aspect] })[0];
const fileOf = (job) => path.join(ROOT, "assets/user/shoots", `${job.key}.mp4`), jobOf = (b) => shootJob(b, b.content.scenes[0], b.content.scenes[1]);

test("what may be asked for", () => {
  const bad = (shoot, more) => filmProblems({ scenes: [{ type: "product", dur: 3, shoot, ...more }] }, { parts: [] }).join(); assert.equal(bad({ set: "water" }), ""); assert.match(bad({ set: "moon" }), /shoot.set/); assert.match(bad({ set: "sun", move: "fly" }), /shoot.move/); assert.match(bad({ set: "sun", quality: "x" }), /quality/); assert.match(bad({ set: "sun" }, { word: "NEW" }), /not together/); assert.match(bad({ set: "sun" }, { dur: 13 }), /12 seconds/); assert.match(filmProblems({ scenes: [{ type: "product", dur: 3, shoot: { set: "sun" } }] }).join(), /3D model/);
});
test("a shoot is known by everything that changes its picture, and leaves room for the words", () => {
  const j = jobOf(brief({ set: "water" })); assert.equal(j.side, "right"); assert.equal(j.seconds, 4, "it goes on under the dissolve"); assert.deepEqual([j.w, j.h], [1280, 720]); assert.equal(jobOf(brief({ set: "water" }, { lines: undefined })).side, "center"); assert.equal(jobOf(brief({ set: "water" }, {}, "9:16")).side, "below"); assert.equal(jobOf(brief({ set: "water" }, { align: "right" })).side, "left");
  assert.equal(j.key, jobOf(brief({ set: "water" }, { lines: ["Other words"] })).key, "other words need no new shoot"); for (const other of [{ set: "sun" }, { set: "water", move: "push" }, { set: "water", quality: "best" }]) assert.notEqual(j.key, jobOf(brief(other)).key);
  const cut = jobOf(brief({ set: "water" }, { dur: 1.5, skip: 1, full: 3 })); assert.equal(cut.seconds, 4, "a split scene is one shoot"); assert.equal(testFile("../../etc/passwd"), null);
});
test("a shoot that is there becomes footage; without it a preview keeps the quick picture", async () => {
  const b = brief({ set: "silk", move: "drift", quality: "quick" }, { seed: 987 }), job = jobOf(b), file = fileOf(job); assert.equal(fs.existsSync(file), false); assert.equal(await withShoots(b), b);
  fs.mkdirSync(path.dirname(file), { recursive: true }); ffmpeg(["-f", "lavfi", "-i", "color=white:s=320x180:d=4:r=30", "-pix_fmt", "yuv420p", file]);
  try { const r = await withShoots(b, { make: true }), s = r.content.scenes[0]; assert.equal(s.type, "clip"); assert.equal(s.shoot, undefined); assert.equal(s.ink, true, "dark words on a bright place"); assert.deepEqual(s.lines, ["Hello"]); validateBrief(structuredClone(r)); assert.equal(b.content.scenes[0].type, "product", "the film itself is untouched"); } finally { fs.rmSync(file); }
});
test("a shoot by sentence", async () => {
  const f = { ...film(undefined), scenes: [{ id: "a", type: "title", dur: 3, lines: ["Hi"] }, { id: "b", type: "product", dur: 3 }, { id: "d", type: "product", shot: "macro", word: "NEW", dur: 3 }, { id: "z", type: "cta", dur: 3 }] }, run = async (p, on = f) => { const r = await editByPrompt(on, p, { sel: "a" }); assert.deepEqual(filmProblems(r.film, { parts: [] }), []); return r; };
  let r = await run("film the product on silk"); assert.deepEqual(r.film.scenes.map((s) => s.shoot?.set), [undefined, "silk", "silk", undefined]); assert.equal(r.film.scenes[2].word, undefined); const shot = r.film;
  assert.deepEqual((await run("shoot scene 2 in blender, close up")).film.scenes[1].shoot, { set: "studio", move: "macro" }); assert.deepEqual((await run("film scene 3 in the sun, in the best quality")).film.scenes[2].shoot, { set: "sun", move: "orbit", quality: "best" }); assert.equal((await run("back to the quick 3d", shot)).film.scenes[1].shoot, undefined);
  assert.match((await run("shoot scene 1 in blender")).missed[0].why, /only scenes with your 3D product/); assert.match((await editByPrompt({ scenes: [f.scenes[0]], assets: [] }, "film the product in blender")).missed[0].why, /3D model/); assert.equal((await run("make it look like a documentary film")).film.scenes[1].shoot, undefined);
  for (const k of [...Object.keys(SETS), ...Object.keys(MOVES)]) assert.ok(fs.readFileSync(new URL("../adapters/blender/shoot.py", import.meta.url), "utf8").includes(`"${k}": `), `${k} is known to the camera`);
});
test("Blender films it: one test picture, then a short shoot that goes on after a stop", { skip: cinemaPython() ? false : "the cinema camera is not installed", timeout: 170000 }, async () => {
  const b = brief({ set: "studio", move: "push", quality: "quick" }, { dur: 1, seed: 4321, lines: undefined }); b.content.scenes[1].in = "cut"; const job = jobOf(b), file = fileOf(job), work = path.join(ROOT, ".cache", "shoots", job.key); fs.rmSync(file, { force: true });
  try {
    const t = await testPicture(b, "a"); assert.ok(t.seconds > 0 && t.device && !t.done); assert.ok(fs.statSync(testFile(t.key)).size > 5000);
    const ac = new AbortController(); await assert.rejects(withShoots(b, { make: true, signal: ac.signal, onProgress: (p) => { if (p.percent > 15) ac.abort(); } }), (e) => e.cancelled); const kept = fs.readdirSync(work).filter((f) => /^\d{5}\.png$/.test(f)); assert.ok(kept.length >= 3 && kept.length < 30, `${kept.length}`); const first = fs.statSync(path.join(work, kept[0])).mtimeMs;
    let again = 0; await withShoots(b, { make: true, onProgress: () => { if (fs.existsSync(path.join(work, kept[0]))) again = fs.statSync(path.join(work, kept[0])).mtimeMs; } }); assert.equal(again, first, "the first pictures were not filmed again"); const v = probe(file).streams[0]; assert.deepEqual([v.width, v.height, Number(v.nb_frames)], [1920, 1080, 30]); assert.equal(fs.existsSync(work), false, "nothing is left lying about");
  } finally { fs.rmSync(file, { force: true }); }
});
