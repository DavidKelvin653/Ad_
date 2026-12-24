// Holes found in the security review of 24 December 2026, kept closed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { studio, cleanUp, refused, PNG } from "./helpers.mjs";
import { Ledger } from "../engine/ledger.mjs";
import { Compute } from "../engine/compute.mjs";

let s, admin, editor;
before(async () => { s = await studio(); admin = s.admin; editor = await s.as("editor", ["read", "render"]); });
after(cleanUp);
const raw = (projectId, hook = "Hello") => ({ projectId, category: "motion-graphics", brand: { name: "A", colors: ["#111111", "#ffffff", "#3355ff"] }, hook, cta: { text: "Go" }, durationSeconds: 8, aspectRatio: "1:1", verifiedClaims: ["One", "Two"], content: { hook: { lines: [hook] }, problem: { title: "P", points: ["x"] }, solution: { line: "S" }, benefits: [{ title: "One" }, { title: "Two" }] } });

test("settings accept only what they mean, and pages cannot run injected scripts", async () => {
  for (const b of [{ weeklyGoal: "<img src=x onerror=alert(1)>" }, { weeklyGoal: 0 }, { refreshDays: "3" }, { productName: {} }, { autoRefresh: "yes" }]) await assert.rejects(editor.req("PUT", "/api/settings", b), refused(400));
  assert.equal((await editor.req("PUT", "/api/settings", { weeklyGoal: 5 })).weeklyGoal, 5);
  const csp = (await fetch(`${s.base}/`)).headers.get("content-security-policy"); assert.match(csp, /script-src 'self';/);
});
test("a raw brief cannot replace the video of a project", async () => {
  const up = await editor.upload("a.png", PNG), pr = await editor.createProject({ name: "Real", inputs: [up.path], aspects: ["1:1"], durations: [15] });
  await assert.rejects(editor.req("POST", "/api/produce", { quality: "preview", brief: raw(pr.briefIds[0]) }), refused(409, /belongs to a project/));
});
test("retrying an old job does not get around approval", async () => {
  const { id } = await editor.req("POST", "/api/produce", { quality: "final", brief: raw("loose-one") });
  await editor.cancel(id); await editor.wait(id, { intervalMs: 100 });
  await admin.req("PUT", "/api/settings", { requireApproval: true });
  await assert.rejects(editor.retry(id), refused(409, /requires approval/));
  await admin.req("PUT", "/api/settings", { requireApproval: false });
});
test("a quote only ever runs the provider it was made for, and test credits never reach a real one", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acs-sec-")); let ran = 0;
  const p = (id, simulated) => ({ id, category: "gpu", simulated, remote: false, available: () => ({ ok: true }), price: () => ({ estimate: 50000, breakdown: {} }), run: async () => { ran++; return { file: null, actual: 50000 }; } });
  const ledger = new Ledger(path.join(dir, "l.sqlite")), c = new Compute({ ledger, providers: [p("mock", true), p("real", false)] }), brief = raw("x-1");
  for (const id of ["mock", "real"]) ledger.approveProvider(id, { approvedBy: "t", monthlyCap: 5e6 });
  ledger.topUp("t#test", 5e6, { ref: "r1", verified: true });
  const q = c.quote({ brief, provider: "mock", tenant: "t#test" });
  await assert.rejects(c.run({ quote: { id: q.id, provider: "real" }, brief, maxAuthorised: 100000, idemKey: "a" }), (e) => e.code === "quote_mismatch");
  const q2 = c.quote({ brief, provider: "real", tenant: "t#test" });
  await assert.rejects(c.run({ quote: { id: q2.id }, brief, maxAuthorised: 100000, idemKey: "b" }), (e) => e.code === "quote_mismatch");
  assert.equal(ran, 0); assert.equal(ledger.wallet("t#test").available, 5e6);
  fs.rmSync(dir, { recursive: true, force: true });
});
