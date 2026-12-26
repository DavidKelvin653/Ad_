// The sound of a video: music (made here or the owner's file), voice lines and the sound of clips, mixed the same way
// for a render and for listening in the editor.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, validateBrief } from "../scripts/lib/brief.mjs";
import { synthesize, writeWav } from "../adapters/audio/synth.mjs";
import { ffmpeg, mixSoundtrack, probe, durationOf } from "../adapters/media/ffmpeg.mjs";
import { makeNarration } from "../adapters/voice/voice.mjs";
import { build } from "../templates/film/build.mjs";
import { layersOf } from "../templates/film/scenes.mjs";

const hasSound = (file) => probe(file).streams.some((s) => s.codec_type === "audio");
/** The clips of a film that keep their own sound, cut to what is on screen and brought to an even loudness. */
function clipSounds(brief, T, dir) {
  if (brief.category !== "film") return [];
  // a video lying on a scene is heard the same way
  return brief.content.scenes.flatMap((s, i) => [{ ...s, id: s.id ?? `s${i + 1}` }, ...layersOf(s).flatMap((o, k) => (o.sound ? [{ id: s.id ?? `s${i + 1}`, type: "clip", sound: true, asset: o.asset, from: o.from, name: `over${k}` }] : []))]).flatMap((s, i) => {
    const id = s.id ?? `s${i + 1}`, file = s.type === "clip" && s.sound && brief._media[s.asset], rate = s.rate || 1; if (!file || !hasSound(file)) return [];
    const at = T[id], dur = at.end - at.start, out = path.join(dir, `clip-${id}${s.name ? `-${s.name}` : ""}.wav`), speed = rate < 0.5 ? `atempo=0.5,atempo=${rate / 0.5}` : `atempo=${rate}`;
    if ((s.from || 0) >= durationOf(file) - 0.05) return []; // the clip is over before this scene begins
    ffmpeg(["-ss", String(s.from || 0), "-t", String(dur * rate), "-i", file, "-vn", "-map", "0:a:0", "-af", `${speed},${s.clean ? "highpass=f=80,afftdn=nr=18:nf=-35:tn=1," : ""}loudnorm=I=-18:TP=-2:LRA=11,${s.volume != null && s.volume !== 1 ? `volume=${s.volume},` : ""}aresample=48000,afade=t=in:d=0.04,afade=t=out:st=${Math.max(0, dur - 0.08)}:d=0.08`, "-ac", "2", "-t", String(dur), out]);
    return [{ file: out, start: at.start, dur }];
  });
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
    writeWav(music, synthesize({ duration: brief.durationSeconds, cuts: Object.values(T).slice(1).map((s) => s.start), dings: Object.values(T).flatMap((s) => s.dings || []), impact: T.cta?.start ?? null, mood: a.mood || "confident", seed: a.seed ?? 7, dropAt: Object.values(T)[1]?.start ?? 0 }));
    rights.push({ role: "music", file: music, rights: "original, synthesised locally by adapters/audio/synth.mjs (no samples)" });
  } else if (a.music === "file") {
    music = path.join(dir, "music" + path.extname(brief._media.music)); fs.copyFileSync(brief._media.music, music);
    rights.push({ role: "music", file: music, rights: a.musicRights || "supplied by user" });
  }
  if (clips.length) rights.push({ role: "clip sound", file: dir, rights: "supplied by user" });
  if (!music && !voices.length) return { file: null, rights };
  const file = path.join(dir, "soundtrack.wav");
  mixSoundtrack({ out: file, total: brief.durationSeconds, music, musicGainDb: (voices.length ? -2 : 0) + (a.musicDb || 0), musicFrom: a.musicFrom, musicLoop: a.musicLoop, dips: musicDips(brief, T), voices });
  return { file, rights };
}

const CACHE = path.join(ROOT, ".cache", "sound");
export const soundFile = (key) => (/^[0-9a-f]{64}$/.test(key) ? path.join(CACHE, `${key}.m4a`) : null);
/** The whole sound of an unrendered film, exactly as a render would mix it. Made once per content. */
export function filmSound(brief) {
  const b = validateBrief(structuredClone(brief)), T = build(b, { media: {}, sizes: {}, captions: [], audio: null }).timeline, stamp = (f) => { const s = fs.statSync(f); return [f, s.size, s.mtimeMs]; };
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
