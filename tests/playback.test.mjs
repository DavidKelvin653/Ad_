// The playback check must catch what a viewer would notice. Each fault is made on purpose.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { checkPlayback, flashes } from "../engine/playback.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acs-play-")), f = (n) => path.join(dir, `${n}.mp4`); after(() => fs.rmSync(dir, { recursive: true, force: true }));
const V = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"], A = ["-c:a", "aac", "-b:a", "192k"];
const make = (name, vid = "testsrc2=s=640x360:r=30:d=5", aud = "sine=440:d=5,volume=3dB,aformat=channel_layouts=stereo", extra = []) => { ffmpeg(["-f", "lavfi", "-i", vid, ...(aud ? ["-f", "lavfi", "-i", aud] : []), ...V, ...(aud ? A : []), ...extra, f(name)]); return f(name); };
const spec = { fps: 30, seconds: 5, expectAudio: true };
test("a sound film passes and is measured", async () => { const r = await checkPlayback(make("good"), spec); assert.deepEqual(r.problems, []); assert.equal(r.video.frames, 150); assert.ok(r.audio.lufs > -22 && r.audio.truePeak < -0.5); assert.equal(r.audio.phase, 1); });
const faults = {
  black: [["testsrc2=s=640x360:r=30:d=5,drawbox=t=fill:c=black:enable='between(t,2,3)'"], /black picture at 2–3/],
  silent: [[undefined, "anullsrc=d=5"], /track is silent/], nosound: [[undefined, null], /sound is missing/],
  clipped: [[undefined, "sine=440:d=5,volume=40dB,aformat=channel_layouts=stereo"], /clipping|cut flat/],
  phase: [[undefined, "sine=440:d=5,volume=3dB,aformat=channel_layouts=stereo,aeval=val(0)|-val(1)"], /cancel each other/],
  short: [["testsrc2=s=640x360:r=30:d=4"], /120 frames, expected 150/], late: [[undefined, "sine=440:d=4,volume=3dB,aformat=channel_layouts=stereo"], /end \d+ ms apart/],
  strobe: [["color=white:s=640x360:r=30:d=5,geq=lum='if(lt(mod(N,6),3),235,16)':cb=128:cr=128"], /flashes within one second/],
};
for (const [name, [args, re]] of Object.entries(faults)) test(`catches: ${name}`, async () => { const r = await checkPlayback(make(name, ...args), spec); assert.equal(r.pass, false); assert.match(r.problems.join("; "), re); });
test("catches: damaged data in the middle, uneven frame times", async () => {
  const good = make("whole"), b = fs.readFileSync(good), hole = f("hole"); b.fill(0x55, Math.floor(b.length * 0.4), Math.floor(b.length * 0.45)); fs.writeFileSync(hole, b); assert.equal((await checkPlayback(hole, spec)).pass, false);
  const gap = make("gap", "testsrc2=s=640x360:r=30:d=5,select='not(between(n,60,66))'", undefined, ["-fps_mode", "passthrough"]); assert.match((await checkPlayback(gap, spec)).problems.join("; "), /uneven/);
});
test("a still picture is noted, a slow fade is not a flash", async () => {
  const r = await checkPlayback(make("still", "testsrc2=s=640x360:r=30:d=9,loop=loop=140:size=1:start=20,trim=end=9", "sine=440:d=9,volume=3dB,aformat=channel_layouts=stereo"), { fps: 30, seconds: 9 }); assert.match(r.notes.join("; "), /stands still/);
  assert.equal(flashes(Array.from({ length: 90 }, (_, i) => 16 + 2 * i), 30), 0); assert.equal(flashes([16, 200, 16, 200, 16, 200, 16, 200, 16], 30), 4);
});
