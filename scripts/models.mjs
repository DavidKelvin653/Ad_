#!/usr/bin/env node
// Explicit model downloads (never automatic).
//   npm run models:voice    Kokoro-82M voice model (~340 MB, Apache-2.0) into ~/.cache/hyperframes/tts
//   npm run models:cutout   U2-Net small segmentation model (4.6 MB, Apache-2.0), checksum-verified
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { hyperframesCli } from "./lib/hf.mjs";
import { kokoroModelPresent, KOKORO_FILES } from "../engine/capabilities.mjs";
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
} else { console.error("usage: npm run models:voice | npm run models:cutout"); process.exit(2); }
