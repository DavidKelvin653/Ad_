// The optional expressive voice: Chatterbox (Resemble AI, MIT licence) on this machine's processor.
// The model is installed only by `npm run models:expressive`; the two speakers come with the app (speakers/README.md).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../media/ffmpeg.mjs";
import { HF_ENV } from "../../scripts/lib/hf.mjs";
import { PKG_ROOT } from "../../scripts/lib/brief.mjs";
import { memory } from "../../engine/hardware.mjs";

export const EXPRESSIVE = { cx_standard: "Expressive (US)", cx_lively: "Expressive, lively (US, male)" };
const REPO = "https://huggingface.co/onnx-community/chatterbox-ONNX/resolve/3cab09af388d3f02bba43443fce88c1f4525ac43";
export const EXPRESSIVE_DIR = path.join(os.homedir(), ".cache", "ai-commercial-studio", "chatterbox");
/** Fixed version, sizes in bytes and fingerprints of everything that is downloaded. */
export const EXPRESSIVE_FILES = [
  ["tokenizer.json", 28543, "ecddf6aaae85e271610a2743409f7e447886957d0b0836687c1eaec5ccac2891"],
  ["embed_tokens.onnx", 13286, "160722ec14789f616abdb1e31916cbbf9223c03fde0ab546d64ca74fb72e430b"],
  ["embed_tokens.onnx_data", 61640704, "898c563c3a5ca1b9ea10ce89b0cdcf252b0bb5ab460dfc4eadea003b56e5d2ee"],
  ["language_model_q4.onnx", 227911, "7f8cdca83b2493536cbf3acf421199808a3d68736f55f4eabd20ef8a99da4313"],
  ["language_model_q4.onnx_data", 353621248, "5203d1e83c159316f9923c5c83759f6a34f87be1322ce4ad0facd9fc4aef4790"],
  ["conditional_decoder.onnx", 6350448, "1656d0d31332bae1854839959a3139300ebb67c178651dfa3f8c5fbfa5351351"],
  ["conditional_decoder.onnx_data", 533970816, "51d58345a272747665ec9d5bb61e01835258a940e321a288582ac4c18cf01b5a"],
].map(([name, size, sha256]) => ({ name, size, sha256, url: `${REPO}/${name === "tokenizer.json" ? "" : "onnx/"}${name}`, file: path.join(EXPRESSIVE_DIR, name) }));
export const expressivePresent = () => EXPRESSIVE_FILES.every((f) => fs.existsSync(f.file) && fs.statSync(f.file).size === f.size);
export const EXPRESSIVE_GB = 2.5; // free memory it needs, with a margin
const NEEDS = "the expressive voice is not installed. Get it under Account → Set-up (about 1 GB, free; in a terminal: npm run models:expressive), or choose another voice";

/** Speak one line into `out` (24 kHz). `strength`: 0 flat to 1 very expressive. */
export function speakExpressive(text, { voiceId, strength, out, job, take = 0 }) {
  if (!expressivePresent()) throw new Error(NEEDS);
  const free = memory().availableGB; if (free < EXPRESSIVE_GB) throw new Error(`the expressive voice needs about ${EXPRESSIVE_GB} GB of free memory and this computer has ${free.toFixed(1)} GB free: close other programs, or choose another voice`);
  fs.writeFileSync(job, JSON.stringify({ dir: EXPRESSIVE_DIR, speakers: path.join(PKG_ROOT, "adapters/voice/speakers"), voice: voiceId, text, out, strength, takes: 4, take, enough: Number(process.env.ACS_VOICE_ENOUGH) || 0.95 })); // how clearly a take must be understood before no other is tried
  const r = run(HF_ENV.HYPERFRAMES_PYTHON || "python3", [path.join(PKG_ROOT, "adapters/voice/expressive.py"), job], { env: HF_ENV, allowFail: true });
  if (r.status !== 0) { const why = (r.stderr || "").trim().split("\n").at(-1); throw new Error(/^the expressive voice/.test(why) ? why : /No module named/.test(why) ? "the expressive voice needs onnxruntime, numpy and soundfile in .venv-voice (README, Voice)" : `the expressive voice failed: ${why}`); }
  return JSON.parse(r.stdout.trim().split("\n").at(-1));
}
