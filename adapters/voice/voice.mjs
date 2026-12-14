// Optional narration adapter.
//  - mode "kokoro": local CPU text-to-speech through HyperFrames' built-in `tts`
//    command (Kokoro-82M via kokoro-onnx). Requires `pip install kokoro-onnx soundfile`;
//    the model is downloaded once on first use and cached.
//  - mode "file": a narration file the user supplied (one file, starts at 0 s or voice.start).
import path from "node:path";
import fs from "node:fs";
import { run, durationOf } from "../media/ffmpeg.mjs";
import { hyperframesCli, HF_ENV } from "../../scripts/lib/hf.mjs";

export function kokoroAvailable() {
  for (const py of [HF_ENV.HYPERFRAMES_PYTHON, "python3", "python"].filter(Boolean)) {
    try {
      if (run(py, ["-c", "import kokoro_onnx, soundfile"], { allowFail: true }).status === 0) return true;
    } catch {}
  }
  return false;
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
  if (!kokoroAvailable()) {
    throw new Error("voice.mode is kokoro but kokoro-onnx is not installed. Run: python -m venv .venv-voice && .venv-voice/bin/pip install kokoro-onnx soundfile  (Windows: .venv-voice\\Scripts\\pip ...), or set voice.mode to none");
  }
  const segs = [];
  let cursor = 0;
  v.script.forEach((line, i) => {
    const file = path.join(outDir, `vo-${String(i).padStart(2, "0")}.wav`);
    const args = ["tts", line.text, "--voice", v.voiceId || "af_heart", "--output", file];
    if (v.speed) args.push("--speed", String(v.speed));
    hyperframesCli(args);
    const dur = durationOf(file);
    const scene = timelineMap[line.scene];
    const wanted = scene ? scene.start + (line.offset ?? 0.35) : cursor;
    const start = Math.max(wanted, cursor + 0.1);
    if (scene && start + dur > scene.end + 0.25) {
      console.warn(`  ! narration line ${i} (${dur.toFixed(2)} s) overruns scene "${line.scene}" (ends ${scene.end}s); consider shorter copy`);
    }
    segs.push({ file, start: +start.toFixed(3), dur: +dur.toFixed(3), text: line.text, scene: line.scene });
    cursor = start + dur;
  });
  return segs;
}
