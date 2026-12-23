#!/usr/bin/env node
// Studio server: REST API over the engine + the standalone web app (app/). No dependencies.
//   npm run studio            → http://127.0.0.1:4317
//   ACS_PORT=8080 ACS_HOST=0.0.0.0 ACS_API_TOKEN=secret npm run studio   (team server; token required on /api)
// Endpoints are documented in docs/ENGINE.md.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, PKG_ROOT, screenBriefs, suggestHooks, FORMULAS, TEMPLATES, produce, exportPack, analyzeImage, analyzeVideo, brandPalette, normaliseVideo, entitlementsFor, applyPlan, VERSION, ASPECTS, validateBrief } from "../engine/index.mjs";
import { recordUsage, PLANS } from "../engine/plans.mjs";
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
const state = () => ({ brandKits: store.read("brandKits"), projects: store.read("projects"), events: store.read("events"), performance: store.read("performance"), settings: store.read("settings") });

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
  });
  return { briefs, analysis, colors };
}

// ───────────── render queue (one at a time: renders are CPU-bound) ─────────────
let running = false;
async function pump() {
  if (running) return;
  const jobs = store.read("jobs");
  const job = jobs.find((j) => j.status === "queued");
  if (!job) return;
  running = true;
  const save = (patch) => store.update("jobs", (js) => js.map((j) => (j.id === job.id ? { ...j, ...patch, updatedAt: new Date().toISOString() } : j)));
  save({ status: "running", startedAt: new Date().toISOString() });
  const results = [];
  try {
    for (const [i, b] of job.briefs.entries()) {
      save({ progress: { index: i, total: job.briefs.length, projectId: b.projectId, step: "starting" } });
      const r = await produce(b, { quality: job.quality, pack: job.quality === "final", onProgress: (e) => save({ progress: { index: i, total: job.briefs.length, projectId: e.projectId, step: e.step } }) });
      results.push(r);
      store.update("projects", (ps) => ps.map((p) => (p.id === job.projectId ? { ...p, renders: { ...(p.renders || {}), [b.projectId]: { ...r, at: new Date().toISOString() } }, updatedAt: new Date().toISOString() } : p)));
    }
    if (job.quality === "final") {
      store.update("usage", (u) => recordUsage(u, results.length));
      store.track("render", { quality: "final", count: results.length, projectId: job.projectId });
    } else store.track("render", { quality: "preview", count: results.length, projectId: job.projectId });
    save({ status: "done", results, finishedAt: new Date().toISOString() });
  } catch (e) {
    save({ status: "failed", error: String(e.problems ? e.problems.join("; ") : e.message).slice(0, 2000), results });
  } finally {
    running = false;
    setImmediate(pump);
  }
}
// resume anything interrupted by a restart
store.update("jobs", (js) => js.map((j) => (j.status === "running" ? { ...j, status: "queued" } : j)));
setImmediate(pump);

// ───────────── routes ─────────────
const routes = [];
const on = (method, pattern, fn) => routes.push({ method, re: new RegExp("^" + pattern.replace(/:(\w+)/g, "(?<$1>[^/]+)") + "$"), fn });

on("GET", "/api/health", (req, res) => send(res, 200, { ok: true, version: VERSION, workspace: ROOT === PKG_ROOT ? "package" : "custom" }));
on("GET", "/api/config", (req, res) => {
  const settings = store.read("settings"), license = store.read("license"), usage = store.read("usage");
  const ent = entitlementsFor(license);
  send(res, 200, { productName: settings.productName, version: VERSION, plan: ent, usage: { month: new Date().toISOString().slice(0, 7), finalRenders: usage[new Date().toISOString().slice(0, 7)] || 0 }, plans: Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, { ...v, rendersPerMonth: Number.isFinite(v.rendersPerMonth) ? v.rendersPerMonth : null, brandKits: Number.isFinite(v.brandKits) ? v.brandKits : null }])), templates: TEMPLATES, formulas: FORMULAS.map((f) => ({ id: f.id, angle: f.angle, needs: f.needs })), aspects: Object.keys(ASPECTS), settings });
});
on("GET", "/api/dashboard", (req, res) => send(res, 200, dashboard(state())));
on("PUT", "/api/settings", async (req, res) => {
  const b = await json(req);
  const allowed = ["weeklyGoal", "refreshDays", "productName", "onboardingDismissed"];
  send(res, 200, store.update("settings", (s) => ({ ...s, ...Object.fromEntries(Object.entries(b).filter(([k]) => allowed.includes(k))) })));
});

// uploads: raw body, ?name=file.mp4
on("POST", "/api/uploads", async (req, res, q) => {
  const name = safeName(q.get("name"));
  const ext = path.extname(name).toLowerCase();
  const kind = [".mp4", ".webm", ".mov", ".mkv", ".gif", ".m4v"].includes(ext) ? "video" : [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? "image" : null;
  if (!kind) return fail(res, 415, "upload a screen recording (mp4, webm, mov, mkv, gif) or a screenshot (png, jpg, webp)");
  const dir = path.join(UPLOADS, new Date().toISOString().slice(0, 7));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${Date.now().toString(36)}-${name}`);
  const buf = await body(req, MAX_UPLOAD);
  fs.writeFileSync(file, buf);
  let info;
  try {
    if (kind === "video") { const a = analyzeVideo(normaliseVideo(file)); info = { w: a.w, h: a.h, duration: +a.duration.toFixed(2), idleSeconds: +a.idle.reduce((x, [s, e]) => x + e - s, 0).toFixed(1) }; }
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
on("GET", "/api/projects/:id", (req, res, q, p) => { const pr = store.read("projects").find((x) => x.id === p.id); pr ? send(res, 200, pr) : fail(res, 404, "no such project"); });
on("POST", "/api/projects", async (req, res) => {
  const b = await json(req);
  if (!b.name || !Array.isArray(b.inputs) || !b.inputs.length) return fail(res, 400, "name and inputs (uploaded file paths) are required");
  for (const i of b.inputs) if (!String(i).startsWith("assets/")) return fail(res, 400, "inputs must be uploaded files (assets/...)");
  const slug = String(b.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "video";
  const project = { id: store.newId("prj"), name: String(b.name).slice(0, 80), slug: `${slug}-${Date.now().toString(36).slice(-4)}`, brandKitId: b.brandKitId || null, inputs: b.inputs, parentId: b.parentId || null, options: { hooks: b.hooks || [], callouts: b.callouts || [], aspects: b.aspects || ["9:16", "16:9"], durations: b.durations || [20], cta: b.cta, benefitLine: b.benefitLine, frame: b.frame, background: b.background, redact: b.redact || [], mood: b.mood }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), renders: {} };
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
  let { briefs } = buildBriefs(project);
  if (Array.isArray(b.only) && b.only.length) briefs = briefs.filter((x) => b.only.includes(x.projectId));
  const plan = applyPlan(briefs, { license: store.read("license"), usage: store.read("usage"), quality });
  if (!plan.ok) return fail(res, 402, plan.reason, { upgrade: true });
  for (const x of plan.briefs) validateBrief(structuredClone(x));
  const job = { id: store.newId("job"), projectId: project.id, quality, status: "queued", briefs: plan.briefs, createdAt: new Date().toISOString() };
  store.update("jobs", (js) => [...js.slice(-200), job]);
  setImmediate(pump);
  send(res, 202, { id: job.id, status: job.status, count: plan.briefs.length, remaining: plan.remaining });
});
// remix: a new project from an existing one (fresh hooks, other formats/lengths, other look)
on("POST", "/api/projects/:id/remix", async (req, res, q, p) => {
  const b = await json(req);
  const src = store.read("projects").find((x) => x.id === p.id);
  if (!src) return fail(res, 404, "no such project");
  const o = structuredClone(src.options);
  if (b.hooks) o.hooks = b.hooks;
  if (b.aspects) o.aspects = b.aspects;
  if (b.durations) o.durations = b.durations;
  if (b.background) o.background = b.background;
  if (b.frame) o.frame = b.frame;
  const req2 = { name: b.name || `${src.name} (remix)`, inputs: src.inputs, brandKitId: src.brandKitId, parentId: src.id, ...o };
  const slug = String(req2.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28);
  const project = { ...structuredClone(src), id: store.newId("prj"), name: req2.name, slug: `${slug}-${Date.now().toString(36).slice(-4)}`, parentId: src.id, options: o, renders: {}, publishedAt: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  try {
    const { briefs } = buildBriefs(project);
    project.briefIds = briefs.map((x) => x.projectId);
    project.briefMeta = Object.fromEntries(briefs.map((x) => [x.projectId, { aspect: x.aspectRatio, duration: x.durationSeconds, hook: x.hook, angle: o.hooks[(x.variant?.hook || 1) - 1]?.angle || null }]));
  } catch (e) { return fail(res, 400, e.problems ? e.problems.join("; ") : e.message); }
  store.update("projects", (ps) => [...ps, project]);
  store.track("remix", { projectId: project.id, from: src.id });
  send(res, 201, project);
});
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
on("GET", "/api/jobs/:id", (req, res, q, p) => { const j = store.read("jobs").find((x) => x.id === p.id); if (!j) return fail(res, 404, "no such job"); const { briefs, ...rest } = j; send(res, 200, { ...rest, count: briefs.length }); });

// performance import (CSV text body)
on("POST", "/api/performance", async (req, res) => {
  const text = (await body(req, 10 * 1024 * 1024)).toString("utf8");
  let rows;
  try { rows = parsePerformanceCsv(text); } catch (e) { return fail(res, 400, e.message); }
  if (!rows.length) return fail(res, 400, "no rows found");
  store.write("performance", rows.map((r) => ({ ...r, importedAt: new Date().toISOString() })));
  store.track("performance", { rows: rows.length });
  send(res, 200, insights({ performance: rows, projects: store.read("projects") }));
});
on("GET", "/api/performance", (req, res) => send(res, 200, insights({ performance: store.read("performance"), projects: store.read("projects") })));

// raw brief → video (for integrators who build their own briefs, any template)
on("POST", "/api/produce", async (req, res) => {
  const b = await json(req);
  try { validateBrief(structuredClone(b.brief)); } catch (e) { return fail(res, 400, e.problems ? e.problems.join("; ") : e.message); }
  const quality = b.quality === "final" ? "final" : "preview";
  const plan = applyPlan([b.brief], { license: store.read("license"), usage: store.read("usage"), quality });
  if (!plan.ok) return fail(res, 402, plan.reason, { upgrade: true });
  const job = { id: store.newId("job"), projectId: null, quality, status: "queued", briefs: plan.briefs, createdAt: new Date().toISOString() };
  store.update("jobs", (js) => [...js.slice(-200), job]);
  setImmediate(pump);
  send(res, 202, { id: job.id, status: "queued" });
});

// ───────────── server ─────────────
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = decodeURIComponent(url.pathname);
    if (p.startsWith("/api/")) {
      if (TOKEN && req.headers.authorization !== `Bearer ${TOKEN}`) return fail(res, 401, "missing or wrong API token");
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(p);
        if (m) return await r.fn(req, res, url.searchParams, m.groups || {});
      }
      return fail(res, 404, "no such endpoint");
    }
    if (p.startsWith("/files/")) {
      const relp = p.slice(7);
      const allowed = ["outputs/", "assets/user/uploads/", "assets/demo/"].find((x) => relp.startsWith(x));
      if (!allowed) return fail(res, 403, "forbidden");
      return serveFile(res, path.join(ROOT, relp), path.join(ROOT, allowed), req);
    }
    if (req.method !== "GET") return fail(res, 405, "method not allowed");
    return serveFile(res, path.join(APP_DIR, p === "/" ? "index.html" : p), APP_DIR, req);
  } catch (e) {
    if (!res.headersSent) fail(res, e.status || 500, e.status ? e.message : "server error", e.status ? {} : { detail: e.message.slice(0, 300) });
  }
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, HOST, () => console.log(`Studio ${VERSION} on http://${HOST}:${PORT}  (workspace ${ROOT})${TOKEN ? "  API token required" : ""}`));
}
export { server };
