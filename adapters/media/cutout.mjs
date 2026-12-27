// Product photo → transparent PNG, locally. Model: U2-Net small (Apache-2.0), 4.6 MB, fetched only by
// `npm run models:cutout`. The mask is made at 320 px and scaled up, so hair, glass and fine edges come out soft:
// always look at the result. A plain photo with an alpha channel already is returned untouched.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT, PKG_ROOT, resolveMedia } from "../../scripts/lib/brief.mjs";
import { ffmpeg, probe, run } from "./ffmpeg.mjs";
import { HF_ENV } from "../../scripts/lib/hf.mjs";
import { voicePython, cinemaPython } from "../../scripts/lib/tools.mjs";

export const CUTOUT_MODEL = { file: path.join(os.homedir(), ".cache", "ai-commercial-studio", "u2netp.onnx"), url: "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx", size: 4574861, sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8" };
const python = () => voicePython() || cinemaPython(); // both can run the small model
export const cutoutReady = () => !!python() && fs.existsSync(CUTOUT_MODEL.file);

const SIZE = 320;
/** Does the picture have real transparency (not just an alpha channel full of 255)? */
export function hasTransparency(abs) {
  const v = probe(abs).streams.find((s) => s.width);
  if (!/a$|rgba|bgra|argb|abgr|ya|pal8/.test(v?.pix_fmt || "")) return false;
  const r = run("ffmpeg", ["-v", "error", "-i", abs, "-vf", "format=rgba,alphaextract,scale=64:64:flags=area", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { encoding: "buffer" });
  return r.stdout.filter((x) => x < 128).length > r.stdout.length * 0.01;
}

/** @returns {{path: string, coverage: number|null, reused?: boolean, untouched?: boolean, warning?: string}} path is workspace-relative */
export function cutout(rel) {
  const problems = [], abs = resolveMedia(rel, problems, "cutout");
  if (!abs) throw new Error(problems.join("; "));
  if (hasTransparency(abs)) return { path: rel, coverage: null, untouched: true };
  if (!cutoutReady()) throw Object.assign(new Error("background removal needs its local model: get the cinema camera again under Account → Set-up, or run `npm run models:cutout` (4.6 MB, once)"), { code: "model_missing" });
  const key = crypto.createHash("sha256").update(fs.readFileSync(abs)).update(CUTOUT_MODEL.sha256).digest("hex").slice(0, 16);
  const outDir = path.join(ROOT, "assets", "user", "cutouts"), out = path.join(outDir, `${path.parse(abs).name.replace(/[^\w-]/g, "_").slice(0, 40)}-${key}.png`);
  const relOut = path.relative(ROOT, out).split(path.sep).join("/");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "acs-cut-"));
  try {
    const rgb = path.join(tmp, "in.raw"), a = path.join(tmp, "a.raw"), partial = path.join(tmp, "out.png");
    const v = probe(abs).streams.find((s) => s.width);
    ffmpeg(["-i", abs, "-frames:v", "1", "-vf", `scale=${SIZE}:${SIZE}:flags=lanczos`, "-f", "rawvideo", "-pix_fmt", "rgb24", rgb]);
    run(python(), ["-I", path.join(PKG_ROOT, "adapters/media/cutout.py"), CUTOUT_MODEL.file, rgb, String(SIZE), String(SIZE), a], { env: HF_ENV, timeout: 120000 });
    const mask = fs.readFileSync(a), coverage = +(mask.filter((x) => x > 127).length / mask.length).toFixed(3);
    if (coverage < 0.01) throw Object.assign(new Error("no clear subject was found in that photo; use a photo with one product on a plain background"), { code: "no_subject" });
    // tighten the soft mask slightly, then cut to the subject so the template can size the product itself
    ffmpeg(["-i", abs, "-f", "rawvideo", "-pix_fmt", "gray", "-s", `${SIZE}x${SIZE}`, "-i", a, "-frames:v", "1", "-filter_complex",
      `[1:v]scale=${v.width}:${v.height}:flags=bicubic,lutyuv=y='clip((val-64)*255/128,0,255)'[m];[0:v]format=rgb24[c];[c][m]alphamerge,format=rgba,crop=${cropOf(mask, v)}[o]`, "-map", "[o]", partial]);
    fs.mkdirSync(outDir, { recursive: true });
    fs.copyFileSync(partial, out);
    return { path: relOut, coverage, ...(coverage > 0.9 ? { warning: "almost the whole photo was kept: the background may not have been separated" } : {}) };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
function cropOf(mask, v) {
  let x0 = SIZE, y0 = SIZE, x1 = 0, y1 = 0;
  mask.forEach((m, i) => { if (m > 64) { const x = i % SIZE, y = (i / SIZE) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
  const X = Math.max(0, Math.floor(((x0 - 3) / SIZE) * v.width)), Y = Math.max(0, Math.floor(((y0 - 3) / SIZE) * v.height));
  const W = Math.min(v.width - X, Math.ceil(((x1 - x0 + 7) / SIZE) * v.width)), H = Math.min(v.height - Y, Math.ceil(((y1 - y0 + 7) / SIZE) * v.height));
  return `${W}:${H}:${X}:${Y}`;
}
