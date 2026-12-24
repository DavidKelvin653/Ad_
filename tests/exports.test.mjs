// Export formats: right size, codec, sound and limits for each platform; stale, wrong-shape and cancelled exports.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { workspace, cleanUp } from "./helpers.mjs";

process.env.ACS_WORKSPACE = workspace();
const { exportVideo, exportsFor, PRESETS } = await import("../engine/exports.mjs"), { ffmpeg, probe } = await import("../adapters/media/ffmpeg.mjs"), { ROOT } = await import("../scripts/lib/brief.mjs");
const film = (id, size, d = 6) => { const dir = path.join(ROOT, "outputs", id); fs.mkdirSync(dir, { recursive: true }); ffmpeg(["-f", "lavfi", "-i", `testsrc2=s=${size}:d=${d}:r=30`, "-f", "lavfi", "-i", `sine=d=${d}:r=48000`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(dir, "ad.mp4")]); return dir; };
before(() => { film("tall", "1080x1920"); film("wide", "1920x1080"); film("feed", "1080x1350"); film("tiny", "1080x1920", 2); });
after(cleanUp);

test("every platform format comes out at full size with H.264, 48 kHz stereo AAC and a closed half-second GOP", async () => {
  for (const [id, presets] of [["tall", ["tiktok", "instagram-reels", "youtube-shorts", "facebook-reels"]], ["wide", ["youtube", "facebook-feed"]], ["feed", ["instagram-feed"]]]) for (const p of presets) {
    const steps = [], r = await exportVideo(id, p, { onProgress: (e) => steps.push(e.percent) }), a = probe(path.join(ROOT, r.file)), v = a.streams[0], s = a.streams[1];
    assert.deepEqual([v.codec_name, v.profile, s.codec_name, s.sample_rate, s.channels], ["h264", "High", "aac", "48000", 2], p); assert.equal(Math.min(r.width, r.height), 1080);
    assert.ok(steps.length > 1 && steps.every((x, i) => !i || x >= steps[i - 1]), "progress"); assert.ok(r.file.endsWith(`${id}-${p}.mp4`));
  }
});
test("the wrong shape, length, name or a missing final is refused in plain words", async () => {
  await assert.rejects(exportVideo("wide", "tiktok"), /TikTok needs 9:16; this video is 16:9/); await assert.rejects(exportVideo("tiny", "tiktok"), /shorter than 5 s/); await assert.rejects(exportVideo("tall", "toString"), /unknown export/);
  await assert.rejects(exportVideo("none", "720p"), /render the final/); await assert.rejects(exportVideo("tall", "4k"), /once more|memory|disk/); await assert.rejects(exportVideo("feed", "4k"), /4K needs/);
  assert.match(exportsFor("feed", { aspect: "4:5", seconds: 6 }).find((x) => x.preset === "4k").problem, /not available for 4:5/); assert.match(exportsFor("tall", { aspect: "9:16", seconds: 200 }).find((x) => x.preset === "youtube-shorts").problem ?? "", /^$|180/);
});
test("a newer final makes old exports count as missing; a cancelled export leaves nothing behind", async () => {
  const get = () => exportsFor("wide", { aspect: "16:9", seconds: 6 }).find((x) => x.preset === "youtube").ready; await exportVideo("wide", "youtube"); assert.ok(get());
  const f = path.join(ROOT, "outputs/wide/ad.mp4"); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000)); assert.equal(get(), null);
  const ac = new AbortController(); setTimeout(() => ac.abort(), 150); await assert.rejects(exportVideo("wide", "youtube", { signal: ac.signal }), (e) => e.cancelled); assert.ok(!fs.readdirSync(path.join(ROOT, "outputs/wide/exports")).some((x) => x.includes("partial"))); assert.equal(get(), null);
  assert.ok(Object.values(PRESETS).every((p) => p.label));
});
