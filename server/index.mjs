#!/usr/bin/env node
// Studio server: REST API over the engine + the standalone web app (app/). No dependencies.
//   npm run studio            → http://127.0.0.1:4317
//   ACS_PORT=8080 ACS_HOST=0.0.0.0 ACS_API_TOKEN=secret npm run studio   (team server; token required on /api)
// Endpoints are documented in docs/ENGINE.md.
import { Readable } from "node:stream";
import * as flows from "../engine/flows.mjs";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, PKG_ROOT, suggestHooks, FORMULAS, TEMPLATES, entitlementsFor, applyPlan, VERSION, ASPECTS, validateBrief } from "../engine/index.mjs";
import { recordUsage, PLANS, isDesktop } from "../engine/plans.mjs";
import { detectCapabilities } from "../engine/capabilities.mjs";
import { authenticate, openSession, originProblem, isLoopback, createKey, listKeys, revokeKey } from "./auth.mjs";
import { addWebhook, deliver } from "./webhooks.mjs";
import { Ledger, LedgerError, Compute, mockProvider, httpWorker, cleanup, redact } from "../engine/index.mjs";
import { Credits, BadSignature } from "../engine/credits.mjs";
import { current720, exportsFor, PRESETS } from "../engine/exports.mjs";
import { testFile } from "../engine/shoot.mjs";
import { produceInTask, runTask } from "../engine/tasks.mjs";
import { filmClaims } from "../templates/film/scenes.mjs";
import { filmOptions, livePage, liveFile, newNonce } from "../engine/film.mjs";
import { FORMS, concepts } from "../engine/creative.mjs";
import { spokenFile } from "../adapters/voice/voice.mjs";
import { soundFile } from "../engine/soundtrack.mjs";
import { chooseConcept } from "../engine/localmodel.mjs";
import * as timeline from "../app/timeline.mjs";
import { promises, promisesIn, sameWords } from "../app/claims.mjs";
import * as reviews from "../engine/reviews.mjs";
import { Jobs } from "./jobs.mjs";
import * as store from "../engine/store.mjs";
import { dashboard, parsePerformanceCsv, insights } from "../engine/retention.mjs";

const PORT = Number(process.env.ACS_PORT || 4317);
const HOST = process.env.ACS_HOST || "127.0.0.1";
const TOKEN = process.env.ACS_API_TOKEN || null;
const MAX_UPLOAD = Number(process.env.ACS_MAX_UPLOAD_MB || 500) * 1024 * 1024;
const APP_DIR = path.join(PKG_ROOT, "app");
const UPLOADS = path.join(ROOT, "assets", "user", "uploads");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".woff2": "font/woff2", ".glb": "model/gltf-binary", ".css": "text/css; charset=utf-8", ".json": "application/json", ".mp4": "video/mp4", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".srt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".svg": "image/svg+xml", ".webm": "video/webm" };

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
// the app loads only its own files, and text that slipped into a page can never run
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
function serveFile(res, abs, rootDir, req) {
  const real = path.resolve(abs);
  if (!real.startsWith(path.resolve(rootDir) + path.sep)) return fail(res, 403, "forbidden");
  if (!fs.existsSync(real) || !fs.statSync(real).isFile()) return fail(res, 404, "not found");
  const type = MIME[path.extname(real).toLowerCase()] || "application/octet-stream";
  const size = fs.statSync(real).size;
  const range = req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
  if (range && /^(video|audio)\//.test(type)) { // seeking in the app's <video> players
    const start = range[1] ? Number(range[1]) : 0, end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "content-length": end - start + 1 });
    return fs.createReadStream(real, { start, end }).pipe(res);
  }
  res.writeHead(200, { "content-type": type, "content-length": size, "x-content-type-options": "nosniff", ...(type.startsWith("text/html") ? { "content-security-policy": CSP } : {}), "accept-ranges": "bytes", ...(req.url.includes("download=1") ? { "content-disposition": `attachment; filename="${path.basename(real)}"` } : {}) });
  fs.createReadStream(real).pipe(res);
}
const state = () => ({ brandKits: store.read("brandKits"), projects: store.read("projects"), events: store.read("events"), performance: store.read("performance"), performanceHistory: store.read("performanceHistory"), settings: store.read("settings") });

// ───────────── project → briefs ─────────────
// Reading a recording takes a second or more, so it happens in another process and the answer is remembered
// until the project, its brand kit or its files change. `version` identifies exactly what would be rendered.
const briefCache = new Map(), contents = new Map();
const contentOf = (version) => contents.get(version) || store.read("versions").find((v) => v.version === version)?.content;
const kitFor = (project) => store.read("brandKits").find((k) => k.id === project.brandKitId);
function buildBriefs(project) {
  const kit = kitFor(project) || {}, o = project.options;
  const args = {
    input: project.inputs, name: kit.name || project.name, id: project.slug,
    url: kit.url, domain: kit.url, colors: kit.colors?.length >= 3 ? kit.colors : undefined, logo: kit.logo,
    hooks: o.hooks?.length ? o.hooks : undefined, headline: o.hooks?.[0]?.lines,
    callouts: o.callouts, benefitLine: o.benefitLine || kit.tagline, cta: o.cta || kit.cta, aspects: o.aspects, durations: o.durations,
    frame: o.frame, background: o.background, redact: o.redact, kicker: kit.name,
    disclosure: kit.disclosure?.text ? kit.disclosure : undefined, mood: o.mood, claims: [...(kit.claims || []), ...(o.confirmed || [])],
    narrate: o.narrate ? { voiceId: o.narrate } : undefined,
  };
  const task = project.film ? "film" : "briefs";
  if (project.film) Object.assign(args, { film: project.film, input: undefined, hooks: undefined, headline: undefined, name: kit.name || project.name, tagline: kit.tagline });
  const files = [...project.inputs, kit.logo].filter(Boolean).map((f) => fs.statSync(path.join(ROOT, f), { throwIfNoEntry: false })?.mtimeMs ?? null);
  const key = crypto.createHash("sha256").update(JSON.stringify([args, files])).digest("hex");
  if (!briefCache.has(key)) {
    const made = runTask(task, args).then((r) => ({ ...r, version: crypto.createHash("sha256").update(JSON.stringify(r.briefs)).digest("hex") }));
    made.catch(() => briefCache.delete(key));
    briefCache.set(key, made);
    if (briefCache.size > 200) briefCache.delete(briefCache.keys().next().value);
  }
  // the same video whatever its project is called: a copy of something turned down is still turned down
  const content = crypto.createHash("sha256").update(JSON.stringify([{ ...args, id: 0, name: kit.name || 0, claims: kit.claims || [] }, files])).digest("hex");
  return briefCache.get(key).then((r) => { contents.set(r.version, content); return structuredClone(r); });
}
const updateProject = (id, fn) => { let out = null; store.update("projects", (ps) => ps.map((p) => (p.id === id ? (out = { ...p, ...fn(p), updatedAt: new Date().toISOString() }) : p))); return out; };
const findProject = (id) => { const p = store.read("projects").find((x) => x.id === id); if (!p) throw Object.assign(new Error("no such project"), { status: 404 }); return p; };
/** What the project list and the app need to know about its videos, from freshly built briefs. */
const describe = (project, briefs) => ({ briefIds: briefs.map((x) => x.projectId), briefMeta: Object.fromEntries(briefs.map((x) => [x.projectId, { aspect: x.aspectRatio, duration: x.durationSeconds, hook: x.hook, angle: project.options.hooks[(x.variant?.hook || 1) - 1]?.angle || null }])) });

// ───────────── jobs: everything heavy runs in its own process (engine/tasks.mjs), queued by server/jobs.mjs ─────────────
const ledger = new Ledger();
const TENANT = process.env.ACS_TENANT || "default"; // one workspace per tenant: files, caches, keys and ledger never mix
const compute = new Compute({ ledger, providers: [httpWorker(), ...(process.env.ACS_MOCK_PROVIDERS === "1" ? [mockProvider()] : [])] });
const credits = new Credits({ ledger, tenant: TENANT, onCredited: ({ micros, test }) => reviews.notify({ type: "credits_added", title: `${test ? "Test credits" : "Credits"} added: $${(micros / 1e6).toFixed(2)}`, scope: "spend" }) });
const LIMITS = { maxQueued: Number(process.env.ACS_MAX_QUEUED || 25), maxRenderSeconds: Number(process.env.ACS_MAX_RENDER_SECONDS || 900) };
const saveRender = (job, b, r) => job.projectId && updateProject(job.projectId, (p) => ({ renders: { ...(p.renders || {}), [b.projectId]: { ...r, version: job.version, at: new Date().toISOString() } } }));

const jobs = new Jobs({
  handlers: {
    async render(job, ctx) {
      if (job.kind === "export") return exportJob(job, ctx);
      const total = job.briefs.length, done = new Map((job.results || []).map((r) => [r.projectId, r])); // finished before a retry or restart
      for (const [index, b] of job.briefs.entries()) {
        if (done.has(b.projectId)) continue;
        if (ctx.signal.aborted) throw Object.assign(new Error("cancelled"), { cancelled: true });
        const hold = await finalProblem(job); // rules may have changed while it waited in the queue
        if (hold) throw Object.assign(new Error(hold), { final: true });
        const r = await produceInTask(b, { quality: job.quality, pack: job.quality === "final", cache: true, signal: ctx.signal, timeoutMs: 1000 * (process.env.ACS_MAX_RENDER_SECONDS ? LIMITS.maxRenderSeconds : Math.max(LIMITS.maxRenderSeconds, 15 * (b.durationSeconds || 0))), // a long film gets the time it needs
          onProgress: (e) => ctx.progress({ index, total, projectId: e.projectId, step: e.step, percent: (100 * index + (e.percent || 0)) / total }) });
        done.set(b.projectId, r);
        ctx.save({ results: [...done.values()] });
        saveRender(job, b, r);
        if (job.projectId && job.quality === "preview") reviews.keepPreview(job.projectId, job.version, b.projectId, r.video);
      }
      return [...done.values()];
    },
    async export(job, ctx) { return job.kind === "pack" ? runTask("pack", job.args, { signal: ctx.signal }) : exportJob(job, ctx); },
    async cloud(job, ctx) {
      const { brief, ...a } = job.args, dir = path.join(ROOT, "outputs", brief.projectId), tmp = path.join(dir, `.worker-${job.id}`);
      let made = null;
      try {
        ctx.progress({ projectId: brief.projectId, step: "render", percent: 5 });
        const r = await compute.run({ ...a, brief, outDir: tmp, signal: ctx.signal,
          accept: async (file) => { if (!file) return; ctx.progress({ step: "verify", percent: 85 }); made = await runTask("accept", { brief, file }, { signal: ctx.signal }); } });
        ctx.save({ compute: { ...r, file: made?.video || null } });
        if (made) saveRender(job, brief, made);
        if (r.status !== "committed") throw Object.assign(new Error(r.duplicate ? `this request already ended: ${r.status}` : `${r.error || r.status}. Your credits were returned.`), { final: true });
        return made ? [made] : [];
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    },
  },
  onEnd(job) {
    const project = job.projectId && store.read("projects").find((p) => p.id === job.projectId), what = project ? `"${project.name}"` : "your video";
    if (job.status === "done" && job.kind === "pack") store.track("pack", { briefId: job.briefId });
    else if (job.status === "done" && job.kind === "export") reviews.notify({ type: "export_ready", projectId: job.projectId, title: `${PRESETS[job.preset].label} export of ${what} is ready` });
    else if (job.status === "done" && this.lane(job) === "render") {
      if (job.quality === "final") store.update("usage", (u) => recordUsage(u, job.results.length));
      store.track("render", { quality: job.quality, count: job.results.length, projectId: job.projectId });
      const failed = job.results.filter((r) => !r.pass).length;
      if (failed) reviews.notify({ type: "quality", projectId: job.projectId, title: `${failed} of ${job.results.length} videos of ${what} failed a quality check`, scope: "render" });
      else if (project && job.quality === "preview") waitForReview(project, job, what);
      else reviews.notify({ type: "final_ready", projectId: job.projectId, title: `${job.quality === "final" ? "Final" : "Preview"} video of ${what} is ready` });
    } else if (job.status === "failed") reviews.notify({ type: "job_failed", projectId: job.projectId, title: `${job.kind === "export" || job.kind === "pack" ? "Export" : "Render"} of ${what} failed`, body: job.error, scope: "render" });
    deliver(`job.${job.status}`, { id: job.id, projectId: job.projectId, kind: job.kind || "render", quality: job.quality, status: job.status, error: job.error || undefined, videos: Array.isArray(job.results) ? job.results.map((r) => ({ projectId: r.projectId, pass: r.pass, video: r.video })) : [] }).catch(() => {});
  },
});
async function exportJob(job, ctx) {
  return runTask("export", { projectId: job.briefId, preset: job.preset }, { signal: ctx.signal, onProgress: (e) => ctx.progress({ projectId: job.briefId, step: e.step, percent: e.percent }) });
}
function waitForReview(project, job, what) {
  const required = store.read("settings").requireApproval, n = store.read("versions").find((v) => v.projectId === project.id && v.version === job.version)?.number;
  if (!required) return void reviews.notify({ type: "previews_ready", projectId: project.id, title: `Previews of ${what} are ready` });
  if (reviews.lastDecision(project.id, job.version)) return;
  updateProject(project.id, () => ({ review: { status: "waiting", version: job.version, at: new Date().toISOString() } }));
  reviews.record(project.id, "submitted", { version: job.version, number: n });
  reviews.notify({ type: "approval_needed", projectId: project.id, title: `${what} needs your approval`, body: `Version ${n} is ready to watch.`, scope: "approve" });
  deliver("review.approval_needed", { projectId: project.id, name: project.name, versionNumber: n }).catch(() => {});
}
// Money held for a job that no longer exists goes back to the customer: at start, and for anything older than a job can live.
const reservationKey = (k) => `${TENANT}:${k}`;
function returnCredits(only) {
  const back = ledger.releaseStale({ tenants: [TENANT, credits.testTenant], ...only });
  for (const r of back) reviews.notify({ type: "credits_returned", title: `$${(r.authorised / 1e6).toFixed(2)} of held credits returned`, body: "The job they were held for did not finish.", scope: "spend" });
}
jobs.recover({ cloud: (j) => returnCredits({ idemKey: j.args.idemKey }) });
returnCredits({ olderThanMs: 45 * 60000 });

// remix: a new project from an existing one (fresh hooks, other formats/lengths, other look)
async function createRemix(src, b = {}, extra = {}) {
  const o = structuredClone(src.options);
  for (const k of ["hooks", "aspects", "durations", "background", "frame", "narrate"]) if (b[k] !== undefined) o[k] = b[k];
  if (b.confirmed) o.confirmed = statements([...(o.confirmed || []), ...statements(b.confirmed)]);
  const name = b.name || `${src.name} (remix)`;
  const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28);
  const project = { ...structuredClone(src), id: store.newId("prj"), name, slug: `${slug}-${Date.now().toString(36).slice(-4)}`, parentId: src.id, options: o, renders: {}, publishedAt: null, seenAt: null, refreshDraftId: null, autoRefreshOf: null, approval: null, review: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...extra };
  Object.assign(project, describe(project, (await buildBriefs(project)).briefs));
  store.update("projects", (ps) => [...ps, project]);
  store.track("remix", { projectId: project.id, from: src.id, auto: !!extra.autoRefreshOf });
  return project;
}
// Sign-off. With settings.requireApproval a final needs approval of exactly this version. A version that was turned
// down stays locked either way, until the project changes or a reviewer approves it after all.
const versionOf = async (project) => (await buildBriefs(project)).version;
const turnedDown = (project, version) => { const d = reviews.lastDecision(project.id, version) || reviews.lastDecisionOnCopy(contentOf(version)); return d && d.type !== "approved" ? d : null; };
function approvalProblem(project, version) {
  const no = turnedDown(project, version);
  if (no) return `${no.type === "rejected" ? "this version was rejected" : "changes were requested on this version"}: ${reviews.reasonText(no)}`;
  if (!store.read("settings").requireApproval) return null;
  return !project.approval ? "this video needs approval before the final render" : project.approval.version !== version ? "the video changed after it was approved; approve it again" : null;
}
// what the project screen shows: can it be approved, and if not, why
// may this job's final be made now? Asked when it is retried and again when it starts
async function finalProblem(job) {
  if (job.quality !== "final") return null;
  if (!job.projectId) return store.read("settings").requireApproval ? NEEDS_PROJECT : null;
  return approvalProblem(findProject(job.projectId), job.version);
}
const NEEDS_PROJECT = "this studio requires approval: create a project, approve its previews, then render the final";
const previewProblem = (project, version) => { const rs = (project.briefIds || []).map((id) => project.renders?.[id]); return rs.some((r) => !r) || !rs.length ? "render the previews first" : rs.some((r) => !r.pass) ? "a video failed its quality check" : rs.some((r) => r.version !== version) ? "the project changed after these videos were rendered; render the previews again" : null; };
async function approvalState(project) {
  const required = !!store.read("settings").requireApproval;
  try {
    const version = await versionOf(project), problem = approvalProblem(project, version);
    return { required, approved: !!project.approval && project.approval.version === version, problem, turnedDown: !!turnedDown(project, version), previews: previewProblem(project, version), versionNumber: reviews.versionsOf(project.id).find((v) => v.version === version)?.number || null };
  } catch (e) { return { required, approved: false, problem: e.message, previews: e.message }; } // e.g. the recording is gone
}
const busyWith = (projectId, lane) => jobs.open().find((j) => j.projectId === projectId && (!lane || jobs.lane(j) === lane));
const roomInQueue = () => { if (jobs.open().filter((j) => j.status === "queued").length >= LIMITS.maxQueued) throw Object.assign(new Error(`the render queue is full (${LIMITS.maxQueued} jobs); try again when some finish`), { status: 429 }); };
async function queueRender(project, quality = "preview", by = null) {
  const { briefs, version } = await buildBriefs(project); // the version is taken before the plan adds its limits
  const hold = quality === "final" && approvalProblem(project, version);
  if (hold) throw Object.assign(new Error(hold), { status: 409 });
  const same = jobs.open().find((j) => j.projectId === project.id && !j.kind && j.quality === quality && j.version === version);
  if (same) return { job: same, already: true }; // a double click is one job
  if (busyWith(project.id, "cloud")) throw Object.assign(new Error("a provider is already rendering a video of this project"), { status: 409 });
  roomInQueue();
  const plan = applyPlan(briefs, { license: store.read("license"), usage: store.read("usage"), quality });
  if (!plan.ok) throw Object.assign(new Error(plan.reason), { status: 402 });
  reviews.saveVersion(project, version, { kit: kitFor(project), by, content: contentOf(version) });
  return { job: jobs.add({ projectId: project.id, quality, version, briefs: plan.briefs }), remaining: plan.remaining };
}
/**
 * Auto-refresh: when a published video reaches the refresh cadence, prepare fresh variants (new hooks from
 * the formula library when the project kept its hook inputs, otherwise a 15 s cut / another look) and
 * render their previews, so they are waiting the next time the customer opens the studio.
 */
export async function autoRefresh(now = new Date()) {
  const settings = store.read("settings");
  if (settings.autoRefresh === false) return [];
  const made = [];
  const st = state();
  for (const due of dashboard(st, now).refresh) {
    const src = st.projects.find((p) => p.id === due.id);
    if (!src || src.film || src.refreshDraftId || st.projects.some((p) => p.autoRefreshOf === src.id)) continue;
    const used = new Set((src.options.hooks || []).map((h) => h.id).filter(Boolean));
    const fresh = src.hookSlots ? suggestHooks(src.hookSlots, { limit: 10 }).filter((h) => !used.has(h.id) && !newPromises([h.lines.join(" ")], src.options.confirmed || []).length).slice(0, Math.min(2, entitlementsFor(store.read("license")).variantsPerRender)) : [];
    const change = fresh.length ? { hooks: fresh } : (src.options.durations || []).includes(15) ? { background: src.options.background === "light" ? "mesh" : "light" } : { durations: [15] };
    try {
      const remix = await createRemix(src, { ...change, name: `${src.name} — refresh ${now.toISOString().slice(0, 10)}` }, { autoRefreshOf: src.id });
      store.update("projects", (ps) => ps.map((x) => (x.id === src.id ? { ...x, refreshDraftId: remix.id } : x)));
      await queueRender(remix, "preview");
      made.push(remix.id);
    } catch (e) { console.error(`auto-refresh ${src.id}: ${e.message}`); }
  }
  return made;
}

// ───────────── routes ─────────────
const routes = [], DRAWFLOW = path.join(PKG_ROOT, "node_modules/drawflow/dist"); // the canvas of the flows, MIT licence
const on = (method, pattern, fn, scope = method === "GET" ? "read" : "render") => routes.push({ method, pattern, scope, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), fn });

on("GET", "/api/health", (req, res) => send(res, 200, { ok: true, app: "ai-commercial-studio", version: VERSION, workspace: ROOT === PKG_ROOT ? "package" : "custom" }));
on("GET", "/api/config", (req, res) => {
  const settings = store.read("settings"), license = store.read("license"), usage = store.read("usage");
  const ent = entitlementsFor(license);
  send(res, 200, { desktop: isDesktop(), productName: settings.productName, version: VERSION, plan: ent, usage: { month: new Date().toISOString().slice(0, 7), finalRenders: usage[new Date().toISOString().slice(0, 7)] || 0 }, plans: Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, { ...v, rendersPerMonth: Number.isFinite(v.rendersPerMonth) ? v.rendersPerMonth : null, brandKits: Number.isFinite(v.brandKits) ? v.brandKits : null }])), templates: TEMPLATES, formulas: FORMULAS.map((f) => ({ id: f.id, angle: f.angle, needs: f.needs })), aspects: Object.keys(ASPECTS), settings });
});
// ───────────── set-up: what this computer needs (engine/setup.mjs). Nothing is fetched until someone presses the button.
const setup = { status: null, looking: null, running: null, ac: null, error: null };
const lookAtSetup = () => (setup.looking ??= runTask("setupStatus").then((s) => (setup.status = s)).finally(() => { setup.looking = null; }));
on("GET", "/api/setup", async (req, res, q) => { if (!setup.status || (q.get("fresh") && !setup.running)) await lookAtSetup(); send(res, 200, { ...setup.status, running: setup.running, error: setup.error }); });
on("POST", "/api/setup", async (req, res) => {
  const b = await json(req); if (!setup.status) await lookAtSetup(); const known = setup.status.parts.map((p) => p.id);
  if (!Array.isArray(b.parts) || !b.parts.length || b.parts.some((p) => !known.includes(p))) return fail(res, 400, `parts: some of ${known.join(", ")}`); if (setup.running) return fail(res, 409, "the set-up is already running");
  const parts = known.filter((id) => b.parts.includes(id)); setup.ac = new AbortController(); setup.error = null; setup.running = { part: parts[0], percent: 0, step: "starting" };
  (async () => {
    try { for (const part of parts) { setup.running = { part, percent: 0, step: "starting" }; await runTask("setupInstall", { part }, { signal: setup.ac.signal, onProgress: (p) => { setup.running = { part, ...p }; } }); await lookAtSetup(); } }
    catch (e) { if (!e.cancelled && !setup.ac.signal.aborted) setup.error = { part: setup.running.part, message: e.message }; await lookAtSetup().catch(() => {}); } finally { setup.running = null; }
  })();
  send(res, 202, { ...setup.status, running: setup.running, error: null });
}, "approve|admin");
on("DELETE", "/api/setup", (req, res) => { setup.ac?.abort(); send(res, 202, { ok: true }); }, "approve|admin");
// the downloaded app has no terminal to press Ctrl-C in
on("POST", "/api/quit", (req, res) => { if (!isDesktop()) return fail(res, 404, "no such endpoint"); send(res, 202, { ok: true }); setTimeout(stop, 200); }, "approve|admin");
on("GET", "/api/dashboard", (req, res) => send(res, 200, dashboard(state())));
on("PUT", "/api/settings", async (req, res) => {
  const b = await json(req);
  const allowed = ["weeklyGoal", "refreshDays", "productName", "onboardingDismissed", "autoRefresh"]; if (req.who.scopes.includes("approve")) allowed.push("requireApproval");
  const whole = (lo, hi) => (v) => Number.isInteger(v) && v >= lo && v <= hi, flag = (v) => typeof v === "boolean";
  const ok = { weeklyGoal: whole(1, 50), refreshDays: whole(3, 90), productName: (v) => typeof v === "string" && v.trim() && v.length <= 60, onboardingDismissed: flag, autoRefresh: flag, requireApproval: flag };
  const change = Object.entries(b).filter(([k]) => allowed.includes(k)), wrong = change.find(([k, v]) => !ok[k](v));
  if (wrong) return fail(res, 400, `${wrong[0]} is not valid`);
  send(res, 200, store.update("settings", (s) => ({ ...s, ...Object.fromEntries(change) })));
});

// uploads: raw body, ?name=file.mp4
on("POST", "/api/uploads", async (req, res, q) => {
  const name = safeName(q.get("name"));
  const ext = path.extname(name).toLowerCase();
  const kind = [".mp4", ".webm", ".mov", ".mkv", ".gif", ".m4v"].includes(ext) ? "video" : [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? "image" : ext === ".glb" ? "model" : [".mp3", ".wav", ".m4a"].includes(ext) ? "audio" : null;
  if (!kind) return fail(res, 415, "upload a screen recording (mp4, webm, mov, mkv, gif), a screenshot (png, jpg, webp), a 3D model (glb) or music (mp3, wav, m4a)");
  const dir = path.join(UPLOADS, new Date().toISOString().slice(0, 7));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${Date.now().toString(36)}-${name}`);
  const buf = await body(req, MAX_UPLOAD);
  fs.writeFileSync(file, buf);
  let info;
  try {
    info = await runTask("analyse", { file, kind });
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
  const kit = { id: store.newId("kit"), name: String(b.name).slice(0, 60), url: b.url || "", colors: b.colors || [], cta: b.cta || "Try it free", tagline: b.tagline || "", logo: b.logo || null, disclosure: b.disclosure || null, claims: statements([...(Array.isArray(b.claims) ? b.claims.slice(0, 50) : []), ...statements(b.confirmed)]), createdAt: new Date().toISOString() };
  if (askFirst(res, newPromises([kit.cta, kit.tagline], kit.claims))) return;
  store.update("brandKits", (ks) => [...ks, kit]);
  store.track("brand-kit");
  send(res, 201, kit);
});
on("PUT", "/api/brand-kits/:id", async (req, res, q, p) => {
  const { confirmed, ...b } = await json(req), was = store.read("brandKits").find((k) => k.id === p.id);
  if (was && (confirmed || b.claims !== undefined)) b.claims = statements([...(b.claims ?? was.claims ?? []), ...statements(confirmed)]);
  if (was && (b.cta !== undefined || b.tagline !== undefined) && askFirst(res, newPromises([b.cta ?? was.cta, b.tagline ?? was.tagline], b.claims ?? was.claims ?? []))) return;
  let found = null;
  store.update("brandKits", (ks) => ks.map((k) => (k.id === p.id ? (found = { ...k, ...b, id: k.id }) : k)));
  found ? send(res, 200, found) : fail(res, 404, "no such brand kit");
});
on("DELETE", "/api/brand-kits/:id", (req, res, q, p) => { store.update("brandKits", (ks) => ks.filter((k) => k.id !== p.id)); send(res, 200, { ok: true }); });

on("POST", "/api/hooks/suggest", async (req, res) => send(res, 200, suggestHooks(await json(req), { limit: 10 })));

// projects
on("GET", "/api/projects", (req, res) => send(res, 200, store.read("projects").filter((p) => !p.archived)));
on("GET", "/api/projects/:id", async (req, res, q, p) => {
  const pr = findProject(p.id), ids = pr.briefIds || [];
  send(res, 200, { ...pr, approvalState: await approvalState(pr), openJobs: jobs.open().filter((j) => j.projectId === pr.id).map((j) => jobs.view(j)),
    exports: Object.fromEntries(ids.map((id) => [id, exportsFor(id, { aspect: pr.briefMeta?.[id]?.aspect, seconds: pr.briefMeta?.[id]?.duration })])),
    exports720: Object.fromEntries(ids.map((id) => [id, current720(id)]).filter(([, f]) => f)) });
});
// one place decides what an option may look like, for new projects and for edits
/** Lines the owner said are true and can be proven. */
const statements = (l) => [...new Set((Array.isArray(l) ? l : []).filter((c) => typeof c === "string" && c.trim() && c.length <= 400))].slice(0, 100);
const newPromises = (texts, confirmed) => { const said = new Set(confirmed.map(sameWords)); return promisesIn(texts).filter((x) => !said.has(sameWords(x.text))); };
/** The answer when words need the owner's yes first; sending the same request with `confirmed: [those lines]` goes through. True if it was sent. */
const askFirst = (res, list) => list.length > 0 && (fail(res, 400, `please confirm that these statements are true: ${list.map((x) => `"${x.text}"${x.why ? ` (${x.why})` : ""}`).join(", ")}`, { unconfirmed: list.map((x) => x.text), reasons: Object.fromEntries(list.filter((x) => x.why).map((x) => [x.text, x.why])) }), true);
/** What a project's words promise without a yes so far, brand kit included. */
const projectAsks = (pr) => { const k = kitFor(pr) || {}, o = pr.options, cta = o.cta || k.cta, kitSaid = k.claims || [];
  return pr.film ? toConfirm({ ...pr.film, claims: [...pr.film.claims, ...kitSaid] }, [cta, k.tagline]) : newPromises([...o.hooks.flatMap((h) => (Array.isArray(h?.lines) ? [h.lines.join(" ")] : [])), ...o.callouts.map((c) => c?.text), o.benefitLine || k.tagline, cta], [...kitSaid, ...(o.confirmed || [])]); };
const optionsFrom = (b) => ({ hooks: b.hooks || [], callouts: b.callouts || [], aspects: b.aspects || ["9:16", "16:9"], durations: b.durations || [20], cta: b.cta, benefitLine: b.benefitLine, frame: b.frame, background: b.background, redact: b.redact || [], mood: b.mood, narrate: typeof b.narrate === "string" && /^[a-z]{2}_[a-z]+$/.test(b.narrate) ? b.narrate : null, ...(statements(b.confirmed).length ? { confirmed: statements(b.confirmed) } : {}) });
// what other applications can call, for code generators and API tools; made from the routes themselves so it cannot go stale
on("GET", "/api/openapi.json", (req, res) => {
  const paths = {};
  for (const r of routes) { const params = [...r.pattern.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } })); (paths[r.pattern.replace(/:(\w+)/g, "{$1}")] ??= {})[r.method.toLowerCase()] = { operationId: `${r.method.toLowerCase()}${r.pattern.replace(/\W+(\w)/g, (m, c) => c.toUpperCase())}`, description: `Needs the ${r.scope.replace("|", " or ")} scope.`, "x-scope": r.scope, ...(params.length ? { parameters: params } : {}), ...(["POST", "PUT", "PATCH"].includes(r.method) && !/uploads$/.test(r.pattern) ? { requestBody: { content: { "application/json": { schema: { type: "object" } } } } } : {}), responses: { 200: { description: "Done" }, 400: { description: "The request is wrong; `error` says why" }, 401: { description: "Missing or wrong API key" }, 403: { description: "The key lacks the scope" } } }; }
  send(res, 200, { openapi: "3.1.0", info: { title: "Studio API", version: VERSION, description: "See docs/ENGINE.md for the fields of each request." }, components: { securitySchemes: { key: { type: "http", scheme: "bearer" } } }, security: [{ key: [] }], paths });
});
// ───────────── flows: steps joined on a canvas ─────────────
/** Ask this studio itself, as `who`: the same route, scope check and rules as a request from outside. */
async function callSelf(who, method, url, body) {
  const u = new URL(url, "http://studio"), r = routes.find((x) => x.method === method && x.re.test(u.pathname)); if (!r) throw new Error(`no such endpoint: ${method} ${u.pathname}`);
  if (!r.scope.split("|").some((x) => who.scopes.includes(x))) throw Object.assign(new Error(`this needs the ${r.scope.replace("|", " or ")} scope`), { status: 403 });
  let status = 200, data = null; const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), { method, url, headers: {}, who }), res = { writeHead: (c) => { status = c; }, setHeader() {}, end: (t) => { data = t ? JSON.parse(t) : null; } };
  await r.fn(req, res, u.searchParams, r.re.exec(u.pathname).groups || {});
  if (status >= 400) throw Object.assign(new Error(data?.error || `the answer was ${status}`), { status, unconfirmed: data?.unconfirmed, reasons: data?.reasons }); return data;
}
const runningFlows = new Map(), findFlow = (id) => store.read("flows").find((f) => f.id === id) || (() => { throw Object.assign(new Error("no such flow"), { status: 404 }); })();
const saveFlow = (id, fn) => { let out; store.update("flows", (fs) => fs.map((f) => (f.id === id ? (out = { ...f, ...fn(f), updatedAt: new Date().toISOString() }) : f))); return out; };
/** What the canvas shows: no film data, only how each step stands and what it made. */
const flowView = ({ results = {}, confirmed, ...f }) => ({ ...f, missing: flows.missing(f), results: Object.fromEntries(Object.entries(results).map(([id, { key, out, kept, ...r }]) => [id, { ...r, ...(out?.projectId || kept?.projectId ? { projectId: out?.projectId || kept.projectId } : {}), ...(out?.videos ? { videos: out.videos } : {}), ...(out?.files ? { files: out.files } : {}) }])) });
store.update("flows", (fs) => fs.map((f) => (f.run?.status === "running" ? { ...f, run: { ...f.run, status: "interrupted" }, results: Object.fromEntries(Object.entries(f.results || {}).map(([k, r]) => [k, ["running", "queued"].includes(r.status) ? { ...r, status: "cancelled", note: null } : r])) } : f))); // the studio stopped meanwhile: finished steps are kept, "Run" goes on
on("GET", "/api/flows/steps", (req, res) => send(res, 200, { steps: Object.fromEntries(Object.entries(flows.STEPS).map(([k, { run, says, ...s }]) => [k, s])), starters: Object.fromEntries(Object.entries(flows.STARTERS).map(([k, { label, about }]) => [k, { label, about }])), concepts: { best: "The best for this idea", ...Object.fromEntries(Object.entries(FORMS).map(([k, f]) => [k, f.title])) }, presets: Object.fromEntries(Object.entries(PRESETS).map(([k, p]) => [k, p.label])) }));
on("GET", "/api/flows", (req, res) => send(res, 200, store.read("flows").map(({ id, name, steps, run, updatedAt }) => ({ id, name, steps: steps.length, status: run?.status || null, updatedAt })).reverse()));
on("POST", "/api/flows", async (req, res) => {
  const b = await json(req); if (b.starter != null && !Object.hasOwn(flows.STARTERS, b.starter)) return fail(res, 400, `starter: one of ${Object.keys(flows.STARTERS).join(", ")}`); if (store.read("flows").length >= 200) return fail(res, 409, "there are 200 flows; delete some first");
  const from = b.starter ? flows.STARTERS[b.starter] : b, at = new Date().toISOString(), flow = { id: store.newId("flow"), ...flows.cleanFlow({ ...from, name: b.name || from.label }), results: {}, createdAt: at, updatedAt: at }; store.update("flows", (fs) => [...fs, flow]); send(res, 201, flowView(flow));
});
on("GET", "/api/flows/:id", (req, res, q, p) => send(res, 200, flowView(findFlow(p.id))));
on("PUT", "/api/flows/:id", async (req, res, q, p) => { const clean = flows.cleanFlow(await json(req)); findFlow(p.id); send(res, 200, flowView(saveFlow(p.id, (f) => ({ ...clean, results: Object.fromEntries(Object.entries(f.results || {}).filter(([id]) => clean.steps.some((s) => s.id === id && s.type === f.steps.find((x) => x.id === id)?.type))) })))); });
on("DELETE", "/api/flows/:id", (req, res, q, p) => { findFlow(p.id); if (runningFlows.has(p.id)) return fail(res, 409, "this flow is running; stop it first"); store.update("flows", (fs) => fs.filter((f) => f.id !== p.id)); send(res, 200, { ok: true }); });
on("POST", "/api/flows/:id/run", async (req, res, q, p) => {
  const b = await json(req), flow = findFlow(p.id), gaps = flows.missing(flow); if (runningFlows.has(p.id)) return fail(res, 409, "this flow is already running"); if (gaps.length) return fail(res, 400, `${flows.STEPS[flow.steps.find((s) => s.id === gaps[0].id).type].label}: ${gaps[0].message}`, { missing: gaps }); if (runningFlows.size >= 10) return fail(res, 429, "ten flows are running; wait until one ends");
  const ac = new AbortController(), who = { name: req.who.name, scopes: [...req.who.scopes] }, confirmed = statements([...(flow.confirmed || []), ...statements(b.confirmed)]); runningFlows.set(p.id, ac);
  const view = flowView(saveFlow(p.id, () => ({ confirmed, run: { status: "running", startedAt: new Date().toISOString(), by: who.name } }))); send(res, 202, view);
  flows.runFlow(flow, { results: flow.results, confirmed, signal: ac.signal, call: (...a) => callSelf(who, ...a), wait: (id) => jobs.wait(id), onChange: (id, patch) => saveFlow(p.id, (f) => (f.steps.some((s) => s.id === id) ? { results: { ...f.results, [id]: { ...f.results?.[id], ...patch } } } : {})) })
    .catch((e) => { console.error(`flow ${p.id}: ${redact(e.message)}`); return "failed"; }).then((status) => { runningFlows.delete(p.id); saveFlow(p.id, (f) => ({ run: { ...f.run, status, finishedAt: new Date().toISOString() } })); });
});
on("POST", "/api/flows/:id/cancel", (req, res, q, p) => { findFlow(p.id); const ac = runningFlows.get(p.id); if (!ac) return fail(res, 409, "this flow is not running"); ac.abort(); send(res, 202, { status: "cancelling" }); });

// ───────────── films ─────────────
/** Only the fields a film has, and only files the studio may show. Everything else is checked by the film's own rules. */
function filmFrom(f) {
  const bad = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
  if (!f || typeof f !== "object" || !Array.isArray(f.scenes)) bad("film.scenes must be a list");
  const assets = Array.isArray(f.assets) ? f.assets.slice(0, 30) : [];
  const ours = (p) => typeof p === "string" && /^assets\/(user\/uploads|demo)\//.test(p) && !p.split("/").includes("..");
  if (f.track && !ours(f.track.path)) bad("film.track.path: an uploaded music file");
  for (const a of assets) if (!a || !/^[a-z][a-z0-9-]{0,30}$/.test(a.role) || !ours(a.path)) bad("film.assets: each needs a role and an uploaded file");
  return { scenes: f.scenes, ...(f.look ? { look: f.look } : {}), ...(f.motionBlur ? { motionBlur: true } : {}), ...(f.captionStyle ? { captionStyle: f.captionStyle } : {}), ...(f.names ? { names: f.names } : {}), ...(f.voice ? { voice: f.voice, ...(f.tone ? { tone: f.tone } : {}), ...(f.captions === false ? { captions: false } : {}) } : {}), ...(f.mood ? { mood: f.mood } : {}), ...(f.track ? { track: { path: f.track.path, ...(f.track.from ? { from: f.track.from } : {}) } } : {}), ...(f.musicDb ? { musicDb: f.musicDb } : {}), ...(Array.isArray(f.openings) && f.openings.length ? { openings: f.openings.slice(0, 20).map((o) => ({ lines: o?.lines, ...(o?.say ? { say: o.say } : {}) })) } : {}), assets: assets.map(({ role, path: p }) => ({ role, path: p })), claims: (Array.isArray(f.claims) ? f.claims : []).filter((c) => typeof c === "string" && c.length <= 400).slice(0, 100) };
}
const filmFiles = (f) => [...f.assets.map((a) => a.path), ...(f.track ? [f.track.path] : [])];
on("GET", "/api/film/options", (req, res) => send(res, 200, filmOptions()));
// several different films from one request; nothing is saved or rendered
on("POST", "/api/film/concepts", async (req, res) => {
  const b = await json(req), list = concepts(b);
  send(res, 200, b.useLocalModel === true ? await chooseConcept(list, b, { model: typeof b.model === "string" ? b.model : undefined }) : { concepts: list, director: "rules" });
});
// one spoken line, made on this machine; the answer says how long it takes to say. One at a time: speech uses every core.
let speaking = Promise.resolve(), waiting = 0;
on("POST", "/api/film/voice", async (req, res) => {
  const b = await json(req); if (typeof b.text !== "string" || !b.text.trim() || b.text.length > 300) return fail(res, 400, "text: 1 to 300 letters");
  if (!Object.hasOwn(filmOptions().voices, b.voice || "")) return fail(res, 400, `voice: one of ${Object.keys(filmOptions().voices).join(", ")}`); if (b.take != null && !(Number.isInteger(b.take) && b.take >= 0 && b.take <= 99)) return fail(res, 400, "take: a whole number from 0 to 99"); if (b.tone != null && !Object.hasOwn(filmOptions().tones, b.tone)) return fail(res, 400, `tone: one of ${Object.keys(filmOptions().tones).join(", ")}`); if (waiting >= 30) return fail(res, 429, "too many lines are waiting for the voice; try again in a moment");
  waiting++; const mine = speaking.then(() => runTask("speak", { text: b.text.trim(), voice: b.voice, tone: b.tone, take: b.take })).finally(() => { waiting--; }); speaking = mine.catch(() => {});
  try { const r = await mine; send(res, 201, { seconds: r.seconds, url: `/api/film/voice/${r.key}` }); } catch (e) { fail(res, 409, e.message); }
});
on("GET", "/api/film/voice/:key", (req, res, q, p) => { const f = spokenFile(p.key); return f ? serveFile(res, f, path.dirname(f), req) : fail(res, 404, "not found"); });
/** The brief of an unsaved film, as the live picture and the sound preview need it. */
async function draftBrief(b, music) {
  const film = filmFrom(b.film), kit = store.read("brandKits").find((k) => k.id === b.brandKitId) || {}, aspect = b.aspect || "16:9";
  const [brief] = (await runTask("film", { film: { ...film, claims: [...film.claims, ...unconfirmed(film)] }, id: "live", name: kit.name || String(b.name || "Film").slice(0, 80), colors: kit.colors?.length >= 3 ? kit.colors : undefined, logo: kit.logo, url: kit.url, cta: b.cta || kit.cta, tagline: kit.tagline, disclosure: kit.disclosure?.text ? kit.disclosure : undefined, aspects: [aspect], music, live: !music }).catch((e) => { throw e.status ? e : Object.assign(e, { status: 400 }); })).briefs;
  return { brief, film };
}
// everything one hears, mixed as a render would; waits its turn with the voice, because both use every core
on("POST", "/api/film/sound", async (req, res) => {
  const { brief } = await draftBrief(await json(req), true); if (waiting >= 30) return fail(res, 429, "too many sounds are waiting; try again in a moment");
  waiting++; const mine = speaking.then(() => runTask("filmSound", { brief })).finally(() => { waiting--; }); speaking = mine.catch(() => {});
  try { const r = await mine; send(res, 201, { seconds: r.seconds, url: r.key && `/api/film/sound/${r.key}` }); } catch (e) { fail(res, 409, e.message); }
});
on("GET", "/api/film/sound/:key", (req, res, q, p) => { const f = soundFile(p.key); return f ? serveFile(res, f, path.dirname(f), req) : fail(res, 404, "not found"); });
// one true picture of a product scene filmed in Blender, and how long the whole shoot would take here
on("POST", "/api/film/shoot-test", async (req, res) => {
  const b = await json(req), { brief } = await draftBrief(b, true); if (waiting >= 30) return fail(res, 429, "too many things are waiting; try again in a moment");
  waiting++; const mine = speaking.then(() => runTask("shootTest", { brief, scene: String(b.scene || "") })).finally(() => { waiting--; }); speaking = mine.catch(() => {});
  try { const r = await mine; send(res, 201, { ...r, url: `/api/film/shoot-test/${r.key}` }); } catch (e) { fail(res, e.status || 409, e.message); }
});
on("GET", "/api/film/shoot-test/:key", (req, res, q, p) => { const f = testFile(p.key); return f ? serveFile(res, f, path.dirname(f), req) : fail(res, 404, "not found"); });
// say what to change; the answer is the changed film, not saved, with a plain account of what was done and what was not
on("POST", "/api/film/prompt", async (req, res) => {
  const b = await json(req), all = filmOptions().aspects; if (typeof b.prompt !== "string" || !b.prompt.trim() || b.prompt.length > 2000) return fail(res, 400, "prompt: 1 to 2000 letters"); const film = filmFrom(b.film), aspects = Array.isArray(b.aspects) ? b.aspects.filter((x) => all.includes(x)) : [];
  if (waiting >= 30) return fail(res, 429, "too many things are waiting; try again in a moment"); waiting++; const mine = speaking.then(() => runTask("filmPrompt", { film, prompt: b.prompt, sel: typeof b.scene === "string" ? b.scene : undefined, t: Number(b.at) || 0, aspects: aspects.length ? aspects : ["16:9"], cta: typeof b.cta === "string" ? b.cta : "", useLocalModel: b.useLocalModel === true, model: typeof b.model === "string" ? b.model : undefined })).finally(() => { waiting--; }); speaking = mine.catch(() => {});
  try { const r = await mine; send(res, 200, { ...r, film: { ...r.film, ...filmFrom(r.film) } }); } catch (e) { fail(res, e.status || 409, e.message); }
});
// play an unsaved film in the browser: the page lives in memory for a while, for the person who asked
const live = new Map();
on("POST", "/api/film/live", async (req, res) => {
  const b = await json(req), { brief, film } = await draftBrief(b, false);
  const kit = store.read("brandKits").find((k) => k.id === b.brandKitId) || {}, ask = toConfirm({ ...film, claims: [...film.claims, ...(kit.claims || [])] }, [b.cta || kit.cta, kit.tagline]), nonce = newNonce(), page = livePage({ ...brief, render: { ...brief.render, fx: "lite" } }, { nonce, fileUrl: (p) => `/files/${p}`, spoken: b.spoken && typeof b.spoken === "object" ? b.spoken : {} }), id = crypto.randomUUID();
  live.set(id, { html: page.html, nonce, who: req.who.name }); while (live.size > 40) live.delete(live.keys().next().value);
  send(res, 201, { url: `/live/page/${id}`, width: page.width, height: page.height, seconds: page.seconds, unconfirmed: ask.map((c) => c.text), reasons: Object.fromEntries(ask.filter((c) => c.why).map((c) => [c.text, c.why])) });
});
const unconfirmed = (film) => [...new Set(filmClaims(film))].filter((c) => !film.claims.includes(c));
/** Statements, and promises in any other words, that the owner has not confirmed yet: [{text, why?}]. Asked when a film is saved, never of films saved before. */
const toConfirm = (film, more) => { const must = unconfirmed(film), said = new Set([...film.claims, ...must].map(sameWords)); return [...must.map((text) => ({ text })), ...promises(film, more).filter((x) => !said.has(sameWords(x.text)))]; };
on("POST", "/api/projects", async (req, res) => {
  const b = await json(req);
  if (b.film) { b.film = filmFrom(b.film); b.inputs = filmFiles(b.film); b.durations = []; b.film.claims = statements([...b.film.claims, ...statements(b.confirmed)]); delete b.confirmed; }
  if (!b.name || !Array.isArray(b.inputs) || (!b.inputs.length && !b.film)) return fail(res, 400, "name and inputs (uploaded file paths) are required");
  for (const i of b.inputs) if (!String(i).startsWith("assets/")) return fail(res, 400, "inputs must be uploaded files (assets/...)");
  const slug = String(b.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "video";
  const project = { id: store.newId("prj"), name: String(b.name).slice(0, 80), slug: `${slug}-${Date.now().toString(36).slice(-4)}`, brandKitId: b.brandKitId || null, inputs: b.inputs, ...(b.film ? { film: b.film } : {}), parentId: b.parentId || null, options: optionsFrom(b), hookSlots: b.hookSlots && typeof b.hookSlots === "object" ? Object.fromEntries(Object.entries(b.hookSlots).filter(([k, v]) => ["product", "pain", "outcome", "action", "audience"].includes(k) && typeof v === "string").map(([k, v]) => [k, v.slice(0, 120)])) : null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), renders: {} };
  if (askFirst(res, projectAsks(project))) return;
  try {
    const { briefs, analysis, colors, version } = await buildBriefs(project);
    Object.assign(project, describe(project, briefs), { analysis, colors });
    reviews.saveVersion(project, version, { kit: kitFor(project), by: req.who.name, content: contentOf(version) });
  } catch (e) { return fail(res, 400, e.problems ? e.problems.join("; ") : e.message); }
  store.update("projects", (ps) => [...ps, project]);
  store.track("project", { projectId: project.id });
  reviews.record(project.id, "created", { by: req.who.name, number: 1 });
  send(res, 201, project);
});
// change a project in place (how a revision request is answered); the result is a new version
on("PATCH", "/api/projects/:id", async (req, res, q, p) => {
  const b = await json(req), pr = findProject(p.id);
  if (busyWith(pr.id)) return fail(res, 409, "a job of this project is still running; wait for it or cancel it first");
  const next = { ...pr, name: b.name ? String(b.name).slice(0, 80) : pr.name, brandKitId: b.brandKitId !== undefined ? b.brandKitId || null : pr.brandKitId, options: optionsFrom({ ...pr.options, ...b, confirmed: [...(pr.options.confirmed || []), ...statements(b.confirmed)] }) };
  if (b.edits && !pr.film) return fail(res, 400, "only films have a timeline to edit");
  if (pr.film && (b.film || b.edits)) { next.film = filmFrom(b.film || pr.film); if (b.edits) next.film = { ...next.film, ...timeline.apply(next.film, b.edits) }; next.film = filmFrom(next.film); next.inputs = filmFiles(next.film); }
  if (pr.film && b.confirmed) { next.film = { ...next.film, claims: statements([...next.film.claims, ...statements(b.confirmed)]) }; delete next.options.confirmed; }
  if (["film", "edits", "hooks", "callouts", "cta", "benefitLine", "brandKitId"].some((k) => b[k] !== undefined) && askFirst(res, projectAsks(next))) return;
  let built;
  try { built = await buildBriefs(next); } catch (e) { return fail(res, 400, e.problems ? e.problems.join("; ") : e.message); }
  if (built.version === await versionOf(pr).catch(() => null) && next.name === pr.name) return fail(res, 409, "nothing changed");
  if (busyWith(pr.id)) return fail(res, 409, "a job of this project is still running; wait for it or cancel it first");
  reviews.settle(pr.id, "approval_needed"); // that version is no longer the one to judge
  const v = reviews.saveVersion({ ...next, ...describe(next, built.briefs) }, built.version, { kit: kitFor(next), by: req.who.name, content: contentOf(built.version) });
  const saved = updateProject(pr.id, () => ({ name: next.name, brandKitId: next.brandKitId, options: next.options, inputs: next.inputs, ...(next.film ? { film: next.film } : {}), ...describe(next, built.briefs), analysis: built.analysis, colors: built.colors }));
  reviews.record(pr.id, "changed", { by: req.who.name, version: built.version, number: v.number, note: String(b.note || "").slice(0, 500) || undefined });
  send(res, 200, saved);
});
on("POST", "/api/projects/:id/render", async (req, res, q, p) => {
  const b = await json(req), project = findProject(p.id);
  try {
    const { job, remaining, already } = await queueRender(project, b.quality === "final" ? "final" : "preview", req.who.name);
    send(res, 202, { id: job.id, status: job.status, count: job.briefs?.length ?? job.count, remaining, already });
  } catch (e) { fail(res, e.status || 400, e.problems ? e.problems.join("; ") : e.message, e.status === 402 ? { upgrade: true } : {}); }
});
// remix: a new project from an existing one (fresh hooks, other formats/lengths, other look)
on("POST", "/api/projects/:id/remix", async (req, res, q, p) => {
  const b = await json(req);
  const src = store.read("projects").find((x) => x.id === p.id);
  if (!src) return fail(res, 404, "no such project");
  if (b.hooks && !src.film && askFirst(res, projectAsks({ ...src, options: { ...src.options, hooks: Array.isArray(b.hooks) ? b.hooks : [], confirmed: [...(src.options.confirmed || []), ...statements(b.confirmed)] } }))) return;
  try { send(res, 201, await createRemix(src, b)); } catch (e) { fail(res, 400, e.problems ? e.problems.join("; ") : e.message); }
});
on("POST", "/api/projects/:id/seen", (req, res, q, p) => { store.update("projects", (ps) => ps.map((x) => (x.id === p.id && !x.seenAt ? { ...x, seenAt: new Date().toISOString() } : x))); send(res, 200, { ok: true }); });
// ───────────── reviews ─────────────
async function decide(req, project, b) {
  const d = reviews.decision(b), version = await versionOf(project).catch((e) => { throw Object.assign(e, { status: 409 }); });
  const problem = previewProblem(project, version); // a decision covers only what was rendered and could be watched
  if (problem && (d.status === "approved" || problem !== "a video failed its quality check")) throw Object.assign(new Error(problem), { status: 409 });
  const at = new Date().toISOString(), by = req.who.name, number = reviews.saveVersion(project, version, { kit: kitFor(project), by, content: contentOf(version) }).number;
  const review = { ...d, by, at, version, versionNumber: number }, approval = d.status === "approved" ? { by, at, version } : null;
  updateProject(project.id, () => ({ review, approval }));
  reviews.record(project.id, d.status, { by, version, number, reasons: d.reasons, note: d.note });
  reviews.settle(project.id, "approval_needed");
  const why = reviews.reasonText(d), title = { approved: `"${project.name}" was approved`, changes_requested: `Changes requested on "${project.name}"`, rejected: `"${project.name}" was rejected` }[d.status];
  reviews.notify({ type: d.status, projectId: project.id, title, body: why, scope: "render", by });
  deliver(`review.${d.status}`, { projectId: project.id, name: project.name, versionNumber: number, by, reasons: d.reasons, note: d.note }).catch(() => {});
  return { review, approval };
}
on("POST", "/api/projects/:id/approve", async (req, res, q, p) => send(res, 200, (await decide(req, findProject(p.id), { decision: "approve" })).approval), "approve");
on("POST", "/api/projects/:id/review", async (req, res, q, p) => { const b = await json(req); send(res, 200, (await decide(req, findProject(p.id), b)).review); }, "approve");
on("GET", "/api/review-reasons", (req, res) => send(res, 200, reviews.REASONS));
on("GET", "/api/projects/:id/history", (req, res, q, p) => { findProject(p.id); send(res, 200, store.read("reviews").filter((r) => r.projectId === p.id).reverse()); });
on("GET", "/api/projects/:id/versions", (req, res, q, p) => { findProject(p.id); send(res, 200, reviews.versionsOf(p.id).map(({ version, number, at, by, name }) => ({ version, number, at, by, name }))); });
on("GET", "/api/projects/:id/compare", (req, res, q, p) => { findProject(p.id); send(res, 200, reviews.compareVersions(p.id, q.get("a"), q.get("b"))); });
on("GET", "/api/projects/:id/comments", (req, res, q, p) => { findProject(p.id); send(res, 200, reviews.commentsOf(p.id)); });
on("POST", "/api/projects/:id/comments", async (req, res, q, p) => {
  const b = await json(req), pr = findProject(p.id), c = reviews.addComment(pr, b, req.who), at = `${Math.floor(c.time / 60)}:${String(Math.floor(c.time % 60)).padStart(2, "0")}`;
  reviews.notify({ type: "comment", projectId: pr.id, title: `New comment on "${pr.name}" at ${at}`, body: c.text, by: req.who.name });
  deliver("comment.added", { projectId: pr.id, briefId: c.briefId, time: c.time, text: c.text, by: c.by }).catch(() => {});
  send(res, 201, c);
}, "render|approve");
on("PATCH", "/api/comments/:id", async (req, res, q, p) => { const b = await json(req); send(res, 200, reviews.resolveComment(p.id, b.resolved !== false, req.who)); }, "render|approve");
on("DELETE", "/api/comments/:id", (req, res, q, p) => { reviews.removeComment(p.id, req.who); send(res, 200, { ok: true }); }, "render|approve");
on("GET", "/api/notifications", (req, res) => send(res, 200, { ...reviews.inbox(req.who), active: jobs.open().length }));
on("POST", "/api/notifications/read", async (req, res) => { const b = await json(req); send(res, 200, reviews.markRead(req.who, Array.isArray(b.ids) ? b.ids : null)); }, "read");

// ───────────── exports ─────────────
const ownerOf = (briefId) => store.read("projects").find((x) => x.briefIds?.includes(briefId));
on("GET", "/api/exports/:briefId", (req, res, q, p) => {
  const id = safeName(p.briefId), m = ownerOf(id)?.briefMeta?.[id];
  m ? send(res, 200, exportsFor(id, { aspect: m.aspect, seconds: m.duration })) : fail(res, 404, "no such video");
});
// Starts an export job. `720p` waits for the result unless ?background=1 (its original contract); the others wait with ?wait=1.
on("POST", "/api/exports/:briefId/:preset", async (req, res, q, p) => {
  const id = safeName(p.briefId), preset = p.preset, owner = ownerOf(id), m = owner?.briefMeta?.[id];
  if (!Object.hasOwn(PRESETS, preset)) return fail(res, 400, `unknown export; choose one of: ${Object.keys(PRESETS).join(", ")}`);
  const wait = q.get("wait") === "1" || (preset === "720p" && q.get("background") !== "1");
  const info = m && exportsFor(id, { aspect: m.aspect, seconds: m.duration }).find((x) => x.preset === preset);
  if (m && !info) return fail(res, 400, `${PRESETS[preset].label} needs ${PRESETS[preset].aspects.join(" or ")}; this video is ${m.aspect}`);
  if (info?.problem) return fail(res, 400, info.problem);
  if (info?.ready && !wait) return send(res, 200, { status: "done", ...info.ready });
  let job = jobs.open().find((j) => j.kind === "export" && j.briefId === id && j.preset === preset); // repeated requests share one export
  if (!job) { roomInQueue(); job = jobs.add({ kind: "export", lane: info?.heavy || PRESETS[preset].native || PRESETS[preset].from ? "render" : "export", projectId: owner?.id || null, briefId: id, preset }); }
  if (!wait) return send(res, 202, { id: job.id, status: job.status });
  const done = await jobs.wait(job.id);
  done.status === "done" ? send(res, 200, done.results) : fail(res, 400, done.error || `the export was ${done.status}`);
});
on("POST", "/api/projects/:id/publish", async (req, res, q, p) => {
  const b = await json(req);
  let found = null;
  store.update("projects", (ps) => ps.map((x) => (x.id === p.id ? (found = { ...x, publishedAt: b.date || new Date().toISOString(), updatedAt: new Date().toISOString() }) : x)));
  found ? (store.track("publish", { projectId: p.id }), send(res, 200, found)) : fail(res, 404, "no such project");
});
on("DELETE", "/api/projects/:id", (req, res, q, p) => { store.update("projects", (ps) => ps.map((x) => (x.id === p.id ? { ...x, archived: true } : x))); send(res, 200, { ok: true }); });
on("POST", "/api/packs/:briefId", async (req, res, q, p) => {
  const id = safeName(p.briefId);
  roomInQueue();
  const j = await jobs.wait(jobs.add({ kind: "pack", lane: "export", projectId: ownerOf(id)?.id || null, briefId: id, args: { id, quality: q.get("quality") === "preview" ? "preview" : "final" } }).id);
  j.status === "done" ? send(res, 200, j.results) : fail(res, 400, j.error || `the export was ${j.status}`);
});

// jobs
on("GET", "/api/jobs", (req, res, q) => send(res, 200, q.get("active") === "1" ? jobs.open().map((j) => jobs.view(j)) : jobs.list()));
on("POST", "/api/jobs/:id/cancel", (req, res, q, p) => {
  const status = jobs.cancel(p.id);
  if (!status) return fail(res, 404, "no such job");
  if (status === "cancelling") return send(res, 202, { id: p.id, status });
  status === "cancelled" ? send(res, 200, { id: p.id, status }) : fail(res, 409, `job is ${status}`);
});
on("POST", "/api/jobs/:id/retry", async (req, res, q, p) => {
  const j = store.read("jobs").find((x) => x.id === p.id);
  if (!j) return fail(res, 404, "no such job");
  if (!["failed", "cancelled"].includes(j.status)) return fail(res, 409, `job is ${j.status}`);
  if (jobs.lane(j) === "cloud") return fail(res, 409, "a paid job needs a new quote: nothing is spent again without your approval");
  if (j.version) {
    const project = findProject(j.projectId), version = await versionOf(project);
    if (version !== j.version) return fail(res, 409, "the project changed since; start a new render instead");
  }
  const hold = !j.kind && await finalProblem(j);
  if (hold) return fail(res, 409, hold);
  roomInQueue();
  const again = jobs.retry(j.id);
  again ? send(res, 202, again) : fail(res, 409, "this job is already running again");
});
on("GET", "/api/capabilities", async (req, res) => send(res, 200, await detectCapabilities()));
on("GET", "/api/jobs/:id", (req, res, q, p) => { const j = jobs.get(p.id); j ? send(res, 200, j) : fail(res, 404, "no such job"); });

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
  if (quality === "final" && store.read("settings").requireApproval) return fail(res, 409, NEEDS_PROJECT);
  // a raw brief must not replace the files of a project: a reviewer would watch one video and approve another
  if (ownerOf(b.brief.projectId)) return fail(res, 409, "that id belongs to a project; choose another projectId");
  const plan = applyPlan([b.brief], { license: store.read("license"), usage: store.read("usage"), quality });
  if (!plan.ok) return fail(res, 402, plan.reason, { upgrade: true });
  roomInQueue();
  const job = jobs.add({ projectId: null, quality, briefs: plan.briefs });
  send(res, 202, { id: job.id, status: "queued" });
});

// ───────────── access, budgets, providers ─────────────
const ledgerErr = (res, e) => { if (!(e instanceof LedgerError)) throw e; fail(res, { budget_exceeded: 402, insufficient_credits: 402, provider_cap: 402, provider_not_approved: 403, provider_unavailable: 409, quote_expired: 410, quote_mismatch: 409, too_many_jobs: 429, payments_off: 503, payments_locked: 403, provider_error: 502, unknown_order: 404 }[e.code] || 400, e.message, { code: e.code }); };
on("GET", "/api/me", (req, res) => send(res, 200, { name: req.who.name, scopes: req.who.scopes }));
on("GET", "/api/providers", (req, res) => send(res, 200, compute.list()));
on("GET", "/api/wallet", (req, res) => send(res, 200, { ...ledger.wallet(TENANT), currency: "micro-USD", test: ledger.wallet(credits.testTenant) }));
async function findBrief(b) {
  const project = findProject(b.projectId), built = await buildBriefs(project);
  const plan = applyPlan(built.briefs.filter((x) => x.projectId === b.briefId), { license: store.read("license"), usage: {}, quality: "preview" });
  if (!plan.briefs.length) throw Object.assign(new Error("no such video in this project"), { status: 404 });
  return { project, brief: plan.briefs[0], version: built.version };
}
// a simulated provider never touches real credits, and a real one never accepts test credits
const purse = (provider) => (compute.providers.get(provider)?.simulated ? credits.testTenant : TENANT);
on("POST", "/api/quotes", async (req, res) => {
  const b = await json(req), { brief } = await findBrief(b);
  try { send(res, 201, { ...compute.quote({ brief, provider: b.provider, tenant: purse(b.provider) }), free: "rendering on this machine costs nothing" }); } catch (e) { ledgerErr(res, e); }
}, "spend");
// Run an approved quote. Waits for the video, or returns the job at once with {"background": true}.
on("POST", "/api/compute", async (req, res) => {
  const b = await json(req), { project, brief, version } = await findBrief(b), owner = b.funding === "owner";
  if (owner && !req.who.scopes.includes("admin")) return fail(res, 403, "owner-funded jobs need the admin scope");
  const hold = approvalProblem(project, version);
  if (hold) return fail(res, 409, hold);
  if (busyWith(project.id, "render")) return fail(res, 409, "this project is being rendered on this machine; wait for it or cancel it first");
  if (!b.idempotencyKey) return fail(res, 400, "an idempotency key is required", { code: "idempotency_required" });
  const idemKey = reservationKey(b.idempotencyKey);
  let job = jobs.open().find((j) => jobs.lane(j) === "cloud" && j.args.idemKey === idemKey);
  if (!job) { roomInQueue(); job = jobs.add({ kind: "cloud", lane: "cloud", projectId: project.id, briefId: brief.projectId, quality: "final", version, args: { quote: { id: b.quoteId, provider: b.provider }, brief, maxAuthorised: b.maxAuthorised, idemKey, funding: owner ? "owner" : "customer" } }); }
  if (b.background) return send(res, 202, { id: job.id, status: job.status });
  const j = await jobs.wait(job.id);
  if (j.compute) return send(res, j.compute.status === "committed" ? 200 : 502, j.compute);
  if (j.code) return ledgerErr(res, new LedgerError(j.code, j.error));
  fail(res, 502, j.error || `the job was ${j.status}`);
}, "spend");
on("GET", "/api/credits/packs", (req, res) => send(res, 200, credits.packs()));
// every movement of credits, newest first, with the balance after it
on("GET", "/api/credits/history", (req, res, q) => send(res, 200, ledger.statement({ tenant: q.get("wallet") === "test" ? credits.testTenant : TENANT, before: Number(q.get("before")) || undefined, limit: Math.min(Number(q.get("limit")) || 50, 200) })), "read");
on("GET", "/api/credits/orders", (req, res) => send(res, 200, credits.orders()), "spend");
on("GET", "/api/payments/status", (req, res) => send(res, 200, credits.status()));
// checkout: the server creates the order and the Paystack page; the buyer types their own email address
on("POST", "/api/credits/checkout", async (req, res) => {
  const b = await json(req), base = process.env.ACS_PUBLIC_URL?.replace(/\/$/, "") || `http://${req.headers.host}`;
  try { send(res, 201, await credits.checkout({ packId: b.packId, email: b.email, callbackUrl: `${base}/payments/return` })); } catch (e) { ledgerErr(res, e); }
}, "spend");
// the page a buyer returns to proves nothing: this asks Paystack itself
on("POST", "/api/credits/orders/:reference/verify", async (req, res, q, p) => { try { send(res, 200, await credits.verify(p.reference)); } catch (e) { ledgerErr(res, e); } }, "spend");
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
    if (p === "/payments/return" && req.method === "GET") { // back from the payment page: open the credits screen, which verifies the order
      const ref = url.searchParams.get("reference") || "";
      res.writeHead(302, { location: `/#/credits/${/^acs-[0-9a-f]{24}$/.test(ref) ? ref : ""}`, "cache-control": "no-store" });
      return res.end();
    }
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
      catch (e) { if (e instanceof BadSignature) return fail(res, 401, "bad signature"); if (e instanceof LedgerError || e.name === "PaymentError" || e.name === "InvalidTransition") return fail(res, ["payments_off", "payments_locked"].includes(e.code) ? 503 : 422, e.message, { code: e.code }); throw e; }
    }
    req.who = authenticate(req, { master: TOKEN, host: HOST });
    if ((p.startsWith("/api/") || p.startsWith("/files/")) && !req.who) return fail(res, 401, "missing or wrong API token");
    if (p.startsWith("/api/")) {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(p);
        if (m && !r.scope.split("|").some((x) => req.who.scopes.includes(x))) return fail(res, 403, `this needs the ${r.scope.replace("|", " or ")} scope`);
        if (m) return await r.fn(req, res, url.searchParams, m.groups || {});
      }
      return fail(res, 404, "no such endpoint");
    }
    if (p.startsWith("/files/")) {
      if (!req.who.scopes.includes("read")) return fail(res, 403, "this needs the read scope");
      const relp = p.slice(7);
      const allowed = ["outputs/", "assets/user/uploads/", "assets/user/shoots/", "assets/demo/"].find((x) => relp.startsWith(x));
      if (!allowed) return fail(res, 403, "forbidden");
      return serveFile(res, path.join(ROOT, relp), path.join(ROOT, allowed), req);
    }
    if (req.method !== "GET") return fail(res, 405, "method not allowed");
    if (p.startsWith("/vendor/drawflow.min.")) return serveFile(res, path.join(DRAWFLOW, path.basename(p)), DRAWFLOW, req);
    if (p.startsWith("/live/")) {
      const [, , kind, name = ""] = p.split("/"), file = kind !== "page" && liveFile(kind, name), page = kind === "page" && live.get(name);
      if (file) return serveFile(res, file, path.dirname(file), req);
      if (!page || !req.who?.scopes.includes("read") || req.who.name !== page.who) return fail(res, 404, "not found");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": CSP.replace("script-src 'self'", `script-src 'self' 'nonce-${page.nonce}'`).replace("frame-ancestors 'none'", "frame-ancestors 'self'") });
      return res.end(page.html);
    }
    return serveFile(res, path.join(APP_DIR, p === "/" ? "index.html" : p), APP_DIR, req);
  } catch (e) {
    if (!res.headersSent) fail(res, e.status || 500, e.status ? e.message : "server error", e.status ? {} : { detail: redact(e.message).slice(0, 300) });
  }
});

let stopping = null; const stop = () => (stopping ??= (async () => { setup.ac?.abort(); server.close(); server.closeAllConnections?.(); await jobs.stop(); process.exit(0); })()); // unfinished local jobs resume at the next start
/** Start serving. Resolves with the address; rejects when the port is taken. */
export function start({ port = PORT, host = HOST } = {}) {
  if (!isLoopback(host) && !TOKEN) throw new Error("Refusing to listen beyond this machine without ACS_API_TOKEN.");
  return new Promise((ok, bad) => {
    server.once("error", bad);
    server.listen(port, host, () => {
      server.off("error", bad); setTimeout(autoRefresh, 5000).unref(); setInterval(autoRefresh, 30 * 60 * 1000).unref();
      // a payment whose webhook never arrived (a computer at home has no public address) is still credited
      setTimeout(() => credits.checkPending().catch(() => {}), 3000).unref();
      setInterval(() => { credits.checkPending().catch(() => {}); returnCredits({ olderThanMs: 45 * 60000 }); }, 5 * 60 * 1000).unref();
      for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(sig, stop); // SIGHUP: the window it runs in was closed
      ok(`http://${host}:${port}`);
    });
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().then((url) => console.log(`Studio ${VERSION} on ${url}  (workspace ${ROOT})${TOKEN ? "  API token required" : ""}`), (e) => { console.error(e.message); process.exit(2); });
}
export { server };
