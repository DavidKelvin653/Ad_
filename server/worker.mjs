#!/usr/bin/env node
// Reference on-demand render worker for the HTTP worker adapter (contract: docs/COST_ARCHITECTURE.md).
//   ACS_WORKER_TOKEN=… ACS_WORKSPACE=/data/worker npm run worker     (127.0.0.1:4400 by default)
// One render at a time; stops the render when the caller disconnects or the limit passes, and exits after
// ACS_WORKER_IDLE_SECONDS without work so an on-demand machine can scale to zero. Put TLS in front of it.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT } from "../engine/index.mjs";
import { produceInThread } from "../engine/render-thread.mjs";

const token = process.env.ACS_WORKER_TOKEN, port = Number(process.env.ACS_WORKER_PORT || 4400), idle = Number(process.env.ACS_WORKER_IDLE_SECONDS || 0);
if (!token || token.length < 16) { console.error("ACS_WORKER_TOKEN (16+ characters) is required"); process.exit(2); }
const h = (s) => crypto.createHash("sha256").update(s || "").digest();
let busy = false, last = Date.now();
const done = new Map(); // idempotency-key -> {file, seconds}: a repeated request is answered, not rendered or billed again

export const worker = http.createServer(async (req, res) => {
  const reply = (c, m, s) => { if (!res.headersSent) { res.writeHead(c, { "content-type": "application/json", ...(s != null ? { "x-billed-seconds": s.toFixed(3) } : {}) }); res.end(JSON.stringify({ error: m })); } };
  if (!crypto.timingSafeEqual(h(req.headers.authorization), h(`Bearer ${token}`))) return reply(401, "unauthorised");
  if (req.method !== "POST" || req.url !== "/render") return reply(404, "not found");
  const key = req.headers["idempotency-key"];
  if (!key) return reply(400, "idempotency-key is required");
  const send = (r) => { res.writeHead(200, { "content-type": "video/mp4", "x-billed-seconds": r.seconds.toFixed(3) }); fs.createReadStream(r.file).pipe(res); };
  if (done.has(key) && fs.existsSync(done.get(key).file)) return send(done.get(key));
  if (busy) return reply(429, "busy");
  busy = true;
  const t0 = Date.now(), ac = new AbortController(), secs = () => (Date.now() - t0) / 1000;
  res.on("close", () => { if (!res.writableEnded) ac.abort(); });
  try {
    const chunks = []; let n = 0;
    for await (const c of req) { if ((n += c.length) > 200e6) return reply(413, "too large", 0); chunks.push(c); }
    const { brief, quality, maxSeconds, assets = [] } = JSON.parse(Buffer.concat(chunks));
    const base = path.join(ROOT, "assets") + path.sep;
    for (const a of assets) {
      const f = path.resolve(ROOT, a.path);
      if (!f.startsWith(base)) return reply(400, "assets must be under assets/", 0);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, Buffer.from(a.data, "base64"));
    }
    const r = await produceInThread(brief, { quality: quality === "preview" ? "preview" : "final", signal: ac.signal, timeoutMs: Math.min(Number(maxSeconds) || 900, 900) * 1000 });
    if (!r.pass) return reply(500, "quality checks failed", secs());
    const out = { file: path.join(ROOT, r.video), seconds: secs() };
    done.set(key, out); send(out);
  } catch (e) { reply(e.problems ? 400 : 500, String(e.message).slice(0, 300), secs()); }
  finally { busy = false; last = Date.now(); }
});
worker.listen(port, process.env.ACS_WORKER_HOST || "127.0.0.1", () => console.log(`worker on ${port}`));
if (idle) setInterval(() => { if (!busy && Date.now() - last > idle * 1000) process.exit(0); }, 1000).unref();
