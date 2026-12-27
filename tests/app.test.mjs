// Unit + integration tests for the commercial layer: plans, retention logic, CSV import, hooks, REST API.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { applyPlan, entitlementsFor, recordUsage } from "../engine/plans.mjs";
import { weekly, refreshQueue, onboarding, parsePerformanceCsv, insights, nextActions } from "../engine/retention.mjs";
import { suggestHooks } from "../engine/hooks.mjs";
import { PKG_ROOT } from "../scripts/lib/brief.mjs";

const brief = (aspect = "9:16", hook = 1) => ({ projectId: `x-${aspect}`, aspectRatio: aspect, variant: { hook, of: 2 }, render: { fps: 30 } });

test("free plan stamps the watermark and enforces the monthly final-render cap", () => {
  const ok = applyPlan([brief()], { license: { plan: "free" }, usage: {}, quality: "final" });
  assert.ok(ok.ok);
  assert.equal(ok.briefs[0].render.watermark, "Made with Studio");
  const month = new Date().toISOString().slice(0, 7);
  const capped = applyPlan([brief()], { license: { plan: "free" }, usage: { [month]: 5 }, quality: "final" });
  assert.equal(capped.ok, false);
  const preview = applyPlan([brief()], { license: { plan: "free" }, usage: { [month]: 5 }, quality: "preview" });
  assert.ok(preview.ok, "previews are never capped");
  assert.equal(applyPlan([brief()], { license: { plan: "pro" }, usage: {}, quality: "final" }).briefs[0].render.watermark, undefined);
});

test("plan limits formats and hook variants per render; unknown plans fall back to free", () => {
  const four = ["9:16", "16:9", "1:1", "4:5"].map((a) => brief(a));
  assert.equal(applyPlan(four, { license: { plan: "free" }, usage: {}, quality: "final" }).ok, false);
  assert.ok(applyPlan(four, { license: { plan: "creator" }, usage: {}, quality: "final" }).ok);
  assert.equal(entitlementsFor({ plan: "nope" }).plan, "free");
  const u = recordUsage({}, 3);
  assert.equal(Object.values(u)[0], 3);
});

test("weekly goal and streak count only final renders", () => {
  const now = new Date("2026-12-23T12:00:00Z"); // a Wednesday
  const ev = (iso, quality = "final", count = 1) => ({ type: "render", at: iso, quality, count });
  const events = [ev("2026-12-21T09:00:00Z", "final", 3), ev("2026-12-15T09:00:00Z", "final", 3), ev("2026-12-08T09:00:00Z", "final", 1), ev("2026-12-22T09:00:00Z", "preview", 9)];
  const w = weekly({ events, settings: { weeklyGoal: 3 }, now });
  assert.equal(w.thisWeek, 3);
  assert.equal(w.streakWeeks, 2, "this week + last week; the week before missed the goal");
});

test("refresh queue lists published projects past the cadence, oldest first", () => {
  const now = new Date("2026-12-23T00:00:00Z");
  const projects = [{ id: "a", name: "A", publishedAt: "2026-12-01T00:00:00Z" }, { id: "b", name: "B", publishedAt: "2026-12-20T00:00:00Z" }, { id: "c", name: "C" }, { id: "d", name: "D", publishedAt: "2026-11-01T00:00:00Z" }];
  const q = refreshQueue({ projects, settings: { refreshDays: 14 }, now });
  assert.deepEqual(q.map((x) => x.id), ["d", "a"]);
});

test("performance CSV: platform headers recognised, rows matched to projects, winners need enough impressions", () => {
  const csv = 'Ad name,Impressions,Link clicks,Results,Amount spent (USD)\n"demo-9x16, v1",12000,264,18,"96.40"\nbanner,8000,72,3,60\ntiny,100,50,1,1\n';
  const rows = parsePerformanceCsv(csv);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].ad, "demo-9x16, v1");
  assert.equal(rows[0].spend, 96.4);
  const ins = insights({ performance: rows, projects: [{ id: "p1", briefIds: ["demo-9x16"], briefMeta: { "demo-9x16": { aspect: "9:16", angle: "pain" } } }] });
  assert.equal(ins.winners[0].projectId, "p1");
  assert.ok(!ins.winners.some((w) => w.ad === "tiny"), "100 impressions is below the minimum");
  assert.equal(ins.byAngle[0].angle, "pain");
  assert.throws(() => parsePerformanceCsv("foo,bar\n1,2"), /impressions/);
});

test("onboarding and next actions guide a new user", () => {
  const state = { brandKits: [], projects: [], events: [], performance: [], settings: { weeklyGoal: 3, refreshDays: 14 } };
  assert.equal(onboarding(state).filter((s) => s.done).length, 0);
  const acts = nextActions(state);
  assert.equal(acts[0].kind, "onboarding");
});

test("hook formulas only use the user's words", () => {
  const hooks = suggestHooks({ pain: "chasing invoices", outcome: "getting paid on time" });
  assert.ok(hooks.length >= 3);
  for (const h of hooks) assert.ok(!/\d/.test(h.lines.join(" ")), "no numbers invented");
  assert.deepEqual(suggestHooks({}), []);
});

test("REST API in an isolated workspace: health, brand kit plan limit, hooks, auth", async () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "acs-ws-"));
  const port = 43170 + Math.floor(Math.random() * 500);
  const srv = spawn(process.execPath, [path.join(PKG_ROOT, "server/index.mjs")], { env: { ...process.env, ACS_WORKSPACE: ws, ACS_PORT: String(port), ACS_API_TOKEN: "t0k" }, stdio: "pipe" });
  try {
    await new Promise((res, rej) => { srv.stdout.on("data", (d) => String(d).includes("Studio") && res()); srv.on("exit", rej); setTimeout(() => rej(new Error("server did not start")), 8000); });
    const B = `http://127.0.0.1:${port}`, H = { authorization: "Bearer t0k", "content-type": "application/json" };
    assert.equal((await fetch(`${B}/api/health`)).status, 401, "token required");
    const h = await (await fetch(`${B}/api/health`, { headers: H })).json();
    assert.equal(h.workspace, "custom");
    const k1 = await fetch(`${B}/api/brand-kits`, { method: "POST", headers: H, body: JSON.stringify({ name: "Acme", colors: ["#000000", "#FFFFFF", "#4F46E5"] }) });
    assert.equal(k1.status, 201);
    const k2 = await fetch(`${B}/api/brand-kits`, { method: "POST", headers: H, body: JSON.stringify({ name: "Second" }) });
    assert.equal(k2.status, 402, "free plan has one brand kit");
    const hooks = await (await fetch(`${B}/api/hooks/suggest`, { method: "POST", headers: H, body: JSON.stringify({ pain: "copying leads" }) })).json();
    assert.ok(hooks.length >= 1);
    const bad = await fetch(`${B}/api/uploads?name=x.exe`, { method: "POST", headers: { authorization: H.authorization }, body: "nope" });
    assert.equal(bad.status, 415);
    assert.equal((await fetch(`${B}/files/assets/user/shoots/none.png`, { headers: H })).status, 404, "a shoot can be shown in the editor"); assert.equal((await fetch(`${B}/files/assets/user/shoots/../../../package.json`, { headers: H })).status < 400, false);
    const trav = await fetch(`${B}/files/outputs/../../etc/passwd`, { headers: H });
    assert.ok([403, 404].includes(trav.status));
    assert.ok(fs.existsSync(path.join(ws, "studio-data", "brandKits.json")), "data stays in the workspace");
  } finally {
    srv.kill();
    fs.rmSync(ws, { recursive: true, force: true });
  }
});

import { fatigue } from "../engine/retention.mjs";
test("creative fatigue flags ads whose CTR fell 25%+ between the last two imports", () => {
  const h = [
    { importedAt: "2026-12-01", rows: [{ ad: "demo-9x16", impressions: 10000, clicks: 300 }, { ad: "steady", impressions: 5000, clicks: 100 }] },
    { importedAt: "2026-12-15", rows: [{ ad: "demo-9x16", impressions: 9000, clicks: 160 }, { ad: "steady", impressions: 5000, clicks: 95 }] },
  ];
  const f = fatigue({ performanceHistory: h, projects: [{ id: "p1", briefIds: ["demo-9x16"] }] });
  assert.equal(f.length, 1);
  assert.equal(f[0].projectId, "p1");
  assert.ok(f[0].change < -0.25);
  assert.deepEqual(fatigue({ performanceHistory: h.slice(0, 1) }), []);
});
