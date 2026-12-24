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
import { checkPlayback } from "../engine/playback.mjs";
import { moovFirst, OUTPUT } from "./render-ad.mjs";

export async function verifyAd({ project, quality = "final" }) {
  const projDir = path.join(ROOT, "projects", project);
  const outDir = path.join(ROOT, "outputs", project);
  const file = path.join(outDir, OUTPUT[quality]);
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
  const [expW, expH] = [A.w, A.h].map((x) => ({ final: x, uhd: x * 2 })[quality] ?? half(x));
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

  // The whole film, watched and heard once: every frame decoded, every sample measured (engine/playback.mjs)
  const play = await checkPlayback(file, { fps, seconds: brief.durationSeconds, expectAudio: tl.expectAudio }), pv = play.video, pa = play.audio, at = (l) => l.map((x) => `${x[0]}–${x[1]}s`).join(", ") || "none";
  add("plays to the end, every frame decoded", play.pass, play.pass ? `${pv.frames} frames, no damage, even spacing` : play.problems.join("; "));
  add("no blank (black) stretches", !pv?.black.length, pv?.black.length ? at(pv.black) : "none ≥0.5 s");
  add("no frozen stretches mid-film (>3.5 s)", !pv?.still.length, at(pv?.still || []), false);
  add("no harmful flashing (3 per second or fewer)", (pv?.flashesPerSecond || 0) <= 3, `${pv?.flashesPerSecond ?? "?"} per second at most, whole-picture brightness`);
  let audio = null;
  if (pa) {
    audio = { integratedLufs: pa.lufs, truePeakDbfs: pa.truePeak, ...pa };
    add("no clipping (true peak < -0.5 dBFS)", !(pa.truePeak >= -0.5), `true peak ${pa.truePeak} dBFS`);
    add("loudness in web range (-20..-12 LUFS)", pa.lufs >= -20 && pa.lufs <= -12, `${pa.lufs} LUFS integrated`, false);
    add("no silent gaps > 2 s", !pa.silences.length, at(pa.silences), false);
    add("sound and picture together", Math.abs(pa.startOffsetMs) <= 45 && Math.abs(pa.endOffsetMs) <= 150, `start ${pa.startOffsetMs} ms, end ${pa.endOffsetMs} ms apart`);
    add("sound works on one speaker, both sides even", pa.phase > 0 && Math.abs(pa.balanceDb) <= 4 && pa.dcOffset <= 0.01, `phase ${pa.phase}, balance ${pa.balanceDb} dB, offset ${pa.dcOffset.toFixed(4)}`, false);
  }

  // Frame sheets: beginning, middle, end + one frame either side of every scene cut
  const qcDir = path.join(outDir, { final: "qc", uhd: "qc-4k" }[quality] || "qc-preview");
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
    const r = await verifyAd({ project: values.project, quality: values.quality });
    process.exit(r.pass ? 0 : 1);
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
}
