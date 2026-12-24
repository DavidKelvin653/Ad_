// Retention controls. Removes only files the engine can recreate: old previews and unused cache entries.
// It never touches assets/ (your originals), projects/, briefs/ or final videos. Off until a period is set.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../scripts/lib/brief.mjs";

const PREVIEW = ["preview.mp4", "preview-poster.jpg", "qc-preview", "render-preview.log", "versions"];
const sizeOf = (p) => { const s = fs.lstatSync(p); return s.isDirectory() ? fs.readdirSync(p).reduce((a, f) => a + sizeOf(path.join(p, f)), 0) : s.size; };
export function cleanup({ days, dryRun = true, now = Date.now(), root = ROOT }) {
  if (!(Number.isFinite(days) && days >= 1)) throw new Error("days must be 1 or more");
  const cutoff = now - days * 86400000, removed = [];
  const take = (p) => { if (fs.existsSync(p) && fs.lstatSync(p).mtimeMs < cutoff) removed.push({ path: path.relative(root, p).split(path.sep).join("/"), bytes: sizeOf(p) }); };
  const out = path.join(root, "outputs");
  if (fs.existsSync(out)) for (const d of fs.readdirSync(out)) if (!d.startsWith("_") && fs.lstatSync(path.join(out, d)).isDirectory()) for (const f of PREVIEW) take(path.join(out, d, f));
  const walk = (d) => { if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.lstatSync(p).isDirectory() ? walk(p) : take(p); } };
  walk(path.join(root, ".cache"));
  if (!dryRun) for (const r of removed) fs.rmSync(path.join(root, r.path), { recursive: true, force: true });
  return { dryRun, days, files: removed.length, bytes: removed.reduce((a, r) => a + r.bytes, 0), removed };
}
