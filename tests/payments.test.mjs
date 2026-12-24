// The whole payment lifecycle against a local stand-in for Paystack (its documented calls and signatures).
// This proves our side. It does not prove Paystack's side: that needs its real test mode.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import { Ledger, USD } from "../engine/ledger.mjs";
import { Credits, LIFECYCLE } from "../engine/credits.mjs";
import { Paystack } from "../engine/paystack.mjs";
import { studio, cleanUp, workspace, refused, PNG } from "./helpers.mjs";

const KEY = "sk_test_stand_in_only", pay = new Map(), seen = [];
let fake, url;
before(async () => {
  fake = http.createServer(async (q, r) => {
    let b = ""; for await (const c of q) b += c;
    seen.push({ path: q.url, body: b });
    const out = (code, o) => { r.writeHead(code, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
    if (q.headers.authorization !== `Bearer ${KEY}`) return out(401, { status: false, message: "Invalid key" });
    if (q.url === "/transaction/initialize") { const t = JSON.parse(b); pay.set(t.reference, { id: pay.size + 1, domain: "test", status: "abandoned", reference: t.reference, amount: t.amount, currency: t.currency }); return out(200, { status: true, data: { authorization_url: `${url}/pay/${t.reference}`, access_code: "x", reference: t.reference } }); }
    const t = pay.get(q.url.split("/").pop());
    t ? out(200, { status: true, data: t }) : out(404, { status: false, message: "Transaction reference not found" });
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r)); url = `http://127.0.0.1:${fake.address().port}`;
});
after(async () => { fake.close(); await cleanUp(); });
let n = 100;
const event = (type, data, key = KEY) => { const raw = Buffer.from(JSON.stringify({ event: type, data })); return [raw, crypto.createHmac("sha512", key).update(raw).digest("hex"), ++n]; };
const make = (o = {}) => { const ledger = new Ledger(path.join(workspace(), "l.sqlite")), c = new Credits({ ledger, tenant: "t", secret: KEY, url, ...o }); c.setPack({ id: "starter", amount: 500000, currency: "NGN", micros: 3 * USD }); return { ledger, c, test: () => ledger.wallet("t#test").balance }; };
const buy = (c) => c.checkout({ packId: "starter", email: "buyer@example.com", callbackUrl: "http://127.0.0.1/payments/return" });
const paid = (ref) => Object.assign(pay.get(ref), { status: "success" });

test("test money fills only the test wallet, and only once, however the proof arrives", async () => {
  const { c, ledger, test: bal } = make(), o = await buy(c);
  assert.ok(o.url.startsWith(url) && o.test);
  assert.equal((await c.verify(o.reference)).status, "waiting"); assert.equal(bal(), 0, "coming back without paying adds nothing");
  const ev = event("charge.success", paid(o.reference));
  await Promise.all([c.verify(o.reference), c.verify(o.reference), Promise.resolve().then(() => c.webhook(...ev))]);
  c.webhook(...ev); await c.verify(o.reference); c.webhook(...event("charge.success", { ...pay.get(o.reference), id: 999 }));
  assert.equal(bal(), 3 * USD); assert.equal(ledger.wallet("t").balance, 0, "real credits are untouched");
  assert.equal(c.orders()[0].status, "credited");
});
test("a webhook first, then verify, credits once and is accepted (no endless redelivery)", async () => {
  const { c, test: bal } = make(), o = await buy(c), ev = event("charge.success", paid(o.reference));
  assert.equal(c.webhook(...ev), "applied"); assert.equal((await c.verify(o.reference)).status, "credited"); assert.equal(c.webhook(...ev), "duplicate");
  assert.equal(bal(), 3 * USD);
});
test("wrong amount, currency, signature, mode or reference adds nothing", async () => {
  const { c, test: bal } = make(), o = await buy(c), good = { ...pay.get(o.reference), status: "success" };
  for (const bad of [{ amount: 100 }, { amount: "500000" }, { currency: "GHS" }]) { assert.throws(() => c.webhook(...event("charge.success", { ...good, ...bad })), (e) => e.code === "amount_mismatch"); Object.assign(pay.get(o.reference), good, bad); await assert.rejects(c.verify(o.reference), (e) => e.code === "amount_mismatch"); }
  Object.assign(pay.get(o.reference), { ...good, domain: "live" }); await assert.rejects(c.verify(o.reference), (e) => e.code === "provider_error");
  assert.equal(c.webhook(...event("charge.success", { ...good, domain: "live" })), "ignored-live-mode");
  assert.throws(() => c.webhook(...event("charge.success", good, "sk_test_other")), (e) => e.name === "BadSignature");
  await assert.rejects(c.verify("acs-000000000000000000000000"), (e) => e.code === "unknown_order");
  await assert.rejects(c.checkout({ packId: "starter", email: "nope" }), (e) => e.code === "bad_email");
  assert.equal(bal(), 0);
});
test("a failed attempt does not close the order: paying afterwards still credits it", async () => {
  const { c, test: bal } = make(), o = await buy(c);
  c.webhook(...event("charge.failed", { ...pay.get(o.reference), status: "failed" })); Object.assign(pay.get(o.reference), { status: "failed" });
  assert.match((await c.verify(o.reference)).message, /did not go through/);
  paid(o.reference); assert.equal((await c.verify(o.reference)).status, "credited"); assert.equal(bal(), 3 * USD);
});
test("refund notices without an id, with text amounts, each count once", async () => {
  const { c, test: bal } = make(), o = await buy(c); paid(o.reference); await c.verify(o.reference);
  const r = (k) => event("refund.processed", { status: "processed", transaction_reference: o.reference, refund_reference: k, amount: "250000", currency: "NGN", domain: "test" });
  assert.equal(c.webhook(...r("A")), "applied"); assert.equal(c.webhook(...r("A")), "duplicate"); assert.equal(bal(), 1.5 * USD);
  assert.equal(c.webhook(...r("B")), "applied"); assert.equal(bal(), 0); assert.equal(c.webhook(...r("C")), "duplicate"); assert.equal(bal(), 0);
});
test("a missed webhook is made up for by asking; an unreachable Paystack is reported without the key", async () => {
  const { c, test: bal } = make(), o = await buy(c); paid(o.reference); await c.checkPending(); assert.equal(bal(), 3 * USD);
  const off = make({ url: "http://127.0.0.1:9" }).c; await assert.rejects(buy(off), (e) => e.code === "provider_error" && !e.message.includes(KEY));
  assert.throws(() => new Paystack({ key: KEY, url: "https://evil.example" }), /only point at this machine/);
});
test("a live key is refused until test mode has shown every step, and the stand-in does not count", async () => {
  const { c, ledger } = make(), o = await buy(c); paid(o.reference); await c.verify(o.reference); c.webhook(...event("charge.success", pay.get(o.reference)));
  assert.ok(c.checks().every((x) => !x.at));
  const live = (allowLive) => new Credits({ ledger, tenant: "t", secret: "sk_live_x", allowLive });
  await assert.rejects(live(true).checkout({ packId: "starter", email: "a@b.co" }), (e) => e.code === "payments_locked");
  assert.throws(() => live(true).webhook(...event("charge.success", { domain: "live" }, "sk_live_x")), (e) => e.code === "payments_locked");
  for (const k of Object.keys(LIFECYCLE)) ledger.db.prepare("INSERT INTO payment_checks VALUES(?, 'x')").run(k);
  assert.equal(live(false).problem()[0], "payments_locked"); assert.equal(live(true).problem(), null);
});
test("through the server: buy, return, spend test credits on a simulated job, read the statement; a failed job costs nothing", async () => {
  const s = await studio({ ACS_PAYMENT_SECRET: KEY, ACS_PAYSTACK_URL: url, ACS_MOCK_PROVIDERS: "1" }), { admin } = s;
  await admin.req("PUT", "/api/credits/packs", { id: "starter", amount: 500000, currency: "NGN", micros: 3 * USD });
  const reader = await s.as("reader", ["read"]); await assert.rejects(reader.checkout({ packId: "starter", email: "a@b.co" }), refused(403));
  const o = await admin.checkout({ packId: "starter", email: "buyer@example.com" });
  assert.equal(JSON.parse(seen.at(-1).body).callback_url, `${s.base}/payments/return`);
  const back = await fetch(`${s.base}/payments/return?reference=${o.reference}`, { redirect: "manual" });
  assert.equal(back.headers.get("location"), `/#/credits/${o.reference}`); assert.equal((await admin.wallet()).test.balance, 0, "the return page proves nothing");
  assert.equal((await fetch(`${s.base}/payments/return?reference=//evil.example`, { redirect: "manual" })).headers.get("location"), "/#/credits/");
  const [raw, sig] = event("charge.success", paid(o.reference)), hook = () => fetch(`${s.base}/api/payments/webhook`, { method: "POST", headers: { "x-paystack-signature": sig }, body: raw });
  const all = await Promise.all([hook(), hook(), hook(), admin.verifyOrder(o.reference), admin.verifyOrder(o.reference)]); assert.ok(all.slice(0, 3).every((r) => r.status === 200));
  let w = await admin.wallet(); assert.equal(w.test.balance, 3 * USD); assert.equal(w.balance, 0);
  assert.ok(!JSON.stringify([s.read("notifications"), await admin.req("GET", "/api/credits/orders")]).includes("buyer@"), "the email address is not kept");
  // spend them
  const up = await admin.upload("a.png", PNG), pr = await admin.createProject({ name: "Paid", inputs: [up.path], aspects: ["1:1"], durations: [15] });
  const mock = (await admin.req("GET", "/api/providers")).find((p) => p.simulated).id;
  await admin.req("POST", `/api/providers/${mock}/approve`, { monthlyCap: 50 * USD });
  const q = await admin.quote({ projectId: pr.id, briefId: pr.briefIds[0], provider: mock });
  const r = await admin.runQuote({ projectId: pr.id, briefId: pr.briefIds[0], provider: mock, quoteId: q.id, maxAuthorised: q.estimate, idempotencyKey: "one" });
  w = await admin.wallet(); assert.equal(3 * USD - w.test.balance, r.reservation.committed); assert.equal(w.test.held, 0);
  const h = await admin.creditHistory({ test: true });
  assert.equal(h.items[0].balance, w.test.balance, "the statement ends at the wallet's balance"); assert.equal(h.items.reduce((a, i) => a + i.change, 0), w.test.balance);
  assert.deepEqual(h.items.map((i) => i.kind).reverse().slice(0, 3), ["topup", "reserve", "commit"]);
  assert.equal((await admin.creditHistory({ test: true, before: h.items[0].id })).items.length, h.items.length - 1);
  // a crash while credits were held: they are back after the restart, and the statement says why
  const q2 = await admin.quote({ projectId: pr.id, briefId: pr.briefIds[0], provider: mock });
  await s.stop("SIGKILL");
  const L = new Ledger(path.join(s.ws, "studio-data", "ledger.sqlite")); L.reserve({ quoteId: q2.id, maxAuthorised: q2.estimate, idemKey: "default:lost", jobId: pr.briefIds[0] }); L.close();
  s.edit("jobs", (js) => [...js, { id: "job_lost", kind: "cloud", lane: "cloud", status: "running", attempt: 1, projectId: pr.id, args: { idemKey: "default:lost" } }]);
  const again = await studio({ ACS_PAYMENT_SECRET: KEY, ACS_PAYSTACK_URL: url, ACS_MOCK_PROVIDERS: "1" }, s.ws);
  assert.deepEqual((await again.admin.wallet()).test, { balance: w.test.balance, held: 0, available: w.test.balance });
  assert.match((await again.admin.creditHistory({ test: true })).items[0].text, /interrupted/);
  assert.equal((await again.admin.job("job_lost")).status, "failed"); await assert.rejects(again.admin.retry("job_lost"), refused(409, /new quote/));
});
