#!/usr/bin/env node
// Render a project to MP4 with the local HyperFrames renderer.
//   npm run ad:render -- --project demo-motion-01 --quality preview|final [--workers 2] [--skip-check]
// preview: half-resolution copy of the composition, draft encoder settings -> outputs/<id>/preview.mp4
// final:   full resolution -> outputs/<id>/ad.mp4 (written to a temp file, then swapped in)
import fs from "node:fs";
import crypto from "node:crypto";
import { renderWithSceneCache } from "../engine/scenecache.mjs";
import { fastLane } from "../engine/fastlane.mjs";
import path from "node:path";
import os from "node:os";
import { parseArgs } from "node:util";
import { ROOT, PKG_ROOT } from "./lib/brief.mjs";
import { hyperframesStream } from "./lib/hf.mjs";
import { renderPlan, planArgs, withMemoryGuard, hardwareEncoder, wantsHardware } from "../engine/hardware.mjs";
import { chapters, open } from "../app/timeline.mjs";
import { useProxies } from "../engine/proxies.mjs";
import { probe, ffmpeg, run } from "../adapters/media/ffmpeg.mjs";

function versions() {
  const pkg = (p) => JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "node_modules", p, "package.json"), "utf8")).version;
  let ff = "unknown";
  try {
    ff = run("ffmpeg", ["-version"]).stdout.split("\n")[0];
  } catch {}
  return { hyperframes: pkg("hyperframes"), node: process.version, ffmpeg: ff, platform: `${os.platform()} ${os.arch()}`, cpus: os.cpus().length, memoryGB: +(os.totalmem() / 2 ** 30).toFixed(1) };
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name === ".hyperframes" || e.name === "renders") continue;
    const a = path.join(src, e.name), b = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

/** Halve the canvas of a generated composition (layout is in container units, so it scales). */
function halveCanvas(dir) {
  const f = path.join(dir, "index.html");
  let html = fs.readFileSync(f, "utf8");
  const m = html.match(/data-width="(\d+)" data-height="(\d+)"/);
  if (!m) throw new Error("preview: could not find the canvas size in index.html");
  const [w, h] = [+m[1], +m[2]];
  const [w2, h2] = [Math.round(w / 2 / 2) * 2, Math.round(h / 2 / 2) * 2];
  html = html
    .replaceAll(`data-width="${w}" data-height="${h}"`, `data-width="${w2}" data-height="${h2}"`)
    .replace(`content="width=${w}, height=${h}"`, `content="width=${w2}, height=${h2}"`)
    .replace(`html,body{width:${w}px;height:${h}px;`, `html,body{width:${w2}px;height:${h2}px;`);
  fs.writeFileSync(f, html);
  return { w: w2, h: h2 };
}

/** File name per quality. `uhd` is a real 4K render (twice the pixels each way), not an enlarged 1080p file. */
export const OUTPUT = { preview: "preview.mp4", final: "ad.mp4", uhd: "ad-4k.mp4" };
export const UHD = { "16:9": "landscape-4k", "9:16": "portrait-4k", "1:1": "square-4k" }; // sizes the renderer offers; none for 4:5

export async function renderAd(o) {
  try { return await render(o); } catch (e) {
    // running out of time is a failure, not something the user asked for
    if (e.cancelled && !o.signal?.aborted && o.timeoutMs) throw Object.assign(new Error(`render stopped: over the ${Math.round(o.timeoutMs / 1000)} s limit`), { final: true });
    throw e;
  }
}
async function render({ project, quality = "preview", workers, skipCheck = false, cache = false, signal, timeoutMs, tenant, onProgress = () => {} }) {
  // cancellation and a hard time limit share one signal
  const signals = [signal, timeoutMs ? AbortSignal.timeout(timeoutMs) : null].filter(Boolean);
  const halt = new AbortController(), sig = AbortSignal.any([...signals, halt.signal]); // `halt`: the check found an error while the film was being drawn
  let checking = null, checkError = null;
  const projDir = path.join(ROOT, "projects", project);
  if (!fs.existsSync(path.join(projDir, "index.html"))) throw new Error(`projects/${project}/index.html not found. Run ad:create first.`);
  if (!OUTPUT[quality]) throw new Error("--quality must be preview, final or uhd");
  const outDir = path.join(ROOT, "outputs", project);
  fs.mkdirSync(outDir, { recursive: true });
  const brief = JSON.parse(fs.readFileSync(path.join(projDir, "brief.json"), "utf8"));
  const errors = [];
  if (quality === "uhd" && !UHD[brief.aspectRatio]) throw Object.assign(new Error(`the renderer has no 4K size for ${brief.aspectRatio}`), { final: true });

  let workDir = projDir;
  const cleanup = [];
  try {
  if (quality === "preview") {
    workDir = path.join(os.tmpdir(), `acs-preview-${project}-${process.pid}`);
    fs.rmSync(workDir, { recursive: true, force: true });
    copyDir(projDir, workDir);
    const half = halveCanvas(workDir);
    // room for a 1.6x zoom into a picture before a preview looks soft
    const small = useProxies(path.join(workDir, "assets", "media"), Math.round((Math.max(half.w, half.h) * 1.6) / 2) * 2);
    if (small.length) console.log(`• preview uses smaller copies of ${small.length} media file${small.length > 1 ? "s" : ""} (${(small.reduce((s, x) => s + x.before, 0) / 1e6).toFixed(1)} → ${(small.reduce((s, x) => s + x.after, 0) / 1e6).toFixed(1)} MB)`);
    cleanup.push(workDir);
  }

  // 1) HyperFrames check (lint + layout + runtime). Errors stop the render.
  let check = null;
  // a composition that already passed the check (same HTML, same renderer) is not checked again
  const checkKey = crypto.createHash("sha256").update(fs.readFileSync(path.join(workDir, "index.html"))).update(versions().hyperframes || "").digest("hex");
  const checkMemo = path.join(ROOT, ".cache", "checks", `${checkKey}.json`);
  if (!skipCheck && fs.existsSync(checkMemo)) { skipCheck = true; check = JSON.parse(fs.readFileSync(checkMemo, "utf8")); console.log(`• check ${project}: unchanged since last pass (cached)`); }
  const runCheck = async () => {
    // what the check found wrong; none although it failed means the check itself broke off (a busy computer), so it runs once more
    const wrong = (c) => Object.entries(c || {}).flatMap(([k, v]) => (Array.isArray(v?.findings) ? v.findings.filter((f) => f.severity === "error").map((f) => `${k}: ${f.message || f.code || "error"}`) : []));
    for (let go = 1; go <= 2; go++) {
      // the "craft" pass only gives advice and took two thirds of the time; stills, black and silence are measured in the finished file (engine/playback.mjs)
      const r = await hyperframesStream(["check", "--json", "--no-craft"], { cwd: workDir, signal: sig });
      if (r.cancelled) throw Object.assign(new Error("render cancelled"), { cancelled: true });
      try { check = JSON.parse(r.stdout); } catch { check = { ok: r.code === 0, raw: `${r.stdout || ""}${r.output || ""}`.slice(-2000) }; }
      if (check.ok || wrong(check).length) break;
      if (go === 1) console.log("  the check stopped without naming a problem; running it once more");
    }
    fs.writeFileSync(path.join(outDir, `check-${quality}.json`), JSON.stringify(check, null, 2));
    const n = (k) => (check?.[k]?.findings || []).filter((f) => f.severity === "error").length;
    const errCount = ["lint", "runtime", "layout"].reduce((s, k) => s + n(k), 0);
    console.log(`  check ok=${check.ok} errors=${errCount}`);
    if (!check.ok) throw new Error(`hyperframes check failed for ${project}${wrong(check).length ? ` (${wrong(check).slice(0, 3).join("; ").slice(0, 400)})` : " without naming a problem"}; see outputs/${project}/check-${quality}.json`);
    fs.mkdirSync(path.dirname(checkMemo), { recursive: true });
    fs.writeFileSync(checkMemo, JSON.stringify({ ok: true, at: new Date().toISOString() }));
  };

  // 2) Render to a temp name, then move into place (a failed render never clobbers a good file)
  const name = OUTPUT[quality];
  const finalPath = path.join(outDir, name);
  const tmpPath = path.join(outDir, `.${name}.partial.mp4`);
  // the renderer keeps its own working folder next to that name, and leaves it behind when it is killed
  const partials = () => fs.readdirSync(outDir).filter((f) => f === `.${name}.partial.mp4` || f.startsWith(`..${name}.partial.hf-transaction-`)).map((f) => path.join(outDir, f));
  for (const f of partials()) fs.rmSync(f, { recursive: true, force: true });
  cleanup.push(partials);
  const fps = brief.render?.fps || 30;
  const common = ["--quality", quality === "preview" ? "draft" : "delivery", "--strict", ...(quality === "uhd" ? ["--resolution", UHD[brief.aspectRatio]] : [])];
  // settings that fit this computer, checked again before every piece; a crash or a memory shortage means fewer workers
  const kind = quality === "uhd" ? "uhd" : ["film", "model-3d"].includes(brief.category) ? "film" : "page", first = renderPlan({ kind }), retries = [], hw = wantsHardware(brief) && hardwareEncoder();
  // film grain is noise, and a quality target alone spends 60 Mbit/s on keeping it
  const cap = brief.category === "film" && !hw && { final: "16M", uhd: "50M" }[quality]; if (cap) common.push("--max-bitrate", cap);
  let ceiling = workers ? Number(workers) : first.workers, frugal = false;
  const guarded = async (args, cwd, onPct, logFile) => {
    const now = renderPlan({ kind }), start = { ...now, workers: workers ? ceiling : Math.min(ceiling, now.workers), lowMemory: frugal || (workers && ceiling > 1 ? false : now.lowMemory) };
    return withMemoryGuard(start, (p, s) => hyperframesStream([...args, ...planArgs(p), ...(hw ? ["--gpu"] : [])], { cwd, logFile, signal: s, onProgress: onPct }), { signal: sig, onRetry: (x) => { ceiling = x.to.workers; frugal = x.to.lowMemory; retries.push(`${x.reason}: ${x.from.workers} → ${x.to.workers} worker${x.to.workers > 1 ? "s" : ""}`); console.log(`  ! ${retries.at(-1)}`); } });
  };
  if (!skipCheck) {
    console.log(`• check ${project}`);
    onProgress({ step: "check", percent: 0 });
    // with memory to spare the film is drawn meanwhile; an error stops the drawing. A small computer does one thing at a time
    if (first.workers > 1 && !first.lowMemory && process.env.ACS_CHECK_FIRST !== "1") checking = runCheck().catch((e) => { checkError = e; halt.abort(); });
    else await runCheck();
  }
  console.log(`• render ${project} (${quality}${cache ? ", scene cache" : ""}) ...`);
  const t0 = Date.now();
  let sceneStats = null;
  onProgress({ step: "render", percent: 0 });
  const rendering = (percent) => onProgress({ step: "render", percent });
  if (cache) {
    const logFile = path.join(outDir, `render-${quality}.log`);
    // footage that fills the frame does not need photographing frame by frame (docs/HARDWARE.md); ACS_FAST_FOOTAGE=off turns it off
    const lane = !hw && process.env.ACS_FAST_FOOTAGE !== "off" ? fastLane({ dir: workDir, quality, fps, maxrate: cap, signal: sig }) : null;
    try { sceneStats = await renderWithSceneCache({ lane,
      dir: workDir, out: tmpPath, quality, fps, renderArgs: common, chunkSeconds: first.chunkSeconds, encoder: hw ? hw.name : cap ? `cpu-${cap}` : "cpu", tenant, signal: sig, onProgress: rendering,
      audio: fs.existsSync(path.join(workDir, "assets/audio/soundtrack.wav")) ? path.join(workDir, "assets/audio/soundtrack.wav") : null,
      renderRange: (args, cwd, onPct) => guarded(args, cwd, onPct, logFile),
    }); } finally { await lane?.close(); }
    console.log(`  scenes: ${sceneStats.hits.length} reused, ${sceneStats.misses.length} rendered${sceneStats.misses.length ? ` (${sceneStats.misses.join(", ")})` : ""}${sceneStats.fast.length ? `, ${sceneStats.fast.length} of them the short way` : ""}`);
  } else {
    const res = await guarded(["render", "--output", tmpPath, "--fps", String(fps), ...common], workDir, rendering, path.join(outDir, `render-${quality}.log`));
    if (res.cancelled) throw Object.assign(new Error(timeoutMs && !signal?.aborted ? `render stopped: over the ${Math.round(timeoutMs / 1000)} s limit` : "render cancelled"), { cancelled: true });
    if (res.code !== 0 || !fs.existsSync(tmpPath)) {
      errors.push(`render exited ${res.code}`);
      throw new Error(`render failed (exit ${res.code}); log: outputs/${project}/render-${quality}.log`);
    }
  }
  const elapsed = (Date.now() - t0) / 1000;
  await checking; if (checkError) throw checkError;

  // 3) Web-friendly faststart without re-encoding (stream copy) if moov is not already first
  const parts = brief.category === "film" ? chapters(open(brief.content)) : [];
  if (parts.length > 1) { // chapters inside the file: players show them, and every export keeps them
    const note = tmpPath + ".txt", named = tmpPath + ".ch.mp4", clean = (t) => t.replace(/[=;#\\\n]/g, "\\$&"); cleanup.push([note, named]);
    fs.writeFileSync(note, ";FFMETADATA1\n" + parts.map((c, i) => `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(c.t * 1000)}\nEND=${Math.round((parts[i + 1]?.t ?? brief.durationSeconds) * 1000)}\ntitle=${clean(c.name)}\n`).join(""));
    ffmpeg(["-i", tmpPath, "-i", note, "-map", "0", "-map_metadata", "0", "-map_chapters", "1", "-c", "copy", "-movflags", "+faststart", named]); fs.renameSync(named, tmpPath);
  }
  if (!moovFirst(tmpPath)) {
    const fs2 = tmpPath + ".fs.mp4";
    ffmpeg(["-i", tmpPath, "-c", "copy", "-movflags", "+faststart", fs2]);
    fs.renameSync(fs2, tmpPath);
  }
  fs.renameSync(tmpPath, finalPath);

  // 4) Poster frame from the CTA hold
  const p = probe(finalPath);
  const dur = Number(p.format.duration);
  if (quality !== "uhd") ffmpeg(["-ss", String(Math.max(0, dur - 1.2)), "-i", finalPath, "-frames:v", "1", "-q:v", "3", path.join(outDir, quality === "final" ? "poster.jpg" : "preview-poster.jpg")]);

  // 5) Manifest
  const v = p.streams.find((s) => s.codec_type === "video");
  const a = p.streams.find((s) => s.codec_type === "audio");
  const manifestPath = path.join(outDir, "manifest.json");
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};
  const assets = JSON.parse(fs.readFileSync(path.join(projDir, "assets-manifest.json"), "utf8"));
  Object.assign(manifest, {
    projectId: project,
    category: brief.category,
    demo: !!brief.demo,
    brand: brief.brand.name,
    aspectRatio: brief.aspectRatio,
    requestedDurationSeconds: brief.durationSeconds,
    source: `projects/${project}`,
    versions: versions(),
    assets: assets.assets,
    paidServicesUsed: false,
  });
  manifest.renders = manifest.renders || {};
  manifest.renders[quality] = {
    file: path.relative(ROOT, finalPath).split(path.sep).join("/"),
    renderedAt: new Date().toISOString(),
    elapsedSeconds: +elapsed.toFixed(1),
    durationSeconds: +dur.toFixed(3),
    width: v.width,
    height: v.height,
    fps: v.r_frame_rate,
    videoCodec: `${v.codec_name} ${v.profile || ""} ${v.pix_fmt}`.trim(),
    audioCodec: a ? `${a.codec_name} ${a.sample_rate} Hz ${a.channels}ch` : null,
    sizeBytes: fs.statSync(finalPath).size,
    workers: ceiling, profile: `${first.tier} GB`, encoder: hw ? hw.name : "cpu", retries,
    sceneCache: sceneStats ? { reused: sceneStats.hits, rendered: sceneStats.misses } : null,
    errors,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`  ✓ ${path.relative(ROOT, finalPath)}  ${v.width}x${v.height}  ${dur.toFixed(2)}s  ${(manifest.renders[quality].sizeBytes / 1e6).toFixed(2)} MB  rendered in ${elapsed.toFixed(1)}s`);
  return manifest.renders[quality];
  } catch (e) { throw checkError || e; } finally {
    halt.abort(); await checking; // nothing of the check is still running when its folder goes
    // temp copies and partial files never outlive the render, whether it finished, failed or was cancelled
    for (const p of cleanup.flatMap((c) => (typeof c === "function" ? c() : c))) fs.rmSync(p, { recursive: true, force: true });
  }
}

/** True when the 'moov' atom precedes 'mdat' (progressive playback can start immediately). */
export function moovFirst(file) {
  const fd = fs.openSync(file, "r");
  try {
    let pos = 0;
    const size = fs.fstatSync(fd).size;
    const hdr = Buffer.alloc(16);
    while (pos < size) {
      fs.readSync(fd, hdr, 0, 16, pos);
      let len = hdr.readUInt32BE(0);
      const type = hdr.toString("latin1", 4, 8);
      if (type === "moov") return true;
      if (type === "mdat") return false;
      if (len === 1) len = Number(hdr.readBigUInt64BE(8));
      if (len < 8) return false;
      pos += len;
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

if (process.argv[1]?.endsWith("render-ad.mjs")) {
  const { values } = parseArgs({ options: { project: { type: "string" }, quality: { type: "string", default: "preview" }, workers: { type: "string" }, "skip-check": { type: "boolean", default: false }, cache: { type: "boolean", default: false }, timeout: { type: "string" } } });
  if (!values.project) {
    console.error("Usage: npm run ad:render -- --project <id> [--quality preview|final] [--workers N] [--skip-check] [--cache] [--timeout seconds]");
    process.exit(2);
  }
  const ac = new AbortController();
  process.on("SIGINT", () => { console.error("\ncancelling…"); ac.abort(); });
  renderAd({ project: values.project, quality: values.quality, workers: values.workers, skipCheck: values["skip-check"], cache: values.cache, timeoutMs: values.timeout ? Number(values.timeout) * 1000 : undefined, signal: ac.signal }).catch((e) => {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  });
}
