// Extra sizes from a finished video. 720p is scaled from the 1080p master (never re-rendered), then checked.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT } from "../scripts/lib/brief.mjs";
import { ffmpeg, probe } from "../adapters/media/ffmpeg.mjs";

const relative = (f) => path.relative(ROOT, f).split(path.sep).join("/");
// the 720p copy of the current final, or null. The copy carries its master's modification time, so one made from an older final does not count.
export function current720(projectId) {
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(projectId)) return null;
  const f = (n) => path.join(ROOT, "outputs", projectId, n), time = (p) => fs.statSync(p, { throwIfNoEntry: false })?.mtime.getTime();
  const master = time(f("ad.mp4"));
  return master !== undefined && time(f("ad-720p.mp4")) === master ? relative(f("ad-720p.mp4")) : null;
}
// same as export720, in its own process so a server keeps answering; repeated requests share one export
const running = new Map();
export function export720InBackground(projectId) {
  if (!running.has(projectId)) running.set(projectId, new Promise((resolve, reject) => {
    execFile(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url), String(projectId), "--json"], { timeout: 600000 }, (err, stdout, stderr) => (err ? reject(new Error(stderr.replace(/^Error: /, "").trim().slice(0, 500) || "the 720p export stopped")) : resolve(JSON.parse(stdout))));
  }).finally(() => running.delete(projectId)));
  return running.get(projectId);
}
export function export720(projectId) {
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(projectId)) throw new Error("bad project id");
  const dir = path.join(ROOT, "outputs", projectId), src = path.join(dir, "ad.mp4"), out = path.join(dir, "ad-720p.mp4"), tmp = path.join(dir, ".ad-720p.partial.mp4");
  if (!fs.existsSync(src)) throw new Error(`render the final video first (outputs/${projectId}/ad.mp4 missing)`);
  const made = fs.statSync(src).mtime;
  const a = probe(src), v = a.streams.find((s) => s.width), wide = v.width >= v.height;
  try {
    ffmpeg(["-i", src, "-vf", `scale=${wide ? "-2:720" : "720:-2"}:flags=lanczos`, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", tmp]);
    const b = probe(tmp), w = b.streams.find((s) => s.width);
    const hasAudio = (p) => p.streams.some((s) => s.codec_type === "audio");
    if (Math.min(w.width, w.height) !== 720 || Math.abs(b.format.duration - a.format.duration) > 0.1 || hasAudio(a) !== hasAudio(b)) throw new Error("the 720p copy failed its checks");
    if (fs.statSync(src).mtime.getTime() !== made.getTime()) throw new Error("the final video was replaced during the export; try again");
    fs.utimesSync(tmp, made, made);
    fs.renameSync(tmp, out);
    return { file: relative(out), width: w.width, height: w.height, bytes: fs.statSync(out).size };
  } finally { fs.rmSync(tmp, { force: true }); }
}
if (process.argv[1]?.endsWith("exports.mjs")) { try { const r = export720(process.argv[2] || ""); console.log(process.argv.includes("--json") ? JSON.stringify(r) : `${r.file}  ${r.width}x${r.height}  ${(r.bytes / 1e6).toFixed(2)} MB`); } catch (e) { console.error(`Error: ${e.message}`); process.exit(1); } }
