// Sizes and platform versions of a finished video. Everything is made from the checked final (outputs/<id>/ad.mp4),
// except 4K, which is rendered again at real 4K. Each result is measured after encoding, and an export that does not
// meet its own specification is refused. An export carries its master's modification time: when the final is rendered
// again, older exports stop counting.
//
// Platform limits were collected in December 2026 (sources in docs/EXPORTS.md). Platforms change them; check theirs.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../scripts/lib/brief.mjs";
import { uhdMemoryProblem, hardwareEncoder, wantsHardware } from "./hardware.mjs";
import { probe } from "../adapters/media/ffmpeg.mjs";

const MB = 1e6;
export const PRESETS = {
  "720p": { label: "720p", group: "size", note: "smaller file for messages and slow connections", scale: 720, file: "ad-720p.mp4" },
  "1080p": { label: "1080p", group: "size", note: "the finished video as rendered", file: "ad.mp4" },
  "4k": { label: "4K", group: "size", note: "rendered again at real 4K, not enlarged", aspects: ["16:9", "9:16", "1:1"], native: true, file: "ad-4k.mp4" },
  tiktok: { label: "TikTok", group: "platform", aspects: ["9:16"], kbps: 8000, audio: 192, limits: { min: 5, max: 600, mb: 500, minKbps: 516 } },
  "instagram-reels": { label: "Instagram Reels", group: "platform", aspects: ["9:16"], kbps: 8000, audio: 128, limits: { min: 3, max: 900, mb: 300, maxKbps: 25000 } },
  "instagram-feed": { label: "Instagram feed", group: "platform", aspects: ["4:5", "1:1"], kbps: 6000, audio: 128, limits: { min: 3, max: 900, mb: 300, maxKbps: 25000 } },
  youtube: { label: "YouTube 1080p", group: "platform", aspects: ["16:9"], kbps: 10000, audio: 384, limits: {} },
  "youtube-4k": { label: "YouTube 4K", group: "platform", aspects: ["16:9"], from: "4k", kbps: 40000, audio: 384, limits: {} },
  "youtube-shorts": { label: "YouTube Shorts", group: "platform", aspects: ["9:16", "1:1"], kbps: 10000, audio: 384, limits: { max: 180 } },
  "facebook-reels": { label: "Facebook Reels", group: "platform", aspects: ["9:16"], kbps: 8000, audio: 192, limits: { min: 3, max: 90 } },
  "facebook-feed": { label: "Facebook feed", group: "platform", aspects: ["4:5", "1:1", "16:9"], kbps: 8000, audio: 192, limits: { mb: 4000 } },
};
const okId = (id) => /^[a-z0-9][a-z0-9-]{1,62}$/.test(id);
const final = (message) => Object.assign(new Error(message), { final: true }); // trying again would not help
const dirOf = (id) => path.join(ROOT, "outputs", id);
const relative = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const mtime = (f) => fs.statSync(f, { throwIfNoEntry: false })?.mtime.getTime();
const fileOf = (id, preset) => path.join(dirOf(id), PRESETS[preset].file || path.join("exports", `${id}-${preset}.mp4`));
const fresh = (id, preset) => { const m = mtime(path.join(dirOf(id), "ad.mp4")); return m !== undefined && mtime(fileOf(id, preset)) === m; };

/** Can this machine render 4K right now? */
export function uhdProblem(aspect) {
  if (aspect && !PRESETS["4k"].aspects.includes(aspect)) return `4K is not available for ${aspect}: the renderer has no such size`;
  const short = uhdMemoryProblem(); if (short) return short;
  try { const s = fs.statfsSync(ROOT); if ((s.bavail * s.bsize) / 2 ** 30 < 3) return "4K needs at least 3 GB of free disk space"; } catch { /* unknown: let it try */ }
  return null;
}

/** Every export this video can have: {preset, label, group, note, ready: {file, bytes}|null, problem}. */
export function exportsFor(id, { aspect, seconds }) {
  if (!okId(id)) return [];
  const master = mtime(path.join(dirOf(id), "ad.mp4")) !== undefined;
  return Object.entries(PRESETS).filter(([, p]) => !p.aspects || p.aspects.includes(aspect) || p.group === "size").map(([preset, p]) => {
    const f = fileOf(id, preset), ready = fresh(id, preset) ? { file: relative(f), bytes: fs.statSync(f).size } : null;
    const L = p.limits || {};
    const problem = !master ? "render the final video first" : ready ? null : p.native || p.from ? uhdProblem(aspect) : L.max && seconds > L.max ? `${p.label} allows up to ${L.max} seconds` : L.min && seconds < L.min ? `${p.label} needs at least ${L.min} seconds` : null;
    return { preset, label: p.label, group: p.group, note: p.note || null, heavy: !!(p.native || p.from), ready, problem };
  });
}
/** The 720p copy of the current final, or null. */
export const current720 = (id) => (okId(id) && fresh(id, "720p") ? relative(fileOf(id, "720p")) : null);

/** FFmpeg without blocking, with percent progress and cancellation. */
function encode(args, { seconds, signal, onProgress = () => {} }) {
  return new Promise((resolve, reject) => {
    const c = spawn("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-progress", "pipe:1", "-nostats", ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let err = "", hard;
    const stop = () => { c.kill("SIGTERM"); hard = setTimeout(() => c.kill("SIGKILL"), 2000); };
    signal?.addEventListener("abort", stop, { once: true });
    if (signal?.aborted) stop();
    c.stdout.on("data", (d) => { const m = [...String(d).matchAll(/out_time_us=(\d+)/g)].pop(); if (m) onProgress(Math.min(100, (100 * m[1]) / 1e6 / seconds)); });
    c.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    c.on("error", reject);
    c.on("close", (code) => {
      clearTimeout(hard); signal?.removeEventListener("abort", stop);
      if (signal?.aborted) return reject(Object.assign(new Error("export cancelled"), { cancelled: true }));
      code === 0 ? resolve() : reject(new Error(`the encoder failed (exit ${code}): ${err.trim().split("\n").slice(-3).join(" ")}`));
    });
  });
}

/** Measure an export against its specification. Returns the problems found. */
export function checkExport(file, preset, { width, height, seconds, fps, hasAudio }) {
  const p = probe(file), v = p.streams.find((s) => s.codec_type === "video"), a = p.streams.find((s) => s.codec_type === "audio");
  const L = PRESETS[preset].limits || {}, bytes = fs.statSync(file).size, dur = Number(p.format.duration), kbps = (bytes * 8) / dur / 1000, bad = [];
  if (!v || v.codec_name !== "h264" || v.pix_fmt !== "yuv420p") bad.push("video must be H.264 4:2:0");
  if (v && (v.width !== width || v.height !== height)) bad.push(`size ${v.width}x${v.height}, expected ${width}x${height}`);
  if (v) { const [n, d] = v.r_frame_rate.split("/").map(Number); if (Math.abs(n / d - fps) > 0.01) bad.push(`frame rate ${v.r_frame_rate}`); }
  if (Math.abs(dur - seconds) > 0.1) bad.push(`length ${dur.toFixed(2)} s, expected ${seconds.toFixed(2)} s`);
  if (!!a !== hasAudio) bad.push(a ? "unexpected sound" : "the sound is missing");
  if (a && PRESETS[preset].audio && (a.codec_name !== "aac" || a.sample_rate !== "48000")) bad.push("sound must be AAC at 48 kHz");
  if (L.mb && bytes > L.mb * MB) bad.push(`${(bytes / MB).toFixed(0)} MB is over the ${L.mb} MB limit`);
  if (L.max && dur > L.max + 0.1) bad.push(`longer than ${L.max} s`);
  if (L.min && dur < L.min - 0.1) bad.push(`shorter than ${L.min} s`);
  if (L.minKbps && kbps < L.minKbps) bad.push(`bit rate ${kbps.toFixed(0)} kbps is under ${L.minKbps}`);
  if (L.maxKbps && kbps > L.maxKbps) bad.push(`bit rate ${kbps.toFixed(0)} kbps is over ${L.maxKbps}`);
  return { bad, info: { width: v?.width, height: v?.height, seconds: +dur.toFixed(2), kbps: Math.round(kbps), bytes } };
}

/** Make one export (or return it when it is already current). */
export async function exportVideo(id, preset, { signal, onProgress = () => {}, timeoutMs = 45 * 60000 } = {}) {
  if (!okId(id)) throw final("bad project id");
  const P = Object.hasOwn(PRESETS, preset) && PRESETS[preset];
  if (!P) throw final(`unknown export "${preset}"; choose one of: ${Object.keys(PRESETS).join(", ")}`);
  const master = path.join(dirOf(id), "ad.mp4"), out = fileOf(id, preset);
  const made = fs.statSync(master, { throwIfNoEntry: false })?.mtime;
  if (!made) throw final(`render the final video first (outputs/${id}/ad.mp4 missing)`);
  const report = (step, percent) => onProgress({ projectId: id, step, percent });
  const src = probe(master), v = src.streams.find((s) => s.codec_type === "video"), seconds = Number(src.format.duration), hasAudio = src.streams.some((s) => s.codec_type === "audio");
  const aspect = Object.entries({ "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1, "4:5": 0.8 }).find(([, r]) => Math.abs(v.width / v.height - r) < 0.01)?.[0];
  if (P.aspects && !P.aspects.includes(aspect)) throw final(`${P.label} needs ${P.aspects.join(" or ")}; this video is ${aspect || `${v.width}x${v.height}`}`);
  const [n, d] = v.r_frame_rate.split("/").map(Number), fps = n / d, big = P.native || P.from === "4k";
  let size = big ? [v.width * 2, v.height * 2] : [v.width, v.height];
  if (P.scale) { const k = P.scale / Math.min(v.width, v.height); size = [v.width, v.height].map((x) => 2 * Math.round((x * k) / 2)); }
  const done = (file) => { const { bad, info } = checkExport(file, preset, { width: size[0], height: size[1], seconds, fps, hasAudio }); if (bad.length) throw new Error(`the ${P.label} export failed its checks: ${bad.join("; ")}`); return { preset, file: relative(out), ...info }; };
  if (fresh(id, preset)) return done(out);
  if (preset === "1080p") return done(master);

  if (P.native) {
    const problem = uhdProblem(aspect);
    if (problem) throw final(problem);
    const saved = path.join(dirOf(id), "final-brief.json");
    if (!fs.existsSync(saved)) throw final("render the final video once more to make a 4K version (this one was made before 4K was supported)");
    const { createAd, renderAd, verifyAd } = await import("./index.mjs");
    report("create", 1);
    const brief = path.join(ROOT, "briefs", "generated", `${id}.json`);
    fs.mkdirSync(path.dirname(brief), { recursive: true });
    fs.copyFileSync(saved, brief);
    await createAd({ briefPath: brief, force: true, quiet: true });
    await renderAd({ project: id, quality: "uhd", cache: true, signal, timeoutMs, onProgress: (p) => report("render", p.step === "check" ? 3 : 8 + 0.84 * p.percent) });
    report("verify", 93);
    if (!(await verifyAd({ project: id, quality: "uhd" })).pass) { fs.rmSync(out, { force: true }); throw new Error("the 4K version failed its quality checks"); }
    if (mtime(master) !== made.getTime()) { fs.rmSync(out, { force: true }); throw final("the final video was replaced during the export; try again"); }
    fs.utimesSync(out, made, made);
    return done(out);
  }

  let input = master, share = [0, 96];
  if (P.from) { await exportVideo(id, P.from, { signal, timeoutMs, onProgress: (p) => report(p.step, p.percent * 0.8) }); input = fileOf(id, P.from); share = [80, 16]; }
  const tmp = path.join(path.dirname(out), `.${path.basename(out, ".mp4")}.partial.mp4`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const sig = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]);
  try {
    const gop = Math.round(fps / 2); // closed half-second GOPs with two B-frames: what YouTube and Instagram describe
    const video = P.scale
      ? ["-vf", `scale=${size[0]}:${size[1]}:flags=lanczos`, "-c:v", "libx264", "-preset", "medium", "-crf", "20"]
      : ["-c:v", "libx264", "-preset", "medium", "-profile:v", "high", "-b:v", `${P.kbps}k`, "-maxrate", `${P.kbps * 1.5}k`, "-bufsize", `${P.kbps * 2}k`, "-g", String(gop), "-keyint_min", String(gop), "-sc_threshold", "0", "-bf", "2", "-flags", "+cgop"];
    // the owner may choose a hardware encoder; if it fails on this video, the processor does the work
    const hw = !P.scale && wantsHardware() && hardwareEncoder(), fast = hw && ["-c:v", hw.name, ...hw.args, "-b:v", `${P.kbps}k`, "-maxrate", `${P.kbps * 1.5}k`, "-bufsize", `${P.kbps * 2}k`, "-g", String(gop)];
    const make = (video) => encode(["-i", input, "-map", "0:v:0", ...(hasAudio ? ["-map", "0:a:0"] : []), ...video, "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709",
      ...(!hasAudio ? [] : P.scale ? ["-c:a", "copy"] : ["-c:a", "aac", "-b:a", `${P.audio}k`, "-ar", "48000", "-ac", "2"]), "-movflags", "+faststart", tmp], { seconds, signal: sig, onProgress: (p) => report("encode", share[0] + (share[1] * p) / 100) });
    if (fast) await make(fast).catch((e) => { if (e.cancelled) throw e; return make(video); }); else await make(video);
    report("verify", 97);
    const r = done(tmp);
    if (mtime(master) !== made.getTime()) throw final("the final video was replaced during the export; try again");
    fs.utimesSync(tmp, made, made);
    fs.renameSync(tmp, out);
    return r;
  } finally { fs.rmSync(tmp, { force: true }); }
}
export const export720 = (id, o) => exportVideo(id, "720p", o);

if (process.argv[1]?.endsWith("exports.mjs")) {
  const [id = "", preset = "720p"] = process.argv.slice(2);
  try { const r = await exportVideo(id, preset); console.log(`${r.file}  ${r.width}x${r.height}  ${(r.bytes / 1e6).toFixed(2)} MB`); } catch (e) { console.error(`Error: ${e.message}`); process.exit(1); }
}
