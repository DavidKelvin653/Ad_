// Watches and listens to a whole finished video, the way a player would: every frame is decoded, every sample is heard.
//   checkPlayback(file) → { pass, problems, notes, video, audio }
// One pass over the picture and one over the sound; nothing is kept in memory but running figures.
import { spawn } from "node:child_process";
import { probe } from "../adapters/media/ffmpeg.mjs";

/** Run FFmpeg/ffprobe and hand over output line by line. */
const stream = (bin, args, onLine) => new Promise((resolve, reject) => {
  const c = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }); let err = "", rest = "", rest2 = "";
  c.stdout.on("data", (d) => { const l = (rest + d).split("\n"); rest = l.pop(); l.forEach(onLine); }); c.stderr.on("data", (d) => { const l = (rest2 + d).split(/[\r\n]+/); rest2 = l.pop(); l.forEach(onLine); err = (err + d).slice(-3000); });
  c.on("error", reject); c.on("close", (code) => { onLine(rest); onLine(rest2); code === 0 ? resolve() : reject(new Error(`${bin} stopped (exit ${code}): ${err.trim().split("\n").at(-1)}`)); });
});
const spans = (list, fps, min) => { const out = []; let a = null, b = null; for (const i of [...list, Infinity]) { if (a === null) { a = b = i; continue; } if (i === b + 1) { b = i; continue; } if ((b - a + 1) / fps >= min) out.push([+(a / fps).toFixed(2), +((b + 1) / fps).toFixed(2)]); a = b = i; } return out; };

/** More than three light-dark swings within a second over much of the picture can harm people with photosensitive epilepsy.
 *  This looks at the average brightness of the whole picture only: a screen for the obvious, not a certified test. */
export function flashes(luma, fps) {
  const turns = []; let low = luma[0], high = luma[0], dir = 0;
  luma.forEach((y, i) => { if (dir >= 0) { if (y > high) high = y; else if (high - y >= 25) { turns.push(i); dir = -1; low = y; } } if (dir <= 0) { if (y < low) low = y; else if (y - low >= 25) { turns.push(i); dir = 1; high = y; } } });
  let worst = 0, a = 0; turns.forEach((t, i) => { while (t - turns[a] >= fps) a++; worst = Math.max(worst, i - a + 1); });
  return Math.floor(worst / 2); // a flash is a pair of opposite changes
}

export async function checkPlayback(file, { fps: wantFps, seconds, expectAudio, endHold = 3.6 } = {}) {
  const p = probe(file), v = p.streams.find((s) => s.codec_type === "video"), a = p.streams.find((s) => s.codec_type === "audio"), problems = [], notes = [], bad = (ok, m) => { if (!ok) problems.push(m); }, note = (ok, m) => { if (!ok) notes.push(m); };
  if (!v) return { pass: false, problems: ["there is no picture"], notes, video: null, audio: null };
  const [n, d] = v.avg_frame_rate.split("/").map(Number), fps = wantFps || n / d, decode = [], luma = [], change = [], times = [], isError = (l) => /error while decoding|corrupt|invalid (nal|data)|concealing|missing reference|non-existing/i.test(l);
  // picture: shrunk after decoding, then brightness and frame-to-frame change per frame
  const picture = stream("ffmpeg", ["-hide_banner", "-nostats", "-v", "info", "-err_detect", "explode", "-i", file, "-map", "0:v:0", "-vf", "scale=160:-2:flags=area,signalstats,metadata=print:file=-", "-fps_mode", "passthrough", "-f", "null", "-"], (l) => {
    let m; if ((m = /^frame:\d+\s+pts:\S+\s+pts_time:([\d.]+)/.exec(l))) times.push(+m[1]); else if ((m = /signalstats\.YAVG=([\d.]+)/.exec(l))) luma.push(+m[1]); else if ((m = /signalstats\.YDIF=([\d.]+)/.exec(l))) change.push(+m[1]); else if (isError(l)) decode.push(l.trim());
  }).catch((e) => bad(false, `the picture cannot be played to the end: ${e.message}`));
  // sound: loudness, true peak, per-channel statistics, phase, silence
  const R = { ch: {}, phase: [], silences: [] }; let where = null, summary = false;
  const sound = !a ? null : stream("ffmpeg", ["-hide_banner", "-nostats", "-v", "info", "-i", file, "-map", "0:a:0", "-af", "aformat=channel_layouts=stereo,silencedetect=n=-50dB:d=2,aphasemeter=video=0:phasing=0,ametadata=print:key=lavfi.aphasemeter.phase:file=-,astats=metadata=0:measure_perchannel=DC_offset+RMS_level+Flat_factor+Peak_level+Peak_count:measure_overall=none,ebur128=peak=true:framelog=quiet", "-f", "null", "-"], (l) => {
    let m; if ((m = /aphasemeter\.phase=(-?[\d.]+)/.exec(l))) R.phase.push(+m[1]); else if ((m = /silence_start: (-?[\d.]+)/.exec(l))) R.silences.push([Math.max(0, +m[1]), null]); else if ((m = /silence_end: ([\d.]+)/.exec(l))) { if (R.silences.length) R.silences.at(-1)[1] = +m[1]; }
    else if (/Summary:/.test(l)) summary = true; else if (summary && (m = /^\s*(I|LRA|Peak):\s+(-?[\d.]+|-inf)/.exec(l))) R[m[1]] = +m[2].replace("-inf", "-Infinity"); else if ((m = /Channel: (\d)/.exec(l))) where = R.ch[m[1]] = {}; else if (where && (m = /(DC offset|RMS level dB|Flat factor|Peak level dB|Peak count): (-?[\d.]+|-inf)/.exec(l))) where[m[1]] = +m[2].replace("-inf", "-Infinity"); else if (isError(l)) decode.push(l.trim());
  }).catch((e) => bad(false, `the sound cannot be played to the end: ${e.message}`));
  await Promise.all([picture, sound]);

  const count = luma.length, length = count / fps, gaps = times.slice(1).filter((t, i) => Math.abs(t - times[i] - 1 / fps) > 0.4 / fps).length;
  bad(!decode.length, `${decode.length} damaged frame${decode.length > 1 ? "s" : ""}: ${decode[0]}`); bad(!gaps, `${gaps} uneven gap${gaps > 1 ? "s" : ""} between frames`);
  if (seconds) bad(Math.abs(count - Math.round(seconds * fps)) <= 1, `${count} frames, expected ${Math.round(seconds * fps)}`);
  const black = spans(luma.flatMap((y, i) => (y < 18 ? [i] : [])), fps, 0.5), still = spans(change.flatMap((y, i) => (i && y < 0.02 ? [i] : [])), fps, 3.5).filter((s) => s[0] < length - endHold), flash = flashes(luma, fps);
  bad(!black.length, `black picture at ${black.map((s) => s.join("–")).join(", ")} s`); note(!still.length, `the picture stands still at ${still.map((s) => s.join("–")).join(", ")} s`); bad(flash <= 3, `${flash} flashes within one second: more than three can be harmful to viewers`);
  const video = { frames: count, seconds: +length.toFixed(3), fps, black, still, flashesPerSecond: flash, damaged: decode.length };
  let audio = null; if (expectAudio) bad(a, "the sound is missing");
  if (a) {
    const end = (s) => Number(s.start_time || 0) + Number(s.duration || p.format.duration), start = Number(a.start_time || 0) - Number(v.start_time || 0), tail = end(a) - end(v), L = R.ch[1] || {}, r = R.ch[2] || {}, mono = Number(a.channels) === 1, phase = R.phase.length ? R.phase.reduce((x, y) => x + y, 0) / R.phase.length : 1, quiet = !Number.isFinite(R.I) || R.I < -60, balance = quiet || mono ? 0 : L["RMS level dB"] - r["RMS level dB"], dc = Math.max(Math.abs(L["DC offset"] || 0), Math.abs(r["DC offset"] || 0)), flat = Math.max(L["Flat factor"] || 0, r["Flat factor"] || 0), silences = R.silences.map(([x, y]) => [+x.toFixed(2), +(y ?? length).toFixed(2)]);
    bad(!quiet, "the sound track is silent"); bad(Math.abs(start) <= 0.045, `the sound starts ${(start * 1000).toFixed(0)} ms away from the picture`); bad(Math.abs(tail) <= 0.15, `sound and picture end ${Math.abs(tail * 1000).toFixed(0)} ms apart`);
    if (!quiet) { bad(!(R.Peak > -0.5), `clipping: true peak ${R.Peak} dBFS`); bad(!(flat > 3 && Math.max(L["Peak level dB"], r["Peak level dB"]) > -1), "distorted: the wave is cut flat at its peaks"); note(R.I >= -20 && R.I <= -12, `loudness ${R.I} LUFS is outside -20 to -12`); bad(phase > -0.3, "left and right cancel each other: silent on a phone with one speaker"); note(Math.abs(balance) <= 4, `one side is ${Math.abs(balance).toFixed(1)} dB louder`); note(dc <= 0.01, `the wave is off centre (${dc.toFixed(3)})`); note(!silences.length, `silent at ${silences.map((s) => s.join("–")).join(", ")} s`); }
    audio = { lufs: R.I, range: R.LRA, truePeak: R.Peak, phase: +phase.toFixed(2), balanceDb: +(balance || 0).toFixed(1), dcOffset: dc, startOffsetMs: Math.round(start * 1000), endOffsetMs: Math.round(tail * 1000), silences };
  }
  return { pass: !problems.length, problems, notes, video, audio };
}

if (process.argv[1]?.endsWith("playback.mjs")) { const r = await checkPlayback(process.argv[2]); console.log(JSON.stringify(r, null, 2)); process.exit(r.pass ? 0 : 1); }
