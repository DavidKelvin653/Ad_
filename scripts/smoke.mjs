#!/usr/bin/env node
// 5-second render smoke test of tests/smoke (animated title + logo mark) -> outputs/smoke/smoke.mp4
import fs from "node:fs";
import path from "node:path";
import { ROOT, PKG_ROOT } from "./lib/brief.mjs";
import { hyperframesStream } from "./lib/hf.mjs";
import { probe } from "../adapters/media/ffmpeg.mjs";

const dir = path.join(ROOT, "tests/smoke");
fs.mkdirSync(path.join(dir, "assets/vendor"), { recursive: true });
fs.copyFileSync(path.join(PKG_ROOT, "node_modules/gsap/dist/gsap.min.js"), path.join(dir, "assets/vendor/gsap.min.js"));
const out = path.join(ROOT, "outputs/smoke/smoke.mp4");
fs.mkdirSync(path.dirname(out), { recursive: true });
const t0 = Date.now();
const r = await hyperframesStream(["render", "--output", out, "--quality", "draft"], { cwd: dir, logFile: path.join(ROOT, "outputs/smoke/render.log") });
const secs = (Date.now() - t0) / 1000;
if (r.code !== 0 || !fs.existsSync(out)) {
  console.error(`smoke render failed (exit ${r.code}); see outputs/smoke/render.log`);
  process.exit(1);
}
const p = probe(out);
const v = p.streams.find((s) => s.codec_type === "video");
const ok = v && v.width === 1920 && v.height === 1080 && Math.abs(Number(p.format.duration) - 5) < 0.1;
console.log(`${ok ? "✓" : "✗"} smoke: ${v?.width}x${v?.height} ${Number(p.format.duration).toFixed(2)}s ${v?.codec_name} rendered in ${secs.toFixed(1)}s`);
process.exit(ok ? 0 : 1);
