// Recordings and phone clips, made plain: a copy that every browser plays and the renderer can step through exactly.
// The original is never touched; the copy sits next to it in .derived and is made again when the original changes.
import fs from "node:fs";
import path from "node:path";
import { ffmpeg, probe, run } from "../adapters/media/ffmpeg.mjs";

export function derivedDir(file) {
  const d = path.join(path.dirname(file), ".derived");
  fs.mkdirSync(d, { recursive: true });
  return d;
}
const picture = (file) => probe(file).streams.find((s) => s.codec_type === "video" && s.width);
const isHdr = (s) => ["arib-std-b67", "smpte2084"].includes(s.color_transfer); // HLG (iPhone) and PQ
let canTone = null;
/** High dynamic range to ordinary video: a grey card and white land where they do in ordinary video, highlights roll off. */
function tone() {
  canTone ??= / zscale /.test(run("ffmpeg", ["-hide_banner", "-filters"]).stdout);
  if (!canTone) console.warn("  ! this FFmpeg has no zscale filter: the colours of a high dynamic range clip will look pale");
  return canTone ? "zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:param=0.7:desat=0,zscale=t=bt709:m=bt709:r=tv," : "";
}
/** Constant-30-fps, upright, ordinary-colour H.264 without sound (what HyperFrames seeks frame-accurately). */
export function normaliseVideo(file) {
  const st = picture(file); if (!st) throw new Error("there is no picture in it");
  const hdr = isHdr(st), out = path.join(derivedDir(file), `${path.basename(file, path.extname(file))}.${hdr ? "sdr" : "norm"}.mp4`);
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(file).mtimeMs) return out;
  // at most 2560 on the long side, even dimensions; made small first, because the colour step is slow
  const size = "scale='trunc(iw*min(1,2560/max(iw,ih))/2)*2':'trunc(ih*min(1,2560/max(iw,ih))/2)*2'", tmp = `${out}.${process.pid}.mp4`;
  try { ffmpeg(["-i", file, "-vf", `fps=30,${size},${hdr ? tone() : ""}format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", ...(hdr ? ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"] : []), "-movflags", "+faststart", "-an", tmp]); fs.renameSync(tmp, out); }
  finally { fs.rmSync(tmp, { force: true }); }
  return out;
}
const rate = (r) => { const [a, b] = String(r || "0/1").split("/").map(Number); return b ? a / b : 0; };
/** Why a clip cannot be used as it is, or null. */
export function awkward(file) {
  const s = picture(file); if (!s) return null;
  if (isHdr(s)) return "high dynamic range";
  if ((s.side_data_list || []).some((d) => d.rotation)) return "stored sideways";
  if (!["h264", "vp8", "vp9", "av1"].includes(s.codec_name) || !/^yuvj?420p$/.test(s.pix_fmt)) return `format ${s.codec_name} ${s.pix_fmt}`;
  if (Math.abs(rate(s.avg_frame_rate) / rate(s.r_frame_rate) - 1) > 0.02) return "uneven frame rate";
  return null;
}
/** The clip itself, or its plain copy when browsers or the renderer would stumble over it. */
export const playable = (file) => (awkward(file) ? normaliseVideo(file) : file);
