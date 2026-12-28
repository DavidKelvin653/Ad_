// Getting a computer ready, for people who have never opened a terminal: what the studio needs, what is there, and fetching the rest.
// Nothing here runs by itself. The app asks first and says how large it is; every file comes from its maker's own page, in a fixed
// version, and is used only when its fingerprint matches (docs/PUBLIC_APP.md).
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createGunzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { CUTOUT_MODEL } from "../adapters/media/cutout.mjs";
import { PLACE_FILES, placesReady } from "./places.mjs";
import { TOOLS_DIR, BIN_DIR, voicePython, hearPython, cinemaPython } from "../scripts/lib/tools.mjs";
import { download } from "../scripts/lib/download.mjs";
import { hyperframesCli, hyperframesStream, isCredential } from "../scripts/lib/hf.mjs";
import { PKG_ROOT } from "../scripts/lib/brief.mjs";
import { KOKORO_FILES, kokoroModelPresent } from "./capabilities.mjs";
import { HEAR_FILES, SHARP_FILES, sharpPresent, PERSON_MODEL, personPython } from "./edit.mjs";
import { EXPRESSIVE_FILES, expressivePresent } from "../adapters/voice/expressive.mjs";

const HERE = `${process.platform}-${process.arch}`, EXE = process.platform === "win32" ? ".exe" : "";
// FFmpeg 6.1/7.0, GPL: fetched to the person's own computer, never part of our download
const FF = "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/";
const FF_FILES = {
  "win32-x64": [[29581307, "8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77"], [29521644, "f309e6223ad89d2fe54bccd420a7709b66fd27540674e92309578ed491a43c8d"]],
  "darwin-arm64": [[19246198, "8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa"], [19207077, "d986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be"]],
  "darwin-x64": [[25296431, "929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106"], [25239438, "d4da574d6e2e197bd259b47d69cf262df9e312af24ad960444f6d806d3d4c186"]],
  "linux-x64": [[29354986, "bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa"], [29276839, "25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067"]],
  "linux-arm64": [[25568691, "754a678672298bc68156adff58aa7385a592c2b30b1d0ae8750c45c915c4bac0"], [25493573, "2ab6aba60ee84412dff9188720703376cb4e7aaf7e0b5e43aa8249f2acae5bf8"]],
};
// uv (Astral, Apache-2.0/MIT) makes a private Python that no other program sees
const UV = "https://github.com/astral-sh/uv/releases/download/0.14.0/";
const UV_FILES = {
  "win32-x64": ["uv-x86_64-pc-windows-msvc.zip", 15809813, "4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f"],
  "darwin-arm64": ["uv-aarch64-apple-darwin.tar.gz", 14761448, "9f29a3f22aff771cb5695eb5e3f77e359177e6d09ea0278b0aa3928ec6b63fb1"],
  "darwin-x64": ["uv-x86_64-apple-darwin.tar.gz", 17705571, "07fdb9ee2c47f75a690aa112499a47795d16f4d4c6003e1fb039d129a7f75f45"],
  "linux-x64": ["uv-x86_64-unknown-linux-gnu.tar.gz", 17300110, "5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9"],
};
const KOKORO = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/";
const VOICE_FILES = [["kokoro-v1.0.onnx", 325532387, "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5"], ["voices-v1.0.bin", 28214398, "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"]]
  .map(([name, size, sha256], i) => ({ url: KOKORO + name, size, sha256, file: KOKORO_FILES[i] }));

const NEEDED = ["zscale", "loudnorm", "sidechaincompress", "ebur128", "xfade", "deesser"];
const quiet = (cmd, args, timeout = 20000) => { const r = spawnSync(cmd, args, { encoding: "utf8", timeout, windowsHide: true }); return r.status === 0 ? r.stdout : null; };
/** FFmpeg counts only when it can do everything the films need: small builds lack filters or the H.264 encoder. */
function videoTool() {
  const filters = quiet("ffmpeg", ["-hide_banner", "-filters"]), encoders = filters && quiet("ffmpeg", ["-hide_banner", "-encoders"]);
  return !!(filters && encoders && NEEDED.every((f) => new RegExp(` ${f} `).test(filters)) && / libx264 /.test(encoders) && quiet("ffprobe", ["-version"]));
}
// a person's own Chrome also draws, but it changes with every update; ours is a fixed version that draws every film the same
const fixedBrowser = (p) => /headless[-_]?shell|pw-browsers|ms-playwright/i.test(p) || !!process.env.HYPERFRAMES_BROWSER_PATH;
function browser() { try { const p = (hyperframesCli(["browser", "path"], { allowFail: true, timeout: 30000 }).stdout || "").trim().split(/\r?\n/).pop(); return !!p && fs.existsSync(p) && fixedBrowser(p); } catch { return false; } }
const voiceTools = () => { const py = voicePython(); return !!py && quiet(py, ["-c", "import kokoro_onnx, soundfile, onnxruntime"], 60000) !== null; };
const hearTools = () => { const py = hearPython(); return !!py && quiet(py, ["-c", "import faster_whisper"], 60000) !== null; };
const personTools = () => { const py = personPython(); return !!py && quiet(py, ["-c", "import onnxruntime"], 60000) !== null; };
const total = (files) => files.reduce((n, f) => n + f.size, 0);
const ffSize = (FF_FILES[HERE] || []).reduce((n, [s]) => n + s, 0);

const CINEMA_MB = { "win32-x64": 356, "linux-x64": 427, "darwin-arm64": 254 }; // Blender 5.3.1 from its makers; there is none for older (Intel) Macs
/** The parts, in the order they are fetched. `disk` is what they take once unpacked. */
export const PARTS = {
  video: { title: "Video tool", why: "Puts pictures and sound together into a video (FFmpeg, free, GPL licence).", required: true, bytes: ffSize, disk: 170e6, ready: videoTool, from: "github.com" },
  browser: { title: "Drawing engine", why: "Draws every picture of your videos (Chrome Headless Shell by Google, free).", required: true, bytes: 115e6, disk: 290e6, ready: browser, from: "storage.googleapis.com" },
  voice: { title: "Speaking voices", why: "Reads your words aloud: seven English voices (Kokoro, free).", required: false, bytes: total(VOICE_FILES) + 110e6, disk: 800e6, ready: () => kokoroModelPresent() && voiceTools(), from: "github.com and pypi.org" },
  hearing: { title: "Listening tool", why: "Hears the words in your own clips: for captions, and to cut ums or a phrase when you ask (Whisper, free). The sound never leaves this computer.", required: false, bytes: total(HEAR_FILES) + 110e6, disk: 560e6, ready: () => HEAR_FILES.every((f) => fs.existsSync(f.file)) && hearTools(), from: "huggingface.co, github.com and pypi.org" },
  sharper: { title: "Sharper listening", why: "Mishears less: in our test on real talk about 15 words in 100, against 24. Takes about twice as long and 1 GB of memory (Whisper small, free).", required: false, needs: "hearing", bytes: total(SHARP_FILES), disk: total(SHARP_FILES), ready: () => sharpPresent() && hearTools(), from: "huggingface.co" },
  person: { title: "Background tool", why: "Finds the person in your clips, to blur or change what is behind them (MODNet, free). The picture never leaves this computer.", required: false, get bytes() { return PERSON_MODEL.size + (personPython() ? 0 : 110e6); }, get disk() { return PERSON_MODEL.size + (personPython() ? 0 : 400e6); }, ready: () => fs.existsSync(PERSON_MODEL.file) && personTools(), from: "huggingface.co, github.com and pypi.org" },
  cinema: { title: "Cinema camera", why: "Films your product, a photo of it, your label, your app on a phone or laptop, or your logo as in a real studio: true light, reflections and depth (Blender, free, GPL licence). Slow without a graphics card: often an hour or more for a five-second shot. Needs 8 GB of memory.", required: false, bytes: (CINEMA_MB[HERE] || 0) * 1e6 + 85e6, disk: 1.2e9, ready: () => { const py = cinemaPython(); return !!py && quiet(py, ["-I", "-c", "import bpy, onnxruntime"], 120000) !== null && fs.existsSync(CUTOUT_MODEL.file); }, from: "pypi.org and github.com" },
  places: { title: "Real places", why: "Four more places for the cinema camera: marble by a window, a café table, a city square at night, a stone in the forest. Made from free photographs in the public domain.", required: false, bytes: total(PLACE_FILES), disk: total(PLACE_FILES), ready: placesReady, from: "dl.polyhaven.org (Poly Haven)" },
  expressive: { title: "Expressive voices", why: "Two warmer, livelier voices. Slower, and best with 8 GB of memory or more (Chatterbox, free).", required: false, needs: "voice", bytes: total(EXPRESSIVE_FILES), disk: total(EXPRESSIVE_FILES), ready: () => expressivePresent() && voiceTools(), from: "huggingface.co" },
};
const supported = (id) => (["cinema", "places"].includes(id) ? !!CINEMA_MB[HERE] && !!UV_FILES[HERE] : id === "video" ? !!FF_FILES[HERE] : ["voice", "expressive", "hearing", "sharper", "person"].includes(id) ? !!UV_FILES[HERE] : HERE !== "linux-arm64");
const freeBytes = () => { let d = TOOLS_DIR; while (!fs.existsSync(d)) d = path.dirname(d); try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch { return null; } };

/** What is there and what is missing. Looks only at this computer. */
export function setupStatus() {
  const parts = Object.entries(PARTS).map(([id, { ready, ...p }]) => ({ id, title: p.title, why: p.why, required: p.required, needs: p.needs, from: p.from, mb: Math.round(p.bytes / 1e6), diskMb: Math.round(p.disk / 1e6), supported: supported(id), ready: ready() }));
  const free = freeBytes(); return { ready: parts.every((p) => p.ready || !p.required), parts, freeGb: free == null ? null : +(free / 1e9).toFixed(1) };
}

function run(cmd, args, { signal, env }) {
  return new Promise((ok, bad) => {
    let said = ""; const c = spawn(cmd, args, { env, windowsHide: true, signal }); for (const s of [c.stdout, c.stderr]) s.on("data", (d) => { said = (said + d).slice(-4000); });
    c.on("error", bad); c.on("close", (code) => (code === 0 ? ok() : bad(new Error(said.trim().split("\n").slice(-4).join(" ").slice(0, 500) || `stopped with code ${code}`))));
  });
}
/** Download several files with one shared progress bar between `from` and `to` percent. */
async function fetchAll(files, { signal, onProgress }, from = 0, to = 100) {
  const all = total(files); let done = 0, last = -1;
  for (const f of files) { await download(f, { signal, onBytes: (n) => { const percent = Math.round(from + ((to - from) * (done + n)) / all); if (percent !== last) onProgress({ percent: (last = percent), step: `downloading ${Math.round((done + n) / 1e6)} of ${Math.round(all / 1e6)} MB` }); } }); done += f.size; }
}
/** A Python of its own in the folder `where`, with exactly the libraries that adapters/voice/<list>.txt names by fingerprint. */
async function privatePython(ctx, where, list, title, from = 70, { python = "3.12", file: names = path.join(PKG_ROOT, "adapters/voice", `${list}${process.platform === "darwin" ? "-mac" : ""}.txt`) } = {}) {
  const [name, size, sha256] = UV_FILES[HERE], file = path.join(TOOLS_DIR, name), dir = path.join(TOOLS_DIR, "uv"), home = path.join(TOOLS_DIR, where); await fetchAll([{ url: UV + name, size, sha256, file }], ctx, from, from + 5);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); await run(process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar", ["-xf", file, "-C", dir], { signal: ctx.signal, env: process.env });
  const uv = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, String(f))).find((f) => path.basename(f) === `uv${EXE}`); if (!uv) throw new Error(`${title} could not be unpacked`);
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !isCredential(k) && !/^(UV_|PIP_|PYTHON|VIRTUAL_ENV|CONDA)/i.test(k))), UV_PYTHON_INSTALL_DIR: path.join(TOOLS_DIR, "python"), UV_CACHE_DIR: path.join(TOOLS_DIR, "uv-cache"), UV_NO_CONFIG: "1", UV_NO_PROGRESS: "1" };
  ctx.onProgress({ percent: from + 8, step: `preparing ${title}` }); fs.rmSync(home, { recursive: true, force: true });
  await run(uv, ["venv", "--quiet", "--managed-python", "--python", python, home], { signal: ctx.signal, env });
  ctx.onProgress({ percent: from + 15, step: `adding ${title}` });
  await run(uv, ["pip", "install", "--quiet", "--python", path.join(home, ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"])), "--require-hashes", "--only-binary", ":all:", "-r", names], { signal: ctx.signal, env });
  for (const f of [file, dir, env.UV_CACHE_DIR]) fs.rmSync(f, { recursive: true, force: true });
}
const INSTALL = {
  async video(ctx) {
    const files = ["ffmpeg", "ffprobe"].map((tool, i) => ({ url: `${FF}${tool}-${HERE}.gz`, size: FF_FILES[HERE][i][0], sha256: FF_FILES[HERE][i][1], file: path.join(TOOLS_DIR, `${tool}.gz`) }));
    await fetchAll(files, ctx, 0, 90); ctx.onProgress({ percent: 92, step: "unpacking" }); fs.mkdirSync(BIN_DIR, { recursive: true });
    for (const f of files) { const out = path.join(BIN_DIR, path.basename(f.file, ".gz") + EXE), tmp = `${out}.new`; await pipeline(fs.createReadStream(f.file), createGunzip(), fs.createWriteStream(tmp, { mode: 0o755 }), { signal: ctx.signal }); fs.renameSync(tmp, out); }
    for (const f of files) fs.rmSync(f.file, { force: true });
  },
  async browser(ctx) {
    ctx.onProgress({ percent: 5, step: "downloading" }); const r = await hyperframesStream(["browser", "ensure"], { signal: ctx.signal }); if (r.cancelled) throw new Error("cancelled");
    if (r.code !== 0) throw new Error("the drawing engine could not be downloaded; check the internet connection and try again");
  },
  async voice(ctx) {
    await fetchAll(VOICE_FILES, ctx, 0, 70);
    if (!voiceTools()) {
      await privatePython(ctx, "voice", "requirements", "the voice tools");
    }
  },
  async hearing(ctx) { await fetchAll(HEAR_FILES, ctx, 0, 60); if (!hearTools()) await privatePython(ctx, "hear", "requirements-hear", "the listening tool", 60); },
  async person(ctx) { await fetchAll([PERSON_MODEL], ctx, 0, 60); if (!personTools()) await privatePython(ctx, "hear", "requirements-hear", "the background tool", 60); },
  cinema: async (ctx) => { await fetchAll([CUTOUT_MODEL], ctx, 0, 4); await privatePython(ctx, "cinema", null, "the cinema camera", 5, { python: "3.13", file: path.join(PKG_ROOT, "adapters/blender/requirements.txt") }); },
  places: (ctx) => fetchAll(PLACE_FILES, ctx, 0, 98),
  sharper: (ctx) => fetchAll(SHARP_FILES, ctx, 0, 98),
  expressive: (ctx) => fetchAll(EXPRESSIVE_FILES, ctx, 0, 98),
};

/** Fetch one part and check that it works. Safe to repeat: what is there stays. */
export async function installPart(id, { signal, onProgress = () => {} } = {}) {
  const part = Object.hasOwn(PARTS, id) ? PARTS[id] : null; if (!part) throw new Error(`no such part: ${id}`);
  if (part.ready()) return { id, ready: true };
  if (!supported(id)) throw new Error(`${part.title}: there is no ready-made version for this kind of computer (${HERE})`);
  if (part.needs && !PARTS[part.needs].ready()) throw new Error(`install “${PARTS[part.needs].title}” first`);
  const free = freeBytes(), need = part.disk + part.bytes + 500e6; if (free != null && free < need) throw new Error(`not enough space on the disk: ${(need / 1e9).toFixed(1)} GB must be free, and there is ${(free / 1e9).toFixed(1)} GB`);
  fs.mkdirSync(TOOLS_DIR, { recursive: true }); await INSTALL[id]({ signal, onProgress });
  onProgress({ percent: 99, step: "checking" }); if (!part.ready()) throw new Error(`${part.title}: it was downloaded but does not work on this computer`);
  return { id, ready: true };
}
