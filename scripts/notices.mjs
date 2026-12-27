#!/usr/bin/env node
// Names and licences of everything made by others that goes into the download: app/THIRD_PARTY_NOTICES.txt
import fs from "node:fs";
import path from "node:path";
import { PKG_ROOT } from "./lib/brief.mjs";

/** Every package under a node_modules folder, nested ones too. */
export function packages(dir) {
  const out = [], walk = (nm) => { for (const e of fs.existsSync(nm) ? fs.readdirSync(nm) : []) { if (e.startsWith(".")) continue; if (e.startsWith("@")) for (const x of fs.readdirSync(path.join(nm, e))) one(path.join(nm, e, x)); else one(path.join(nm, e)); } };
  const one = (d) => { const f = path.join(d, "package.json"); if (!fs.existsSync(f)) return; const p = JSON.parse(fs.readFileSync(f, "utf8")); if (p.name && p.version) out.push({ dir: d, name: p.name, version: p.version, licence: typeof p.license === "string" ? p.license : p.license?.type || p.licenses?.map((l) => l.type).join(" OR ") || "see its text", home: (typeof p.repository === "string" ? p.repository : p.repository?.url || p.homepage || "").replace(/^git\+/, "").replace(/\.git$/, "") }); walk(path.join(d, "node_modules")); };
  walk(dir); return out.sort((a, b) => a.name.localeCompare(b.name));
}
const LIBVIPS = "The @img/sharp-libvips packages contain libvips and other libraries under the LGPL-3.0-or-later, as separate files that you may replace with your own build.\nSource code: https://github.com/lovell/sharp-libvips and https://github.com/libvips/libvips";
export function notices(nodeModules, { also = [] } = {}) {
  const list = [...packages(nodeModules), ...also], texts = new Map();
  for (const p of list) { const f = fs.readdirSync(p.dir).filter((x) => /^(licen[cs]e|copying|notice)/i.test(x) && fs.statSync(path.join(p.dir, x)).isFile()); const t = f.map((x) => fs.readFileSync(path.join(p.dir, x), "utf8").trim()).join("\n\n") || `(its package names the licence ${p.licence} and brings no separate text)`; texts.set(t, [...(texts.get(t) || []), `${p.name} ${p.version}`]); }
  return ["FREE SOFTWARE IN THIS APP", "", "This app contains the following works of others. Each stays under its own licence.", "",
    ...list.map((p) => `${p.name} ${p.version}: ${p.licence}${p.home ? `  ${p.home}` : ""}`), "", LIBVIPS, "",
    "The fonts Inter, Space Grotesk, Playfair Display and Manrope are under the SIL Open Font License 1.1.", "Node.js runs the app; its licence is in the file runtime/LICENSE.", "",
    "NOT PART OF THIS APP, but fetched from their makers when you press the button under Set-up:", "",
    "Blender 5.3.1 as a Python library (GPL-3.0-or-later): https://pypi.org/project/bpy/, source https://projects.blender.org/blender/blender. The file adapters/blender/shoot.py uses it and is itself GPL-3.0-or-later; it runs as a separate program.", "FFmpeg (GPL-3.0; some builds contain further parts): https://ffmpeg.org, builds from https://github.com/eugeneware/ffmpeg-static", "Chrome Headless Shell (Google, BSD-3-Clause and others): https://googlechromelabs.github.io/chrome-for-testing/", "uv (Astral, Apache-2.0 or MIT) and Python (PSF licence): https://github.com/astral-sh/uv", "Kokoro voice (Apache-2.0) and kokoro-onnx (MIT): https://github.com/thewh1teagle/kokoro-onnx", "phonemizer and eSpeak NG (GPL-3.0), used by the Kokoro voices: https://github.com/bootphon/phonemizer", "Chatterbox voice (Resemble AI, MIT): https://github.com/resemble-ai/chatterbox", "", "=".repeat(78),
    ...[...texts].flatMap(([t, who]) => ["", who.join(", "), "-".repeat(78), t, "", "=".repeat(78)])].join("\n");
}
export const bundled = () => ["three", "drawflow", "cannon-es", "d3-geo", "d3-array", "internmap", "topojson-client", "world-atlas"].map((n) => packages(path.join(PKG_ROOT, "node_modules")).find((p) => p.name === n)).filter(Boolean); // inside world.min.js and geo.min.js
