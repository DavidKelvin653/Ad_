// Product scenes filmed in Blender. The parts around it are tested always; the real shoot only where the cinema camera is installed.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, validateBrief } from "../scripts/lib/brief.mjs";
import { cinemaPython } from "../scripts/lib/tools.mjs";
import { PLACES, PLACE_FILES, placesReady } from "../engine/places.mjs";
import { ffmpeg, probe } from "../adapters/media/ffmpeg.mjs";
import { filmBriefs } from "../engine/film.mjs";
import { shootJob, withShoots, testPicture, testFile } from "../engine/shoot.mjs";
import { filmProblems, SETS, MOVES, FORMS, FINISHES, EFFECTS } from "../templates/film/scenes.mjs";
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
  for (const k of [...Object.keys(SETS), ...Object.keys(MOVES), ...Object.keys(FORMS), ...Object.keys(EFFECTS), "gold", "chrome"]) assert.ok(fs.readFileSync(new URL("../adapters/blender/shoot.py", import.meta.url), "utf8").includes(`"${k}": `), `${k} is known to the camera`);
});
const media = [{ role: "photo", path: "assets/demo/aurora-can.png" }, { role: "rec", path: "assets/demo/ledgerly-screen.mp4" }, { role: "model", path: "assets/demo/nordlys-flask.glb" }];
const PARTS = ["Lid", "Seal", "Base"].map((n) => ({ node: n, title: n }));
const one = (scene, more = {}) => filmBriefs({ id: "t-shoot2", name: "Nordlys", logo: "assets/demo/aurora-logo.png", aspects: ["16:9"], ...more, film: { mood: "none", assets: media, claims: ["Lid", "Seal", "Base"], scenes: [{ id: "a", dur: 3, ...scene }, { id: "z", type: "cta", dur: 4 }] } })[0];
test("photos, labels, screens and the logo: what may be asked for", () => {
  const bad = (s, logo) => filmProblems({ scenes: [{ dur: 3, ...s }] }, { parts: ["Lid", "Seal", "Base"], assets: { photo: "image", rec: "video" }, logo }).join(), image = (shoot) => bad({ type: "image", asset: "photo", shoot: { set: "studio", ...shoot } });
  for (const as of ["cutout", "box", "can", "bottle", "phone", "laptop"]) assert.equal(image({ as }), ""); assert.equal(image({}), ""); assert.match(image({ as: "logo" }), /shoot.as/); assert.match(image({ as: "constructor" }), /shoot.as/); assert.match(bad({ type: "clip", asset: "rec", shoot: { set: "sun", as: "can" } }), /shoot.as/); assert.match(bad({ type: "cta", shoot: { set: "sun" } }), /only for/);
  assert.equal(image({ as: "can", effect: "splash" }), ""); assert.match(image({ as: "can", effect: "splash", set: "silk" }), /shoot.effect/); assert.match(image({ as: "can", finish: "gold" }), /shoot.finish/);
  const logo = { type: "title", shoot: { as: "logo", set: "studio", finish: "gold" } }; assert.equal(bad(logo), ""); assert.match(bad(logo, false), /needs your logo/); assert.match(bad({ ...logo, shoot: { ...logo.shoot, effect: "mist" } }), /shoot.effect/); assert.match(bad({ type: "title" }), /lines are required/);
  const open = { type: "product", shot: "explode", parts: PARTS, shoot: { set: "studio" } }; assert.equal(bad(open), ""); assert.match(bad({ ...open, shoot: { set: "studio", effect: "splash" } }), /opens up/); assert.match(bad({ ...open, shot: "tour" }), /tour/);
});
test("each of them has its own shoot, and stands in as a true picture once there is one", async () => {
  const k = (s) => jobOf(one(s)), can = { type: "image", asset: "photo", shoot: { as: "can", set: "water" } }, base = k(can); assert.equal(base.as, "can"); for (const o of [{ as: "box" }, { effect: "splash" }]) assert.notEqual(base.key, k({ ...can, shoot: { ...can.shoot, ...o } }).key);
  const rec = { type: "clip", asset: "rec", shoot: { as: "phone", set: "studio" } }; assert.notEqual(k(rec).key, k({ ...rec, from: 2 }).key, "another moment of the recording is another shoot"); const l = k({ type: "title", shoot: { as: "logo", set: "studio", finish: "gold" } }); assert.equal(l.finish, "gold"); assert.match(l.source, /aurora-logo/);
  const b = one({ ...can, seed: 911, lines: ["Hello"] }), job = jobOf(b), dir = path.join(ROOT, "assets/user/shoots/tests", job.key); assert.equal(await withShoots(b, { stills: true }), b); fs.mkdirSync(dir, { recursive: true });
  try { ffmpeg(["-f", "lavfi", "-i", "color=white:s=320x180", "-frames:v", "1", path.join(dir, "00040.png")]); const s = (await withShoots(b, { stills: true })).content.scenes[0]; assert.equal(s.type, "image"); assert.equal(s.asset, "shoot-a"); assert.equal(s.ink, true); assert.equal((await withShoots(b)).content.scenes[0].asset, "photo", "only the preview uses it"); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test("an opened product keeps its labels, tied to the parts in the footage", async () => {
  const b = one({ type: "product", shot: "explode", parts: PARTS, seed: 912, shoot: { set: "studio", quality: "quick" } }), job = jobOf(b), file = fileOf(job); assert.deepEqual(job.parts, ["Lid", "Seal", "Base"]); assert.equal(job.place.length, 4); fs.mkdirSync(path.dirname(file), { recursive: true });
  try { ffmpeg(["-f", "lavfi", "-i", "color=black:s=320x180:d=3:r=30", "-pix_fmt", "yuv420p", file]); fs.writeFileSync(file.replace(/mp4$/, "json"), JSON.stringify({ step: 0.1, at: PARTS.map(() => [[0, 0], [0.1, 0.1]]) })); const r = await withShoots(b), s = r.content.scenes[0]; assert.equal(s.type, "clip"); assert.equal(s.parts.length, 3); assert.equal(s.leads.at.length, 3); const { build } = await import("../templates/film/build.mjs"), v = validateBrief(structuredClone(r)), { html } = build(v, { media: Object.fromEntries(v.assets.map((a) => [a.role, a.path])), sizes: {}, captions: [], audio: null }); assert.match(html, /class="lead"/); assert.match(html, /leads/); } finally { fs.rmSync(file, { force: true }); fs.rmSync(file.replace(/mp4$/, "json"), { force: true }); }
});
test("more shoots by sentence", async () => {
  const f = { mood: "none", assets: media, scenes: [{ id: "a", type: "title", dur: 3, lines: ["Hi"] }, { id: "p", type: "image", asset: "photo", dur: 3 }, { id: "r", type: "clip", asset: "rec", dur: 3 }, { id: "m", type: "product", dur: 3 }, { id: "z", type: "cta", dur: 3 }] };
  const run = async (p, sel = "a") => { const r = await editByPrompt(f, p, { sel }); assert.deepEqual(filmProblems(r.film, { parts: ["x"], assets: { photo: "image", rec: "video", model: "model" } }), [], p); return r; }, shoot = async (p, id, sel) => (await run(p, sel)).film.scenes.find((s) => s.id === id).shoot;
  assert.equal((await shoot("put my screen recording on a phone", "r", "r")).as, "phone"); assert.deepEqual(await shoot("show scene 2 on a laptop in the sun", "p"), { set: "sun", move: "orbit", as: "laptop" }); assert.equal((await shoot("turn scene 2 into a can on water", "p")).as, "can"); assert.equal((await shoot("make the photo a box", "p")).as, "box"); assert.deepEqual(await shoot("film the photo on silk", "p"), { set: "silk", move: "orbit", as: "cutout" });
  assert.equal((await shoot("add a splash", "m")).effect, "splash"); assert.equal((await shoot("pull a cloth off the product", "m")).effect, "unveil"); for (const [say, set] of [["film the product on marble", "marble"], ["film the product on a wooden table", "wood"], ["shoot the product in the city at night", "city"], ["film the product in the forest", "forest"]]) assert.equal((await shoot(say, "m")).set, set, say); assert.match((await run("shoot scene 4 on silk with a splash")).notes[0], /only possible/); assert.match((await run("put the photo on a bottle")).notes.join(), /general shape/);
  const o = (await run("open with my logo in gold")).film.scenes; assert.equal(o[0].shoot.finish, "gold"); assert.equal(o.length, 6); assert.equal((await run("end with our logo in chrome")).film.scenes.at(-1).shoot.finish, "chrome"); const w = (await run("make the light warmer in scene 2")).film.scenes[1]; assert.equal(w.shoot, undefined); assert.ok(w.adjust.warmth > 0);
});
test("Blender films it: one test picture, then a short shoot that goes on after a stop", { skip: cinemaPython() ? false : "the cinema camera is not installed", timeout: 170000 }, async () => {
  const b = brief({ set: "studio", move: "push", quality: "quick" }, { dur: 1, seed: 4321, lines: undefined }); b.content.scenes[1].in = "cut"; const job = jobOf(b), file = fileOf(job), work = path.join(ROOT, ".cache", "shoots", job.key); fs.rmSync(file, { force: true });
  try {
    const t = await testPicture(b, "a"); assert.ok(t.seconds > 0 && t.device && !t.done); assert.ok(fs.statSync(testFile(t.key)).size > 5000);
    const ac = new AbortController(); await assert.rejects(withShoots(b, { make: true, signal: ac.signal, onProgress: (p) => { if (p.percent > 15) ac.abort(); } }), (e) => e.cancelled); const kept = fs.readdirSync(work).filter((f) => /^\d{5}\.png$/.test(f)); assert.ok(kept.length >= 3 && kept.length < 30, `${kept.length}`); const first = fs.statSync(path.join(work, kept[0])).mtimeMs;
    let again = 0; await withShoots(b, { make: true, onProgress: () => { if (fs.existsSync(path.join(work, kept[0]))) again = fs.statSync(path.join(work, kept[0])).mtimeMs; } }); assert.equal(again, first, "the first pictures were not filmed again"); const v = probe(file).streams[0]; assert.deepEqual([v.width, v.height, Number(v.nb_frames)], [1920, 1080, 30]); assert.equal(fs.existsSync(work), false, "nothing is left lying about");
  } finally { fs.rmSync(file, { force: true }); }
});
test("Blender takes a true picture of every kind", { skip: cinemaPython() ? false : "the cinema camera is not installed", timeout: 170000 }, async () => {
  const q = { quality: "quick" }, all = [{ type: "image", asset: "photo", shoot: { as: "cutout", set: "sun", ...q } }, { type: "image", asset: "photo", shoot: { as: "box", set: "studio", effect: "mist", ...q } }, { type: "image", asset: "photo", shoot: { as: "can", set: "water", effect: "splash", ...q } }, { type: "image", asset: "photo", shoot: { as: "bottle", set: "sun", effect: "unveil", ...q } }, { type: "clip", asset: "rec", from: 1, shoot: { as: "phone", set: "studio", ...q } }, { type: "clip", asset: "rec", shoot: { as: "laptop", set: "silk", ...q } }, { type: "title", shoot: { as: "logo", finish: "light", set: "studio", ...q } }, { type: "product", shot: "explode", parts: PARTS, shoot: { set: "studio", ...q } }];
  const made = []; try { for (const s of all) { const r = await testPicture(one({ ...s, seed: 913 }), "a"), f = testFile(r.key); made.push(path.dirname(f)); assert.ok(fs.statSync(f).size > 5000, JSON.stringify(s.shoot)); } } finally { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); }
});

test("real places: every file has a fixed address, size and fingerprint, and the script knows each place", () => {
  for (const f of PLACE_FILES) { assert.match(f.url, /^https:\/\/dl\.polyhaven\.org\/file\/ph-assets\/[\w/]+\.(hdr|jpg)$/); assert.match(f.sha256, /^[0-9a-f]{64}$/); assert.ok(f.size > 1e6); }
  const py = fs.readFileSync(path.join(ROOT, "adapters/blender/shoot.py"), "utf8"); for (const k of PLACES) { assert.ok(SETS[k]); assert.match(py, new RegExp(`"${k}": ${k}\\b`)); }
});
test("Blender takes a true picture in every real place", { skip: cinemaPython() && placesReady() ? false : "the cinema camera or its places are not installed", timeout: 170000 }, async () => {
  const made = []; try { for (const set of PLACES) { const r = await testPicture(one({ type: "product", seed: 914, shoot: { set, quality: "quick", ...(set === "marble" ? { effect: "unveil" } : {}) } }), "a"), f = testFile(r.key); made.push(path.dirname(f)); assert.ok(fs.statSync(f).size > 5000, set); } } finally { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); }
});
