// Product scenes filmed in Blender (adapters/blender/shoot.py): ray-traced, on this computer, free. The editor shows its quick
// 3D picture at once; the final render does the real shoot first and then uses it like any other footage. A shoot is kept: the
// same shoot is never done twice, and one that was stopped goes on at the picture where it stopped.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { ROOT, PKG_ROOT } from "../scripts/lib/brief.mjs";
import { cinemaPython } from "../scripts/lib/tools.mjs";
import { HF_ENV } from "../scripts/lib/hf.mjs";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { ASPECTS } from "../templates/shared/base.mjs";
import { glare } from "./edit.mjs";
import { memory } from "./hardware.mjs";

const SCRIPT = path.join(PKG_ROOT, "adapters/blender/shoot.py"), DIR = "assets/user/shoots", rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const hashOf = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
// share of the full size, light samples for each point.
const QUALITY = { quick: { size: 1 / 3, samples: 6 }, good: { size: 2 / 3, samples: 8 }, best: { size: 1, samples: 24 } };
const missing = () => Object.assign(new Error("filming in Blender needs the cinema camera: get it under Account → Set-up (free, about 400 MB), or take “Film it in Blender” out of the scene"), { missing: "cinema", status: 409, final: true });
const even = (n) => 2 * Math.round(n / 2);

/** What Blender is asked for: one scene of a checked brief. The key names everything that changes the picture. */
export function shootJob(brief, scene, next) {
  const { size, samples } = QUALITY[scene.shoot.quality || "good"], A = ASPECTS[brief.aspectRatio], [dark, light, accent, accent2 = accent] = brief.brand.colors, model = path.join(ROOT, brief.assets.find((a) => a.role === "model").path), words = scene.lines?.length || scene.text || scene.kicker, wide = A.w > A.h;
  const job = { w: even(A.w * size), h: even(A.h * size), fps: brief.render?.fps || 30, seconds: +((scene.full ?? (scene.skip || 0) + scene.dur) + (next?.in === "dissolve" ? next.inFor ?? 0.7 : 0)).toFixed(3), set: scene.shoot.set, move: scene.shoot.move || "orbit", side: words && wide ? (scene.align === "right" ? "left" : scene.align === "left" || !scene.align ? "right" : "center") : words ? "below" : "center", samples, seed: scene.seed ?? 1, colors: [dark, light, accent, accent2] };
  return { ...job, key: crypto.createHash("sha256").update(JSON.stringify([job, hashOf(model), hashOf(SCRIPT)])).digest("hex").slice(0, 20), model };
}
const fileOf = (job) => path.join(ROOT, DIR, `${job.key}.mp4`);
const inShoot = (brief) => brief.category === "film" ? (brief.content?.scenes || []).map((s, i, l) => ({ s, i, next: l[i + 1] })).filter(({ s }) => s.type === "product" && s.shoot) : [];

/** Runs Blender. `onFrame(done, frames, seconds, device)` after each picture. */
function blender(job, { signal, onFrame = () => {} }) {
  const python = cinemaPython(); if (!python) throw missing(); if (signal?.aborted) throw Object.assign(new Error("render cancelled"), { cancelled: true });
  const m = memory(); if (m.availableGB < 2) throw new Error(`filming in Blender needs about 2 GB of free memory; ${m.availableGB.toFixed(1)} GB is free: close other apps and try again`);
  fs.mkdirSync(job.out, { recursive: true }); const file = path.join(job.out, `job-${crypto.randomUUID()}.json`); fs.writeFileSync(file, JSON.stringify(job));
  return new Promise((ok, bad) => {
    const c = spawn(python, ["-I", SCRIPT, file], { env: HF_ENV, windowsHide: true, signal, killSignal: "SIGKILL" }); let rest = "", said = "", device = "CPU", frames = job.only?.length || 0, done = 0;
    c.stdout.on("data", (d) => { const l = (rest + d).split("\n"); rest = l.pop(); for (const x of l) if (x.startsWith("@@")) { const r = JSON.parse(x.slice(2)); if (r.frames) { device = r.device; frames = job.only?.length || r.frames; } if (r.done) onFrame(++done, frames, r.seconds, device); } });
    c.stderr.on("data", (d) => { said = (said + d).slice(-3000); }); c.on("error", (e) => { if (e.name !== "AbortError") bad(e); }); // a stop counts when Blender has ended, below
    c.on("close", (code) => { fs.rmSync(file, { force: true }); if (code === 0 && done === frames) ok({ device }); else bad(signal?.aborted ? Object.assign(new Error("render cancelled"), { cancelled: true }) : new Error(`Blender stopped: ${said.trim().split("\n").at(-1)?.slice(0, 300) || `code ${code}`}`)); });
  });
}
/** Does one shoot, or finds it. A soft glow around bright spots, as a real lens has, and a little calming of the grain. */
async function film(job, W, H, ctx) {
  const out = fileOf(job); if (fs.existsSync(out)) return out; const dir = path.join(ROOT, ".cache", "shoots", job.key); await blender({ ...job, out: dir }, ctx); fs.mkdirSync(path.dirname(out), { recursive: true });
  const tmp = path.join(dir, "film.mp4"), k = Math.max(4, Math.round(Math.min(W, H) / 45));
  ffmpeg(["-framerate", String(job.fps), "-i", path.join(dir, "%05d.png"), "-vf", `hqdn3d=0.8:0.8:3:3,scale=${W}:${H}:flags=lanczos,format=gbrp,split[a][b];[b]curves=all='0/0 0.72/0 1/1',gblur=sigma=${k}[c];[a][c]blend=all_mode=screen:all_opacity=0.4,format=yuv420p`, "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-movflags", "+faststart", tmp]);
  fs.renameSync(tmp, out); fs.rmSync(dir, { recursive: true, force: true }); return out;
}
const asClip = (s, job) => { const { shoot, shot, world, word, keys, skip, full, parts, ...rest } = s; return { ...rest, type: "clip", asset: `shoot-${s.id}`, from: skip || 0, ...((s.lines?.length || s.text || s.kicker) && s.glare == null && glare(fileOf(job), skip || 0, (skip || 0) + s.dur) ? { ink: true } : {}) }; }; // a bright place gets dark words, not a dark plate

/** The brief with its shoots as footage. Without `make`, only those that are there already are used. */
export async function withShoots(brief, { make = false, signal, onProgress = () => {} } = {}) {
  const scenes = (brief.content?.scenes || []).map((s, i) => ({ ...s, id: s.id ?? `s${i + 1}` })), b = { ...brief, content: { ...brief.content, scenes } }, todo = inShoot(b); if (!todo.length) return brief;
  if (!cinemaPython() && make && todo.some(({ s, next }) => !fs.existsSync(fileOf(shootJob(b, s, next))))) throw missing();
  const A = ASPECTS[brief.aspectRatio], assets = [...brief.assets]; let used = false, n = 0;
  for (const { s, i, next } of todo) {
    const job = shootJob(b, s, next); if (!make && !fs.existsSync(fileOf(job))) { n++; continue; }
    const file = await film(job, A.w, A.h, { signal, onFrame: (done, frames, seconds, device) => onProgress({ percent: (100 * (n + done / frames)) / todo.length, step: `filming in Blender: picture ${done} of ${frames}`, left: seconds ? Math.round(seconds * (frames - done)) : undefined, device }) });
    scenes[i] = asClip(s, job); assets.push({ role: `shoot-${s.id}`, path: rel(file), rights: "made here with Blender" }); used = true; n++;
  }
  return used ? { ...b, assets } : brief;
}
/** One true picture from the middle of the shoot, small, and how long the whole of it would take here. */
export async function testPicture(brief, id, { signal } = {}) {
  const found = inShoot(brief).find(({ s }) => s.id === id); if (!found) throw Object.assign(new Error("choose a product scene that is filmed in Blender"), { status: 400 });
  const job = shootJob(brief, found.s, found.next), frames = Math.round(job.seconds * job.fps), at = Math.max(1, Math.round(frames * 0.45)), out = path.join(ROOT, ".cache", "shoots", "tests", job.key), png = path.join(out, `${String(at).padStart(5, "0")}.png`), note = path.join(out, "time.json");
  if (!fs.existsSync(png) || !fs.existsSync(note)) { let took = 0, on; await blender({ ...job, w: even(job.w / 2), h: even(job.h / 2), out, only: [at] }, { signal, onFrame: (d, f, seconds, device) => { took = seconds || took; on = device; } }); fs.writeFileSync(note, JSON.stringify({ seconds: Math.round(took * 4 * frames), device: on })); }
  return { key: job.key, ...JSON.parse(fs.readFileSync(note, "utf8")), done: fs.existsSync(fileOf(job)) };
}
export const testFile = (key) => { if (!/^[0-9a-f]{20}$/.test(key)) return null; const d = path.join(ROOT, ".cache", "shoots", "tests", key); try { const f = fs.readdirSync(d).find((x) => /^\d{5}\.png$/.test(x)); return f ? path.join(d, f) : null; } catch { return null; } };
