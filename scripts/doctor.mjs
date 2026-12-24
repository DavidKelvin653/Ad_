#!/usr/bin/env node
// Environment check: required tools for the core (silent / music) workflow, and optional adapters.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run } from "../adapters/media/ffmpeg.mjs";
import { hyperframesCli } from "./lib/hf.mjs";
import { ROOT, PKG_ROOT } from "./lib/brief.mjs";
import { kokoroAvailable } from "../adapters/voice/voice.mjs";

const rows = [];
const check = (name, required, fn) => {
  try {
    const detail = fn();
    rows.push({ name, ok: true, required, detail });
  } catch (e) {
    rows.push({ name, ok: false, required, detail: e.message.split("\n")[0] });
  }
};
const ver = (cmd, args = ["-version"]) => (run(cmd, args).stdout || "").split("\n")[0].trim();

check("Node.js >= 22.19", true, () => {
  const [a, b] = process.versions.node.split(".").map(Number);
  if (a < 22 || (a === 22 && b < 19)) throw new Error(`found ${process.version}; HyperFrames needs >= 22.19`);
  return process.version;
});
check("ffmpeg", true, () => ver("ffmpeg"));
check("ffprobe", true, () => ver("ffprobe"));
check("HyperFrames CLI (pinned)", true, () => JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "node_modules/hyperframes/package.json"))).version);
check("GSAP (vendored into projects)", true, () => {
  const f = path.join(PKG_ROOT, "node_modules/gsap/dist/gsap.min.js");
  if (!fs.existsSync(f)) throw new Error("missing: run npm ci");
  return JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "node_modules/gsap/package.json"))).version;
});
check("Fonts (@fontsource, local)", true, () => {
  for (const p of ["inter", "space-grotesk", "playfair-display", "manrope"]) if (!fs.existsSync(path.join(PKG_ROOT, "node_modules/@fontsource", p))) throw new Error(`missing @fontsource/${p}: run npm ci`);
  return "inter, space-grotesk, playfair-display, manrope";
});
check("HyperFrames doctor (render-ready)", true, () => {
  const r = hyperframesCli(["doctor", "--json"], { allowFail: true });
  const j = JSON.parse(r.stdout);
  if (!j.renderReady) throw new Error("HyperFrames reports not render-ready: run npx hyperframes doctor");
  const chrome = (j.checks || []).find((c) => /chrome|browser/i.test(c.name));
  return `renderReady${chrome ? ` · ${chrome.detail}` : ""}`;
});
check("FFmpeg colour conversion (optional: phone clips in high dynamic range)", false, () => {
  if (!/ zscale /.test(run("ffmpeg", ["-hide_banner", "-filters"]).stdout)) throw new Error("this FFmpeg has no zscale filter: such clips will look pale; a full FFmpeg build has it");
  return "zscale found";
});
check("playwright-core (optional: demo assets / screenshot capture)", false, () => {
  JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "node_modules/playwright-core/package.json")));
  return "installed (uses the Chrome HyperFrames already found)";
});
check("Kokoro TTS (optional narration)", false, () => {
  if (!kokoroAvailable()) throw new Error("not installed: pip install kokoro-onnx soundfile (only for voice.mode=kokoro)");
  return "kokoro-onnx importable";
});
rows.push({ name: "Hardware", ok: true, required: false, detail: `${os.cpus().length} logical CPUs · ${(os.totalmem() / 2 ** 30).toFixed(1)} GB RAM · ${os.platform()} ${os.arch()} · no GPU needed` });

for (const r of rows) console.log(`${r.ok ? "✓" : r.required ? "✗" : "–"} ${r.name}: ${r.detail}`);
const bad = rows.filter((r) => r.required && !r.ok);
console.log(bad.length ? `\n${bad.length} required check(s) failed.` : "\nCore workflow ready (no paid services, no GPU, no API keys).");
process.exit(bad.length ? 1 : 0);
