// Phone clips: sideways, high dynamic range, HEVC, uneven frame rates. Colours and orientation are measured from pixels.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ffmpeg, probe, run } from "../adapters/media/ffmpeg.mjs";
import { awkward, playable } from "../engine/clips.mjs";
import { studio, cleanUp, workspace } from "./helpers.mjs";
after(cleanUp);
const dir = workspace(), f = (n) => path.join(dir, n), hevc = / libx265 /.test(run("ffmpeg", ["-hide_banner", "-encoders"]).stdout), opts = { skip: !hevc && "this FFmpeg cannot make a phone-like clip" };
/** Brightness (0-255) of the four quarters: top left, top right, bottom left, bottom right. */
const quarters = (file) => [...spawnSync("ffmpeg", ["-v", "error", "-ss", "0.5", "-i", file, "-frames:v", "1", "-vf", "scale=2:2:flags=area:out_range=pc,format=gray", "-f", "rawvideo", "-"]).stdout], near = (a, b, tol = 8) => a.every((x, i) => Math.abs(x - b[i]) <= tol);
/** Left half white, right half a grey card, as a phone stores them: 75% and 38% signal, lying on its side. */
function phone(name, trc) {
  const y = (s) => Math.round(64 + s * 876), [white, grey] = trc === "smpte2084" ? [0.58, 0.38] : [0.75, 0.38];
  ffmpeg(["-f", "lavfi", "-i", `color=c=black:s=320x180:d=2:r=30,format=yuv420p10le,geq=lum='if(lt(X,W/2),${y(white)},${y(grey)})':cb=512:cr=512`, "-f", "lavfi", "-i", "sine=frequency=3000:duration=2", "-c:v", "libx265", "-preset", "ultrafast", "-x265-params", `log-level=error:colorprim=bt2020:transfer=${trc}:colormatrix=bt2020nc`, "-tag:v", "hvc1", "-c:a", "aac", f("flat.mov")]);
  ffmpeg(["-display_rotation", "90", "-i", f("flat.mov"), "-c", "copy", f(name)]); return f(name);
}
test("phone clips become upright, with true colours, and the original stays as it was", opts, () => {
  for (const trc of ["arib-std-b67", "smpte2084"]) {
    const src = phone(`${trc}.mov`, trc), was = fs.readFileSync(src); assert.equal(awkward(src), "high dynamic range");
    const out = playable(src), v = probe(out).streams[0]; assert.deepEqual([v.codec_name, v.pix_fmt, v.width, v.height, v.color_transfer, probe(out).streams.length], ["h264", "yuv420p", 180, 320, "bt709", 1]);
    const q = quarters(out); assert.ok(near(q, [109, 109, 240, 240]), `${trc}: grey card and white were ${q}`); assert.ok(was.equals(fs.readFileSync(src))); assert.equal(playable(src), out, "made once"); assert.equal(awkward(out), null);
  }
});
test("ordinary clips are used as they are; sideways and uneven ones are not", () => {
  const src = "testsrc2=s=320x180:d=2:r=30"; ffmpeg(["-f", "lavfi", "-i", src, "-pix_fmt", "yuv420p", f("plain.mp4")]); assert.equal(playable(f("plain.mp4")), f("plain.mp4"));
  ffmpeg(["-display_rotation", "90", "-i", f("plain.mp4"), "-c", "copy", f("side.mp4")]); assert.equal(awkward(f("side.mp4")), "stored sideways");
  ffmpeg(["-f", "lavfi", "-i", src, "-vf", "select='lt(n,20)+gt(n,20)*not(mod(n,3))'", "-fps_mode", "vfr", "-pix_fmt", "yuv420p", f("uneven.mp4")]); assert.equal(awkward(f("uneven.mp4")), "uneven frame rate");
  const even = playable(f("uneven.mp4")); assert.equal(awkward(even), null); const last = Math.max(...run("ffprobe", ["-v", "error", "-show_entries", "packet=pts_time", "-of", "csv=p=0", f("uneven.mp4")]).stdout.trim().split(/\s+/).map(Number)); assert.ok(Math.abs(probe(even).format.duration - last - 1 / 30) < 0.04, "it still ends with its last picture"); // the container's own length is wrong for such files
});
test("a phone clip plays in the live picture from its plain copy; the project keeps the original", opts, async () => {
  const s = await studio(), a = await s.as("ph", ["read", "render"]), up = await a.upload("phone.mov", fs.readFileSync(phone("p.mov", "arib-std-b67"))), film = { assets: [{ role: "v", path: up.path }], scenes: [{ type: "title", dur: 4, lines: ["x"] }, { type: "clip", dur: 2, asset: "v", sound: true }] };
  assert.deepEqual([up.w, up.h], [180, 320]); const html = await (await fetch(s.base + (await a.livePreview({ film, name: "x" })).url, { headers: { authorization: `Bearer ${a.key}` } })).text(), src = /<video[^>]* src="([^"]+)"/.exec(html)[1]; assert.match(src, /\.derived\/.*\.sdr\.mp4$/);
  assert.equal((await fetch(s.base + src, { headers: { authorization: `Bearer ${a.key}` } })).status, 200); const p = await a.createFilm({ name: "Phone", film }); assert.equal(p.film.assets[0].path, up.path); assert.ok((await a.filmSound({ film, name: "x" })).url, "its sound comes from the original");
});
