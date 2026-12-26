// Faces: narrower formats keep them in view, words stay off them, and what was set by hand stays. The faces here are given, not looked for.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { voicePython, hearPython } from "../scripts/lib/tools.mjs";
import { faces, follow, clear, placeAll } from "../engine/faces.mjs";
import { editByPrompt } from "../app/prompt.mjs";
import { cleanUp, workspace } from "./helpers.mjs";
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
