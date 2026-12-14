#!/usr/bin/env node
// Measured QC for a rendered ad. Writes outputs/<id>/qc.json, QC.md and frame sheets.
//   npm run ad:verify -- --project demo-motion-01 [--quality final|preview]
// Exit code 1 when a hard check fails (missing stream, wrong size/duration, clipping, empty file).
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ROOT } from "./lib/brief.mjs";
import { ASPECTS } from "../templates/shared/base.mjs";
import { probe, ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { moovFirst } from "./render-ad.mjs";

export function verifyAd({ project, quality = "final" }) {
  const projDir = path.join(ROOT, "projects", project);
  const outDir = path.join(ROOT, "outputs", project);
  const file = path.join(outDir, quality === "final" ? "ad.mp4" : "preview.mp4");
  const results = [];
  const add = (name, pass, detail, hard = true) => results.push({ name, pass: !!pass, hard, detail });
  if (!fs.existsSync(file)) {
    add("file exists", false, path.relative(ROOT, file));
    return finish();
  }
  const brief = JSON.parse(fs.readFileSync(path.join(projDir, "brief.json"), "utf8"));
  const tl = JSON.parse(fs.readFileSync(path.join(projDir, "timeline.json"), "utf8"));
  const size = fs.statSync(file).size;
  add("non-zero file size", size > 10000, `${(size / 1e6).toFixed(2)} MB`);

  const p = probe(file);
  const v = p.streams.find((s) => s.codec_type === "video");
  const a = p.streams.find((s) => s.codec_type === "audio");
  const A = ASPECTS[brief.aspectRatio];
  const half = (x) => Math.round(x / 2 / 2) * 2; // same even rounding as the preview render
  const expW = quality === "final" ? A.w : half(A.w), expH = quality === "final" ? A.h : half(A.h);
  const dur = Number(p.format.duration);
  const fps = brief.render?.fps || 30;
  add("video stream present", !!v, v ? `${v.codec_name} ${v.profile} ${v.pix_fmt}` : "none");
  if (v) {
    add("H.264 / yuv420p", v.codec_name === "h264" && v.pix_fmt === "yuv420p", `${v.codec_name} ${v.pix_fmt}`);
    add("resolution", v.width === expW && v.height === expH, `${v.width}x${v.height} (expected ${expW}x${expH})`);
    const [n, d] = v.r_frame_rate.split("/").map(Number);
    add("constant frame rate", Math.abs(n / d - fps) < 0.01, `${v.r_frame_rate} (expected ${fps})`);
  }
  add("duration", Math.abs(dur - brief.durationSeconds) <= 1.5 / fps + 0.05, `${dur.toFixed(3)} s (expected ${brief.durationSeconds} s)`);
  add("audio stream", tl.expectAudio ? !!a : true, a ? `${a.codec_name} ${a.sample_rate} Hz ${a.channels}ch` : tl.expectAudio ? "missing" : "none (silent ad by design)");
  add("faststart (moov before mdat)", moovFirst(file), moovFirst(file) ? "yes" : "no", false);

  // Black frames (>= 0.5 s where 98% of pixels are near-black)
  const bd = ffmpeg(["-i", file, "-vf", "blackdetect=d=0.5:pic_th=0.98:pix_th=0.06", "-an", "-f", "null", "-"]).stderr;
  const blacks = [...bd.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  add("no blank (black) stretches", blacks.length === 0, blacks.length ? blacks.map((b) => `${b[0]}–${b[1]}s`).join(", ") : "none ≥0.5 s");

  // Frozen picture (nothing changes for > 3.5 s), excluding the final CTA hold
  const fd = ffmpeg(["-i", file, "-vf", "freezedetect=n=0.0008:d=3.5", "-an", "-f", "null", "-"]).stderr;
  const freezes = [...fd.matchAll(/freeze_start: ([\d.]+)[\s\S]*?freeze_end: ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  const endHold = dur - 3.6;
  const midFreezes = freezes.filter((f) => f[0] < endHold);
  add("no frozen stretches mid-film (>3.5 s)", midFreezes.length === 0, midFreezes.length ? midFreezes.map((f) => `${f[0].toFixed(1)}–${f[1].toFixed(1)}s`).join(", ") : "none", false);

  // Audio levels
  let audio = null;
  if (a) {
    const vd = ffmpeg(["-i", file, "-vn", "-af", "volumedetect,ebur128=peak=true", "-f", "null", "-"]).stderr;
    const maxV = +(vd.match(/max_volume: (-?[\d.]+) dB/) || [])[1];
    const meanV = +(vd.match(/mean_volume: (-?[\d.]+) dB/) || [])[1];
    const I = +([...vd.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop() || [])[1];
    const tp = +([...vd.matchAll(/Peak:\s+(-?[\d.]+) dBFS/g)].pop() || [])[1];
    const sd = ffmpeg(["-i", file, "-vn", "-af", "silencedetect=n=-50dB:d=2", "-f", "null", "-"]).stderr;
    const silences = [...sd.matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
    audio = { maxVolumeDb: maxV, meanVolumeDb: meanV, integratedLufs: I, truePeakDbfs: tp, silences };
    add("no clipping (true peak < -0.5 dBFS)", tp < -0.5, `true peak ${tp} dBFS, sample max ${maxV} dB`);
    add("loudness in web range (-20..-12 LUFS)", I >= -20 && I <= -12, `${I} LUFS integrated`, false);
    add("no silent gaps > 2 s", silences.length === 0, silences.length ? silences.map((s) => `${s[0]}–${s[1]}s`).join(", ") : "none", false);
  }

  // Frame sheets: beginning, middle, end + one frame either side of every scene cut
  const qcDir = path.join(outDir, quality === "final" ? "qc" : "qc-preview");
  fs.rmSync(qcDir, { recursive: true, force: true });
  fs.mkdirSync(qcDir, { recursive: true });
  const scenes = Object.entries(tl.scenes);
  const times = [0.05, dur / 2, dur - 0.1];
  for (const [, s] of scenes.slice(1)) times.push(s.start - 0.15, s.start + 0.35);
  for (const [, s] of scenes) times.push(s.start + s.dur * 0.6);
  const uniq = [...new Set(times.map((t) => +Math.min(Math.max(0, t), dur - 0.05).toFixed(2)))].sort((x, y) => x - y);
  const frames = uniq.map((t, i) => {
    const f = path.join(qcDir, `f${String(i).padStart(2, "0")}-${t.toFixed(2)}s.jpg`);
    ffmpeg(["-ss", String(t), "-i", file, "-frames:v", "1", "-vf", `scale=${v.width >= v.height ? 640 : 360}:-2`, "-q:v", "4", f]);
    return f;
  });
  const cols = v.width >= v.height ? 4 : 6;
  const sheet = path.join(qcDir, "contact-sheet.jpg");
  ffmpeg([...frames.flatMap((f) => ["-i", f]), "-filter_complex", `${frames.map((_, i) => `[${i}]`).join("")}xstack=inputs=${frames.length}:layout=${layout(frames.length, cols, v.width >= v.height ? 640 : 360, Math.round(((v.width >= v.height ? 640 : 360) * v.height) / v.width / 2) * 2)}:fill=black`, "-frames:v", "1", "-q:v", "3", sheet]);
  add("frame sheet written", fs.existsSync(sheet), path.relative(ROOT, sheet), false);

  return finish();

  function finish() {
    const hardFail = results.some((r) => r.hard && !r.pass);
    const report = { project, quality, file: path.relative(ROOT, file), checkedAt: new Date().toISOString(), pass: !hardFail, results, audio };
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `qc-${quality}.json`), JSON.stringify(report, null, 2) + "\n");
    const md = [`# QC — ${project} (${quality})`, "", `File: \`${report.file}\` · Result: **${report.pass ? "PASS" : "FAIL"}**`, "", "| Check | Result | Detail |", "|---|---|---|", ...results.map((r) => `| ${r.name}${r.hard ? "" : " (advisory)"} | ${r.pass ? "pass" : r.hard ? "**FAIL**" : "warn"} | ${r.detail} |`)];
    fs.writeFileSync(path.join(outDir, `QC-${quality}.md`), md.join("\n") + "\n");
    for (const r of results) console.log(`  ${r.pass ? "✓" : r.hard ? "✗" : "!"} ${r.name}: ${r.detail}`);
    console.log(`  => ${report.pass ? "PASS" : "FAIL"}  (outputs/${project}/QC-${quality}.md)`);
    return report;
  }
}

function layout(n, cols, w, h) {
  const parts = [];
  for (let i = 0; i < n; i++) parts.push(`${(i % cols) * w}_${Math.floor(i / cols) * h}`);
  return parts.join("|");
}

if (process.argv[1]?.endsWith("verify-ad.mjs")) {
  const { values } = parseArgs({ options: { project: { type: "string" }, quality: { type: "string", default: "final" } } });
  if (!values.project) {
    console.error("Usage: npm run ad:verify -- --project <id> [--quality final|preview]");
    process.exit(2);
  }
  try {
    const r = verifyAd({ project: values.project, quality: values.quality });
    process.exit(r.pass ? 0 : 1);
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
}
