// The sound of a video: music (made here or the owner's file), voice lines and the sound of clips, mixed the same way
// for a render and for listening in the editor.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, validateBrief } from "../scripts/lib/brief.mjs";
import { synthesize, writeWav } from "../adapters/audio/synth.mjs";
import { ffmpeg, mixSoundtrack, probe } from "../adapters/media/ffmpeg.mjs";
import { makeNarration } from "../adapters/voice/voice.mjs";
import { build } from "../templates/film/build.mjs";
import { layersOf } from "../templates/film/scenes.mjs";

const CACHE = path.join(ROOT, ".cache", "sound"), PARTS = path.join(CACHE, "parts");
const stamp = (f) => { const s = fs.statSync(f); return [f, s.size, s.mtimeMs]; }, hash = (...x) => crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
/** A piece of sound that is made once and kept: `make(file)` writes it. Changing one scene of a film then leaves the sound of the others alone. */
function kept(key, make) {
  const file = path.join(PARTS, key); if (fs.existsSync(file)) { try { fs.utimesSync(file, new Date(), new Date()); } catch {} return file; }
  fs.mkdirSync(PARTS, { recursive: true }); const tmp = `${file.replace(/(\.\w+)$/, `.${process.pid}.tmp$1`)}`; try { make(tmp); fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); } return file;
}
/** Keeps the newest gigabyte of pieces; all of them can be made again. */
function tidyParts(most = 1e9) { let sum = 0; for (const [f, s] of fs.readdirSync(PARTS).map((n) => path.join(PARTS, n)).flatMap((f) => { try { return [[f, fs.statSync(f)]]; } catch { return []; } }).sort((a, b) => b[1].mtimeMs - a[1].mtimeMs)) if ((sum += s.size) > most && Date.now() - s.mtimeMs > 600e3) fs.rmSync(f, { force: true }); }
/** Lays pieces (raw 48 kHz stereo) end to end in as few files as they need, each as long as the film: a film of a hundred clips is mixed from one or two sounds, not a hundred. */
function lay(pieces, dir) {
  const lanes = []; for (const p of [...pieces].sort((a, b) => a.start - b.start)) { const l = lanes.find((x) => x.end <= p.start + 1e-6); if (l) { l.list.push(p); l.end = p.start + p.dur; } else lanes.push({ list: [p], end: p.start + p.dur }); }
  return lanes.map((l, i) => {
    const file = path.join(dir, `clips-${i + 1}.wav`), fd = fs.openSync(file, "w"); let size = 0;
    try { for (const p of l.list) { const at = 4 * Math.round(p.start * 48000), most = 4 * Math.round(p.dur * 48000), b = fs.readFileSync(p.file).subarray(0, most); fs.writeSync(fd, b, 0, b.length, 44 + at); size = Math.max(size, at + b.length); }
      const h = Buffer.alloc(44); h.write("RIFF", 0); h.writeUInt32LE(36 + size, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(size, 40); fs.writeSync(fd, h, 0, 44, 0); } finally { fs.closeSync(fd); }
    return { file, start: 0 };
  });
}
/** The clips of a film that keep their own sound, cut to what is on screen and brought to an even loudness. */
function clipSounds(brief, T, dir) {
  if (brief.category !== "film") return [];
  const known = new Map(), about = (f) => { if (!known.has(f)) { const p = probe(f); known.set(f, { sound: p.streams.some((s) => s.codec_type === "audio"), length: Number(p.format.duration), stamp: stamp(f) }); } return known.get(f); };
  // a video lying on a scene is heard the same way
  const pieces = brief.content.scenes.flatMap((s, i) => [{ ...s, id: s.id ?? `s${i + 1}` }, ...layersOf(s).flatMap((o, k) => (o.sound ? [{ id: s.id ?? `s${i + 1}`, type: "clip", sound: true, asset: o.asset, from: o.from, name: `over${k}` }] : []))]).flatMap((s, i) => {
    const id = s.id ?? `s${i + 1}`, file = s.type === "clip" && s.sound && brief._media[s.asset], rate = s.rate || 1; if (!file || !about(file).sound) return [];
    const at = T[id], dur = at.end - at.start, speed = rate < 0.5 ? `atempo=0.5,atempo=${rate / 0.5}` : `atempo=${rate}`;
    if ((s.from || 0) >= about(file).length - 0.05) return []; // the clip is over before this scene begins
    const args = ["-ss", String(s.from || 0), "-t", String(dur * rate), "-i", file, "-vn", "-map", "0:a:0", "-af", `${speed},${s.clean ? "highpass=f=80,afftdn=nr=18:nf=-35:tn=1," : ""}loudnorm=I=-18:TP=-2:LRA=11,${s.volume != null && s.volume !== 1 ? `volume=${s.volume},` : ""}aresample=48000,afade=t=in:d=0.04,afade=t=out:st=${Math.max(0, dur - 0.08)}:d=0.08`, "-ac", "2", "-ar", "48000", "-t", String(dur), "-c:a", "pcm_s16le", "-f", "s16le"];
    return [{ file: kept(hash("clip-1", about(file).stamp, args) + ".pcm", (out) => ffmpeg([...args, out])), start: at.start, dur }];
  });
  return lay(pieces, dir);
}
const GAIN = { quiet: 0.2, off: 0 };
/** Where scenes ask for quieter music or none; neighbours that ask the same are one stretch. */
export function musicDips(brief, T) {
  if (brief.category !== "film") return [];
  const out = []; brief.content.scenes.forEach((s, i) => { const at = T[s.id ?? `s${i + 1}`]; if (!s.music) return; const last = out.at(-1); if (last?.level === s.music && Math.abs(last.end - at.start) < 1e-3) last.end = at.end; else out.push({ level: s.music, start: at.start, end: at.end }); });
  return out.map((d) => ({ start: d.start ? d.start : -1, end: d.end >= brief.durationSeconds - 1e-3 ? d.end + 1 : d.end, gain: GAIN[d.level] })); // no glide at the very start or end of the film
}
/** @returns {{file: string|null, rights: object[]}} the mixed soundtrack of `brief` in `dir` */
export function makeSoundtrack(brief, T, narration, dir) {
  fs.mkdirSync(dir, { recursive: true }); const a = brief.audio, rights = [], clips = clipSounds(brief, T, dir), voices = [...narration, ...clips]; let music = null;
  if (a.music === "generate") {
    music = path.join(dir, "music.wav");
    const song = { duration: brief.durationSeconds, cuts: Object.values(T).slice(1).map((s) => s.start), dings: Object.values(T).flatMap((s) => s.dings || []), impact: T.cta?.start ?? null, mood: a.mood || "confident", seed: a.seed ?? 7, dropAt: Object.values(T)[1]?.start ?? 0 };
    fs.copyFileSync(kept(hash("music-1", song) + ".wav", (out) => writeWav(out, synthesize(song))), music);
    rights.push({ role: "music", file: music, rights: "original, synthesised locally by adapters/audio/synth.mjs (no samples)" });
  } else if (a.music === "file") {
    music = path.join(dir, "music" + path.extname(brief._media.music)); fs.copyFileSync(brief._media.music, music);
    rights.push({ role: "music", file: music, rights: a.musicRights || "supplied by user" });
  }
  if (clips.length) rights.push({ role: "clip sound", file: dir, rights: "supplied by user" });
  if (!music && !voices.length) return { file: null, rights };
  const file = path.join(dir, "soundtrack.wav");
  const mix = { total: brief.durationSeconds, musicGainDb: (voices.length ? -2 : 0) + (a.musicDb || 0), musicFrom: a.musicFrom, musicLoop: a.musicLoop, dips: musicDips(brief, T) }, holds = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
  fs.copyFileSync(kept(hash("mix-1", mix, music && holds(music), voices.map((v) => [v.start, holds(v.file)])) + ".wav", (out) => mixSoundtrack({ ...mix, out, music, voices })), file); // new pictures with the same sound need no new mix
  if (fs.existsSync(PARTS)) tidyParts();
  return { file, rights };
}

export const soundFile = (key) => (/^[0-9a-f]{64}$/.test(key) ? path.join(CACHE, `${key}.m4a`) : null);
/** The whole sound of an unrendered film, exactly as a render would mix it. Made once per content. */
export function filmSound(brief) {
  const b = validateBrief(structuredClone(brief)), T = build(b, { media: {}, sizes: {}, captions: [], audio: null }).timeline;
  const clips = b.content.scenes.filter((s) => (s.type === "clip" && s.sound) || layersOf(s).some((o) => o.sound)), used = [...(b.audio.music === "file" ? [b._media.music] : []), ...clips.flatMap((s) => [s.type === "clip" && s.sound && b._media[s.asset], ...layersOf(s).map((o) => o.sound && b._media[o.asset])]).filter(Boolean)];
  const key = crypto.createHash("sha256").update(JSON.stringify(["2", b.voice, b.audio, T, clips, musicDips(b, T), used.map(stamp)])).digest("hex"), file = soundFile(key);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(CACHE, { recursive: true }); const dir = fs.mkdtempSync(path.join(CACHE, ".make-"));
    try {
      const narration = makeNarration(b, T, dir), last = narration.at(-1); if (last && last.start + last.dur > b.durationSeconds - 0.2) throw new Error("the voice runs past the end of the film: make the last scenes longer, or use \"Make the voice and fit the scenes\"");
      const { file: wav } = makeSoundtrack(b, T, narration, dir); if (!wav) return { key: null, seconds: b.durationSeconds };
      const out = path.join(dir, "sound.m4a"); ffmpeg(["-i", wav, "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out]); fs.renameSync(out, file);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    const old = fs.readdirSync(CACHE).filter((f) => f.endsWith(".m4a")).map((f) => path.join(CACHE, f)).sort((x, y) => fs.statSync(y).mtimeMs - fs.statSync(x).mtimeMs).slice(20); for (const f of old) fs.rmSync(f, { force: true }); // it can always be made again
  }
  return { key, seconds: b.durationSeconds };
}
