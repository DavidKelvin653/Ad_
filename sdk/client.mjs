// Studio SDK: a small client for server-side apps. No dependencies;
// Node 18+. Keep the key on your server: it is a credential, not a browser token.
//   const studio = new Studio({ baseUrl: "http://127.0.0.1:4317", apiKey: process.env.STUDIO_KEY });
import crypto from "node:crypto";

export class StudioError extends Error { constructor(status, body) { super(body?.error || `HTTP ${status}`); this.status = status; this.code = body?.code; } }

export class Studio {
  constructor({ baseUrl, apiKey, fetch: f = globalThis.fetch }) { this.base = baseUrl.replace(/\/$/, ""); this.key = apiKey; this.fetch = f; }
  async req(method, path, body, raw = false) {
    const send = () => this.fetch(this.base + path, { method, headers: { ...(this.key ? { authorization: `Bearer ${this.key}` } : {}), ...(body && !raw ? { "content-type": "application/json" } : {}) }, body: raw ? body : body ? JSON.stringify(body) : undefined });
    // a dropped connection is retried for reads only: repeating a write could do it twice
    const r = await send().catch((e) => { if (method !== "GET") throw e; return new Promise((ok) => setTimeout(ok, 300)).then(send); });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new StudioError(r.status, j);
    return j;
  }
  me() { return this.req("GET", "/api/me"); }
  capabilities() { return this.req("GET", "/api/capabilities"); }
  upload(name, bytes) { return this.req("POST", `/api/uploads?name=${encodeURIComponent(name)}`, bytes, true); }
  createProject(p) { return this.req("POST", "/api/projects", p); }
  project(id) { return this.req("GET", `/api/projects/${id}`); }
  render(projectId, quality = "preview") { return this.req("POST", `/api/projects/${projectId}/render`, { quality }); }
  approve(projectId) { return this.req("POST", `/api/projects/${projectId}/approve`); }
  updateProject(id, changes) { return this.req("PATCH", `/api/projects/${id}`, changes); }
  requestChanges(projectId, { reasons = [], note = "" }) { return this.req("POST", `/api/projects/${projectId}/review`, { decision: "request_changes", reasons, note }); }
  reject(projectId, { reasons = [], note = "" }) { return this.req("POST", `/api/projects/${projectId}/review`, { decision: "reject", reasons, note }); }
  history(projectId) { return this.req("GET", `/api/projects/${projectId}/history`); }
  versions(projectId) { return this.req("GET", `/api/projects/${projectId}/versions`); }
  compare(projectId, a, b) { return this.req("GET", `/api/projects/${projectId}/compare?a=${a}&b=${b}`); }
  comments(projectId) { return this.req("GET", `/api/projects/${projectId}/comments`); }
  comment(projectId, { briefId, time, text }) { return this.req("POST", `/api/projects/${projectId}/comments`, { briefId, time, text }); }
  resolveComment(id, resolved = true) { return this.req("PATCH", `/api/comments/${id}`, { resolved }); }
  notifications() { return this.req("GET", "/api/notifications"); }
  // sizes and platform versions of a finished video; returns a job to wait for, or the file when it already exists
  exports(briefId) { return this.req("GET", `/api/exports/${briefId}`); }
  exportVideo(briefId, preset) { return this.req("POST", `/api/exports/${briefId}/${preset}?background=1`); }
  export720(briefId) { return this.req("POST", `/api/exports/${briefId}/720p`); }
  produce(brief, quality = "preview") { return this.req("POST", "/api/produce", { brief, quality }); }
  // films: concepts to choose from, a project from one of them, and edits written as data (see app/timeline.mjs)
  filmOptions() { return this.req("GET", "/api/film/options"); }
  filmConcepts(request) { return this.req("POST", "/api/film/concepts", request); }
  createFilm({ name, film, aspects = ["16:9"], brandKitId, cta }) { return this.req("POST", "/api/projects", { name, film, aspects, brandKitId, cta }); }
  editFilm(projectId, edits, note) { return this.req("PATCH", `/api/projects/${projectId}`, { edits, note }); }
  speak(text, voice = "af_heart", tone, take) { return this.req("POST", "/api/film/voice", { text, voice, tone, take }); }
  /** Say in plain words what to change. Answers {film, aspects, cta, did, missed, notes}; nothing is saved until you save the film. */
  tellFilm({ film, prompt, scene, at, aspects, cta, useLocalModel, model }) { return this.req("POST", "/api/film/prompt", { film, prompt, scene, at, aspects, cta, useLocalModel, model }); }
  /** The whole sound of an unsaved film, mixed as a render would: {seconds, url} (url is null for a silent film). */
  filmSound({ film, aspect, brandKitId, name, cta }) { return this.req("POST", "/api/film/sound", { film, aspect, brandKitId, name, cta }); }
  livePreview({ film, aspect, brandKitId, name, cta, spoken }) { return this.req("POST", "/api/film/live", { film, aspect, brandKitId, name, cta, spoken }); }
  // flows: steps joined on the canvas, or written as data {name, steps: [{id, type, set}], links: [{from, to, input}]}
  flowSteps() { return this.req("GET", "/api/flows/steps"); }
  flows() { return this.req("GET", "/api/flows"); }
  flow(id) { return this.req("GET", `/api/flows/${id}`); }
  createFlow(flow) { return this.req("POST", "/api/flows", flow); }
  saveFlow(id, flow) { return this.req("PUT", `/api/flows/${id}`, flow); }
  /** `confirmed`: statements the owner says are true and can prove. */
  runFlow(id, { confirmed } = {}) { return this.req("POST", `/api/flows/${id}/run`, { confirmed }); }
  stopFlow(id) { return this.req("POST", `/api/flows/${id}/cancel`); }
  /** The flow once it stops running: done, waiting for a person, failed or cancelled. */
  async waitFlow(id, { intervalMs = 1500, timeoutMs = 60 * 60e3 } = {}) { for (const end = Date.now() + timeoutMs; Date.now() < end; await new Promise((r) => setTimeout(r, intervalMs))) { const f = await this.flow(id); if (f.run && f.run.status !== "running") return f; } throw new Error("timed out waiting for the flow"); }
  job(id) { return this.req("GET", `/api/jobs/${id}`); }
  cancel(id) { return this.req("POST", `/api/jobs/${id}/cancel`); }
  retry(id) { return this.req("POST", `/api/jobs/${id}/retry`); }
  async wait(id, { intervalMs = 2000, timeoutMs = 30 * 60e3 } = {}) {
    for (const end = Date.now() + timeoutMs; Date.now() < end; await new Promise((r) => setTimeout(r, intervalMs))) { const j = await this.job(id); if (["done", "failed", "cancelled"].includes(j.status)) return j; }
    throw new Error("timed out waiting for the job");
  }
  async download(file) { const r = await this.fetch(`${this.base}/files/${file}`, { headers: this.key ? { authorization: `Bearer ${this.key}` } : {} }); if (!r.ok) throw new StudioError(r.status, null); return Buffer.from(await r.arrayBuffer()); }
  // optional paid compute: show the quote to the person who pays, then pass the maximum they approved
  quote(q) { return this.req("POST", "/api/quotes", q); }
  runQuote(q) { return this.req("POST", "/api/compute", q); }
  // credits: send the buyer to `url`; ask verifyOrder() when they return (never trust the return itself)
  wallet() { return this.req("GET", "/api/wallet"); }
  checkout({ packId, email }) { return this.req("POST", "/api/credits/checkout", { packId, email }); }
  verifyOrder(reference) { return this.req("POST", `/api/credits/orders/${reference}/verify`); }
  creditHistory({ test = false, before } = {}) { return this.req("GET", `/api/credits/history?wallet=${test ? "test" : "main"}${before ? `&before=${before}` : ""}`); }
}

/** Verify a webhook. `rawBody` is the exact request text; rejects signatures older than `toleranceSeconds`. */
export function verifyWebhook(secret, rawBody, header, { toleranceSeconds = 300, now = Date.now() } = {}) {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header || "");
  if (!m || Math.abs(now / 1000 - Number(m[1])) > toleranceSeconds) return false;
  return crypto.timingSafeEqual(crypto.createHmac("sha256", secret).update(`${m[1]}.${rawBody}`).digest(), Buffer.from(m[2], "hex"));
}
