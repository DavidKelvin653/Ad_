// Small stand-ins for large pictures and recordings, used by previews only. Kept in <workspace>/.cache/proxies under the
// hash of the original, which is never touched. A final always uses the originals.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT } from "../scripts/lib/brief.mjs";
import { ffmpeg, probe } from "../adapters/media/ffmpeg.mjs";

const VIDEO = /\.(mp4|mov|webm|mkv)$/i, IMAGE = /\.(png|jpe?g|webp)$/i;
/** Replace files in `dir` (a preview's own copy) that are larger than `max` pixels. Returns what was replaced. */
export function useProxies(dir, max) {
  const store = path.join(ROOT, ".cache", "proxies"), used = [];
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const file = path.join(dir, f), video = VIDEO.test(f); if (!video && !IMAGE.test(f)) continue;
    const s = probe(file).streams.find((x) => x.codec_type === "video"), long = Math.max(s?.width || 0, s?.height || 0); if (long <= max) continue;
    const ext = path.extname(f), key = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex").slice(0, 32), kept = path.join(store, `${key}-${max}${ext}`);
    if (!fs.existsSync(kept)) {
      fs.mkdirSync(store, { recursive: true }); const tmp = path.join(store, `.${process.pid}-${key}${ext}`), size = `scale='if(gte(iw,ih),${max},-2)':'if(gte(iw,ih),-2,${max})'`;
      try { ffmpeg(["-i", file, "-vf", size, ...(video ? (/webm$/i.test(ext) ? ["-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-deadline", "realtime"] : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p"]).concat("-an") : ["-frames:v", "1", "-update", "1"]), tmp]); fs.renameSync(tmp, kept); } finally { fs.rmSync(tmp, { force: true }); }
    }
    const before = fs.statSync(file).size; fs.utimesSync(kept, new Date(), new Date()); fs.copyFileSync(kept, file); used.push({ file: f, before, after: fs.statSync(file).size });
  }
  return used;
}
