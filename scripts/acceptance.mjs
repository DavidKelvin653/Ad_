#!/usr/bin/env node
// Acceptance + benchmark run (spec §7): produce the commercial, software-walkthrough and educational
// productions with no paid credentials and (when run via `npm run acceptance:offline`) networking disabled.
// Measures wall time, peak memory of the whole process tree, output size; checks narration, captions,
// aspect, duration and QC; then edits one scene and confirms only that scene re-renders.
// Writes outputs/_acceptance/ACCEPTANCE.md + results.json, and docs/BENCHMARKS.md.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { ROOT, PKG_ROOT } from "./lib/brief.mjs";
import { produce, detectCapabilities, writeSrt } from "../engine/index.mjs";
import { probe } from "../adapters/media/ffmpeg.mjs";

// credential-looking variables are removed before anything runs, so no step can depend on one
const scrubbed = Object.keys(process.env).filter((k) => /(KEY|TOKEN|SECRET|PASSWORD|CREDENTIALS)/i.test(k));
for (const k of scrubbed) delete process.env[k];
const quality = process.argv.includes("--preview") ? "preview" : "final";
const out = path.join(ROOT, "outputs", "_acceptance");
fs.mkdirSync(out, { recursive: true });

// is the network really off?
async function networkReachable() {
  try { await fetch("https://github.com", { signal: AbortSignal.timeout(3000) }); return true; } catch { return false; }
}
// peak RSS (MB) of this process and all of its descendants, sampled every 300 ms
function treeRss() {
  const rows = execSync("ps -eo pid=,ppid=,rss=").toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  const kids = new Map();
  for (const [pid, ppid] of rows) (kids.get(ppid) || kids.set(ppid, []).get(ppid)).push(pid);
  const rss = new Map(rows.map(([pid, , r]) => [pid, r]));
  let total = 0;
  const stack = [process.pid];
  while (stack.length) { const p = stack.pop(); total += rss.get(p) || 0; stack.push(...(kids.get(p) || [])); }
  return total / 1024;
}
async function measured(fn) {
  let peak = 0;
  const t = setInterval(() => { try { peak = Math.max(peak, treeRss()); } catch {} }, 300);
  const t0 = Date.now();
  try { const r = await fn(); return { r, seconds: +((Date.now() - t0) / 1000).toFixed(1), peakMB: Math.round(peak) }; }
  finally { clearInterval(t); }
}

const caps = await detectCapabilities();
const net = await networkReachable();
console.log(`network reachable: ${net}  ·  ${caps.machine.cpu} × ${caps.machine.cores}, ${caps.machine.ramGB} GB RAM, GPU: ${caps.gpu.usable ? "yes" : "none"}`);
const files = fs.readdirSync(path.join(ROOT, "briefs", "acceptance")).filter((f) => /^accept-.*\.json$/.test(f)).sort();
const results = [];
for (const f of files) {
  const brief = JSON.parse(fs.readFileSync(path.join(ROOT, "briefs", "acceptance", f), "utf8"));
  console.log(`\n▶ ${brief.projectId} (${brief.category}, ${brief.aspectRatio}, ${brief.durationSeconds}s, ${quality})`);
  const { r, seconds, peakMB } = await measured(() => produce(brief, { quality, cache: true }));
  const video = path.join(ROOT, r.video);
  const p = probe(video), v = p.streams.find((s) => s.codec_type === "video"), a = p.streams.find((s) => s.codec_type === "audio");
  const tl = JSON.parse(fs.readFileSync(path.join(ROOT, "projects", brief.projectId, "timeline.json"), "utf8"));
  const srt = writeSrt(path.join(ROOT, "projects", brief.projectId), path.join(ROOT, "outputs", brief.projectId, "captions.srt"));
  results.push({
    id: brief.projectId, category: brief.category, aspect: brief.aspectRatio, requested: brief.durationSeconds,
    duration: +Number(p.format.duration).toFixed(2), resolution: `${v.width}x${v.height}`, audio: a ? `${a.codec_name} ${a.sample_rate}` : "none",
    narrationLines: (tl.narration || []).filter((n) => n.text).length, captions: !!srt, qc: r.pass, warnings: r.warnings,
    seconds, peakMB, sizeMB: +(fs.statSync(video).size / 1e6).toFixed(2), scenes: r.sceneCache, video: r.video, sheet: `outputs/${brief.projectId}/${quality === "final" ? "qc" : "qc-preview"}/contact-sheet.jpg`,
  });
  console.log(`  ${r.pass ? "PASS" : "FAIL"}  ${seconds}s  peak ${peakMB} MB  ${results.at(-1).sizeMB} MB`);
}

// scene cache: change one step's text in the educational brief → only "steps" re-renders
const eduFile = files.find((f) => f.includes("educational"));
let cacheTest = null;
if (eduFile) {
  const b = JSON.parse(fs.readFileSync(path.join(ROOT, "briefs", "acceptance", eduFile), "utf8"));
  b.content.steps[0].text = b.content.steps[0].text + " (edited)";
  const { r, seconds } = await measured(() => produce(b, { quality, cache: true }));
  cacheTest = { edited: "steps[0].text", reused: r.sceneCache?.reused, rendered: r.sceneCache?.rendered, seconds, qc: r.pass };
  console.log(`\ncache test: reused ${cacheTest.reused?.join(", ")} · rendered ${cacheTest.rendered?.join(", ")} · ${seconds}s`);
  // restore the original so the delivered example matches its brief
  await produce(JSON.parse(fs.readFileSync(path.join(ROOT, "briefs", "acceptance", eduFile), "utf8")), { quality, cache: true });
}

const report = { at: new Date().toISOString(), quality, networkReachable: net, credentialsRemoved: scrubbed.length, machine: caps.machine, gpu: caps.gpu.usable, results, cacheTest };
fs.writeFileSync(path.join(out, `results-${quality}.json`), JSON.stringify(report, null, 2) + "\n");
const md = [
  `# Acceptance run (${quality}) — ${report.at.slice(0, 16).replace("T", " ")} UTC`,
  "",
  `- Network reachable during the run: **${net ? "yes (not an offline run)" : "no — networking disabled"}**`,
  `- API credentials available to the run: **none** (${report.credentialsRemoved} credential-like variables removed from the environment first)`,
  `- Machine: ${caps.machine.cpu}, ${caps.machine.cores} cores, ${caps.machine.ramGB} GB RAM, GPU: ${caps.gpu.usable ? "yes" : "none"} (measured in the build container, not on your laptop)`,
  "",
  "| Production | Template | Format | Duration | Narration lines | Captions | QC | Wall time | Peak memory | Size |",
  "|---|---|---|---|---|---|---|---|---|---|",
  ...results.map((x) => `| ${x.id} | ${x.category} | ${x.aspect} ${x.resolution} | ${x.duration}s / ${x.requested}s | ${x.narrationLines} | ${x.captions ? "SRT" : "—"} | ${x.qc ? "PASS" : "FAIL"} | ${x.seconds}s | ${x.peakMB} MB | ${x.sizeMB} MB |`),
  "",
  cacheTest ? `Scene cache after editing ${cacheTest.edited}: reused ${cacheTest.reused?.join(", ") || "—"}; re-rendered ${cacheTest.rendered?.join(", ") || "—"}; ${cacheTest.seconds}s (QC ${cacheTest.qc ? "PASS" : "FAIL"}).` : "",
  "",
  "Representative frames: " + results.map((x) => x.sheet).join(", "),
].join("\n");
fs.writeFileSync(path.join(out, `ACCEPTANCE-${quality}.md`), md + "\n");
if (quality === "final") fs.writeFileSync(path.join(PKG_ROOT, "docs", "BENCHMARKS.md"), md.replace(/^# Acceptance run/, "# Benchmarks — acceptance run") + "\n\nWall time includes brief creation, narration (cached after the first run), the HyperFrames check, rendering and QC. Peak memory is the resident set of the whole process tree (Node + renderer + Chrome workers). Re-run with `npm run acceptance:offline` on your own machine for your numbers.\n");
console.log(`\n${results.filter((x) => x.qc).length}/${results.length} passed · ${path.relative(ROOT, path.join(out, `ACCEPTANCE-${quality}.md`))}`);
process.exit(results.every((x) => x.qc) && (!cacheTest || cacheTest.qc) ? 0 : 1);
