// Phase D: scoped keys, protected files, webhooks, SDK, retention, tenant isolation, and an end-to-end worker job.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { PKG_ROOT } from "../scripts/lib/brief.mjs";
import { Studio, verifyWebhook } from "../sdk/client.mjs";
import { cleanup } from "../engine/cleanup.mjs";
import { USD } from "../engine/ledger.mjs";

const MASTER = "master-token-for-tests", WT = "worker-token-for-tests", kids = [], dirs = [];
const ws = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "acs-p-")); dirs.push(d); return d; };
const port = () => 20000 + Math.floor(Math.random() * 20000);
async function start(file, env, ready) {
  const c = spawn(process.execPath, ["--no-warnings", path.join(PKG_ROOT, file)], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  kids.push(c);
  let log = "";
  await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error(`no start: ${log}`)), 15000); for (const s of [c.stdout, c.stderr]) s.on("data", (d) => { log += d; if (log.includes(ready)) { clearTimeout(t); res(); } }); c.on("exit", (code) => rej(new Error(`exit ${code}: ${log}`))); });
  return c;
}
const PNG = fs.readFileSync(path.join(PKG_ROOT, "assets/demo/ledgerly-dashboard.png"));
let base, admin, serverWs, workerPort;
before(async () => {
  serverWs = ws(); workerPort = port(); const p = port(); base = `http://127.0.0.1:${p}`;
  await start("server/worker.mjs", { ACS_WORKER_TOKEN: WT, ACS_WORKER_PORT: String(workerPort), ACS_WORKSPACE: ws() }, "worker on");
  await start("server/index.mjs", { ACS_API_TOKEN: MASTER, ACS_PORT: String(p), ACS_WORKSPACE: serverWs, ACS_WORKER_URL: `http://127.0.0.1:${workerPort}`, ACS_WORKER_TOKEN: WT, ACS_WORKER_USD_PER_SECOND: "0.0004" }, "Studio");
  admin = new Studio({ baseUrl: base, apiKey: MASTER });
});
after(() => { kids.forEach((k) => k.kill()); dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })); });
const status = (s) => (e) => e.status === s;

test("scoped keys: least privilege, hashed at rest, revocable; files need a credential too", async () => {
  const k = await admin.req("POST", "/api/keys", { name: "torchgrowth", scopes: ["read"] });
  const ro = new Studio({ baseUrl: base, apiKey: k.secret });
  assert.deepEqual((await ro.me()).scopes, ["read"]);
  await assert.rejects(ro.upload("a.png", PNG), status(403));
  await assert.rejects(ro.req("GET", "/api/budget"), status(403));
  assert.ok(!fs.readFileSync(path.join(serverWs, "studio-data/apiKeys.json"), "utf8").includes(k.secret));
  assert.ok(!JSON.stringify(await admin.req("GET", "/api/keys")).includes("hash"));
  const up = await admin.upload("a.png", PNG);
  assert.equal((await fetch(`${base}/files/${up.path}`)).status, 401, "uploads are not public");
  assert.equal((await ro.download(up.path)).length, PNG.length);
  await admin.req("DELETE", `/api/keys/${k.id}`);
  await assert.rejects(ro.me(), status(401));
});

test("browser sessions use an HttpOnly cookie; cross-site and rebinding requests are refused", async () => {
  const r = await fetch(`${base}/api/session`, { method: "POST", body: JSON.stringify({ token: MASTER }) });
  const cookie = r.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly; SameSite=Strict/);
  assert.ok(!cookie.includes(MASTER));
  assert.equal((await fetch(`${base}/api/me`, { headers: { cookie: cookie.split(";")[0] } })).status, 200);
  assert.equal((await fetch(`${base}/api/session`, { method: "POST", body: JSON.stringify({ token: "nope" }) })).status, 401);
  assert.equal((await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${MASTER}`, origin: "https://evil.example" } })).status, 403);
  const code = await new Promise((res) => http.get(`${base}/api/me`, { headers: { host: "evil.example", authorization: `Bearer ${MASTER}` } }, (x) => res(x.statusCode)));
  assert.equal(code, 403);
});

test("the server refuses to listen beyond this machine without a token", async () => {
  await assert.rejects(start("server/index.mjs", { ACS_API_TOKEN: "", ACS_HOST: "0.0.0.0", ACS_PORT: String(port()), ACS_WORKSPACE: ws() }, "Studio"), /Refusing to listen/);
});

test("two tenants (workspaces) cannot see each other's projects, wallet or keys", async () => {
  const p = port();
  await start("server/index.mjs", { ACS_API_TOKEN: "other-master-token", ACS_PORT: String(p), ACS_WORKSPACE: ws() }, "Studio");
  const other = new Studio({ baseUrl: `http://127.0.0.1:${p}`, apiKey: "other-master-token" });
  await admin.req("POST", "/api/wallet/topup", { micros: USD, paymentRef: "pay-iso", verified: true });
  assert.equal((await other.req("GET", "/api/wallet")).balance, 0);
  await assert.rejects(new Studio({ baseUrl: `http://127.0.0.1:${p}`, apiKey: MASTER }).me(), status(401));
});

test("retention removes only old previews and caches, never originals or finals; dry run by default", () => {
  const d = ws(), old = new Date(Date.now() - 40 * 86400000);
  const put = (f, aged = true) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, "x"); if (aged) fs.utimesSync(p, old, old); return p; };
  const orig = put("assets/user/rec.mp4"), fin = put("outputs/a/ad.mp4"), prev = put("outputs/a/preview.mp4"), fresh = put("outputs/b/preview.mp4", false), seg = put(".cache/scenes/default/k.mp4");
  assert.equal(cleanup({ days: 30, root: d }).files, 2);
  assert.ok(fs.existsSync(prev), "dry run removes nothing");
  cleanup({ days: 30, root: d, dryRun: false });
  assert.deepEqual([orig, fin, prev, fresh, seg].map((f) => fs.existsSync(f)), [true, true, false, true, false]);
  assert.throws(() => cleanup({ days: 0, root: d }));
});

test("webhooks: signed, verifiable, and remote targets are blocked in local-only mode", async () => {
  await assert.rejects(admin.req("POST", "/api/webhooks", { url: "https://hooks.example/x" }), (e) => /local-only/.test(e.message));
  const got = [];
  const srv = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => { got.push({ b, sig: q.headers["x-acs-signature"] }); r.end(); }); });
  srv.unref();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const hook = await admin.req("POST", "/api/webhooks", { url: `http://127.0.0.1:${srv.address().port}/`, events: ["job.done", "job.failed", "job.cancelled"] });
  const up = await admin.upload("a.png", PNG);
  const pr = await admin.createProject({ name: "Hook", inputs: [up.path], aspects: ["1:1"], durations: [15] });
  const j = await admin.render(pr.id);
  // the server keeps answering while the render works through its blocking steps
  let slowest = 0;
  for (const end = Date.now() + 9000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) { const t = Date.now(); assert.equal((await admin.job(j.id)).status, "running"); slowest = Math.max(slowest, Date.now() - t); }
  assert.ok(slowest < 1500, `slowest answer ${slowest} ms`);
  await admin.cancel(j.id);
  assert.equal((await admin.wait(j.id, { intervalMs: 300, timeoutMs: 60000 })).status, "cancelled");
  for (let i = 0; i < 50 && !got.length; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(JSON.parse(got[0].b).event, "job.cancelled");
  assert.ok(verifyWebhook(hook.secret, got[0].b, got[0].sig));
  assert.ok(!verifyWebhook(hook.secret, got[0].b + " ", got[0].sig), "tampering is detected");
  assert.ok(!verifyWebhook(hook.secret, got[0].b, got[0].sig, { now: Date.now() + 3600e3 }), "replays expire");
  srv.close();
});

test("end to end: quote → approval → hold → real worker render → QC → settle", { timeout: 300000 }, async () => {
  const up = await admin.upload("a.png", PNG);
  const pr = await admin.createProject({ name: "Worker job", inputs: [up.path], aspects: ["1:1"], durations: [15] });
  const q = await admin.quote({ projectId: pr.id, briefId: pr.briefIds[0], provider: "http-worker" });
  const ask = { projectId: pr.id, briefId: pr.briefIds[0], provider: "http-worker", quoteId: q.id, maxAuthorised: q.estimate * 3, idempotencyKey: "e2e-1" };
  await assert.rejects(admin.runQuote(ask), (e) => e.code === "provider_not_approved");
  await admin.req("POST", "/api/providers/http-worker/approve", { monthlyCap: 5 * USD });
  await admin.req("POST", "/api/wallet/topup", { micros: USD, paymentRef: "pay-e2e", verified: true });
  const w0 = await admin.req("GET", "/api/wallet");
  const r = await admin.runQuote(ask);
  assert.equal(r.status, "committed");
  assert.equal(r.simulated, false);
  const w1 = await admin.req("GET", "/api/wallet");
  assert.equal(w0.balance - w1.balance, r.reservation.committed);
  assert.ok(r.reservation.committed > 0 && r.reservation.committed <= ask.maxAuthorised);
  assert.equal(w1.held, 0);
  assert.ok((await admin.download(r.file)).length > 100000);
  assert.equal((await admin.runQuote(ask)).duplicate, true, "a repeated request is not billed again");
  assert.equal((await admin.req("GET", "/api/wallet")).balance, w1.balance);
});
