// Optional narration adapter.
//  - mode "kokoro": local CPU text-to-speech through HyperFrames' built-in `tts`
//    command (Kokoro-82M via kokoro-onnx). Requires `pip install kokoro-onnx soundfile`;
//    the model is downloaded once on first use and cached.
//  - mode "file": a narration file the user supplied (one file, starts at 0 s or voice.start).
import path from "node:path";
import fs from "node:fs";
import { run, ffmpeg, durationOf } from "../media/ffmpeg.mjs";
import { hyperframesCli, HF_ENV } from "../../scripts/lib/hf.mjs";
import { kokoroModelPresent, KOKORO_FILES } from "../../engine/capabilities.mjs";
import crypto from "node:crypto";
import { ROOT, PKG_ROOT } from "../../scripts/lib/brief.mjs";
import { TONES } from "./tones.mjs";
import { EXPRESSIVE, speakExpressive } from "./expressive.mjs";
export { TONES };
const TTS_CACHE = path.join(ROOT, ".cache", "tts");

export function kokoroAvailable() {
  for (const py of [HF_ENV.HYPERFRAMES_PYTHON, "python3", "python"].filter(Boolean)) {
    try {
      if (run(py, ["-c", "import kokoro_onnx, soundfile"], { allowFail: true }).status === 0) return true;
    } catch {}
  }
  return false;
}

const needVoice = () => {
  if (!kokoroAvailable()) {
    throw new Error("voice.mode is kokoro but kokoro-onnx is not installed. Run: python -m venv .venv-voice && .venv-voice/bin/pip install kokoro-onnx soundfile  (Windows: .venv-voice\\Scripts\\pip ...), or set voice.mode to none");
  }
  // never let a render silently download a ~340 MB model: that is an explicit, separate step
  if (!kokoroModelPresent()) throw new Error("the Kokoro voice model is not downloaded yet. Run `npm run models:voice` once (about 340 MB from the kokoro-onnx GitHub releases), or set voice.mode to none");
};
/** Spoken form of a web address or brand: "ledgerly.app" → "ledgerly dot app". */
export const spoken = (t) => String(t).replace(/([a-z0-9])\.([a-z]{2,})/gi, "$1 dot $2").replace(/\bio\b/gi, "I O");
export const VOICES = { af_heart: "Warm (US, female)", am_michael: "Calm (US, male)", bf_emma: "Clear (UK, female)", bm_george: "Assured (UK, male)", am_fenrir: "Lively (US, male)", af_bella: "Bright (US, female)", am_puck: "Playful (US, male)", ...EXPRESSIVE };
export const isExpressive = (voiceId) => Object.hasOwn(EXPRESSIVE, voiceId || "");
// what a recording booth and an engineer add: no rumble, less boxiness, clearer consonants, softer s, steady level
const POLISH = "highpass=f=75,equalizer=f=280:t=q:w=1.1:g=-2.5,equalizer=f=3400:t=q:w=0.9:g=2.5,treble=g=2:f=8500,deesser=i=0.25,acompressor=threshold=0.1:ratio=3:attack=6:release=120:makeup=1.7,alimiter=limit=0.89:level=0";
export const spokenFile = (key) => (/^[0-9a-f]{64}$/.test(key) ? path.join(TTS_CACHE, `${key}.wav`) : null);
const CLEAN = "highpass=f=75,alimiter=limit=0.89:level=0";
function speakStrong(text, voiceId, tone, take) { // the model sets its own pace, so `speed` has no meaning here
  const { strength } = TONES[Object.hasOwn(TONES, tone || "") ? tone : "natural"], key = crypto.createHash("sha256").update(JSON.stringify(["chatterbox-q4", "2", voiceId, strength, CLEAN, text, take])).digest("hex"), file = spokenFile(key);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(TTS_CACHE, { recursive: true }); const tmp = path.join(TTS_CACHE, `.${process.pid}-${key.slice(0, 12)}`), job = `${tmp}.json`, raw = `${tmp}-raw.wav`, wav = `${tmp}.wav`;
    try { speakExpressive(String(text), { voiceId, strength, out: raw, job, take }); ffmpeg(["-i", raw, "-af", `${CLEAN},aresample=48000`, "-ac", "1", "-c:a", "pcm_s16le", wav]); fs.renameSync(wav, file); }
    finally { for (const f of [job, raw, wav]) fs.rmSync(f, { force: true }); }
  }
  return { key, file, seconds: +durationOf(file).toFixed(3) };
}
/** One line of speech. The same line in the same voice at the same speed is made once and reused; kept per workspace in .cache/tts/. */
export function speak(text, { voiceId = "af_heart", speed, tone, take } = {}) {
  if (isExpressive(voiceId)) return speakStrong(text, voiceId, tone, take || 0);
  const style = Object.hasOwn(TONES, tone || "") ? TONES[tone] : null; // without a style the line is read as it always was
  const key = crypto.createHash("sha256").update(JSON.stringify(["kokoro-v1.0", voiceId, speed || 1, text, ...(style ? ["4", style, POLISH] : [])])).digest("hex"), file = spokenFile(key);
  if (!fs.existsSync(file)) {
    needVoice(); fs.mkdirSync(TTS_CACHE, { recursive: true });
    // the words go through a file: as an argument, "--text-file=…" or "notes.txt" would make the tool read another file aloud
    const tmp = path.join(TTS_CACHE, `.${process.pid}-${key.slice(0, 12)}`), words = `${tmp}.txt`, wav = `${tmp}.wav`;
    if (style) {
      const job = `${tmp}.json`, raw = `${tmp}-raw.wav`, py = HF_ENV.HYPERFRAMES_PYTHON || "python3", rate = Math.round(24000 * style.pitch);
      try {
        fs.writeFileSync(job, JSON.stringify({ model: KOKORO_FILES[0], voices: KOKORO_FILES[1], voice: voiceId, text: String(text), out: raw, rows: style.rows, speed: ((speed || 1) * style.speed) / style.pitch, move: style.move }));
        run(py, [path.join(PKG_ROOT, "adapters/voice/speak.py"), job], { env: HF_ENV }); ffmpeg(["-i", raw, "-af", `asetrate=${rate},aresample=48000,${POLISH}`, "-ac", "1", "-c:a", "pcm_s16le", wav]); fs.renameSync(wav, file);
      } finally { for (const f of [job, raw, wav]) fs.rmSync(f, { force: true }); }
    } else try { fs.writeFileSync(words, String(text)); hyperframesCli(["tts", "--text-file", words, "--voice", voiceId, "--output", wav, ...(speed ? ["--speed", String(speed)] : [])]); fs.renameSync(wav, file); }
    finally { fs.rmSync(words, { force: true }); fs.rmSync(wav, { force: true }); }
  }
  return { key, file, seconds: +durationOf(file).toFixed(3) };
}

/**
 * Produce narration segments placed on scene starts.
 * @returns {Array<{file, start, dur, text, scene}>}
 */
export function makeNarration(brief, timelineMap, outDir) {
  const v = brief.voice;
  fs.mkdirSync(outDir, { recursive: true });
  if (v.mode === "file") {
    const dst = path.join(outDir, "narration" + path.extname(brief._media.voice));
    fs.copyFileSync(brief._media.voice, dst);
    const dur = durationOf(dst);
    const start = Number(v.start || 0);
    // A supplied file has no known segment boundaries: captions come from voice.script
    // only when each line carries explicit start/end times.
    return [{ file: dst, start, dur, text: null, scene: null }];
  }
  if (v.mode !== "kokoro") return []; // "kokoro" means: made on this machine, by either voice model
  if (!isExpressive(v.voiceId)) needVoice();
  const segs = [];
  let cursor = 0;
  // lines may target scenes a shorter cut leaves out (e.g. feature 2 in a 15 s edit): skip those
  const lines = v.script.filter((l) => !l.scene || timelineMap[l.scene]);
  lines.forEach((line, i) => {
    const file = path.join(outDir, `vo-${String(i).padStart(2, "0")}.wav`);
    fs.copyFileSync(speak(line.text, { ...v, tone: line.tone, take: line.take }).file, file);
    const dur = durationOf(file);
    segs.push({ file, start: 0, dur: +dur.toFixed(3), text: line.text, caption: line.caption || line.text, scene: line.scene, offset: line.offset });
  });
  return placeNarration(segs, timelineMap, { warn: false });
}

/** Seconds of voice each scene needs (lines + lead-in + breath), for voice-led scene timing. */
export function sceneNeeds(segs, { lead = 0.3, gap = 0.12, tail = 0.3 } = {}) {
  const need = {};
  for (const s of segs) if (s.scene) need[s.scene] = (need[s.scene] ?? lead + tail - gap) + s.dur + gap;
  return need;
}

/** Place measured lines on scene starts (never overlapping); warn about lines that spill past their scene. */
export function placeNarration(segs, timelineMap, { warn = true, lead = 0.3, total = Infinity } = {}) {
  let cursor = 0;
  const out = segs.map((s) => {
    const scene = timelineMap[s.scene];
    const wanted = scene ? scene.start + (s.offset ?? lead) : cursor;
    const start = Math.max(wanted, cursor + 0.12);
    if (warn && scene && start + s.dur > scene.end + 0.3) console.warn(`  ! narration "${s.caption}" (${s.dur.toFixed(2)} s) runs ${(start + s.dur - scene.end).toFixed(2)} s past scene "${s.scene}"`);
    cursor = start + s.dur;
    return { ...s, start: +start.toFixed(3) };
  });
  if (cursor > total - 0.8) throw new Error(`narration ends at ${cursor.toFixed(2)} s but the ad is ${total} s: shorten the script or raise durationSeconds`);
  return out;
}
