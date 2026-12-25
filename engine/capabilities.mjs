// Capability detection: what this machine can do, and the safe settings that follow from it.
// Never downloads anything and never contacts a remote host. (It may look at Ollama on 127.0.0.1.)
//   detectCapabilities() -> { machine, tools, models, gpu, localOnly, preset, warnings }
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { memory, renderPlan, PROFILES, hardwareEncoder } from "./hardware.mjs";
import { expressivePresent } from "../adapters/voice/expressive.mjs";
import { PKG_ROOT, ROOT } from "../scripts/lib/brief.mjs";

const GB = 1024 ** 3;
const run = (cmd, args, timeout = 5000) => {
  try {
    const r = spawnSync(cmd, args, { encoding: "utf8", timeout });
    return r.status === 0 ? (r.stdout || r.stderr || "").trim() : null;
  } catch { return null; }
};
const which = (bin) => run(process.platform === "win32" ? "where" : "which", [bin]);

/** Local-only mode (the default): providers that leave this machine are refused. ACS_LOCAL_ONLY=0 lifts it. */
export const localOnly = () => process.env.ACS_LOCAL_ONLY !== "0";

export const KOKORO_FILES = ["models/kokoro-v1.0.onnx", "voices/voices-v1.0.bin"].map((f) => path.join(os.homedir(), ".cache", "hyperframes", "tts", f));
export const kokoroModelPresent = () => KOKORO_FILES.every((f) => fs.existsSync(f) && fs.statSync(f).size > 1e6);

function diskFree(dir) {
  try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch { return null; }
}

function gpuInfo() {
  const nv = run("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader"]);
  const encoders = run("ffmpeg", ["-hide_banner", "-encoders"]) || "";
  const hw = ["h264_nvenc", "h264_qsv", "h264_vaapi", "h264_videotoolbox", "h264_amf"].filter((e) => encoders.includes(e));
  return {
    nvidia: nv ? nv.split("\n").map((l) => { const [name, mem] = l.split(",").map((x) => x.trim()); return { name, memory: mem }; }) : [],
    dri: fs.existsSync("/dev/dri"),
    ffmpegHardwareEncoders: hw, // compiled in; usable only with matching hardware and drivers
    usable: !!nv || (process.platform === "darwin" && hw.includes("h264_videotoolbox")),
  };
}

async function ollama() {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 800);
    const r = await fetch("http://127.0.0.1:11434/api/tags", { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return { running: false };
    const j = await r.json();
    return { running: true, models: (j.models || []).map((m) => ({ name: m.name, sizeGB: m.size ? +(m.size / GB).toFixed(1) : null })) };
  } catch { return { running: false }; }
}

export async function detectCapabilities() {
  const cpus = os.cpus(), mem = memory(), plan = renderPlan({ mem });
  const machine = {
    platform: `${process.platform}-${process.arch}`,
    cpu: cpus[0]?.model?.trim() || "unknown", cores: cpus.length,
    ramGB: +mem.totalGB.toFixed(1), freeRamGB: +mem.availableGB.toFixed(1),
    diskFreeGB: (() => { const b = diskFree(ROOT); return b == null ? null : +(b / GB).toFixed(1); })(),
    node: process.version,
  };
  const py = [path.join(PKG_ROOT, ".venv-voice", "bin", "python"), path.join(PKG_ROOT, ".venv-voice", "Scripts", "python.exe")].find((p) => fs.existsSync(p));
  const pyHas = (mod) => !!(py && run(py, ["-c", `import ${mod}`], 15000) !== null);
  const tools = {
    ffmpeg: (run("ffmpeg", ["-version"]) || "").split("\n")[0] || null,
    hyperframes: fs.existsSync(path.join(PKG_ROOT, "node_modules/hyperframes/package.json")) ? JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "node_modules/hyperframes/package.json"))).version : null,
    chrome: ["/opt/pw-browsers/chromium", process.env.CHROME_PATH].find((p) => p && fs.existsSync(p)) || (fs.existsSync(path.join(os.homedir(), ".cache", "puppeteer")) ? "puppeteer cache" : "hyperframes-managed"),
    sqlite: (() => { try { return !!process.getBuiltinModule?.("node:sqlite"); } catch { return false; } })(),
    whisperCpp: which("whisper-cli") || which("whisper-cpp") || null,
    blender: which("blender") || null,
    tesseract: which("tesseract") || null,
  };
  const models = {
    kokoroRuntime: pyHas("kokoro_onnx"),
    kokoroModel: kokoroModelPresent(),
    expressiveVoice: expressivePresent(),
    cutout: pyHas("onnxruntime") && fs.existsSync(path.join(os.homedir(), ".cache", "ai-commercial-studio", "u2netp.onnx")),
    ollama: await ollama(),
  };
  const gpu = gpuInfo();
  // Preset: one heavy job at a time; the rest follows the memory profile (engine/hardware.mjs, docs/HARDWARE.md)
  const preset = {
    heavyJobConcurrency: 1,
    renderWorkers: plan.workers,
    profile: `${plan.tier} GB`, profileNote: PROFILES[plan.tier].label, profileMeasured: PROFILES[plan.tier].measured !== false, lowMemoryMode: plan.lowMemory, effects: plan.fx, chunkSeconds: plan.chunkSeconds,
    previewScale: 0.5,
    maxFinalHeight: 1080,
    allow4k: false, // never a default size; the 4K export checks memory and disk itself (engine/exports.mjs)
    narration: models.kokoroRuntime && models.kokoroModel ? "kokoro" : "none",
    director: "deterministic", // a local Ollama model is used only when asked for (directWithModel)
    captions: tools.whisperCpp ? "script-timed (whisper.cpp available for supplied voice files)" : "script-timed",
    gpuEncoding: !!hardwareEncoder(), // tried with a real encode, not just listed; used when render.gpu is true or ACS_HARDWARE_ENCODING=1
  };
  const warnings = [];
  if (plan.workers === 1) warnings.push(`renders use one worker: ${machine.ramGB} GB of memory, ${machine.freeRamGB} GB free; closing other apps may help`);
  if (machine.diskFreeGB != null && machine.diskFreeGB < 3) warnings.push(`only ${machine.diskFreeGB} GB disk free in the workspace: renders need ~1-2 GB of temporary space`);
  if (models.kokoroRuntime && !models.kokoroModel) warnings.push("narration runtime is installed but the voice model is not downloaded; run `npm run models:voice` (about 340 MB, once) or keep voice off");
  if (!tools.ffmpeg) warnings.push("FFmpeg not found: install it (required)");
  return { machine, tools, models, gpu, localOnly: localOnly(), preset, warnings };
}
