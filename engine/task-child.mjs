// The other end of runTask(): one task per process, then exit.
import fs from "node:fs";
import path from "node:path";

const ac = new AbortController();
const TASKS = {
  setupStatus: async () => (await import("./setup.mjs")).setupStatus(),
  setupInstall: async ({ part }, ctx) => (await import("./setup.mjs")).installPart(part, ctx),
  produce: async ({ brief, opts }, ctx) => (await import("./index.mjs")).produce(brief, { ...opts, ...ctx }),
  export: async (a, ctx) => (await import("./exports.mjs")).exportVideo(a.projectId, a.preset, { ...a.opts, ...ctx }),
  briefs: async (a) => (await import("./screen.mjs")).screenBriefs(a),
  speak: async ({ text, voice, tone, take }) => { const v = await import("../adapters/voice/voice.mjs"), { key, seconds } = v.speak(v.spoken(text), { voiceId: voice, tone, take }); return { key, seconds }; },
  filmSound: async ({ brief }) => (await import("./soundtrack.mjs")).filmSound(brief),
  film: async ({ live, ...a }) => {
    const briefs = (await import("./film.mjs")).filmBriefs(a); if (!live) return { briefs };
    const { withShoots } = await import("./shoot.mjs"); for (const [i, b] of briefs.entries()) briefs[i] = await withShoots(b, { stills: true }); // shoots that are done already, or their test picture
    const { playable } = await import("./clips.mjs"), { ROOT } = await import("../scripts/lib/brief.mjs"); // what a browser can play
    for (const b of briefs) for (const x of b.assets) if (/\.(mp4|mov|webm)$/i.test(x.path)) x.path = path.relative(ROOT, playable(path.join(ROOT, x.path))).split(path.sep).join("/");
    return { briefs };
  },
  shootTest: async ({ brief, scene }, ctx) => (await import("./shoot.mjs")).testPicture(brief, scene, ctx),
  filmPrompt: async (a) => (await import("./prompt.mjs")).promptFilm(a),
  pack: async ({ id, quality }) => {
    const { exportPack } = await import("./pack.mjs"), { ROOT } = await import("../scripts/lib/brief.mjs");
    const rel = (f) => path.relative(ROOT, f).split(path.sep).join("/"), out = exportPack(id, { quality });
    return { dir: rel(out.dir), files: Object.fromEntries(Object.entries(out.files).map(([k, f]) => [k, rel(f)])), manifest: out.manifest };
  },
  // what an uploaded file is: dimensions, idle time, palette, 3D parts
  analyse: async ({ file, kind }) => {
    if (kind === "model") {
      const g = (await import("../adapters/media/glb.mjs")).inspectGlb(file);
      if (g.problems.length) throw new Error(g.problems.join("; "));
      return { parts: g.parts.map((x) => x.name), triangles: g.triangles, copyright: g.copyright };
    }
    if (kind === "audio") {
      const { probe } = await import("../adapters/media/ffmpeg.mjs"), p = probe(file); if (!p.streams.some((s) => s.codec_type === "audio") || !(p.format.duration > 0)) throw new Error("there is no sound in it");
      return { duration: +Number(p.format.duration).toFixed(2) };
    }
    const m = await import("../adapters/media/analyze.mjs");
    if (kind === "video") {
      const a = m.analyzeVideo((await import("./clips.mjs")).normaliseVideo(file));
      return { w: a.w, h: a.h, duration: +a.duration.toFixed(2), idleSeconds: +a.idle.reduce((x, [s, e]) => x + e - s, 0).toFixed(1) };
    }
    const a = m.analyzeImage(file);
    return { w: a.w, h: a.h, palette: m.brandPalette([a.palette]) };
  },
  // a video made by a render provider: check it like our own, and keep the previous final if it is not good enough
  accept: async ({ brief, file }) => {
    const { createAd, verifyAd, ROOT } = await import("./index.mjs");
    const id = brief.projectId, dir = path.join(ROOT, "outputs", id), src = path.join(ROOT, "briefs", "generated", `${id}.json`);
    fs.mkdirSync(path.dirname(src), { recursive: true });
    fs.writeFileSync(src, JSON.stringify(brief, null, 2));
    await createAd({ briefPath: src, force: true, quiet: true });
    const final = path.join(dir, "ad.mp4"), old = `${final}.previous`;
    if (fs.existsSync(final)) fs.renameSync(final, old);
    fs.renameSync(file, final);
    if (!(await verifyAd({ project: id, quality: "final" })).pass) { fs.rmSync(final); if (fs.existsSync(old)) fs.renameSync(old, final); throw new Error("the provider's video failed quality checks"); }
    fs.rmSync(old, { force: true });
    const { ffmpeg, durationOf } = await import("../adapters/media/ffmpeg.mjs");
    ffmpeg(["-ss", String(Math.max(0, durationOf(final) - 1.2)), "-i", final, "-frames:v", "1", "-q:v", "3", path.join(dir, "poster.jpg")]);
    fs.writeFileSync(path.join(dir, "final-brief.json"), JSON.stringify(brief));
    return { projectId: id, quality: "final", pass: true, video: `outputs/${id}/ad.mp4` };
  },
  // used by the tests: a stubborn task that ignores the polite request
  hang: () => { const until = Date.now() + 60000; while (Date.now() < until); },
};

process.on("SIGINT", () => {}); // Ctrl-C reaches the whole terminal group; the server decides how its tasks end
process.on("disconnect", () => { ac.abort(); setTimeout(() => process.exit(1), 10000).unref(); });
const say = (m) => new Promise((r) => (process.connected ? process.send(m, () => r()) : r()));
process.on("message", async (m) => {
  if (m.abort) return ac.abort();
  try {
    const result = await TASKS[m.name](m.args, { signal: ac.signal, onProgress: (progress) => { say({ progress }); } });
    await say({ result: result ?? null });
  } catch (e) { await say({ error: { message: e.message, problems: e.problems, cancelled: !!e.cancelled, final: !!e.final, status: e.status } }); }
  process.exit(0);
});
