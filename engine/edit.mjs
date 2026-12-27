// Work on footage itself: find the silences, hear the words, choose the best moments, and make a tight copy. Everything runs on this
// computer. The original is never changed: each result is a new file next to it, made once for the same request.
import { findPlace, findCountry } from "../templates/film/geo.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { ffmpeg, probe, run } from "../adapters/media/ffmpeg.mjs";
import { analyzeVideo } from "../adapters/media/analyze.mjs";
import { playable } from "./clips.mjs";
import { HF_ENV } from "../scripts/lib/hf.mjs";
import { ROOT, PKG_ROOT } from "../scripts/lib/brief.mjs";
import { TOOLS_DIR, hearPython, voicePython } from "../scripts/lib/tools.mjs";

const fail = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
const r3 = (n) => +n.toFixed(3), rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
export const lengthOf = (file) => Number(probe(file).format.duration) || 0;
export const hasSound = (file) => probe(file).streams.some((s) => s.codec_type === "audio");

// ── hearing ──
const HF = "https://huggingface.co/Systran/faster-whisper-base/resolve/ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66/";
export const HEAR_DIR = path.join(TOOLS_DIR, "whisper-base");
export const HEAR_MODEL = { url: `${HF}model.bin`, file: path.join(HEAR_DIR, "model.bin"), size: 145217532, sha256: "d01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9" };
const HEAR_REST = [["config.json", 2309, "56a6d8110d311f19c8f0471e562832c7527f146b567275bfca59fcf7c184da9a"], ["tokenizer.json", 2203239, "fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab"], ["vocabulary.txt", 459861, "34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913"]];
/** Everything the listening tool downloads besides its Python parts. */
export const HEAR_FILES = [...HEAR_REST.map(([name, size, sha256]) => ({ url: HF + name, file: path.join(HEAR_DIR, name), size, sha256 })), HEAR_MODEL];
const SOUND = 16000;
function samples(file) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(SOUND), "-f", "s16le", "-"], { maxBuffer: 1024 ** 3 });
  if (r.status !== 0) fail("the sound of this clip could not be read"); return r.stdout;
}
const stamp = (file, ...more) => { const s = fs.statSync(file); return crypto.createHash("sha256").update(JSON.stringify([path.resolve(file), s.size, s.mtimeMs, ...more])).digest("hex").slice(0, 24); };
// the larger model of the same family: about four mistakes where the first makes six; fetched only when chosen under Set-up
const SHARP = "https://huggingface.co/Systran/faster-whisper-small/resolve/536b0662742c02347bc0e980a01041f333bce120/", SHARP_DIR = path.join(TOOLS_DIR, "whisper-small");
export const SHARP_FILES = [["config.json", 2370, "b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828"], ...HEAR_REST.slice(1), ["model.bin", 483546902, "3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671"]].map(([name, size, sha256]) => ({ url: SHARP + name, file: path.join(SHARP_DIR, name), size, sha256 }));
export const sharpPresent = () => SHARP_FILES.every((f) => fs.existsSync(f.file));
/** Names and special words the listener should know, as one short line. */
export const namesOf = (names) => (Array.isArray(names) ? names.join(", ") : String(names || "")).replace(/\s+/g, " ").trim().slice(0, 300);
/** Mends what the listener gets wrong: "double" "-click" is one word, and a word does not last through the pause beside it. */
export function mend(words, still) {
  const out = []; for (const w of words) { if (/^-\p{L}/u.test(w[2]) && out.length) { const p = out.at(-1); p[1] = w[1]; p[2] += w[2]; } else out.push([...w]); }
  for (const w of out) for (const [x, y] of still) { const from = x + 0.08, to = y - 0.08; if (to - from < 0.15 || w[1] <= from || w[0] >= to) continue; const before = from - w[0], after = w[1] - to; if (Math.max(before, after) < 0.06) continue; if (after >= before) w[0] = r3(to); else w[1] = r3(from); }
  return out;
}
/** Every word with its time. Kept, so a second prompt answers at once. */
export function hear(file, names = "") {
  if (!hasSound(file)) return { language: null, words: [] };
  const dir = path.join(ROOT, ".cache", "heard"), out = path.join(dir, `${stamp(file, sharpPresent() ? "whisper-small" : "whisper-base", 2, ...(namesOf(names) ? [namesOf(names)] : []))}.json`); if (fs.existsSync(out)) return JSON.parse(fs.readFileSync(out, "utf8"));
  if (!hearPython() || !fs.existsSync(HEAR_MODEL.file)) throw Object.assign(new Error("this needs the listening tool: get it under Account → Set-up (free, about 260 MB)"), { missing: "hearing", status: 409 });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "acs-hear-")), raw = path.join(tmp, "a.raw"), job = path.join(tmp, "job.json");
  try {
    fs.writeFileSync(raw, samples(file)); fs.writeFileSync(job, JSON.stringify({ model: sharpPresent() ? SHARP_DIR : HEAR_DIR, raw, names: namesOf(names) }));
    const r = run(hearPython(), ["-I", path.join(PKG_ROOT, "adapters/voice/hear.py"), job], { env: HF_ENV, allowFail: true });
    if (r.status !== 0) fail(/No module named/.test(r.stderr) ? "the listening tool is not complete: open Account → Set-up and get it again" : `the words could not be heard: ${(r.stderr || "").trim().split("\n").at(-1)}`);
    fs.mkdirSync(dir, { recursive: true }); const told = JSON.parse(r.stdout.trim().split("\n").at(-1)); fs.writeFileSync(`${out}.part`, JSON.stringify({ ...told, words: mend(told.words, quiet(file)) })); fs.renameSync(`${out}.part`, out); return JSON.parse(fs.readFileSync(out, "utf8"));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ── which seconds to keep: lists of [from, to] ──
export const total = (keep) => keep.reduce((n, [a, b]) => n + b - a, 0);
export const minus = (keep, cuts) => cuts.reduce((k, [a, b]) => k.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.max(x, a)], [Math.min(y, b), y]])), keep).filter(([a, b]) => b - a > 0.08);
/** Loudness ten times a second, in dB. */
function loudness(file) { const b = samples(file), n = SOUND / 10, out = []; for (let i = 0; i + n * 2 <= b.length; i += n * 2) { let e = 0; for (let k = 0; k < n; k++) { const v = b.readInt16LE(i + k * 2) / 32768; e += v * v; } out.push(10 * Math.log10(e / n + 1e-9)); } return out; }
/** Pauses longer than `longest` seconds, measured against this recording's own noise, with a breath left on both sides. */
export function silences(file, { longest = 0.6, breath = 0.15 } = {}) {
  if (!hasSound(file)) return []; const end = lengthOf(file), out = [];
  for (const [from, to] of quiet(file)) { const a = from === 0 ? 0 : from + breath, b = to >= end - 0.11 ? end : to - breath; if (to - from >= longest && b - a > 0.1) out.push([r3(a), r3(b)]); }
  return out;
}
/** Every stretch where nobody speaks, to a tenth of a second. */
function quiet(file) {
  const l = loudness(file), s = [...l].sort((a, b) => a - b), floor = s[Math.floor(s.length * 0.05)] ?? -90, loud = s[Math.floor(s.length * 0.9)] ?? -90;
  if (loud < -65) return []; if (loud - floor < 9) return []; // no speech, or it never becomes quiet: nothing can be told apart
  const line = Math.max(floor + (loud - floor) * 0.3, loud - 32), out = []; let from = null;
  [...l, 0].forEach((v, i) => { if (i < l.length && v < line) from ??= i / 10; else if (from != null) { out.push([from, i / 10]); from = null; } });
  return out;
}
export const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
const FILLERS = /^(u+m+|u+h+|e+r+m*|a+h+|h+m+|mm+|uhm+)$/;
export const fillers = ({ words }) => words.filter(([, , w]) => FILLERS.test(bare(w))).map(([a, b]) => [Math.max(0, a - 0.03), b + 0.03]);
/** Where a phrase is said. */
export function saying({ words }, phrase) { const p = phrase.split(/\s+/).map(bare).filter(Boolean), out = []; if (!p.length) return out; for (let i = 0; i + p.length <= words.length; i++) if (p.every((x, k) => bare(words[i + k][2]) === x)) { out.push([Math.max(0, words[i][0] - 0.04), words[i + p.length - 1][1] + 0.06]); i += p.length - 1; } return out; }
/** The most eventful `seconds`, in their own order. Whole sentences when the words are known, whole shots otherwise. The beginning always stays. */
export function best(file, keep, seconds, heard = null) {
  if (total(keep) <= seconds + 0.2) return keep; const v = analyzeVideo(playable(file), { fps: 4, gw: 96 }), l = hasSound(file) ? loudness(file) : [];
  const breaks = heard?.words.length ? heard.words.flatMap(([, b, w], i, all) => (/[.!?…]$/.test(w) || (all[i + 1]?.[0] ?? 1e9) - b > 0.5 ? [((all[i + 1]?.[0] ?? b + 0.2) + b) / 2] : [])) : v.cuts;
  const pieces = keep.flatMap(([a, b]) => { const cut = [a, ...breaks.filter((t) => t > a + 0.8 && t < b - 0.8), b], out = []; for (let i = 0; i + 1 < cut.length; i++) { const n = Math.max(1, Math.ceil((cut[i + 1] - cut[i]) / (heard?.words.length ? 14 : 5))), d = (cut[i + 1] - cut[i]) / n; for (let k = 0; k < n; k++) out.push([cut[i] + k * d, cut[i] + (k + 1) * d]); } return out; });
  const mean = (list) => (list.length ? list.reduce((x, y) => x + y, 0) / list.length : 0), scale = (x) => { const lo = Math.min(...x), hi = Math.max(...x); return x.map((y) => (hi > lo ? (y - lo) / (hi - lo) : 0.5)); };
  const loud = scale(pieces.map(([a, b]) => mean(l.slice(Math.floor(a * 10), Math.ceil(b * 10))))), busy = scale(pieces.map(([a, b]) => Math.min(0.2, mean(v.samples.filter((s) => s.t >= a && s.t < b).map((s) => s.activity)))));
  const order = pieces.map((p, i) => ({ p, i, score: loud[i] + busy[i] })).sort((x, y) => (y.i === 0) - (x.i === 0) || y.score - x.score), chosen = []; let left = seconds;
  for (const o of order) { const d = o.p[1] - o.p[0]; if (left < 0.5) break; if (d <= left) { chosen.push(o); left -= d; } else if (!chosen.length || left >= Math.min(2, d / 2)) { chosen.push({ ...o, p: [o.p[0], o.p[0] + left] }); left = 0; } }
  return chosen.sort((x, y) => x.i - y.i).map((o) => o.p.map(r3)).reduce((k, [a, b]) => { if (k.length && Math.abs(k.at(-1)[1] - a) < 0.02) k.at(-1)[1] = b; else k.push([a, b]); return k; }, []);
}
/** Words or captions as they fall in the shortened clip. */
export const moved = (list, keep) => { let t = 0; const out = []; for (const [a, b] of keep) { for (const x of list) { const from = Math.max(a, x.from), to = Math.min(b, x.to); if (to - from > 0.05 && (x.from + x.to) / 2 >= a && (x.from + x.to) / 2 < b) out.push({ ...x, from: r3(from - a + t), to: r3(to - a + t) }); } t += b - a; } return out; };
const WEAK = new Set("a an the of to in on at for from with by as and or but so if that than i you we he she it they my your our his her its their is are was were be been am i'm it's we're you're this these those not don't can will would could should just very when what where which who isn't aren't doesn't didn't wasn't he's she's they're there's".split(" ")), LEAN = new Set("it me him them you us isn't aren't of".split(" ")), OPENS = new Set("and but so because which when if while then or".split(" "));
/** Words in groups that fit on the screen at once, for captions, with the time of each word (`at`, from the start of its line). Always a new one at a pause or a sentence end; between them the lines break where a reader would: after a comma, not after "the" or "I", and never leaving one word alone if it can be helped. */
export function captions({ words }) {
  const runs = [[]]; words.forEach((w, i) => { if (FILLERS.test(bare(w[2]))) return; const g = runs.at(-1); if (g.length && w[0] - g.at(-1)[1] > (g.length === 1 && !/,$/.test(g[0][2]) ? 1 : 0.45)) runs.push([w]); else g.push(w); if (/[.!?…]$/.test(w[2])) runs.push([]); });
  return runs.flatMap((g) => {
    const best = [{ cost: 0 }]; // best[j]: the cheapest way to break the first j words
    for (let j = 1; j <= g.length; j++) for (let i = Math.max(0, j - 7); i < j; i++) {
      const k = j - i, last = g[j - 1][2], chars = g.slice(i, j).reduce((n, w) => n + w[2].length + 1, 0), cost = best[i].cost + 1 + 0.2 * (k - 4) ** 2 + (k > 5 ? 3 : 0) + 0.8 * Math.max(0, chars - 27) + (k === 1 ? 2.5 : 0) + (j < g.length ? (/[,;:]$/.test(last) ? -1.5 : (WEAK.has(bare(last)) ? 3 : 0) + (OPENS.has(bare(g[j][2])) ? -1 : LEAN.has(bare(g[j][2])) ? 1.5 : 0)) : 0);
      if (!best[j] || cost < best[j].cost) best[j] = { cost, i };
    }
    const out = []; for (let j = g.length; j > 0; j = best[j].i) out.unshift(g.slice(best[j].i, j)); return out;
  }).map((g) => ({ from: r3(g[0][0]), to: r3(Math.max(g.at(-1)[1], g[0][0] + 0.3)), text: g.map((w) => w[2]).join(" ").slice(0, 120), at: g.map((w) => r3(w[0] - g[0][0])) }));
}

// ── making files ──
const encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart"], aac = ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"];
/** Makes `<name>-<what>-<key>.mp4` beside the clip, unless it is already there. */
function made(file, what, key, make, ext = "mp4") {
  const id = stamp(file, what, key).slice(0, 10), up = path.join(ROOT, "assets", "user", "uploads"), dir = path.resolve(file).startsWith(up + path.sep) ? path.dirname(file) : up, out = path.join(dir, `${path.basename(file, path.extname(file)).replace(/-(tight|reversed|steady|behind|person|ramp)-[0-9a-f]{10}$/, "").replace(/[^\w-]/g, "-").slice(0, 50)}-${what}-${id}.${ext}`);
  if (fs.existsSync(out)) return out; fs.mkdirSync(dir, { recursive: true }); const tmp = fs.mkdtempSync(path.join(dir, ".make-")); try { const f = path.join(tmp, `out.${ext}`); make(f, tmp); fs.renameSync(f, out); } finally { fs.rmSync(tmp, { recursive: true, force: true }); } return out;
}
/** Only the kept pieces, joined; each joint has a 10 ms fade so it does not click. */
export function tight(file, keep) {
  if (keep.length > 400) fail("this clip would need more than 400 cuts; ask for a shorter piece of it"); const sound = hasSound(file), picture = playable(file);
  return made(file, "tight", keep, (out, tmp) => {
    const n = keep.length, tags = (x) => keep.map((_, i) => `[${x}${i}]`).join(""), g = [`[0:v]fps=30,split=${n}${tags("i")}`, ...keep.map(([a, b], i) => `[i${i}]trim=${a}:${b},setpts=PTS-STARTPTS[v${i}]`), ...(sound ? [`[1:a:0]aresample=48000,aformat=channel_layouts=stereo,asplit=${n}${tags("s")}`, ...keep.map(([a, b], i) => `[s${i}]atrim=${a}:${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${Math.max(0, b - a - 0.01).toFixed(3)}:d=0.01[a${i}]`)] : []), `${keep.map((_, i) => `[v${i}]${sound ? `[a${i}]` : ""}`).join("")}concat=n=${n}:v=1:a=${sound ? 1 : 0}[v]${sound ? "[a]" : ""}`].join(";"), script = path.join(tmp, "graph.txt");
    fs.writeFileSync(script, g); ffmpeg(["-i", picture, "-i", file, "-filter_complex_script", script, "-map", "[v]", ...(sound ? ["-map", "[a]", ...aac] : []), ...encode, out]);
  });
}
/** Backwards. Done a second at a time, so memory stays small. */
export function reversed(file, from, to) {
  if (to - from > 60) fail("up to 60 seconds can be played backwards"); const sound = hasSound(file), picture = playable(file);
  return made(file, "reversed", [r3(from), r3(to)], (out, tmp) => {
    const list = []; for (let a = from, i = 0; a < to - 0.02; a += 1, i++) { const d = Math.min(1, to - a), f = path.join(tmp, `${String(i).padStart(3, "0")}.mp4`); ffmpeg(["-ss", r3(a).toString(), "-t", String(r3(d)), "-i", picture, "-an", "-vf", "fps=30,reverse", ...encode, f]); list.unshift(`file '${path.basename(f)}'`); }
    fs.writeFileSync(path.join(tmp, "list.txt"), list.join("\n")); ffmpeg(["-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt"), ...(sound ? ["-ss", String(from), "-t", String(r3(to - from)), "-i", file, "-map", "0:v", "-map", "1:a:0", "-af", "areverse", ...aac, "-shortest"] : []), ...encode, out]);
  });
}
/** The picture at `t` seconds, as a picture of its own. */
export const stillAt = (file, t) => made(file, "still", r3(t), (out) => ffmpeg(["-ss", String(r3(Math.max(0, Math.min(t, lengthOf(file) - 0.1)))), "-i", playable(file), "-frames:v", "1", out]), "png");
/** Takes the shake out. The best method when this FFmpeg has it, a simpler one otherwise. */
export function steady(file) {
  const picture = playable(file), good = / vidstabdetect /.test(run("ffmpeg", ["-hide_banner", "-filters"]).stdout), sound = hasSound(file), rest = ["-map", "0:v", ...(sound ? ["-map", "1:a:0", ...aac] : []), ...encode];
  if (lengthOf(file) > 600) fail("clips of up to 10 minutes can be made steady");
  return made(file, "steady", good, (out, tmp) => {
    if (!good) return ffmpeg(["-i", picture, "-i", file, "-vf", "deshake=rx=32:ry=32:edge=mirror", ...rest, out]); const at = { cwd: tmp }, abs = path.resolve(picture);
    run("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", "-i", abs, "-vf", "vidstabdetect=shakiness=6:accuracy=12:result=t.trf", "-f", "null", "-"], at); run("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", "-y", "-i", abs, "-i", path.resolve(file), "-vf", "vidstabtransform=input=t.trf:smoothing=20:optzoom=1,unsharp=5:5:0.4", ...rest, out], at);
  });
}
// ── what is behind a person ──
export const PERSON_MODEL = { url: "https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx", file: path.join(TOOLS_DIR, "modnet.onnx"), size: 25888640, sha256: "07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9" };
export const personPython = () => hearPython() || voicePython(); // both have what it needs
const notes = (out) => path.join(ROOT, ".cache", "behind", `${path.basename(out)}.json`);
/** The recording a changed background was made from: {source, from}, or null. */
export function filmedAs(file) { try { const n = JSON.parse(fs.readFileSync(notes(file), "utf8")), source = path.join(ROOT, n.source); return fs.existsSync(source) ? { source, from: n.from } : null; } catch { return null; } }
/** The outline of the person, as a grey video. Kept, so another background takes seconds. */
function outline(file, from, to) {
  const dir = path.join(ROOT, ".cache", "behind"), out = path.join(dir, `${stamp(file, PERSON_MODEL.sha256, 2, from, to)}.mkv`); if (fs.existsSync(out)) return out;
  if (!personPython() || !fs.existsSync(PERSON_MODEL.file)) throw Object.assign(new Error("this needs the background tool: get it under Account → Set-up (free, 26 MB)"), { missing: "person", status: 409 });
  const v = probe(file).streams.find((s) => s.width), k = 576 / Math.max(v.width, v.height), even = (n) => Math.max(64, Math.round((n * k) / 32) * 32);
  fs.mkdirSync(dir, { recursive: true }); const tmp = fs.mkdtempSync(path.join(dir, ".make-")), job = path.join(tmp, "job.json"), part = path.join(tmp, "o.mkv");
  try {
    fs.writeFileSync(job, JSON.stringify({ model: PERSON_MODEL.file, video: path.resolve(file), from, seconds: r3(to - from), width: even(v.width), height: even(v.height), out: part }));
    const r = run(personPython(), ["-I", path.join(PKG_ROOT, "adapters/media/person.py"), job], { env: HF_ENV, allowFail: true }); if (r.status !== 0) fail(`the person could not be found in the picture: ${(r.stderr || "").trim().split("\n").at(-1)}`);
    if (JSON.parse(r.stdout.trim().split("\n").at(-1)).coverage < 0.01) fail("no person stands out in this clip, so there is nothing to put a new background behind");
    fs.renameSync(part, out); return out;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
/** Something else behind the person, from `from` to `to`: {blur: 0.5-2}, {colour: "#rrggbb"} or {picture: a picture or video file}. */
export function behind(file, from, to, what) {
  const was = filmedAs(file); if (was) return behind(was.source, r3(was.from + from), r3(was.from + to), what); // always from the recording, never on top of an earlier change
  if (to - from > 61) fail("the background can be changed for up to 1 minute of a clip at a time; split it first"); const picture = playable(file), sound = hasSound(file), { width: W, height: H } = probe(picture).streams.find((s) => s.width);
  const out = made(file, "behind", [from, to, what, what.picture ? stamp(what.picture) : 0], (tmp) => {
    const mask = outline(picture, from, to), d = String(r3(to - from)), size = `${W}:${H}`, moving = what.picture && !/\.(png|jpe?g|webp)$/i.test(what.picture), s = 480 / Math.max(W, H), small = `${Math.max(2, Math.round((W * s) / 2) * 2)}:${Math.max(2, Math.round((H * s) / 2) * 2)}`;
    // blurring only what is behind: the person is left out of the blur, or their colours would glow around them
    const back = what.blur ? `[b]scale=${small},format=rgba[bs];[mb]scale=${small},negate[mi];[bs][mi]alphamerge,format=gbrap,premultiply=inplace=1,gblur=sigma=${r3(9 * what.blur)}:steps=2:planes=15,unpremultiply=inplace=1,format=gbrp,scale=${size}:flags=bicubic[back]` : `[b]nullsink;[mb]nullsink;${what.colour ? `color=c=0x${what.colour.slice(1)}:s=${W}x${H}:r=30:d=${d}` : `[3:v]fps=30,scale=${size}:force_original_aspect_ratio=increase,crop=${size}`},setsar=1,format=gbrp[back]`;
    ffmpeg(["-ss", String(from), "-t", d, "-i", picture, "-i", mask, "-ss", String(from), "-t", d, "-i", file, ...(what.picture ? [...(moving ? ["-stream_loop", "-1"] : ["-loop", "1"]), "-t", d, "-i", what.picture] : []), "-filter_complex",
      `[0:v]fps=30,setsar=1,format=gbrp,split[a][b];[1:v]scale=${size}:flags=bicubic,format=gray,split[m][mb];[m]lut=y='clip((val-30)*255/200,0,255)'[mt];[a][mt]alphamerge,format=gbrap[front];${back};[back][front]overlay=format=gbrp:shortest=1,format=yuv420p[v]`,
      "-map", "[v]", ...(sound ? ["-map", "2:a:0", ...aac] : []), "-t", d, ...encode, tmp]);
  });
  fs.mkdirSync(path.dirname(notes(out)), { recursive: true }); fs.writeFileSync(notes(out), JSON.stringify({ source: rel(file), from })); return out;
}
/** The person alone, cut out from `from` to `to` of the clip, on nothing: it goes above the words, and the clip below them. */
export function person(file, from, to) {
  if (to - from > 61) fail("a person can be cut out for up to 1 minute of a clip at a time; split it first"); const picture = playable(file), { width: W, height: H } = probe(picture).streams.find((s) => s.width), k = Math.min(1, 1920 / Math.max(W, H)), size = `${Math.round((W * k) / 2) * 2}:${Math.round((H * k) / 2) * 2}`;
  return made(file, "person", [from, to], (tmp) => ffmpeg(["-ss", String(from), "-t", String(r3(to - from)), "-i", picture, "-i", outline(picture, from, to), "-filter_complex",
    `[0:v]fps=30,setsar=1,scale=${size}[a];[1:v]scale=${size}:flags=bicubic,format=gray,lut=y='clip((val-30)*255/200,0,255)'[m];[a][m]alphamerge,format=yuva420p[v]`, "-map", "[v]", "-an", "-c:v", "libvpx-vp9", "-crf", "20", "-b:v", "0", "-deadline", "realtime", "-cpu-used", "6", "-row-mt", "1", "-g", "30", "-auto-alt-ref", "0", tmp]), "webm");
}
/** The same seconds in the same time, but quick at the edges and slow around `at` (a second of the clip): the slowest moment runs at `slow` of the speed. Without sound. */
export function ramp(file, from, to, at, slow = 0.35) {
  const D = r3(to - from), w = r3(D / 2), c = r3(Math.min(D - w / 2, Math.max(w / 2, at - from))), top = 1 / slow, p = (1 - top / 4) / 0.75, q = top - p; if (D > 31) fail("a speed ramp works on up to 30 seconds of a clip; split it first"); if (D < 1) fail("this piece is too short for a speed ramp");
  // time in the new clip: the sum of 1/speed, with 1/speed = p + q·(1+cos)/2 around the slow moment, so nothing jumps
  const u = `clip(T-${c},${-w / 2},${w / 2})`, g = `(${p.toFixed(5)}*T+${q.toFixed(5)}*((${u}+${w / 2})/2+${(w / (4 * Math.PI)).toFixed(6)}*sin(2*PI*${u}/${w})))`, picture = playable(file), fps = String(probe(picture).streams.find((s) => s.width).avg_frame_rate).split("/").reduce((a, b) => a / b);
  return made(file, "ramp", [from, to, c, slow], (tmp) => ffmpeg(["-ss", String(from), "-t", String(D), "-i", picture, "-vf", `setpts=PTS-STARTPTS,setpts='${g}/TB',${fps >= 50 ? "fps=30" : `select='isnan(prev_selected_t)+gte(t-prev_selected_t,0.03)',minterpolate=fps=30:mi_mode=${D <= 8 ? "mci:mc_mode=obmc:me_mode=bidir:scd=fdiff" : "blend"}`},tpad=stop_mode=clone:stop_duration=0.2`, "-t", String(D), "-an", ...encode, tmp])); // pictures between the pictures, or the slow part would stutter; following every movement takes about 12 seconds for each second, so long pieces are only blended
}
/** Light, contrast and colour that would bring this picture to an ordinary, full range. Gentle on purpose. */
export function balance(file, from = 0, to = null) {
  const one = to == null, r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", ...(one ? [] : ["-ss", String(from), "-t", String(Math.max(0.2, to - from))]), "-i", file, "-vf", `${one ? "" : `fps=${Math.min(4, 24 / Math.max(1, to - from)).toFixed(3)},`}scale=64:64,format=rgb24`, ...(one ? ["-frames:v", "1"] : []), "-f", "rawvideo", "-"], { maxBuffer: 1e8 }), b = r.stdout; if (r.status !== 0 || b.length < 3) fail("the picture could not be read");
  const y = [], sat = []; for (let i = 0; i + 2 < b.length; i += 3) { const [R, G, B] = [b[i], b[i + 1], b[i + 2]], hi = Math.max(R, G, B); y.push(0.2126 * R + 0.7152 * G + 0.0722 * B); sat.push(hi ? (hi - Math.min(R, G, B)) / hi : 0); } y.sort((p, q) => p - q); const at = (p) => y[Math.floor(p * (y.length - 1))], clamp = (v, a, z) => +Math.min(z, Math.max(a, v)).toFixed(2), mean = sat.reduce((p, q) => p + q, 0) / sat.length;
  const light = clamp((118 / Math.max(20, at(0.5))) ** 0.45, 0.8, 1.35), contrast = clamp((215 / Math.max(60, at(0.97) - at(0.03))) ** 0.6, 0.95, 1.25), colour = mean < 0.03 ? 1 : clamp((0.36 / Math.max(0.1, mean)) ** 0.4, 0.9, 1.3); // a grey picture stays grey
  return { ...(Math.abs(light - 1) > 0.03 ? { light } : {}), ...(Math.abs(contrast - 1) > 0.03 ? { contrast } : {}), ...(Math.abs(colour - 1) > 0.03 ? { colour } : {}) };
}
/** Is a good part of this picture so bright that white words would be lost on it? Measured once and kept. */
export function glare(file, from = null, to = null, light = 1) {
  const kept = path.join(ROOT, ".cache", "glare", stamp(file, "glare1", from, to)); let lit; try { lit = JSON.parse(fs.readFileSync(kept, "utf8")); } catch {
    const r = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", "-v", "error", ...(from == null ? [] : ["-ss", String(from), "-t", String(Math.max(0.2, to - from))]), "-i", file, "-vf", `${from == null ? "" : `fps=${Math.min(4, 8 / Math.max(1, to - from)).toFixed(3)},`}scale=32:32:flags=area,format=gray`, ...(from == null ? ["-frames:v", "1"] : []), "-f", "rawvideo", "-"], { maxBuffer: 1e8 }); if (r.status !== 0 || !r.stdout.length) return false;
    lit = [...r.stdout].sort((a, b) => b - a)[Math.floor(r.stdout.length * 0.3)]; fs.mkdirSync(path.dirname(kept), { recursive: true }); fs.writeFileSync(kept, String(lit));
  }
  return lit * light > 135; // three tenths of the picture are at least this bright
}
/** Beats of a music file: {bpm, first, sure}. `sure` is false when no steady beat stands out. */
export function beats(file) {
  const b = samples(file), hop = 160, n = Math.min(Math.floor(b.length / 2 / hop), 9000), e = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < hop; k++) { const v = b.readInt16LE((i * hop + k) * 2) / 32768; s += v * v; } e[i] = Math.log(s / hop + 1e-6); }
  const on = e.map((v, i) => Math.max(0, v - (e[i - 2] ?? v))), mean = on.reduce((x, y) => x + y, 0) / n, z = on.map((v) => v - mean); let bestLag = 0, top = -1, sum = 0, count = 0;
  for (let lag = 33; lag <= 86; lag++) { let s = 0; for (let i = lag; i < n; i++) s += z[i] * (z[i - lag] + 0.5 * (z[i - 2 * lag] ?? 0)); sum += Math.abs(s); count++; if (s > top) { top = s; bestLag = lag; } }
  let exact = bestLag, high = -1; for (let lag = bestLag - 1; lag <= bestLag + 1; lag += 0.02) { let s = 0; for (let k = 1; k <= 16; k++) { const d = Math.round(lag * k); for (let i = d; i < n; i += 3) s += z[i] * z[i - d]; } if (s > high) { high = s; exact = lag; } }
  let phase = 0, most = -1; for (let p = 0; p < exact; p++) { let s = 0; for (let t = p; t < n; t += exact) s += on[Math.round(t)] ?? 0; if (s > most) { most = s; phase = p; } }
  return { bpm: +(6000 / exact).toFixed(2), first: phase / 100, sure: top > 2.2 * (sum / count) && top > 0 };
}

/** The captions of a clip when its file begins `by` seconds later or earlier. */
const later = (s, by) => (s.subs ? { subs: s.subs.map((x) => ({ ...x, from: r3(x.from + by), to: r3(x.to + by) })).filter((x) => x.to > 0.1).map((x) => (x.from < 0 ? { from: 0, to: x.to, text: x.text } : x)) } : {});
/** What app/prompt.mjs may ask about the files of `film`. */
export function mediaOf(film) {
  const at = (s) => [s.from || 0, Math.min(lengthOf(of(s)), (s.from || 0) + s.dur * (s.rate || 1))]; let now = film; const of = (s) => path.join(ROOT, now.assets.find((a) => a.role === s.asset).path), role = (r) => { const a = now.assets.find((x) => x.role === r); return path.join(ROOT, a.path); };
  return {
    see: (f) => { now = f; }, canHear: () => !!hearPython() && fs.existsSync(HEAR_MODEL.file), length: (r) => lengthOf(role(r)), silences: (r) => silences(role(r)), fillers: (r) => fillers(hear(role(r), now.names)), saying: (r, q) => saying(hear(role(r), now.names), q), captions: (r) => captions(hear(role(r), now.names)), moved,
    boring: (r) => { const f = role(r), still = analyzeVideo(playable(f)).idle.map(([a, b]) => [a + 0.3, b - 0.3]).filter(([a, b]) => b - a > 0.3); if (!hasSound(f)) return still; const quiet = silences(f, { longest: 0.4 }); return still.flatMap(([a, b]) => quiet.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([c, d]) => d - c > 0.3)); }, // a still picture with someone speaking is not boring
    best: (r, keep, seconds) => { const f = role(r); let h = null; try { h = hasSound(f) ? hear(f, now.names) : null; } catch { /* without the listening tool the shots decide */ } return best(f, keep, seconds, h); },
    tight: (r, keep) => rel(tight(role(r), keep)),
    reversed: (s) => ({ path: rel(reversed(of(s), ...at(s))), set: { from: null, skip: null, full: null, subs: null } }), steady: (s) => ({ path: rel(steady(of(s))) }),
    behind: (s, what) => { // a second more than is shown, for a dissolve into the next scene
      const f = of(s), [a, b] = at(s), v = what.asset ? { picture: role(what.asset) } : what; return { path: rel(behind(f, r3(a), r3(Math.min(lengthOf(f), b + 1)), v)), set: { from: null, skip: null, full: null, ...later(s, -a) } }; },
    front: (s) => { const f = of(s), [a, b] = at(s), from = r3(Math.max(0, a - 1)), to = r3(Math.min(lengthOf(f), b + 1)); return { path: rel(person(f, from, to)), from, to }; }, // a second more at each side, so that the scene can still be trimmed
    ramp: (s, t, slow) => { const [a, b] = at(s); return { path: rel(ramp(of(s), r3(a), r3(b), r3(a + t * (s.rate || 1)), slow)), set: { from: null, skip: null, full: null, rate: null, dur: r3(b - a), sound: null, subs: null } }; },
    place: findPlace, country: findCountry,
    asFilmed: (s) => { const was = filmedAs(of(s)); return was && { path: rel(was.source), set: { from: r3(was.from + (s.from || 0)), skip: null, full: null, ...later(s, was.from) } }; },
    still: (s, t) => rel(stillAt(of(s), (s.from || 0) + t * (s.rate || 1))),
    balance: (s) => { const f = of(s); return s.type === "image" ? balance(f) : balance(playable(f), ...at(s)); },
    beats: async (f) => { if (f.track) { const b = beats(path.join(ROOT, f.track.path)), from = f.track.from || 0, gap = 60 / b.bpm; return { ...b, first: ((b.first - from) % gap + gap) % gap }; } if (f.mood === "none") return null; const { MOODS } = await import("../adapters/audio/synth.mjs"); return { bpm: MOODS[f.mood || "confident"].bpm, first: 0, sure: true }; },
  };
}
