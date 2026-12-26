// Faces: narrower formats keep them in view, words stay off them, and what was set by hand stays. The faces here are given, not looked for.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { voicePython, hearPython } from "../scripts/lib/tools.mjs";
import { faces, follow, walk, walkAt, clear, placeAll } from "../engine/faces.mjs";
import { editByPrompt } from "../app/prompt.mjs";
import { cleanUp, workspace } from "./helpers.mjs";
import { filmBriefs } from "../engine/film.mjs";
import { build } from "../templates/film/build.mjs";
import { validateBrief } from "../scripts/lib/brief.mjs";
after(cleanUp);
const look = (...l) => ({ w: 1920, h: 1080, frames: Array(4).fill(l.map(([x, y, w, h]) => ({ x, y, w, h }))) }), left = look([0.1, 0.3, 0.12, 0.28]), right = look([0.75, 0.3, 0.12, 0.28]), two = look([0.08, 0.34, 0.12, 0.25], [0.63, 0.25, 0.14, 0.29]), s = { type: "clip", lines: ["Plan your", "week"] };

test("a vertical cut follows the face; two people who do not fit give the larger one; nobody, or nothing cut off, changes nothing", () => {
  assert.equal(follow(left, "16:9"), null); assert.equal(follow(look(), "9:16"), null); assert.ok(follow(left, "9:16") < 5); assert.ok(follow(right, "9:16") > 90);
  const v = (9 / 16) / (16 / 9), at = follow(two, "9:16") / 100 * (1 - v); assert.ok(at < 0.63 && at + v > 0.77, "the larger face is whole"); assert.equal(follow({ ...left, frames: [...left.frames, ...Array(12).fill([])] }, "9:16"), null, "someone passing by for a moment does not lead");
});
test("words go where no face is, in every format", () => {
  assert.equal(clear(s, left, "16:9"), "right"); assert.equal(clear(s, right, "16:9"), "left"); assert.equal(clear({ ...s, adjust: { flip: "side" } }, left, "16:9"), "left", "mirrored"); const high = look([0.44, 0.08, 0.12, 0.2]); assert.equal(clear(s, high, "9:16", 50), "lower"); assert.equal(clear(s, high, "1:1", 50), "lower"); const close = look([0.56, 0.27, 0.14, 0.3]); assert.equal(clear(s, close, "9:16", follow(close, "9:16")), "left", "a little hair rather than the chin"); assert.notEqual(clear(s, high, "1:1", 50, { captions: true }), "lower", "captions are there");
});
test("what is set by hand stays, and sentences hand it back", async () => {
  const film = { assets: [{ role: "v", path: "a.mp4" }], scenes: [{ id: "a", type: "clip", asset: "v", dur: 4, focus: 20, align: "center", lines: ["Hi"] }] }; assert.deepEqual(placeAll(film.scenes, { v: "/nowhere.mp4" }, "9:16"), film.scenes);
  assert.equal((await editByPrompt(film, "Keep my face in view")).film.scenes[0].focus, undefined); const r = await editByPrompt(film, "Keep the words off my face"); assert.deepEqual([r.film.scenes[0].align, r.film.scenes[0].focus], [undefined, 20]); assert.equal((await editByPrompt(film, "Remove the text")).film.scenes[0].align, "center");
});
test("a clip without anyone is left as it was, and scenes that run on are framed alike", { skip: !voicePython() && !hearPython() && "needs the Python of the voices" }, () => {
  const file = path.join(workspace(), "empty.mp4"); ffmpeg(["-f", "lavfi", "-i", "gradients=s=640x360:r=30:d=4:c0=0x334455:c1=0x99aabb", "-pix_fmt", "yuv420p", file]); assert.ok(faces(file, 0, 2).frames.length >= 3); assert.ok(faces(file, 0, 2).frames.every((l) => !l.length));
  const run = [{ type: "clip", asset: "v", from: 0, dur: 1, lines: ["A"] }, { type: "image", asset: "p", still: true, dur: 1 }, { type: "clip", asset: "v", from: 1, dur: 1 }]; assert.deepEqual(placeAll(run, { v: file, p: file }, "9:16"), run); const led = placeAll([run[0], run[1], { ...run[2], focus: 80 }], { v: file, p: file }, "9:16"); assert.deepEqual(led.map((x) => x.focus), [80, 80, 80]);
});

const going = (xs, more = () => []) => ({ w: 1920, h: 1080, frames: xs.map((x, i) => [...(x == null ? [] : [{ x: x - 0.05, y: 0.3, w: 0.1, h: 0.2 }]), ...more(i)]), times: xs.map((_, i) => +(10 + (i + 0.5) / 3).toFixed(3)) }), v = (9 / 16) / (16 / 9), span = (from, to, n) => Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1)), shows = (keys, t, x) => { const a = (walkAt(keys, t) / 100) * (1 - v); return x - 0.04 > a && x + 0.04 < a + v; };
test("the picture walks along: softly, never losing the face, and stands still for someone who only sways", () => {
  const xs = [...Array(6).fill(0.2), ...span(0.2, 0.8, 15), ...Array(6).fill(0.8)], l = going(xs), keys = walk(l, "9:16"); xs.forEach((x, i) => assert.ok(shows(keys, l.times[i], x), `in view at ${l.times[i]}`));
  const steps = Array.from({ length: 260 }, (_, i) => walkAt(keys, 10.2 + i / 30)).map((x, i, a) => (i ? x - a[i - 1] : 0)); assert.ok(steps.every((d) => d > -0.05 && d < 1), "one way, at an even pace"); assert.ok(steps.every((d, i) => !i || Math.abs(d - steps[i - 1]) < 0.2), "no jerks");
  assert.equal(walk(going(xs.map((_, i) => 0.5 + 0.03 * Math.sin(i))), "9:16"), null, "swaying"); assert.equal(walk(l, "16:9"), null); assert.equal(walk(going(xs.map((_, i) => (i === 9 ? 0.9 : 0.5))), "9:16"), null, "one wrong look"); assert.ok(shows(walk(going(xs.map((x, i) => (i % 5 === 2 ? null : x))), "9:16"), 14.5, xs[13]), "moments without a face are bridged");
});
test("a cut in the footage is a jump at that moment, and of two people it stays with the one it began with", () => {
  const xs = [...Array(9).fill(0.2), ...Array(9).fill(0.8)], cut = walk(going(xs), "9:16", (a, b) => [12.97].filter((c) => c > a - 0.1 && c < b + 0.1)); assert.ok(walkAt(cut, 12.96) < 10 && walkAt(cut, 12.98) > 90); const pan = walkAt(walk(going(xs), "9:16"), 13); assert.ok(pan > 20 && pan < 80, "without a cut it glides");
  const a = [...span(0.3, 0.7, 15)], l = going(a, (i) => (i > 7 ? [{ x: 0.02, y: 0.3, w: 0.11, h: 0.22 }] : [])), keys = walk(l, "9:16"); a.forEach((x, i) => assert.ok(shows(keys, l.times[i], x)));
});
test("scenes cut from one walk go on where the last one stopped, at any speed; the words follow the moving picture", async () => {
  fs.mkdirSync("assets/user", { recursive: true }); const own = "assets/user/t-walk-plain.mp4"; ffmpeg(["-f", "lavfi", "-i", "color=c=gray:s=640x360:r=30:d=8", "-pix_fmt", "yuv420p", own]);
  try {
    const keys = [[0, 10], [4, 90], [8, 50]], film = { mood: "none", assets: [{ role: "v", path: own }], scenes: [{ id: "a", type: "clip", asset: "v", from: 0, dur: 2, walk: keys }, { id: "b", type: "clip", asset: "v", from: 2, dur: 2, rate: 2, in: "dissolve", walk: keys }, { id: "c", type: "cta", dur: 4 }] };
    const [brief] = filmBriefs({ film, id: "t-walk", name: "Walk", colors: ["#111111", "#FFFFFF", "#FF0000", "#00FF00"], aspects: ["9:16"] }), b = validateBrief(structuredClone(brief)), { html } = build(b, { media: b._media, sizes: {}, captions: [], audio: null });
    const [a, z] = [...html.matchAll(/data-film='([^']+)'/g)].map((m) => JSON.parse(m[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&"))); assert.deepEqual(a.walk, [[0, 10], [2, 50]]); assert.deepEqual(z.walk, [[0, 50], [1, 90], [2, 70]]); assert.deepEqual(z.walked[0], [0, 50], "the old scene goes on under a dissolve");
  } finally { fs.rmSync(own, { force: true }); }
  const l = going([...Array(6).fill(0.2), ...span(0.2, 0.8, 12)]), keys = walk(l, "9:16"); for (const f of l.frames.flat()) f.y = 0.1; assert.equal(clear(s, l, "9:16", keys), "lower", "the face stays in the middle, high up");
  for (const [say, steady] of [["Don't follow me", true], ["Follow me as I walk", undefined]]) assert.equal((await editByPrompt({ assets: [{ role: "v", path: "a.mp4" }], scenes: [{ id: "a", type: "clip", asset: "v", dur: 4, steady: steady ? undefined : true }] }, say)).film.scenes[0].steady, steady, say);
});
