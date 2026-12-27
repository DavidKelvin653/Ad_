// Long films: chapters, their names in the file and the pack, whole styles, and sound that is only made once.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { editByPrompt } from "../app/prompt.mjs";
import * as T from "../app/timeline.mjs";
import { ffmpeg, run } from "../adapters/media/ffmpeg.mjs";
import { filmBriefs } from "../engine/film.mjs";
import { filmProblems, LIMITS } from "../templates/film/scenes.mjs";
import { concepts } from "../engine/creative.mjs";
import { ROOT, validateBrief } from "../scripts/lib/brief.mjs";

const ID = "t-chapters-16x9", media = path.join(ROOT, "assets", "user", "t-chapters"), f = (n) => path.join(media, n);
after(() => { for (const d of [media, path.join(ROOT, "projects", ID), path.join(ROOT, "outputs", ID)]) fs.rmSync(d, { recursive: true, force: true }); });
const said = ["Welcome to the workshop, everyone.", "First the wood is chosen", "Then we cut it slowly", "And now it is done"];
const talk = { mood: "bright", assets: [{ role: "v", path: "a.mp4" }], scenes: said.map((text, i) => ({ id: `c${i}`, type: "clip", asset: "v", from: i * 30, dur: 30, sound: true, subs: [{ from: i * 30 + 1, to: i * 30 + 4, text }] })) };
const names = (film) => T.chapters(film).map((c) => [c.t, c.name]);

test("chapters: made from what is said, named, moved with their scenes and taken away", async () => {
  const say = async (film, p) => { const r = await editByPrompt(film, p, {}); assert.deepEqual(r.missed, [], p); return r.film; };
  let film = await say(talk, "Add chapters"); assert.deepEqual(names(film), [[0, "Welcome to the workshop, everyone"], [30, "First the wood is chosen"], [60, "Then we cut it slowly"], [90, "And now it is done"]]);
  film = await say(film, 'Rename chapter 2 to "Choosing wood"'); film = await say(film, "Add a chapter called Prices at 1:40"); assert.deepEqual(names(film).slice(1), [[30, "Choosing wood"], [60, "Then we cut it slowly"], [90, "And now it is done"], [100, "Prices"]]);
  const cut = T.cutRange(film, 30, 60); assert.deepEqual(names(cut)[1], [30, "Then we cut it slowly"]); const only = T.cutRange({ ...talk, scenes: talk.scenes.map((s, i) => (i === 1 ? { ...s, chapter: "B" } : s)) }, 30, 60); assert.deepEqual(names(only), [[0, "Start"], [30, "B"]], "a chapter whose scene is cut begins with the next");
  assert.equal(names(T.duplicate(film, "c1")).length, names(film).length, "a copy is no new chapter"); assert.equal(names(T.split(film, "c1", 40)).length, names(film).length);
  film = await say(film, "Remove chapter 2"); assert.equal(names(film).length, 4); assert.equal(film.scenes.length, 5, "its scenes stay"); assert.deepEqual(names(await say(film, "Remove the chapters")), []);
  const no = await editByPrompt(talk, "Add a chapter called Late at 9:00", {}); assert.match(no.missed[0].why, /shorter/); assert.match(filmProblems({ scenes: [{ type: "title", dur: 6, lines: ["A"], chapter: "x\ny" }] }).join(), /chapter/);
});
test("a film holds ten minutes and says so beyond", () => {
  const film = (n) => ({ scenes: Array.from({ length: n }, (_, i) => ({ id: `t${i}`, type: "title", dur: 10, lines: ["A"] })) }), brief = (n) => validateBrief(filmBriefs({ film: film(n), id: "t", name: "T", aspects: ["16:9"] })[0]);
  assert.equal(LIMITS.total, T.MAX_FILM); assert.equal(LIMITS.scenes, T.MAX_SCENES); assert.equal(brief(60).durationSeconds, 600); assert.throws(() => brief(61), /600/);
  const whole = T.continueClip(T.open({ scenes: [{ id: "v", type: "clip", asset: "v", dur: 30, chapter: "One" }] }), "v", 900); assert.equal(T.length(whole), 600); assert.equal(names(whole).length, 1);
});
test("documentary and fashion are whole styles, and concepts of their own", async () => {
  const film = { ...talk, scenes: [talk.scenes[0], { id: "w", type: "title", dur: 4, lines: ["A year"] }, { ...talk.scenes[1], asset: "v2" }, { ...talk.scenes[2], asset: "v2" }] };
  const doc = (await editByPrompt(film, "Make it a documentary", {})).film; assert.equal(doc.look, "documentary"); assert.equal(doc.mood, "calm"); assert.ok(doc.scenes[0].adjust.colour < 1); assert.equal(doc.scenes[1].world, "plain"); assert.deepEqual(doc.scenes.map((s) => s.in), [undefined, "dissolve", "dissolve", undefined], "two pieces of one recording are not dissolved");
  const fashion = await editByPrompt(doc, "Turn it into a fashion film", {}); assert.equal(fashion.film.look, "fashion"); assert.ok(fashion.film.scenes.every((s) => !s.in)); assert.equal((await editByPrompt(fashion.film, "Make it a documentary", {})).film.scenes[0].adjust.light, undefined, "nothing of the other style is left");
  const l = concepts({ name: "Atelier Nord", images: ["a", "b", "c", "d"], points: ["Cut by hand"], pain: "clothes that fall apart" }, { limit: 9 }); assert.ok(["documentary", "lookbook"].every((id) => l.some((c) => c.id === id)));
});
test("the file has chapters, exports keep them, and the pack lists them; a second render makes no sound again", { timeout: 120000 }, async () => {
  const { produce } = await import("../engine/index.mjs"), { exportPack } = await import("../engine/pack.mjs");
  fs.mkdirSync(media, { recursive: true }); ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=8", "-f", "lavfi", "-i", "sine=440:d=8", "-pix_fmt", "yuv420p", "-c:a", "aac", f("v.mp4")]);
  const film = { mood: "calm", assets: [{ role: "v", path: path.relative(ROOT, f("v.mp4")) }], scenes: [{ id: "a", type: "clip", asset: "v", dur: 3, sound: true, chapter: "Ready; steady = go #1" }, { id: "b", type: "clip", asset: "v", from: 3, dur: 3, sound: true, chapter: "Work" }] }, [brief] = filmBriefs({ film, id: "t-chapters", name: "Chapters", aspects: ["16:9"] });
  const r = await produce(brief, { quality: "preview" }); assert.ok(r.pass, JSON.stringify(r.qc)); const list = (file) => JSON.parse(run("ffprobe", ["-v", "error", "-show_chapters", "-of", "json", file]).stdout).chapters.map((c) => [Number(c.start_time), c.tags.title]), want = [[0, "Ready; steady = go #1"], [3, "Work"]];
  assert.deepEqual(list(path.join(ROOT, r.video)), want); const p = exportPack(r.projectId, { quality: "preview" }); assert.equal(fs.readFileSync(p.files.chapters, "utf8"), "0:00 Ready; steady = go #1\n0:03 Work\n"); assert.deepEqual(list(p.files.video), want);
  const parts = path.join(ROOT, ".cache", "sound", "parts"), had = fs.readdirSync(parts).sort(); brief.content.scenes[0].adjust = { light: 1.2 }; await produce(brief, { quality: "preview" }); assert.deepEqual(fs.readdirSync(parts).sort(), had);
});
test("a page that fails its check stops the drawing", { timeout: 120000 }, async () => {
  const { renderAd } = await import("../scripts/render-ad.mjs"), id = ID, page = path.join(ROOT, "projects", id, "index.html"), out = path.join(ROOT, "outputs", id); fs.rmSync(path.join(out, "preview.mp4"), { force: true });
  fs.writeFileSync(page, fs.readFileSync(page, "utf8").replace("</body>", "<script>throw new Error('broken on purpose')</script></body>")); await assert.rejects(renderAd({ project: id, quality: "preview", cache: true }), /check|broken/i);
  assert.ok(!fs.existsSync(path.join(out, "preview.mp4"))); assert.deepEqual(fs.readdirSync(out).filter((n) => /partial|\.scenes/.test(n)), [], "nothing half made is left");
});
