// Settings per computer size, the memory guard, and incremental rendering that survives moving scenes.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { tierOf, renderPlan, withMemoryGuard, watchMemory, hardwareEncoder, planArgs, uhdMemoryProblem } from "../engine/hardware.mjs";
import { sceneKeys } from "../engine/scenecache.mjs";
import { build } from "../templates/film/build.mjs";
import { validateBrief, PKG_ROOT } from "../scripts/lib/brief.mjs";
import { ffmpeg, probe } from "../adapters/media/ffmpeg.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "acs-hw-")); after(() => fs.rmSync(tmp, { recursive: true, force: true }));
test("each computer size gets settings that fit it", () => {
  assert.deepEqual([3.7, 7.6, 15.6, 31.2].map(tierOf), [4, 8, 16, 32]);
  const at = (total, free, kind) => renderPlan({ kind, cores: 8, mem: { totalGB: total, availableGB: free } });
  assert.deepEqual([at(3.7, 2), at(7.6, 5), at(15.6, 12), at(31.2, 26)].map((p) => [p.workers, p.lowMemory, p.fx]), [[1, true, "lite"], [2, false, "standard"], [3, false, "standard"], [6, false, "full"]]);
  assert.equal(at(15.6, 1.9).workers, 1, "a large computer that is busy is treated as a small one"); assert.equal(at(7.6, 0.6).enough, false); assert.equal(at(3.7, 1.5).enough, true); assert.equal(at(15.6, 12, "film").workers, 2);
  assert.deepEqual(planArgs(at(3.7, 2)), ["--workers", "1", "--low-memory-mode"]); assert.match(uhdMemoryProblem({ totalGB: 3.7, availableGB: 1.2 }), /needs about 2 GB/); assert.equal(uhdMemoryProblem({ totalGB: 3.7, availableGB: 2.4 }), null);
});
test("when memory runs out or the renderer crashes, the piece is tried again with less", async () => {
  const plan = { workers: 4, lowMemory: false }, seen = [], none = () => () => {};
  const r = await withMemoryGuard(plan, async (p) => { seen.push(p.workers + (p.lowMemory ? "L" : "")); return { code: seen.length < 4 ? 137 : 0 }; }, { watch: none }); assert.deepEqual(seen, ["4", "2", "1", "1L"]); assert.equal(r.code, 0);
  let n = 0; assert.equal((await withMemoryGuard({ workers: 1, lowMemory: true }, async () => { n++; return { code: 1 }; }, { watch: none })).code, 1); assert.equal(n, 1, "at the least, a failure is a failure");
  const why = []; await withMemoryGuard({ workers: 2 }, (p, signal) => new Promise((ok) => (p.workers === 1 ? ok({ code: 0 }) : signal.addEventListener("abort", () => ok({ code: null, cancelled: true })))), { watch: (low) => { const t = setTimeout(low, 20); return () => clearTimeout(t); }, onRetry: (x) => why.push(x.reason) }); assert.deepEqual(why, ["memory ran low"]);
  const user = new AbortController(); setTimeout(() => user.abort(), 20); let tries = 0; await withMemoryGuard({ workers: 4 }, (p, s) => new Promise((ok) => { tries++; s.addEventListener("abort", () => ok({ cancelled: true, code: null })); }), { signal: user.signal, watch: none }); assert.equal(tries, 1, "cancelled by the user: never tried again");
  let low = 0; const stop = watchMemory(() => low++, { everyMs: 5, read: () => ({ totalGB: 8, availableGB: 0.1 }) }); await new Promise((r) => setTimeout(r, 80)); stop(); assert.equal(low, 1);
});
test("a hardware encoder counts only when it encodes", () => {
  assert.equal(hardwareEncoder({ again: true, run: (a) => (a.includes("-encoders") ? { stdout: "h264_nvenc h264_qsv" } : { status: a.includes("h264_qsv") ? 0 : 1 }) }).name, "h264_qsv"); assert.equal(hardwareEncoder({ again: true, run: (a) => (a.includes("-encoders") ? { stdout: "h264_nvenc" } : { status: 1 }) }), null);
  const here = hardwareEncoder({ again: true }); assert.ok(here === null || here.name);
});
const write = (scenes, n) => { const b = validateBrief({ projectId: "k-1", category: "film", brand: { name: "A", colors: ["#0a1420", "#ffffff", "#127c8a", "#f2a24b"] }, hook: "Hi", cta: { text: "Go" }, aspectRatio: "16:9", verifiedClaims: [], content: { scenes } }), d = path.join(tmp, n), r = build(b, { media: {} }); fs.mkdirSync(d); fs.writeFileSync(path.join(d, "index.html"), r.html); fs.writeFileSync(path.join(d, "timeline.json"), JSON.stringify({ durationSeconds: b.durationSeconds, scenes: r.timeline })); return Object.fromEntries(sceneKeys(d, { quality: "final", fps: 30, chunkSeconds: 6 }).map((k) => [k.id, k.key])); };
test("moving, inserting or trimming a scene leaves the others in the cache", () => {
  const a = { id: "a", type: "title", dur: 3, lines: ["One"], seed: 1 }, b = { id: "b", type: "title", dur: 3, lines: ["Two"], seed: 2, world: "city" }, c = { id: "c", type: "cta", dur: 4, seed: 3 }, k = write([a, b, c], "1");
  const moved = write([b, a, c], "2"); assert.deepEqual([moved.a, moved.b, moved.c], [k.a, k.b, k.c]); const more = write([a, { id: "x", type: "title", dur: 2, lines: ["New"], seed: 9 }, b, c], "3"); assert.deepEqual([more.a, more.b, more.c], [k.a, k.b, k.c]);
  const trimmed = write([{ ...a, dur: 2 }, b, c], "4"); assert.notEqual(trimmed.a, k.a); assert.equal(trimmed.b, k.b); const cut = write([a, { ...b, in: "flash" }, c], "5"); assert.notEqual(cut.a, k.a, "the scene before a transition shows half of it"); assert.equal(cut.c, k.c);
  const mix = [a, { ...b, in: "dissolve" }, c], m = write(mix, "8"), other = write([{ ...a, world: "city" }, mix[1], c], "9"); assert.notEqual(other.b, m.b, "a dissolve shows the scene before it, so it follows its changes"); assert.equal(other.c, m.c); assert.equal(write([{ ...a, lines: ["Uno"] }, mix[1], c], "10").b, m.b, "words are gone before a dissolve starts");
  assert.equal(write([{ ...a, in: "dissolve" }, b, c], "11").a, k.a, "nothing comes before the first scene");
  assert.equal(write([{ ...a, id: "renamed" }, b, c], "6").renamed, k.a); assert.deepEqual(Object.keys(write([{ ...a, dur: 13 }, c], "7")), ["a.1", "a.2", "c"], "a long scene is rendered in pieces");
});
test("previews use smaller copies and leave the originals alone", () => {
  const ws = path.join(tmp, "ws"), dir = path.join(ws, "media"); fs.mkdirSync(dir, { recursive: true }); ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", path.join(dir, "v.mp4")]); ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=1200x2400", "-frames:v", "1", path.join(dir, "p.png")]); ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=300x200", "-frames:v", "1", path.join(dir, "s.png")]);
  const r = spawnSync(process.execPath, ["-e", `import(${JSON.stringify(path.join(PKG_ROOT, "engine/proxies.mjs"))}).then((m)=>console.log(JSON.stringify([m.useProxies(${JSON.stringify(dir)},768),m.useProxies(${JSON.stringify(dir)},768)])))`], { env: { ...process.env, ACS_WORKSPACE: ws }, encoding: "utf8" }), [first, second] = JSON.parse(r.stdout);
  assert.deepEqual(first.map((x) => x.file).sort(), ["p.png", "v.mp4"]); assert.deepEqual(second, []); const size = (n) => { const s = probe(path.join(dir, n)).streams[0]; return [s.width, s.height, s.nb_frames]; }; assert.deepEqual(size("v.mp4"), [768, 432, "30"]); assert.deepEqual(size("p.png").slice(0, 2), [384, 768]);
});
