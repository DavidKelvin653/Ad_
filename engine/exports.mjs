// Extra sizes from a finished video. 720p is scaled from the 1080p master (never re-rendered), then checked.
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "../scripts/lib/brief.mjs";
import { ffmpeg, probe } from "../adapters/media/ffmpeg.mjs";

export function export720(projectId) {
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(projectId)) throw new Error("bad project id");
  const dir = path.join(ROOT, "outputs", projectId), src = path.join(dir, "ad.mp4"), out = path.join(dir, "ad-720p.mp4"), tmp = path.join(dir, ".ad-720p.partial.mp4");
  if (!fs.existsSync(src)) throw new Error(`render the final video first (outputs/${projectId}/ad.mp4 missing)`);
  const a = probe(src), v = a.streams.find((s) => s.width), wide = v.width >= v.height;
  try {
    ffmpeg(["-i", src, "-vf", `scale=${wide ? "-2:720" : "720:-2"}:flags=lanczos`, "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", tmp]);
    const b = probe(tmp), w = b.streams.find((s) => s.width);
    const hasAudio = (p) => p.streams.some((s) => s.codec_type === "audio");
    if (Math.min(w.width, w.height) !== 720 || Math.abs(b.format.duration - a.format.duration) > 0.1 || hasAudio(a) !== hasAudio(b)) throw new Error("the 720p copy failed its checks");
    fs.renameSync(tmp, out);
    return { file: path.relative(ROOT, out).split(path.sep).join("/"), width: w.width, height: w.height, bytes: fs.statSync(out).size };
  } finally { fs.rmSync(tmp, { force: true }); }
}
if (process.argv[1]?.endsWith("exports.mjs")) { try { const r = export720(process.argv[2] || ""); console.log(`${r.file}  ${r.width}x${r.height}  ${(r.bytes / 1e6).toFixed(2)} MB`); } catch (e) { console.error(`Error: ${e.message}`); process.exit(1); } }
