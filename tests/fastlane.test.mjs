// The fast lane for footage: the same frames as the normal renderer makes, and a clear "no" for everything it cannot draw exactly.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ffmpeg, probe, run } from "../adapters/media/ffmpeg.mjs";
import { cropMoves, cropPlan, fastLane, plainFootage } from "../engine/fastlane.mjs";
import { sceneKeys, renderWithSceneCache } from "../engine/scenecache.mjs";
import { filmBriefs } from "../engine/film.mjs";
import { createAd } from "../scripts/create-ad.mjs";
import { hyperframesStream } from "../scripts/lib/hf.mjs";
import { ROOT } from "../scripts/lib/brief.mjs";

const id = "t-lane-9x16", dir = path.join(ROOT, "projects", id), media = path.join(ROOT, "assets", "user", "t-lane"), tenant = `t-lane-${process.pid}`, out = (n) => path.join(media, n);
after(() => { for (const d of [dir, media, path.join(ROOT, ".cache", "scenes", tenant)]) fs.rmSync(d, { recursive: true, force: true }); });

test("the crop covers the frame, stays inside the footage and lands where the page puts it", () => {
  const wide = { w: 1920, h: 1080 }, tall = { width: 1080, height: 1920 };
  for (const [look, size] of [[wide, tall], [wide, { width: 1920, height: 1080 }], [{ w: 1080, h: 1920 }, { width: 1080, height: 1080 }], [{ w: 853, h: 480 }, tall]]) for (const at of [0, 12.5, 50, 88, 100]) {
    const c = cropPlan(look, size, [[at, 50]]), [w, h, x, y] = c.part, k = Math.max(size.width / look.w, size.height / look.h);
    assert.ok(x >= 0 && y >= 0 && x + w <= look.w && y + h <= look.h && c.x[0] >= 0 && c.y >= 0 && c.x[0] + size.width <= c.to[0] && c.y + size.height <= c.to[1], JSON.stringify([look, size, at, c]));
    assert.ok(Math.abs(x * k + c.x[0] - ((look.w * k - size.width) * at) / 100) <= 2, `off by more than two pixels: ${JSON.stringify([look, size, at, c])}`);
  }
  const c = cropPlan(wide, tall, [[20, 50], [20, 50], [30, 50], [30, 50]]); assert.ok(c.moves); assert.equal(cropMoves(c.x, 30).split("\n").length, 2, "one line per change");
  assert.equal(cropPlan(wide, tall, [[20, 50], [20, 50]]).moves, false);
});

test("footage and words come out as the normal renderer makes them, and join with its pieces", async () => {
  fs.mkdirSync(media, { recursive: true });
  // sped-up footage of another frame rate is rounded twice by the normal renderer and once here, so that scene has footage of the film's own rate
  for (const [n, fps] of [["a", 25], ["b", 30]]) ffmpeg(["-f", "lavfi", "-i", `testsrc2=s=1280x720:r=${fps}:d=6`, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-crf", "12", "-colorspace", "bt709", out(`${n}.mp4`)]);
  const clip = (x) => ({ type: "clip", asset: "v", dur: 1.5, ...x });
  const [b] = filmBriefs({ film: { mood: "none", assets: ["a", "b"].map((n) => ({ role: n === "a" ? "v" : "w", path: path.relative(ROOT, out(`${n}.mp4`)) })), scenes: [clip({ id: "a", focus: 20, subs: [{ from: 0.2, to: 1.4, text: "Two words" }] }), clip({ id: "b", asset: "w", from: 1.7, rate: 1.5, focus: 70 }), clip({ id: "c", from: 4, dur: 1 }), clip({ id: "d", from: 1, dur: 1, in: "fade" })] }, id: "t-lane", name: "T", aspects: ["9:16"] });
  fs.writeFileSync(out("brief.json"), JSON.stringify(b)); await createAd({ briefPath: out("brief.json"), id, force: true, quiet: true });
  const keys = sceneKeys(dir, { quality: "final", fps: 30 }), lane = fastLane({ dir, quality: "final", fps: 30, maxrate: "16M" });
  try {
    const got = {}; for (const k of keys) got[k.id] = await lane.piece(k, out(`piece-${k.id}.mp4`));
    assert.ok(got.a.ok && got.b.ok, JSON.stringify(got)); assert.ok(got.a.pictures > 3 && got.a.pictures < 45); assert.ok(got.b.pictures <= 2, "only the end of the caption before it lies on this clip");
    assert.match(got.c.why, /fades/); assert.match(got.d.why, /fades/); // c fades out into d
    // the first two scenes once more by the normal renderer
    const r = await hyperframesStream(["render", "--start", "0", "--end", "3", "--output", out("slow.mp4"), "--fps", "30", "--quality", "delivery", "--max-bitrate", "16M", "--workers", "2"], { cwd: dir }); assert.equal(r.code, 0);
    for (const [k, from] of [["a", 0], ["b", 45]]) {
      const s = run("ffmpeg", ["-hide_banner", "-i", out(`piece-${k}.mp4`), "-i", out("slow.mp4"), "-lavfi", `[1:v]select='gte(n,${from})*lt(n,${from + 45})',setpts=N/30/TB[s];[0:v]setpts=N/30/TB[f];[f][s]ssim=stats_file=-`, "-f", "null", "-"]), all = [...s.stdout.matchAll(/All:([\d.]+)/g)].map((m) => Number(m[1]));
      assert.equal(all.length, 45); assert.ok(Math.min(...all) > 0.94, `scene ${k}: the least alike frame has ${Math.min(...all)}`);
    }
    // pieces of both kinds in one film: every frame there, in time
    const stats = await renderWithSceneCache({ dir, out: out("film.mp4"), audio: null, quality: "final", fps: 30, tenant, lane, renderArgs: ["--quality", "delivery", "--max-bitrate", "16M", "--workers", "2"], renderRange: (args, cwd) => hyperframesStream(args, { cwd }) });
    assert.deepEqual([stats.fast, stats.misses], [["a", "b"], ["a", "b", "c", "d"]]);
    const v = probe(out("film.mp4")).streams[0]; assert.equal(Number(v.nb_frames), 150); assert.ok(Math.abs(Number(v.duration) - 5) < 0.02, `${v.duration} s`); assert.equal(v.color_space, "bt709");
  } finally { await lane.close(); }
});

test("special footage and other pages are left to the normal renderer", async () => {
  fs.mkdirSync(media, { recursive: true }); const make = (n, ...a) => { ffmpeg(["-f", "lavfi", "-i", "color=c=gray:s=320x180:d=0.2:r=30", ...a, out(n)]); return plainFootage(out(n)); };
  assert.equal(make("deep.mkv", "-pix_fmt", "yuv420p10le", "-c:v", "ffv1"), null); assert.equal(make("odd.mp4", "-vf", "setsar=2", "-pix_fmt", "yuv420p"), null); assert.equal(make("small.mp4", "-pix_fmt", "yuv420p").matrix, "bt601");
  const lane = fastLane({ dir, quality: "uhd", fps: 30 }); assert.equal((await lane.piece({ scene: "a", f0: 0, f1: 9 }, out("x.mp4"))).ok, false); await lane.close();
});
