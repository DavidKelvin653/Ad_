#!/usr/bin/env node
// Explicit model downloads (never automatic).
//   npm run models:voice    Kokoro-82M voice model (~340 MB, Apache-2.0) into ~/.cache/hyperframes/tts
//   npm run models:expressive  Chatterbox expressive voice (~1 GB, MIT), checksum-verified; goes on where it stopped
//   npm run models:cutout   U2-Net small segmentation model (4.6 MB, Apache-2.0), checksum-verified
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import crypto from "node:crypto";
import { hyperframesCli } from "./lib/hf.mjs";
import { kokoroModelPresent, KOKORO_FILES } from "../engine/capabilities.mjs";
import { EXPRESSIVE_FILES, EXPRESSIVE_DIR, expressivePresent } from "../adapters/voice/expressive.mjs";
import { CUTOUT_MODEL, cutoutReady } from "../adapters/media/cutout.mjs";
const what = process.argv[2] || "voice";
if (what === "voice") {
  if (kokoroModelPresent()) { console.log("Kokoro voice model already present:\n  " + KOKORO_FILES.join("\n  ")); process.exit(0); }
  console.log("Downloading the Kokoro voice model (~340 MB, once)…");
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "acs-tts-")), "test.wav");
  hyperframesCli(["tts", "Voice model ready.", "--voice", "af_heart", "--output", out]);
  console.log(kokoroModelPresent() ? "Done." : "The model did not appear where expected; see the output above.");
} else if (what === "cutout") {
  if (!fs.existsSync(CUTOUT_MODEL.file)) {
    const buf = process.argv[3] ? fs.readFileSync(process.argv[3]) : Buffer.from(await (await fetch(CUTOUT_MODEL.url)).arrayBuffer());
    if (crypto.createHash("sha256").update(buf).digest("hex") !== CUTOUT_MODEL.sha256) { console.error("The file does not match the expected checksum; nothing was installed."); process.exit(1); }
    fs.mkdirSync(path.dirname(CUTOUT_MODEL.file), { recursive: true });
    fs.writeFileSync(CUTOUT_MODEL.file, buf);
  }
  console.log(cutoutReady() ? `Ready: ${CUTOUT_MODEL.file}` : "Model installed, but the Python environment is missing: python -m venv .venv-voice && .venv-voice/bin/pip install onnxruntime numpy");
} else if (what === "expressive") {
  const total = EXPRESSIVE_FILES.reduce((t, f) => t + f.size, 0), hash = async (file) => { const h = crypto.createHash("sha256"); for await (const c of fs.createReadStream(file)) h.update(c); return h.digest("hex"); };
  fs.mkdirSync(EXPRESSIVE_DIR, { recursive: true });
  const free = fs.statfsSync(EXPRESSIVE_DIR); if (!expressivePresent() && free.bavail * free.bsize < total + 1e9) { console.error("Not enough disk space: about 2 GB must be free."); process.exit(1); }
  console.log(`Expressive voice: ${(total / 1e9).toFixed(2)} GB in ${EXPRESSIVE_FILES.length} files, to ${EXPRESSIVE_DIR}`);
  for (const f of EXPRESSIVE_FILES) {
    if (fs.existsSync(f.file) && (await hash(f.file)) === f.sha256) { console.log(`  ready ${f.name}`); continue; }
    const part = `${f.file}.part`; let have = fs.existsSync(part) ? fs.statSync(part).size : 0; if (have >= f.size) { fs.rmSync(part); have = 0; }
    const r = await fetch(f.url, { headers: have ? { range: `bytes=${have}-` } : {} }); if (!r.ok) { console.error(`  ${f.name}: the server answered ${r.status}; try again later`); process.exit(1); }
    const out = fs.createWriteStream(part, { flags: have && r.status === 206 ? "a" : "w" }); process.stdout.write(`  ${f.name} (${(f.size / 1e6).toFixed(0)} MB)… `); await pipeline(Readable.fromWeb(r.body), out);
    if ((await hash(part)) !== f.sha256) { fs.rmSync(part); console.error("does not match the expected checksum; removed. Run the command again."); process.exit(1); }
    fs.renameSync(part, f.file); console.log("ok");
  }
  console.log("Ready. Choose an “Expressive” voice in the film editor.");
} else { console.error("usage: npm run models:voice | npm run models:expressive | npm run models:cutout"); process.exit(2); }
