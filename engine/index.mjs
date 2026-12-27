// Public engine API. Import this from an app, a server or a script:
//   import { produce, screenBriefs, suggestHooks, exportPack } from "ai-commercial-studio/engine";
// Data lives in the workspace (ROOT): assets/ (inputs), projects/ (compositions), outputs/ (videos).
// Set ACS_WORKSPACE before importing to point the engine at another folder.
import { withShoots } from "./shoot.mjs";
import fs from "node:fs";
import path from "node:path";
import { ROOT, PKG_ROOT, validateBrief, loadBrief, BriefError, CATEGORIES } from "../scripts/lib/brief.mjs";
import { createAd } from "../scripts/create-ad.mjs";
import { renderAd } from "../scripts/render-ad.mjs";
import { verifyAd } from "../scripts/verify-ad.mjs";
import { exportPack } from "./pack.mjs";
import { detectCapabilities } from "./capabilities.mjs";
import { renderPlan, wantsHardware, hardwareEncoder } from "./hardware.mjs";

export { ROOT, PKG_ROOT, validateBrief, loadBrief, BriefError, CATEGORIES, createAd, renderAd, verifyAd };
export { screenBriefs, collectScreenMedia, normaliseVideo, writeSrt } from "./screen.mjs";
export { analyzeVideo, analyzeImage, planEdit, directCamera, brandPalette, srcToOut } from "../adapters/media/analyze.mjs";
export { suggestHooks, FORMULAS } from "./hooks.mjs";
export { exportPack, PLACEMENTS } from "./pack.mjs";
export { PLANS, entitlementsFor, applyPlan } from "./plans.mjs";
export { detectCapabilities, localOnly } from "./capabilities.mjs";
export { memory, renderPlan, PROFILES, hardwareEncoder } from "./hardware.mjs";
export { checkPlayback } from "./playback.mjs";
export { concepts, critique, refine, readingTime } from "./creative.mjs";
export { filmBriefs, filmOptions, livePage } from "./film.mjs";
export * as timeline from "../app/timeline.mjs";
export { direct } from "./director.mjs";
export { Ledger, LedgerError, USD } from "./ledger.mjs";
export { Compute } from "./compute.mjs";
export { mockProvider, httpWorker, computePrice, redact } from "./providers.mjs";
export { cleanup } from "./cleanup.mjs";
export { Credits } from "./credits.mjs";
export { export720, exportVideo, PRESETS } from "./exports.mjs";
export { directWithModel, chooseConcept } from "./localmodel.mjs";
export { cutout } from "../adapters/media/cutout.mjs";
export { sceneKeys, pruneSceneCache } from "./scenecache.mjs";
export { ASPECTS } from "../templates/shared/base.mjs";

export const VERSION = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "package.json"), "utf8")).version;

/** The templates with what each needs, for pickers in a UI. */
export const TEMPLATES = [
  { id: "film", name: "Film", input: "scenes: any mix of 3D product shots, procedural worlds, science, graphs, pictures and clips", description: "The advanced engine: camera moves, light, depth of field, transitions and a timeline you can edit." },
  { id: "model-3d", name: "3D product film", input: "a .glb model", description: "Silhouette, lit turntable, exploded view with labelled parts, CTA." },
  { id: "explainer", name: "Educational explainer", input: "steps + verified facts", description: "A process diagram that builds itself, key facts that count up, summary and CTA." },
  { id: "screencast", name: "Screen demo", input: "a screen recording or screenshots", description: "Auto-edited recording with smart zoom, fast-forwarded idle time, device frame and callouts." },
  { id: "story", name: "Problem → automation story", input: "screenshots + chores + steps", description: "Notifications pile up, sticky-note to-dos, a Manual→Automatic switch, numbered steps on the real screen." },
  { id: "software-business", name: "Laptop demo", input: "screenshots", description: "Laptop mock-up with cursor, clicks and feature cards." },
  { id: "kinetic", name: "Kinetic beats", input: "screenshots + one word per beat", description: "Fast colour cuts, giant type, cropped screenshot cards." },
  { id: "cinematic", name: "Cinematic", input: "screenshots", description: "Letterbox, light beam, 3D screenshot panels, lower thirds." },
  { id: "tool-stack", name: "Tool stack merge", input: "screenshots + tool list", description: "Scattered tool tiles merge into one platform, then a browser-frame demo." },
  { id: "motion-graphics", name: "Motion graphics", input: "copy only", description: "Kinetic type, shapes and benefit cards; no media needed." },
  { id: "product-commercial", name: "Product commercial", input: "a product cut-out image", description: "Product hero, light sweeps, feature callouts." },
];

/**
 * Brief (object) → rendered, checked video (+ optional upload pack).
 * @param {object} brief
 * @param {{quality?: "preview"|"final", pack?: boolean, onProgress?: (e: {step: string, projectId: string, detail?: any}) => void}} [opts]
 */
export async function produce(brief, { quality = "preview", pack = false, onProgress = () => {}, cache = true, signal, timeoutMs, allowFallback = true, workers } = {}) {
  validateBrief(structuredClone(brief)); // fail fast with every problem listed
  // Capability fallbacks: no voice model → silent captions-free cut (reported); render workers sized to free memory
  const caps = await detectCapabilities();
  const warnings = [];
  if (brief.voice?.mode === "kokoro" && !(caps.models.kokoroRuntime && caps.models.kokoroModel)) {
    if (!allowFallback) throw new Error("the speaking voices are not installed: get them under Account → Set-up (npm run models:voice), or turn the voice off");
    brief = { ...brief, voice: { mode: "none" } };
    warnings.push("voice-over skipped: the speaking voices are not installed (Account → Set-up, or npm run models:voice)");
  }
  if (wantsHardware(brief) && !hardwareEncoder()) warnings.push("no working hardware encoder on this machine: encoded on the CPU");
  const plan = renderPlan({ kind: ["film", "model-3d"].includes(brief.category) ? "film" : "page" });
  if (!plan.enough) throw new Error(`only ${caps.machine.freeRamGB} GB of memory is free: close other apps and try again (this video needs about ${plan.needGB} GB)`);
  // the effect level is written into the brief, so preview, final and 4K of one video match
  if (brief.category === "film" && !brief.render?.fx) brief = { ...brief, render: { ...brief.render, fx: plan.fx } };
  // product scenes filmed in Blender: a final does the shoot, a preview uses it only if it is there already
  let done = 0; const tell = onProgress; brief = await withShoots(brief, { make: quality === "final", signal, onProgress: (p) => { done = 70; tell({ step: p.step, projectId: brief.projectId, percent: Math.round(0.7 * p.percent), left: p.left }); } });
  onProgress = (p) => tell({ ...p, percent: Math.round(done + p.percent * (1 - done / 100)) });
  const dir = path.join(ROOT, "briefs", "generated");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${brief.projectId}.json`);
  fs.writeFileSync(file, JSON.stringify(brief, null, 2) + "\n");
  const id = brief.projectId;
  const report = (step, percent) => onProgress({ step, projectId: id, percent });
  report("create", 1);
  await createAd({ briefPath: file, force: true, quiet: true });
  if (signal?.aborted) throw Object.assign(new Error("render cancelled"), { cancelled: true });
  // shares of the whole job, measured: preparing and checking about 10%, rendering 80%, quality checks the rest
  const render = await renderAd({ project: id, quality, cache, signal, timeoutMs, workers, onProgress: (p) => (p.step === "check" ? report("check", 4) : report("render", 10 + 0.8 * p.percent)) });
  report("verify", 91);
  const qc = await verifyAd({ project: id, quality });
  // what this final was made from: a later 4K version must show exactly the same film, whatever the project looks like by then
  if (quality === "final") fs.writeFileSync(path.join(ROOT, "outputs", id, "final-brief.json"), JSON.stringify(brief));
  let packOut = null;
  if (pack && qc.pass) { report("pack", 96); packOut = exportPack(id, { quality }); }
  const video = path.join(ROOT, "outputs", id, quality === "final" ? "ad.mp4" : "preview.mp4");
  const result = { warnings, sceneCache: render?.sceneCache || null, projectId: id, quality, pass: qc.pass, video: path.relative(ROOT, video).split(path.sep).join("/"), seconds: render?.seconds, qc: qc.results, pack: packOut && path.relative(ROOT, packOut.dir).split(path.sep).join("/") };
  onProgress({ step: "done", projectId: id, percent: 100, detail: { pass: qc.pass } });
  return result;
}
