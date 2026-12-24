#!/usr/bin/env node
// Explicit model downloads (never automatic). `npm run models:voice` fetches the Kokoro-82M voice model
// (~340 MB, Apache-2.0 weights) into ~/.cache/hyperframes/tts by synthesising one short test line.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { hyperframesCli } from "./lib/hf.mjs";
import { kokoroModelPresent, KOKORO_FILES } from "../engine/capabilities.mjs";
const what = process.argv[2] || "voice";
if (what !== "voice") { console.error("usage: npm run models:voice"); process.exit(2); }
if (kokoroModelPresent()) { console.log("Kokoro voice model already present:\n  " + KOKORO_FILES.join("\n  ")); process.exit(0); }
console.log("Downloading the Kokoro voice model (~340 MB, once)…");
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "acs-tts-")), "test.wav");
hyperframesCli(["tts", "Voice model ready.", "--voice", "af_heart", "--output", out]);
console.log(kokoroModelPresent() ? "Done." : "The model did not appear where expected; see the output above.");
