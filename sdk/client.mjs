// Studio SDK: a small client for server-side apps (TorchGrowth, Learnova, Fashion IQ, TalkLift…). No dependencies;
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
  export720(briefId) { return this.req("POST", `/api/exports/${briefId}/720p`); }
  produce(brief, quality = "preview") { return this.req("POST", "/api/produce", { brief, quality }); }
  job(id) { return this.req("GET", `/api/jobs/${id}`); }
  cancel(id) { return this.req("POST", `/api/jobs/${id}/cancel`); }
  async wait(id, { intervalMs = 2000, timeoutMs = 30 * 60e3 } = {}) {
    for (const end = Date.now() + timeoutMs; Date.now() < end; await new Promise((r) => setTimeout(r, intervalMs))) { const j = await this.job(id); if (["done", "failed", "cancelled"].includes(j.status)) return j; }
    throw new Error("timed out waiting for the job");
  }
  async download(file) { const r = await this.fetch(`${this.base}/files/${file}`, { headers: this.key ? { authorization: `Bearer ${this.key}` } : {} }); if (!r.ok) throw new StudioError(r.status, null); return Buffer.from(await r.arrayBuffer()); }
  // optional paid compute: show the quote to the person who pays, then pass the maximum they approved
  quote(q) { return this.req("POST", "/api/quotes", q); }
  runQuote(q) { return this.req("POST", "/api/compute", q); }
}

/** Verify a webhook. `rawBody` is the exact request text; rejects signatures older than `toleranceSeconds`. */
export function verifyWebhook(secret, rawBody, header, { toleranceSeconds = 300, now = Date.now() } = {}) {
  const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header || "");
  if (!m || Math.abs(now / 1000 - Number(m[1])) > toleranceSeconds) return false;
  return crypto.timingSafeEqual(crypto.createHmac("sha256", secret).update(`${m[1]}.${rawBody}`).digest(), Buffer.from(m[2], "hex"));
}
