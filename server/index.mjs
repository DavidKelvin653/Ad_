#!/usr/bin/env node
// Studio server: REST API over the engine + the standalone web app (app/). No dependencies.
//   npm run studio            → http://127.0.0.1:4317
//   ACS_PORT=8080 ACS_HOST=0.0.0.0 ACS_API_TOKEN=secret npm run studio   (team server; token required on /api)
// Endpoints are documented in docs/ENGINE.md.
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, PKG_ROOT, screenBriefs, suggestHooks, FORMULAS, TEMPLATES, exportPack, analyzeImage, analyzeVideo, brandPalette, normaliseVideo, entitlementsFor, applyPlan, VERSION, ASPECTS, validateBrief } from "../engine/index.mjs";
import { recordUsage, PLANS } from "../engine/plans.mjs";
import { detectCapabilities } from "../engine/capabilities.mjs";
import { authenticate, openSession, originProblem, isLoopback, createKey, listKeys, revokeKey } from "./auth.mjs";
import { addWebhook, deliver } from "./webhooks.mjs";
import { Ledger, LedgerError, Compute, mockProvider, httpWorker, cleanup, redact, createAd, verifyAd } from "../engine/index.mjs";
import { inspectGlb } from "../adapters/media/glb.mjs";
import { Credits, BadSignature } from "../engine/credits.mjs";
import { current720, export720InBackground } from "../engine/exports.mjs";
import { produceInThread } from "../engine/render-thread.mjs";
import * as store from "../engine/store.mjs";
import { dashboard, parsePerformanceCsv, insights } from "../engine/retention.mjs";

const PORT = Number(process.env.ACS_PORT || 4317);
const HOST = process.env.ACS_HOST || "127.0.0.1";
const TOKEN = process.env.ACS_API_TOKEN || null;
const MAX_UPLOAD = Number(process.env.ACS_MAX_UPLOAD_MB || 500) * 1024 * 1024;
const APP_DIR = path.join(PKG_ROOT, "app");
const UPLOADS = path.join(ROOT, "assets", "user", "uploads");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".srt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".svg": "image/svg+xml", ".webm": "video/webm" };

// ───────────── helpers ─────────────
const send = (res, code, body, type = "application/json") => {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
};
const fail = (res, code, message, extra = {}) => send(res, code, { error: message, ...extra });
async function body(req, limit = 2 * 1024 * 1024) {
  const chunks = [];
  let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error("request body too large"), { status: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}
const json = async (req) => { const b = await body(req); try { return b.length ? JSON.parse(b.toString("utf8")) : {}; } catch { throw Object.assign(new Error("invalid JSON body"), { status: 400 }); } };
const rel = (abs) => path.relative(ROOT, abs).split(path.sep).join("/");
const safeName = (n) => String(n || "file").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+/, "").slice(0, 80) || "file";
function serveFile(res, abs, rootDir, req) {
  const real = path.resolve(abs);
  if (!real.startsWith(path.resolve(rootDir) + path.sep)) return fail(res, 403, "forbidden");
  if (!fs.existsSync(real) || !fs.statSync(real).isFile()) return fail(res, 404, "not found");
  const type = MIME[path.extname(real).toLowerCase()] || "application/octet-stream";
  const size = fs.statSync(real).size;
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range && type.startsWith("video/")) { // seeking in the app's <video> players
    const start = range[1] ? Number(range[1]) : 0, end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "content-length": end - start + 1 });
    return fs.createReadStream(real, { start, end }).pipe(res);
  }
  res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", ...(req.url.includes("download=1") ? { "content-disposition": `attachment; filename="${path.basename(real)}"` } : {}) });
  fs.createReadStream(real).pipe(res);
}
const state = () => ({ brandKits: store.read("brandKits"), projects: store.read("projects"), events: store.read("events"), performance: store.read("performance"), performanceHistory: store.read("performanceHistory"), settings: store.read("settings") });

// ───────────── project → briefs ─────────────
function buildBriefs(project) {
  const kit = store.read("brandKits").find((k) => k.id === project.brandKitId) || {};
  const o = project.options;
  const { briefs, analysis, colors } = screenBriefs({
    input: project.inputs, name: kit.name || project.name, id: project.slug,
    url: kit.url, domain: kit.url, colors: kit.colors?.length >= 3 ? kit.colors : undefined, logo: kit.logo,
    hooks: o.hooks?.length ? o.hooks : undefined, headline: o.hooks?.[0]?.lines,
    callouts: o.callouts, benefitLine: o.benefitLine || kit.tagline, cta: o.cta || kit.cta, aspects: o.aspects, durations: o.durations,
    frame: o.frame, background: o.background, redact: o.redact, kicker: kit.name,
    disclosure: kit.disclosure?.text ? kit.disclosure : undefined, mood: o.mood, claims: kit.claims || [],
    narrate: o.narrate ? { voiceId: o.narrate } : undefined,
  });
  return { briefs, analysis, colors };
}

// ───────────── render queue (one at a time: renders are CPU-bound) ─────────────
let running = false;
let current = null; // { jobId, ac }
const ledger = new Ledger();
const TENANT = process.env.ACS_TENANT || "default"; // one workspace per tenant: files, caches, keys and ledger never mix
const compute = new Compute({ ledger, providers: [httpWorker(), ...(process.env.ACS_MOCK_PROVIDERS === "1" ? [mockProvider()] : [])] });
const credits = new Credits({ ledger, tenant: TENANT });
const LIMITS = { maxQueued: Number(process.env.ACS_MAX_QUEUED || 25), maxRenderSeconds: Number(process.env.ACS_MAX_RENDER_SECONDS || 900) };
async function pump() {
  if (running) return;
  const jobs = store.read("jobs");
  const job = jobs.find((j) => j.status === "queued");
  if (!job) return;
  running = true;
  const save = (patch) => store.update("jobs", (js) => js.map((j) => (j.id === job.id ? { ...j, ...patch, updatedAt: new Date().toISOString() } : j)));
  save({ status: "running", startedAt: new Date().toISOString() });
  const results = [];
  const ac = new AbortController();
  current = { jobId: job.id, ac };
  try {
    for (const [i, b] of job.briefs.entries()) {
      save({ progress: { index: i, total: job.briefs.length, projectId: b.projectId, step: "starting" } });
      if (ac.signal.aborted) throw Object.assign(new Error("cancelled"), { cancelled: true });
      const r = await produceInThread(b, { quality: job.quality, pack: job.quality === "final", cache: true, signal: ac.signal, timeoutMs: LIMITS.maxRenderSeconds * 1000, onProgress: (e) => save({ progress: { index: i, total: job.briefs.length, projectId: e.projectId, step: e.step } }) });
      results.push(r);
      store.update("projects", (ps) => ps.map((p) => (p.id === job.projectId ? { ...p, renders: { ...(p.renders || {}), [b.projectId]: { ...r, version: job.version, at: new Date().toISOString() } }, updatedAt: new Date().toISOString() } : p)));
    }
    if (job.quality === "final") {
      store.update("usage", (u) => recordUsage(u, results.length));
      store.track("render", { quality: "final", count: results.length, projectId: job.projectId });
    } else store.track("render", { quality: "preview", count: results.length, projectId: job.projectId });
    save({ status: "done", results, finishedAt: new Date().toISOString() });
  } catch (e) {
    if (e.cancelled || ac.signal.aborted) save({ status: "cancelled", results, finishedAt: new Date().toISOString() });
    else save({ status: "failed", error: String(e.problems ? e.problems.join("; ") : e.message).slice(0, 2000), results });
  } finally {
    running = false;
    current = null;
    const fin = store.read("jobs").find((j) => j.id === job.id);
    if (fin) deliver(`job.${fin.status}`, { id: fin.id, projectId: fin.projectId, quality: fin.quality, status: fin.status, error: fin.error, videos: (fin.results || []).map((r) => ({ projectId: r.projectId, pass: r.pass, video: r.video })) }).catch(() => {});
    setImmediate(pump);
  }
}
// resume anything interrupted by a restart
store.update("jobs", (js) => js.map((j) => (j.status === "running" ? { ...j, status: "queued" } : j)));
setImmediate(pump);

// remix: a new project from an existing one (fresh hooks, other formats/lengths, other look)
function createRemix(src, b = {}, extra = {}) {
  const o = structuredClone(src.options);
  for (const k of ["hooks", "aspects", "durations", "background", "frame", "narrate"]) if (b[k] !== undefined) o[k] = b[k];
  const name = b.name || `${src.name} (remix)`;
  const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28);
  const project = { ...structuredClone(src), id: store.newId("prj"), name, slug: `${slug}-${Date.now().toString(36).slice(-4)}`, parentId: src.id, options: o, renders: {}, publishedAt: null, seenAt: null, refreshDraftId: null, autoRefreshOf: null, approval: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...extra };
  const { briefs } = buildBriefs(project);
  project.briefIds = briefs.map((x) => x.projectId);
  project.briefMeta = Object.fromEntries(briefs.map((x) => [x.projectId, { aspect: x.aspectRatio, duration: x.durationSeconds, hook: x.hook, angle: o.hooks[(x.variant?.hook || 1) - 1]?.angle || null }]));
  store.update("projects", (ps) => [...ps, project]);
  store.track("remix", { projectId: project.id, from: src.id, auto: !!extra.autoRefreshOf });
  return project;
}
// optional sign-off: with settings.requireApproval, a final render needs approval of exactly this version
const versionOf = (project) => crypto.createHash("sha256").update(JSON.stringify(buildBriefs(project).briefs)).digest("hex");
const approvalProblem = (project) => (!store.read("settings").requireApproval ? null : !project.approval ? "this video needs approval before the final render" : project.approval.version !== versionOf(project) ? "the video changed after it was approved; approve it again" : null);
// what the project screen shows: can it be approved, and if not, why
const previewProblem = (project, version = versionOf(project)) => { const rs = (project.briefIds || []).map((id) => project.renders?.[id]); return rs.some((r) => !r) || !rs.length ? "render the previews first" : rs.some((r) => !r.pass) ? "a video failed its quality check" : rs.some((r) => r.version !== version) ? "the project changed after these videos were rendered; render the previews again" : null; };
function approvalState(project) {
  if (!store.read("settings").requireApproval) return { required: false };
  try { const problem = approvalProblem(project); return { required: true, approved: !problem, problem, previews: previewProblem(project) }; }
  catch (e) { return { required: true, approved: false, problem: e.message, previews: e.message }; } // e.g. the recording is gone
}
function queueRender(project, quality = "preview") {
  const hold = quality === "final" && approvalProblem(project);
  if (hold) throw Object.assign(new Error(hold), { status: 409 });
  if (store.read("jobs").filter((j) => j.status === "queued").length >= LIMITS.maxQueued) throw Object.assign(new Error(`the render queue is full (${LIMITS.maxQueued} jobs); try again when some finish`), { status: 429 });
  const { briefs } = buildBriefs(project);
  const version = crypto.createHash("sha256").update(JSON.stringify(briefs)).digest("hex"); // before the plan adds its limits
  const plan = applyPlan(briefs, { license: store.read("license"), usage: store.read("usage"), quality });
  if (!plan.ok) throw Object.assign(new Error(plan.reason), { status: 402 });
  const job = { id: store.newId("job"), projectId: project.id, quality, status: "queued", version, briefs: plan.briefs, createdAt: new Date().toISOString() };
  store.update("jobs", (js) => [...js.slice(-200), job]);
  setImmediate(pump);
  return { job, remaining: plan.remaining };
}
/**
 * Auto-refresh: when a published video reaches the refresh cadence, prepare fresh variants (new hooks from
 * the formula library when the project kept its hook inputs, otherwise a 15 s cut / another look) and
 * render their previews, so they are waiting the next time the customer opens the studio.
 */
export function autoRefresh(now = new Date()) {
  const settings = store.read("settings");
  if (settings.autoRefresh === false) return [];
  const made = [];
  const st = state();
  for (const due of dashboard(st, now).refresh) {
    const src = st.projects.find((p) => p.id === due.id);
    if (!src || src.refreshDraftId || st.projects.some((p) => p.autoRefreshOf === src.id)) continue;
    const used = new Set((src.options.hooks || []).map((h) => h.id).filter(Boolean));
    const fresh = src.hookSlots ? suggestHooks(src.hookSlots, { limit: 10 }).filter((h) => !used.has(h.id)).slice(0, Math.min(2, entitlementsFor(store.read("license")).variantsPerRender)) : [];
    const change = fresh.length ? { hooks: fresh } : (src.options.durations || []).includes(15) ? { background: src.options.background === "light" ? "mesh" : "light" } : { durations: [15] };
    try {
      const remix = createRemix(src, { ...change, name: `${src.name} — refresh ${now.toISOString().slice(0, 10)}` }, { autoRefreshOf: src.id });
      store.update("projects", (ps) => ps.map((x) => (x.id === src.id ? { ...x, refreshDraftId: remix.id } : x)));
      queueRender(remix, "preview");
      made.push(remix.id);
    } catch (e) { console.error(`auto-refresh ${src.id}: ${e.message}`); }
  }
  return made;
}

// ───────────── routes ─────────────
const routes = [];
const on = (method, pattern, fn, scope = method === "GET" ? "read" : "render") => routes.push({ method, scope, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), fn });

on("GET", "/api/health", (req, res) => send(res, 200, { ok: true, version: VERSION, workspace: ROOT === PKG_ROOT ? "package" : "custom" }));
on("GET", "/api/config", (req, res) => {
  const settings = store.read("settings"), license = store.read("license"), usage = store.read("usage");
  const ent = entitlementsFor(license);
  send(res, 200, { productName: settings.productName, version: VERSION, plan: ent, usage: { month: new Date().toISOString().slice(0, 7), finalRenders: usage[new Date().toISOString().slice(0, 7)] || 0 }, plans: Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, { ...v, rendersPerMonth: Number.isFinite(v.rendersPerMonth) ? v.rendersPerMonth : null, brandKits: Number.isFinite(v.brandKits) ? v.brandKits : null }])), templates: TEMPLATES, formulas: FORMULAS.map((f) => ({ id: f.id, angle: f.angle, needs: f.needs })), aspects: Object.keys(ASPECTS), settings });
});
on("GET", "/api/dashboard", (req, res) => send(res, 200, dashboard(state())));
on("PUT", "/api/settings", async (req, res) => {
  const b = await json(req);
  const allowed = ["weeklyGoal", "refreshDays", "productName", "onboardingDismissed", "autoRefresh"]; if (req.who.scopes.includes("approve")) allowed.push("requireApproval");
  send(res, 200, store.update("settings", (s) => ({ ...s, ...Object.fromEntries(Object.entries(b).filter(([k]) => allowed.includes(k))) })));
});

// uploads: raw body, ?name=file.mp4
on("POST", "/api/uploads", async (req, res, q) => {
  const name = safeName(q.get("name"));
  const ext = path.extname(name).toLowerCase();
  const kind = [".mp4", ".webm", ".mov", ".mkv", ".gif", ".m4v"].includes(ext) ? "video" : [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? "image" : ext === ".glb" ? "model" : null;
  if (!kind) return fail(res, 415, "upload a screen recording (mp4, webm, mov, mkv, gif), a screenshot (png, jpg, webp) or a 3D model (glb)");
  const dir = path.join(UPLOADS, new Date().toISOString().slice(0, 7));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${Date.now().toString(36)}-${name}`);
  const buf = await body(req, MAX_UPLOAD);
  fs.writeFileSync(file, buf);
  let info;
  try {
    if (kind === "video") { const a = analyzeVideo(normaliseVideo(file)); info = { w: a.w, h: a.h, duration: +a.duration.toFixed(2), idleSeconds: +a.idle.reduce((x, [s, e]) => x + e - s, 0).toFixed(1) }; }
    else if (kind === "model") { const g = inspectGlb(file); if (g.problems.length) throw new Error(g.problems.join("; ")); info = { parts: g.parts.map((x) => x.name), triangles: g.triangles, copyright: g.copyright }; }
    else { const a = analyzeImage(file); info = { w: a.w, h: a.h, palette: brandPalette([a.palette]) }; }
  } catch (e) { fs.rmSync(file, { force: true }); return fail(res, 422, `could not read that file: ${e.message.slice(0, 200)}`); }
  store.track("upload", { kind });
  send(res, 201, { path: rel(file), kind, name, ...info });
});

// brand kits
on("GET", "/api/brand-kits", (req, res) => send(res, 200, store.read("brandKits")));
on("POST", "/api/brand-kits", async (req, res) => {
  const b = await json(req);
  const ent = entitlementsFor(store.read("license"));
  if (store.read("brandKits").length >= ent.brandKits) return fail(res, 402, `${ent.name} plan includes ${ent.brandKits} brand kit${ent.brandKits === 1 ? "" : "s"}`, { upgrade: true });
  if (!b.name) return fail(res, 400, "name is required");
  if (b.colors && !(Array.isArray(b.colors) && b.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)))) return fail(res, 400, "colors must be hex like #1A2B3C");
  const kit = { id: store.newId("kit"), name: String(b.name).slice(0, 60), url: b.url || "", colors: b.colors || [], cta: b.cta || "Try it free", tagline: b.tagline || "", logo: b.logo || null, disclosure: b.disclosure || null, claims: Array.isArray(b.claims) ? b.claims.slice(0, 50) : [], createdAt: new Date().toISOString() };
  store.update("brandKits", (ks) => [...ks, kit]);
  store.track("brand-kit");
  send(res, 201, kit);
});
on("PUT", "/api/brand-kits/:id", async (req, res, q, p) => {
  const b = await json(req);
  let found = null;
  store.update("brandKits", (ks) => ks.map((k) => (k.id === p.id ? (found = { ...k, ...b, id: k.id }) : k)));
  found ? send(res, 200, found) : fail(res, 404, "no such brand kit");
});
on("DELETE", "/api/brand-kits/:id", (req, res, q, p) => { store.update("brandKits", (ks) => ks.filter((k) => k.id !== p.id)); send(res, 200, { ok: true }); });

on("POST", "/api/hooks/suggest", async (req, res) => send(res, 200, suggestHooks(await json(req), { limit: 10 })));

// projects
on("GET", "/api/projects", (req, res) => send(res, 200, store.read("projects").filter((p) => !p.archived)));
on("GET", "/api/projects/:id", (req, res, q, p) => { const pr = store.read("projects").find((x) => x.id === p.id); pr ? send(res, 200, { ...pr, approvalState: approvalState(pr), exports720: Object.fromEntries((pr.briefIds || []).map((id) => [id, current720(id)]).filter(([, f]) => f)) }) : fail(res, 404, "no such project"); });
on("POST", "/api/projects", async (req, res) => {
  const b = await json(req);
  if (!b.name || !Array.isArray(b.inputs) || !b.inputs.length) return fail(res, 400, "name and inputs (uploaded file paths) are required");
  for (const i of b.inputs) if (!String(i).startsWith("assets/")) return fail(res, 400, "inputs must be uploaded files (assets/...)");
  const slug = String(b.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "video";
  const project = { id: store.newId("prj"), name: String(b.name).slice(0, 80), slug: `${slug}-${Date.now().toString(36).slice(-4)}`, brandKitId: b.brandKitId || null, inputs: b.inputs, parentId: b.parentId || null, options: { hooks: b.hooks || [], callouts: b.callouts || [], aspects: b.aspects || ["9:16", "16:9"], durations: b.durations || [20], cta: b.cta, benefitLine: b.benefitLine, frame: b.frame, background: b.background, redact: b.redact || [], mood: b.mood, narrate: typeof b.narrate === "string" && /^[a-z]{2}_[a-z]+$/.test(b.narrate) ? b.narrate : null }, hookSlots: b.hookSlots && typeof b.hookSlots === "object" ? Object.fromEntries(Object.entries(b.hookSlots).filter(([k, v]) => ["product", "pain", "outcome", "action", "audience"].includes(k) && typeof v === "string").map(([k, v]) => [k, v.slice(0, 120)])) : null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), renders: {} };
  try {
    const { briefs, analysis, colors } = buildBriefs(project);
    project.briefIds = briefs.map((x) => x.projectId);
    project.briefMeta = Object.fromEntries(briefs.map((x) => [x.projectId, { aspect: x.aspectRatio, duration: x.durationSeconds, hook: x.hook, angle: project.options.hooks[(x.variant?.hook || 1) - 1]?.angle || null }]));
    project.analysis = analysis;
    project.colors = colors;
  } catch (e) { return fail(res, 400, e.problems ? e.problems.join("; ") : e.message); }
  store.update("projects", (ps) => [...ps, project]);
  store.track("project", { projectId: project.id });
  send(res, 201, project);
});
on("POST", "/api/projects/:id/render", async (req, res, q, p) => {
  const b = await json(req);
  const quality = b.quality === "final" ? "final" : "preview";
  const project = store.read("projects").find((x) => x.id === p.id);
  if (!project) return fail(res, 404, "no such project");
  try {
    const { job, remaining } = queueRender(project, quality);
    send(res, 202, { id: job.id, status: job.status, count: job.briefs.length, remaining });
  } catch (e) { fail(res, e.status || 400, e.message, e.status === 402 ? { upgrade: true } : {}); }
});
// remix: a new project from an existing one (fresh hooks, other formats/lengths, other look)
on("POST", "/api/projects/:id/remix", async (req, res, q, p) => {
  const b = await json(req);
  const src = store.read("projects").find((x) => x.id === p.id);
  if (!src) return fail(res, 404, "no such project");
  try { send(res, 201, createRemix(src, b)); } catch (e) { fail(res, 400, e.problems ? e.problems.join("; ") : e.message); }
});
on("POST", "/api/projects/:id/seen", (req, res, q, p) => { store.update("projects", (ps) => ps.map((x) => (x.id === p.id && !x.seenAt ? { ...x, seenAt: new Date().toISOString() } : x))); send(res, 200, { ok: true }); });
on("POST", "/api/projects/:id/approve", (req, res, q, p) => {
  const pr = store.read("projects").find((x) => x.id === p.id);
  if (!pr) return fail(res, 404, "no such project");
  let version;
  try { version = versionOf(pr); } catch (e) { return fail(res, 409, e.message); }
  const problem = previewProblem(pr, version); // approval covers only what was rendered and could be watched
  if (problem) return fail(res, 409, problem);
  const approval = { by: req.who.name, at: new Date().toISOString(), version };
  store.update("projects", (ps) => ps.map((x) => (x.id === pr.id ? { ...x, approval } : x)));
  send(res, 200, approval);
}, "approve");
on("POST", "/api/exports/:briefId/720p", async (req, res, q, p) => { try { send(res, 200, await export720InBackground(safeName(p.briefId))); } catch (e) { fail(res, 400, e.message); } });
on("POST", "/api/projects/:id/publish", async (req, res, q, p) => {
  const b = await json(req);
  let found = null;
  store.update("projects", (ps) => ps.map((x) => (x.id === p.id ? (found = { ...x, publishedAt: b.date || new Date().toISOString(), updatedAt: new Date().toISOString() }) : x)));
  found ? (store.track("publish", { projectId: p.id }), send(res, 200, found)) : fail(res, 404, "no such project");
});
on("DELETE", "/api/projects/:id", (req, res, q, p) => { store.update("projects", (ps) => ps.map((x) => (x.id === p.id ? { ...x, archived: true } : x))); send(res, 200, { ok: true }); });
on("POST", "/api/packs/:briefId", (req, res, q, p) => {
  const id = safeName(p.briefId);
  try { const out = exportPack(id, { quality: q.get("quality") === "preview" ? "preview" : "final" }); store.track("pack", { briefId: id }); send(res, 200, { dir: rel(out.dir), files: Object.fromEntries(Object.entries(out.files).map(([k, f]) => [k, rel(f)])), manifest: out.manifest }); }
  catch (e) { fail(res, 400, e.message); }
});

// jobs
on("GET", "/api/jobs", (req, res) => send(res, 200, store.read("jobs").slice(-50).reverse().map(({ briefs, ...j }) => ({ ...j, count: briefs?.length }))));
on("POST", "/api/jobs/:id/cancel", (req, res, q, p) => {
  const j = store.read("jobs").find((x) => x.id === p.id);
  if (!j) return fail(res, 404, "no such job");
  if (j.status === "queued") { store.update("jobs", (js) => js.map((x) => (x.id === j.id ? { ...x, status: "cancelled", finishedAt: new Date().toISOString() } : x))); return send(res, 200, { id: j.id, status: "cancelled" }); }
  if (j.status === "running" && current?.jobId === j.id) { current.ac.abort(); return send(res, 202, { id: j.id, status: "cancelling" }); }
  send(res, 409, { error: `job is ${j.status}` });
});
on("GET", "/api/capabilities", async (req, res) => send(res, 200, await detectCapabilities()));
on("GET", "/api/jobs/:id", (req, res, q, p) => { const j = store.read("jobs").find((x) => x.id === p.id); if (!j) return fail(res, 404, "no such job"); const { briefs, ...rest } = j; send(res, 200, { ...rest, count: briefs.length }); });

// performance import (CSV text body)
on("POST", "/api/performance", async (req, res) => {
  const text = (await body(req, 10 * 1024 * 1024)).toString("utf8");
  let rows;
  try { rows = parsePerformanceCsv(text); } catch (e) { return fail(res, 400, e.message); }
  if (!rows.length) return fail(res, 400, "no rows found");
  const importedAt = new Date().toISOString();
  store.write("performance", rows.map((r) => ({ ...r, importedAt })));
  store.update("performanceHistory", (h) => [...h, { importedAt, rows }].slice(-24));
  store.track("performance", { rows: rows.length });
  send(res, 200, insights({ performance: rows, projects: store.read("projects") }));
});
on("GET", "/api/performance", (req, res) => send(res, 200, insights({ performance: store.read("performance"), projects: store.read("projects") })));

// raw brief → video (for integrators who build their own briefs, any template)
on("POST", "/api/produce", async (req, res) => {
  const b = await json(req);
  try { validateBrief(structuredClone(b.brief)); } catch (e) { return fail(res, 400, e.problems ? e.problems.join("; ") : e.message); }
  const quality = b.quality === "final" ? "final" : "preview";
  if (quality === "final" && store.read("settings").requireApproval) return fail(res, 409, "this studio requires approval: create a project, approve its previews, then render the final");
  const plan = applyPlan([b.brief], { license: store.read("license"), usage: store.read("usage"), quality });
  if (!plan.ok) return fail(res, 402, plan.reason, { upgrade: true });
  const job = { id: store.newId("job"), projectId: null, quality, status: "queued", briefs: plan.briefs, createdAt: new Date().toISOString() };
  store.update("jobs", (js) => [...js.slice(-200), job]);
  setImmediate(pump);
  send(res, 202, { id: job.id, status: "queued" });
});

// ───────────── access, budgets, providers ─────────────
const ledgerErr = (res, e) => { if (!(e instanceof LedgerError)) throw e; fail(res, { budget_exceeded: 402, insufficient_credits: 402, provider_cap: 402, provider_not_approved: 403, provider_unavailable: 409, quote_expired: 410, quote_mismatch: 409, too_many_jobs: 429 }[e.code] || 400, e.message, { code: e.code }); };
on("GET", "/api/me", (req, res) => send(res, 200, { name: req.who.name, scopes: req.who.scopes }));
on("GET", "/api/providers", (req, res) => send(res, 200, compute.list()));
on("GET", "/api/wallet", (req, res) => send(res, 200, { ...ledger.wallet(TENANT), currency: "micro-USD" }));
function findBrief(b) {
  const project = store.read("projects").find((x) => x.id === b.projectId);
  if (!project) throw Object.assign(new Error("no such project"), { status: 404 });
  const plan = applyPlan(buildBriefs(project).briefs.filter((x) => x.projectId === b.briefId), { license: store.read("license"), usage: {}, quality: "preview" });
  if (!plan.briefs.length) throw Object.assign(new Error("no such video in this project"), { status: 404 });
  return plan.briefs[0];
}
on("POST", "/api/quotes", async (req, res) => {
  const b = await json(req), brief = findBrief(b);
  try { send(res, 201, { ...compute.quote({ brief, provider: b.provider, tenant: TENANT }), free: "rendering on this machine costs nothing" }); } catch (e) { ledgerErr(res, e); }
}, "spend");
on("POST", "/api/compute", async (req, res) => {
  const b = await json(req), brief = findBrief(b), id = brief.projectId;
  const owner = b.funding === "owner";
  if (owner && !req.who.scopes.includes("admin")) return fail(res, 403, "owner-funded jobs need the admin scope");
  const hold = approvalProblem(store.read("projects").find((x) => x.id === b.projectId));
  if (hold) return fail(res, 409, hold);
  const dir = path.join(ROOT, "outputs", id), tmp = path.join(dir, ".worker");
  try {
    const r = await compute.run({
      quote: { id: b.quoteId, provider: b.provider }, brief, maxAuthorised: b.maxAuthorised, idemKey: b.idempotencyKey && `${TENANT}:${b.idempotencyKey}`, funding: owner ? "owner" : "customer", outDir: tmp,
      accept: async (file) => {
        if (!file) return; // simulated provider: no video
        const f = path.join(ROOT, "briefs", "generated", `${id}.json`);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, JSON.stringify(brief, null, 2));
        await createAd({ briefPath: f, force: true, quiet: true });
        const final = path.join(dir, "ad.mp4"), old = `${final}.previous`;
        if (fs.existsSync(final)) fs.renameSync(final, old);
        fs.renameSync(file, final);
        if (!verifyAd({ project: id, quality: "final" }).pass) { fs.rmSync(final); if (fs.existsSync(old)) fs.renameSync(old, final); throw new Error("the provider's video failed quality checks"); }
        fs.rmSync(old, { force: true });
      },
    });
    send(res, r.status === "committed" ? 200 : 502, { ...r, file: r.file ? `outputs/${id}/ad.mp4` : null });
  } catch (e) { ledgerErr(res, e); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}, "spend");
on("GET", "/api/credits/packs", (req, res) => send(res, 200, credits.packs()));
on("POST", "/api/credits/orders", async (req, res) => { const b = await json(req); try { send(res, 201, credits.order(b.packId)); } catch (e) { ledgerErr(res, e); } }, "spend");
on("PUT", "/api/credits/packs", async (req, res) => { const b = await json(req); try { send(res, 200, credits.setPack(b)); } catch (e) { ledgerErr(res, e); } }, "admin");
on("DELETE", "/api/credits/packs/:id", (req, res, q, p) => send(res, 200, credits.removePack(p.id)), "admin");
// administrator only
on("GET", "/api/budget", (req, res) => send(res, 200, ledger.status()), "admin");
on("PUT", "/api/budget", async (req, res) => { const b = await json(req); try { ledger.setCap(b.category, b.micros); send(res, 200, ledger.status()); } catch (e) { ledgerErr(res, e); } }, "admin");
on("POST", "/api/providers/:id/approve", async (req, res, q, p) => { const b = await json(req); try { ledger.approveProvider(p.id, { approvedBy: req.who.name, monthlyCap: b.monthlyCap }); send(res, 200, compute.list()); } catch (e) { ledgerErr(res, e); } }, "admin");
on("POST", "/api/providers/:id/revoke", (req, res, q, p) => { ledger.revokeProvider(p.id); send(res, 200, compute.list()); }, "admin");
on("POST", "/api/wallet/topup", async (req, res) => { const b = await json(req); try { send(res, 200, ledger.topUp(TENANT, b.micros, { ref: b.paymentRef, verified: b.verified === true })); } catch (e) { ledgerErr(res, e); } }, "admin");
on("POST", "/api/reconcile", async (req, res) => { const b = await json(req); send(res, 200, ledger.reconcile(b)); }, "admin");
on("GET", "/api/keys", (req, res) => send(res, 200, listKeys()), "admin");
on("POST", "/api/keys", async (req, res) => { try { send(res, 201, createKey(await json(req))); } catch (e) { fail(res, 400, e.message); } }, "admin");
on("DELETE", "/api/keys/:id", (req, res, q, p) => (revokeKey(p.id) ? send(res, 200, { ok: true }) : fail(res, 404, "no such key")), "admin");
on("GET", "/api/webhooks", (req, res) => send(res, 200, store.read("webhooks").map(({ secret, ...h }) => h)), "admin");
on("POST", "/api/webhooks", async (req, res) => { try { send(res, 201, addWebhook(await json(req))); } catch (e) { fail(res, 400, e.message); } }, "admin");
on("DELETE", "/api/webhooks/:id", (req, res, q, p) => { store.update("webhooks", (hs) => hs.filter((h) => h.id !== p.id)); send(res, 200, { ok: true }); }, "admin");
on("POST", "/api/cleanup", async (req, res) => { const b = await json(req); try { send(res, 200, cleanup({ days: b.days, dryRun: b.apply !== true })); } catch (e) { fail(res, 400, e.message); } }, "admin");

// ───────────── server ─────────────
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = decodeURIComponent(url.pathname);
    const bad = originProblem(req, HOST);
    if (bad) return fail(res, 403, bad);
    if (p === "/api/session" && req.method === "POST") {
      const c = openSession(String((await json(req)).token || ""), TOKEN);
      if (!c) return fail(res, 401, "wrong token");
      res.setHeader("set-cookie", c);
      return send(res, 200, { ok: true });
    }
    // the payment provider has no API key: its signature over the raw body is the credential
    if (p === "/api/payments/webhook" && req.method === "POST") {
      const raw = await body(req, 1024 * 1024);
      try { return send(res, 200, { result: credits.webhook(raw, req.headers["x-paystack-signature"] || req.headers["x-signature"]) }); }
      catch (e) { if (e instanceof BadSignature) return fail(res, 401, "bad signature"); if (e instanceof LedgerError || e.name === "PaymentError" || e.name === "InvalidTransition") return fail(res, e.code === "payments_off" ? 503 : 422, e.message, { code: e.code }); throw e; }
    }
    req.who = authenticate(req, { master: TOKEN, host: HOST });
    if ((p.startsWith("/api/") || p.startsWith("/files/")) && !req.who) return fail(res, 401, "missing or wrong API token");
    if (p.startsWith("/api/")) {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(p);
        if (m && !req.who.scopes.includes(r.scope)) return fail(res, 403, `this needs the ${r.scope} scope`);
        if (m) return await r.fn(req, res, url.searchParams, m.groups || {});
      }
      return fail(res, 404, "no such endpoint");
    }
    if (p.startsWith("/files/")) {
      if (!req.who.scopes.includes("read")) return fail(res, 403, "this needs the read scope");
      const relp = p.slice(7);
      const allowed = ["outputs/", "assets/user/uploads/", "assets/demo/"].find((x) => relp.startsWith(x));
      if (!allowed) return fail(res, 403, "forbidden");
      return serveFile(res, path.join(ROOT, relp), path.join(ROOT, allowed), req);
    }
    if (req.method !== "GET") return fail(res, 405, "method not allowed");
    return serveFile(res, path.join(APP_DIR, p === "/" ? "index.html" : p), APP_DIR, req);
  } catch (e) {
    if (!res.headersSent) fail(res, e.status || 500, e.status ? e.message : "server error", e.status ? {} : { detail: redact(e.message).slice(0, 300) });
  }
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!isLoopback(HOST) && !TOKEN) { console.error("Refusing to listen beyond this machine without ACS_API_TOKEN."); process.exit(2); }
  setTimeout(autoRefresh, 5000).unref();
  setInterval(autoRefresh, 30 * 60 * 1000).unref();
  server.listen(PORT, HOST, () => console.log(`Studio ${VERSION} on http://${HOST}:${PORT}  (workspace ${ROOT})${TOKEN ? "  API token required" : ""}`));
}
export { server };
