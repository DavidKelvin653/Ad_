// Scenes filmed in Blender (adapters/blender/shoot.py): a 3D product, a photo, a label on a box, can or bottle, a screen on a
// phone or laptop, or the logo in 3D. Ray-traced, on this computer, free. The editor shows its quick
// 3D picture at once; the final render does the real shoot first and then uses it like any other footage. A shoot is kept: the
// same shoot is never done twice, and one that was stopped goes on at the picture where it stopped.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { ROOT, PKG_ROOT } from "../scripts/lib/brief.mjs";
import { cinemaPython } from "../scripts/lib/tools.mjs";
import { PLACES, PLACES_DIR, placesReady } from "./places.mjs";
import { HF_ENV } from "../scripts/lib/hf.mjs";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { cutout } from "../adapters/media/cutout.mjs";
import { shootable, formOf } from "../templates/film/scenes.mjs";
import { EXPLODE } from "../templates/film/build.mjs";
import { ASPECTS } from "../templates/shared/base.mjs";
import { glare } from "./edit.mjs";
import { memory } from "./hardware.mjs";

const SCRIPT = path.join(PKG_ROOT, "adapters/blender/shoot.py"), DIR = "assets/user/shoots", rel = (f) => path.relative(ROOT, f).split(path.sep).join("/");
const hashOf = (f) => { const h = crypto.createHash("sha256"), s = fs.statSync(f); if (s.size > 64e6) return h.update(`${path.resolve(f)}|${s.size}|${s.mtimeMs}`).digest("hex"); return h.update(fs.readFileSync(f)).digest("hex"); }; // a long recording is known by its size and date
// share of the full size, light samples for each point.
const QUALITY = { quick: { size: 1 / 3, samples: 6 }, good: { size: 2 / 3, samples: 8 }, best: { size: 1, samples: 24 } };
const needPlace = (set) => { if (cinemaPython() && PLACES.includes(set) && !placesReady()) throw Object.assign(new Error("this place needs “Real places”: get it under Account → Set-up (free, about 55 MB), or choose another place for the scene"), { missing: "places", status: 409, final: true }); };
const missing = () => Object.assign(new Error("filming in Blender needs the cinema camera: get it under Account → Set-up (free, about 400 MB), or take “Film it in Blender” out of the scene"), { missing: "cinema", status: 409, final: true });
const even = (n) => 2 * Math.round(n / 2);

/** What Blender is asked for: one scene of a checked brief. The key names everything that changes the picture. */
export function shootJob(brief, scene, next) {
  const { size, samples } = QUALITY[scene.shoot.quality || "good"], A = ASPECTS[brief.aspectRatio], [dark, light, accent, accent2 = accent] = brief.brand.colors, form = formOf(scene), source = path.join(ROOT, form === "logo" ? brief.brand.logo : brief.assets.find((a) => a.role === (form === "model" ? "model" : scene.asset)).path), opened = scene.shot === "explode", words = scene.lines?.length || scene.text || scene.kicker, wide = A.w > A.h;
  const job = { w: even(A.w * size), h: even(A.h * size), fps: brief.render?.fps || 30, seconds: +((scene.full ?? (scene.skip || 0) + scene.dur) + (next?.in === "dissolve" ? next.inFor ?? 0.7 : 0)).toFixed(3), set: scene.shoot.set, move: scene.shoot.move || "orbit", side: words && wide ? (scene.align === "right" ? "left" : scene.align === "left" || !scene.align ? "right" : "center") : words ? "below" : "center", samples, seed: scene.seed ?? 1, colors: [dark, light, accent, accent2],
    ...(form === "model" ? {} : { as: form }), ...(form === "logo" ? { finish: scene.shoot.finish || "own" } : {}), ...(scene.shoot.effect ? { effect: scene.shoot.effect } : {}), ...(scene.type === "clip" ? { from: scene.from || 0, rate: scene.rate || 1 } : {}),
    ...(opened ? { parts: scene.parts.map((p) => p.node), place: ((p) => [...p.at, ...p.fill])(EXPLODE[wide ? "ar-wide" : A.w === A.h ? "ar-square" : "ar-tall"]) } : {}) };
  return { ...job, key: crypto.createHash("sha256").update(JSON.stringify([job, hashOf(source), hashOf(SCRIPT)])).digest("hex").slice(0, 20), source };
}
const fileOf = (job) => path.join(ROOT, DIR, `${job.key}.mp4`);
const leadsOf = (job) => fileOf(job).replace(/mp4$/, "json");
const inShoot = (brief) => brief.category === "film" ? (brief.content?.scenes || []).map((s, i, l) => ({ s, i, next: l[i + 1] })).filter(({ s }) => shootable(s) && s.shoot) : [];

/** What Blender reads: the model as it is, a photo cut out, a recording as numbered pictures. `only`: just these pictures of the shoot. */
function ready(job, only) {
  if (PLACES.includes(job.set)) job = { ...job, places: PLACES_DIR };
  if (!job.as) return { ...job, model: job.source }; if (job.as === "cutout") return { ...job, media: path.join(ROOT, cutout(rel(job.source)).path) }; if (!Object.hasOwn(job, "from")) return { ...job, media: job.source };
  const dir = path.join(job.out, "screen"), n = Math.max(2, Math.round(job.fps * job.seconds)), at = only ? only[0] - 1 : 0; fs.mkdirSync(dir, { recursive: true }); const first = path.join(dir, "00001.jpg"), done = path.join(dir, "done");
  if (!fs.existsSync(done)) {
    ffmpeg(["-ss", String(job.from + (at / job.fps) * job.rate), "-i", job.source, "-an", "-vf", `setpts=(PTS-STARTPTS)/${job.rate},fps=${job.fps},scale='min(1600,iw)':-2`, "-frames:v", String(only ? 1 : n), "-q:v", "2", path.join(dir, "%05d.jpg")]);
    if (!fs.existsSync(first)) throw new Error("the recording ends before this scene begins: choose an earlier place in it"); fs.writeFileSync(done, "");
  }
  return { ...job, media: first, ...(only ? {} : { frames: fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).length }) }; // a recording that is too short stands still on its last picture
}
/** Runs Blender. `onFrame(done, frames, seconds, device)` after each picture. */
function blender(job, { signal, onFrame = () => {} }) {
  const python = cinemaPython(); if (!python) throw missing(); needPlace(job.set); if (signal?.aborted) throw Object.assign(new Error("render cancelled"), { cancelled: true });
  const m = memory(); if (m.availableGB < 2) throw new Error(`filming in Blender needs about 2 GB of free memory; ${m.availableGB.toFixed(1)} GB is free: close other apps and try again`);
  fs.mkdirSync(job.out, { recursive: true }); job = ready(job, job.only); const file = path.join(job.out, `job-${crypto.randomUUID()}.json`); fs.writeFileSync(file, JSON.stringify(job));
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
  const leads = path.join(dir, "leads.json"); if (fs.existsSync(leads)) fs.renameSync(leads, leadsOf(job));
  fs.renameSync(tmp, out); fs.rmSync(dir, { recursive: true, force: true }); return out;
}
const asClip = (s, job, taken) => { const { shoot, shot, world, word, keys, skip, full, parts, asset, from, rate, walk, focus, still, adjust, sound, volume, clean, steady, glare: _, ...rest } = s, opened = shot === "explode"; return taken ? { ...rest, type: "image", still: true, asset: `shoot-${s.id}`, ...((s.lines?.length || s.text || s.kicker) && glare(taken, null, null) ? { ink: true } : {}) } : { ...rest, type: "clip", asset: `shoot-${s.id}`, from: skip || 0, ...(opened ? { shot, parts, leads: { ...JSON.parse(fs.readFileSync(leadsOf(job), "utf8")), from: skip || 0 } } : {}), ...((s.lines?.length || s.text || s.kicker) && glare(fileOf(job), skip || 0, (skip || 0) + s.dur) ? { ink: true } : {}) }; }; // a bright place gets dark words, not a dark plate

/** The brief with its shoots as footage. Without `make`, only those that are there already are used; with `stills`, a true test picture stands in for a shoot that is still to be made. */
export async function withShoots(brief, { make = false, stills = false, signal, onProgress = () => {} } = {}) {
  const scenes = (brief.content?.scenes || []).map((s, i) => ({ ...s, id: s.id ?? `s${i + 1}` })), b = { ...brief, content: { ...brief.content, scenes } }, todo = inShoot(b); if (!todo.length) return brief;
  if (make) for (const { s, next } of todo) if (!fs.existsSync(fileOf(shootJob(b, s, next)))) needPlace(s.shoot.set); // said before anything is filmed
  if (!cinemaPython() && make && todo.some(({ s, next }) => !fs.existsSync(fileOf(shootJob(b, s, next))))) throw missing();
  const A = ASPECTS[brief.aspectRatio], assets = [...brief.assets]; let used = false, n = 0;
  for (const { s, i, next } of todo) {
    const job = shootJob(b, s, next), still = stills && s.shot !== "explode" && !fs.existsSync(fileOf(job)) && testFile(job.key); if (still) { scenes[i] = asClip(s, job, still); assets.push({ role: `shoot-${s.id}`, path: rel(still), rights: "made here with Blender" }); used = true; }
    if (!make && !fs.existsSync(fileOf(job))) { n++; continue; }
    const file = await film(job, A.w, A.h, { signal, onFrame: (done, frames, seconds, device) => onProgress({ percent: (100 * (n + done / frames)) / todo.length, step: `filming in Blender: picture ${done} of ${frames}`, left: seconds ? Math.round(seconds * (frames - done)) : undefined, device }) });
    scenes[i] = asClip(s, job); assets.push({ role: `shoot-${s.id}`, path: rel(file), rights: "made here with Blender" }); used = true; n++;
  }
  return used ? { ...b, assets } : brief;
}
/** One true picture from the middle of the shoot, small, and how long the whole of it would take here. */
export async function testPicture(brief, id, { signal } = {}) {
  const found = inShoot(brief).find(({ s }) => s.id === id); if (!found) throw Object.assign(new Error("choose a scene that is filmed in Blender"), { status: 400 });
  const job = shootJob(brief, found.s, found.next), frames = Math.round(job.seconds * job.fps), at = Math.max(1, Math.round(frames * 0.45)), out = path.join(ROOT, DIR, "tests", job.key), png = path.join(out, `${String(at).padStart(5, "0")}.png`), note = path.join(out, "time.json");
  if (!fs.existsSync(png) || !fs.existsSync(note)) { let took = 0, on; await blender({ ...job, w: even(job.w / 2), h: even(job.h / 2), out, only: [at] }, { signal, onFrame: (d, f, seconds, device) => { took = seconds || took; on = device; } }); fs.writeFileSync(note, JSON.stringify({ seconds: Math.round(took * 4 * frames), device: on })); }
  return { key: job.key, ...JSON.parse(fs.readFileSync(note, "utf8")), done: fs.existsSync(fileOf(job)) };
}
export const testFile = (key) => { if (!/^[0-9a-f]{20}$/.test(key)) return null; const d = path.join(ROOT, DIR, "tests", key); try { const f = fs.readdirSync(d).find((x) => /^\d{5}\.png$/.test(x)); return f ? path.join(d, f) : null; } catch { return null; } };
