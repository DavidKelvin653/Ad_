// Phase C: spend ledger, budget guards, provider policy. All costs here are SIMULATED.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { Ledger, USD } from "../engine/ledger.mjs";
import { Compute } from "../engine/compute.mjs";
import { mockProvider, httpWorker, redact } from "../engine/providers.mjs";

process.env.ACS_MOCK_PROVIDERS = "1";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "acs-ledger-"));
function setup({ approve = true, cap = 1000 * USD } = {}) {
  const dir = tmp(), ledger = new Ledger(path.join(dir, "l.sqlite"));
  ledger.registerProvider({ id: "p", category: "render" });
  if (approve) ledger.approveProvider("p", { approvedBy: "admin", monthlyCap: cap });
  return { dir, ledger, q: (estimate, tenant = "t1") => ledger.quote({ tenant, provider: "p", category: "render", estimate }).id, done: () => { ledger.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}
const code = (c) => (e) => e.code === c;
const brief = { projectId: "x-16x9", durationSeconds: 20 };

test("default deployment: an unapproved provider cannot reserve anything", () => {
  const s = setup({ approve: false });
  assert.throws(() => s.ledger.reserve({ quoteId: s.q(USD), maxAuthorised: USD, idemKey: "a", funding: "owner" }), code("provider_not_approved"));
  assert.throws(() => s.ledger.approveProvider("p", { monthlyCap: USD }), code("approval_required"));
  s.done();
});

test("owner budget counts in-flight holds, caps total and category, and alerts at 50/80/95%", () => {
  const s = setup();
  const r = (n, k) => s.ledger.reserve({ quoteId: s.q(n * USD), maxAuthorised: n * USD, idemKey: k, funding: "owner" });
  r(39, "a");
  assert.throws(() => r(2, "b"), (e) => e.code === "budget_exceeded" && e.scope === "render"); // $40 render cap, nothing committed yet
  s.ledger.setCap("render", 200 * USD);
  r(12, "c"); r(30, "d"); r(15, "e"); // 96 of 100 held
  assert.deepEqual(s.ledger.status().alerts.map((a) => a.level).sort(), [0.5, 0.8, 0.95]);
  assert.throws(() => r(5, "f"), (e) => e.code === "budget_exceeded" && e.scope === "total");
  assert.equal(s.ledger.status().remaining, 4 * USD);
  s.done();
});

test("customer wallets: prepaid only, separate from the owner budget, verified and idempotent top-ups", () => {
  const s = setup();
  assert.throws(() => s.ledger.topUp("t1", USD, { ref: "pay1" }), code("unverified_payment"));
  s.ledger.topUp("t1", 2 * USD, { ref: "pay1", verified: true });
  assert.equal(s.ledger.topUp("t1", 2 * USD, { ref: "pay1", verified: true }).balance, 2 * USD, "replayed payment credits once");
  const h = s.ledger.reserve({ quoteId: s.q(USD), maxAuthorised: 1.5 * USD, idemKey: "a" });
  assert.throws(() => s.ledger.reserve({ quoteId: s.q(USD), maxAuthorised: USD, idemKey: "b" }), code("insufficient_credits"));
  assert.throws(() => s.ledger.reserve({ quoteId: s.q(USD, "t2"), maxAuthorised: USD, idemKey: "c" }), code("insufficient_credits"), "another tenant cannot use t1's money");
  s.ledger.commit(h.id, 0.9 * USD);
  s.ledger.commit(h.id, 0.9 * USD); // repeated settlement is harmless
  assert.deepEqual(s.ledger.wallet("t1"), { balance: 1.1 * USD, held: 0, available: 1.1 * USD });
  assert.equal(s.ledger.status().projected, 0, "customer money is not owner spend");
  s.done();
});

test("a customer never pays above the approved maximum; the overrun is the operator's discrepancy", () => {
  const s = setup();
  s.ledger.topUp("t1", 10 * USD, { ref: "p", verified: true });
  const h = s.ledger.reserve({ quoteId: s.q(USD), maxAuthorised: USD, idemKey: "a" });
  assert.equal(s.ledger.commit(h.id, 4 * USD).committed, USD);
  assert.equal(s.ledger.wallet("t1").balance, 9 * USD);
  assert.equal(s.ledger.status().committed, 3 * USD);
  s.done();
});

test("delayed billing: holds keep protecting the budget, and invoices are reconciled", () => {
  const s = setup();
  const h = s.ledger.reserve({ quoteId: s.q(30 * USD), maxAuthorised: 30 * USD, idemKey: "a", funding: "owner" });
  assert.throws(() => s.ledger.reserve({ quoteId: s.q(20 * USD), maxAuthorised: 20 * USD, idemKey: "b", funding: "owner" }), code("budget_exceeded"));
  s.ledger.commit(h.id, 10 * USD);
  const per = s.ledger.status().period;
  assert.deepEqual([s.ledger.reconcile({ provider: "p", period: per, invoiced: 12 * USD }).difference, s.ledger.status().committed], [2 * USD, 12 * USD]);
  s.done();
});

test("40 reservations raced by 4 separate processes never exceed the cap", async () => {
  const s = setup();
  s.ledger.setCap("render", 100 * USD);
  const ids = Array.from({ length: 40 }, () => s.q(7 * USD));
  const mod = new URL("../engine/ledger.mjs", import.meta.url).href;
  const run = (w) => new Promise((res, rej) => {
    const src = `const {Ledger,USD}=await import(${JSON.stringify(mod)});const l=new Ledger(${JSON.stringify(path.join(s.dir, "l.sqlite"))});let ok=0;const other=[];
      for(const [i,q] of ${JSON.stringify(ids)}.entries()) if(i%4===${w}) try{l.reserve({quoteId:q,maxAuthorised:7*USD,idemKey:"r"+i,funding:"owner"});ok++}catch(e){if(e.code!=="budget_exceeded")other.push(e.message)}
      console.log(JSON.stringify({ok,other}));l.close();`;
    const c = spawn(process.execPath, ["--no-warnings", "--input-type=module", "-e", src]);
    let o = "", err = ""; c.stdout.on("data", (d) => (o += d)); c.stderr.on("data", (d) => (err += d)); c.on("close", () => { try { res(JSON.parse(o)); } catch { rej(new Error(err)); } });
  });
  const rs = await Promise.all([0, 1, 2, 3].map(run));
  assert.deepEqual(rs.flatMap((r) => r.other), []);
  assert.equal(rs.reduce((a, r) => a + r.ok, 0), 14, "14 × $7 = $98 fits under $100, a 15th does not");
  assert.equal(s.ledger.status().held, 98 * USD);
  s.done();
});

function compute(script, limits) {
  const dir = tmp(), ledger = new Ledger(path.join(dir, "l.sqlite")), mock = mockProvider({ script });
  const c = new Compute({ ledger, providers: [mock], limits });
  ledger.approveProvider("mock-gpu", { approvedBy: "admin", monthlyCap: 50 * USD });
  ledger.topUp("t1", 5 * USD, { ref: "p", verified: true });
  const quote = c.quote({ brief, provider: "mock-gpu", tenant: "t1" });
  return { c, ledger, mock, quote, go: (o = {}) => c.run({ quote, brief, maxAuthorised: quote.estimate, idemKey: "job1", ...o }), done: () => { ledger.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("duplicate requests run and charge once, concurrently and afterwards", async () => {
  const s = compute(["ok"]);
  const [a, b] = await Promise.all([s.go(), s.go()]);
  const again = await s.go();
  assert.equal(s.mock.calls.length, 1);
  assert.equal(a.reservation.id, b.reservation.id);
  assert.equal(again.duplicate, true);
  assert.equal(s.ledger.wallet("t1").balance, 5 * USD - a.reservation.committed);
  assert.equal(a.simulated, true);
  s.done();
});

test("failed jobs: bounded retries, customer refunded, provider's charge counted as owner cost", async () => {
  const s = compute(["fail-billed"]);
  const r = await s.go();
  assert.equal(r.status, "failed");
  assert.equal(s.mock.calls.length, 2);
  assert.deepEqual(s.ledger.wallet("t1"), { balance: 5 * USD, held: 0, available: 5 * USD });
  assert.equal(s.ledger.status().committed, 2 * Math.round(s.quote.estimate / 2));
  s.done();
});

test("a retry that succeeds charges the customer once and keeps the failed attempt on the books", async () => {
  const s = compute(["fail-billed", "ok"]);
  const r = await s.go();
  assert.equal(r.status, "committed");
  assert.equal(s.ledger.wallet("t1").balance, 5 * USD - Math.round(s.quote.estimate * 0.8));
  assert.equal(s.ledger.status().committed, Math.round(s.quote.estimate / 2));
  s.done();
});

test("cancelling a runaway job releases the hold without retrying", async () => {
  const s = compute(["hang"]);
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 50);
  assert.equal((await s.go({ signal: ac.signal })).status, "cancelled");
  assert.equal(s.mock.calls.length, 1);
  assert.equal(s.ledger.wallet("t1").held, 0);
  s.done();
});

test("a changed project or an approval below the estimate is refused before any work", async () => {
  const s = compute(["ok"]);
  await assert.rejects(s.go({ brief: { ...brief, durationSeconds: 60 } }), code("quote_mismatch"));
  await assert.rejects(s.go({ maxAuthorised: s.quote.estimate - 1 }), code("under_authorised"));
  assert.equal(s.mock.calls.length, 0);
  s.done();
});

test("HTTP worker: local-only blocks remote hosts; a loopback worker is billed by reported seconds; tokens are redacted", async () => {
  delete process.env.ACS_LOCAL_ONLY;
  assert.match(httpWorker({ url: "https://gpu.example", token: "tok_secret_1", usdPerSecond: 0.001 }).available().reason, /local-only/);
  assert.match(httpWorker({ url: "http://gpu.example", token: "t", usdPerSecond: 0.001 }).available().reason, /https/);
  let seen, fail = false;
  const srv = http.createServer((q, r) => { seen = q.headers; q.resume(); q.on("end", () => { r.writeHead(fail ? 500 : 200, { "x-billed-seconds": "42" }); r.end(fail ? `bad ${q.headers.authorization}` : "video"); }); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const dir = tmp(), w = httpWorker({ url: `http://127.0.0.1:${srv.address().port}`, token: "tok_secret_1", usdPerSecond: 0.001, outDir: dir });
  assert.equal(w.available().ok, true);
  const job = { id: "j", brief, quality: "final", durationSeconds: 20, maxSeconds: 60 };
  const out = await w.run(job, { idemKey: "k:1" });
  assert.equal(out.actual, 42000);
  assert.equal(seen["idempotency-key"], "k:1");
  fail = true;
  await assert.rejects(w.run(job, { idemKey: "k:2" }), (e) => e.providerCost === 42000 && !e.message.includes("tok_secret_1"));
  srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  process.env.X_API_KEY = "supersecretvalue";
  assert.ok(!redact("key supersecretvalue ?token=abc123").match(/supersecretvalue|abc123/));
  delete process.env.X_API_KEY;
});
