// Optional narration adapter.
//  - mode "kokoro": local CPU text-to-speech through HyperFrames' built-in `tts`
//    command (Kokoro-82M via kokoro-onnx). Requires `pip install kokoro-onnx soundfile`;
//    the model is downloaded once on first use and cached.
//  - mode "file": a narration file the user supplied (one file, starts at 0 s or voice.start).
import path from "node:path";
import fs from "node:fs";
import { run, durationOf } from "../media/ffmpeg.mjs";
import { hyperframesCli, HF_ENV } from "../../scripts/lib/hf.mjs";
import { kokoroModelPresent } from "../../engine/capabilities.mjs";
import crypto from "node:crypto";
import { ROOT } from "../../scripts/lib/brief.mjs";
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
export const VOICES = { af_heart: "Warm (US, female)", am_michael: "Calm (US, male)", bf_emma: "Clear (UK, female)", bm_george: "Assured (UK, male)" };
export const spokenFile = (key) => (/^[0-9a-f]{64}$/.test(key) ? path.join(TTS_CACHE, `${key}.wav`) : null);
/** One line of speech. The same line in the same voice at the same speed is made once and reused; kept per workspace in .cache/tts/. */
export function speak(text, { voiceId = "af_heart", speed } = {}) {
  const key = crypto.createHash("sha256").update(JSON.stringify(["kokoro-v1.0", voiceId, speed || 1, text])).digest("hex"), file = spokenFile(key);
  if (!fs.existsSync(file)) {
    needVoice(); fs.mkdirSync(TTS_CACHE, { recursive: true });
    // the words go through a file: as an argument, "--text-file=…" or "notes.txt" would make the tool read another file aloud
    const tmp = path.join(TTS_CACHE, `.${process.pid}-${key.slice(0, 12)}`), words = `${tmp}.txt`, wav = `${tmp}.wav`;
    try { fs.writeFileSync(words, String(text)); hyperframesCli(["tts", "--text-file", words, "--voice", voiceId, "--output", wav, ...(speed ? ["--speed", String(speed)] : [])]); fs.renameSync(wav, file); }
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
  if (v.mode !== "kokoro") return [];
  needVoice();
  const segs = [];
  let cursor = 0;
  // lines may target scenes a shorter cut leaves out (e.g. feature 2 in a 15 s edit): skip those
  const lines = v.script.filter((l) => !l.scene || timelineMap[l.scene]);
  lines.forEach((line, i) => {
    const file = path.join(outDir, `vo-${String(i).padStart(2, "0")}.wav`);
    fs.copyFileSync(speak(line.text, v).file, file);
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
