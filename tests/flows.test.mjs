// Flows: steps joined on a canvas, run in order with the studio's own rules; what did not change is not made again.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright-core";
import { cleanFlow, missing, order, runFlow, STARTERS, STEPS } from "../engine/flows.mjs";
import { studio, cleanUp, refused, until } from "./helpers.mjs";

const step = (id, type, set = {}) => ({ id, type, set }), link = (from, to, input) => ({ from, to, input });
const IDEA = { name: "Nordlys flask", pain: "cold coffee by noon", outcome: "warm drinks all day", points: "Amber seal\nSteel inner wall", seconds: 12 };
test("a flow is checked before it is kept: known steps, fitting links, no circles, nothing unknown", () => {
  for (const s of Object.values(STARTERS)) assert.equal(cleanFlow(s).steps.length, s.steps.length);
  const f = cleanFlow({ name: "x", steps: [step("n1", "idea", { ...IDEA, evil: "<script>" }), step("n2", "concept")], links: [link("n1", "n2", "idea")], extra: 1 }); assert.deepEqual([f.steps[0].set.evil, f.extra, f.steps[1].set.style], [undefined, undefined, "best"]);
  const bad = (steps, links, re) => assert.throws(() => cleanFlow({ steps, links }), re);
  bad([], [], /1 to 40/); bad([step("n1", "constructor")], [], /unknown step/); bad([step("<b>", "idea")], [], /own id/); bad([step("n1", "idea"), step("n1", "idea")], [], /own id/); bad([step("n1", "idea", { seconds: 999 })], [], /8 to 180/); bad([step("n1", "preview", { aspects: ["2:1"] })], [], /not right/);
  bad([step("n1", "idea"), step("n2", "voice")], [link("n1", "n2", "film")], /cannot be joined/); bad([step("n1", "idea"), step("n2", "concept")], [link("n1", "n2", "toString")], /joins two steps/); bad([step("n1", "idea"), step("n2", "idea"), step("n3", "concept")], [link("n1", "n3", "idea"), link("n2", "n3", "idea")], /only one/);
  bad([step("n1", "music"), step("n2", "voice")], [link("n1", "n2", "film"), link("n2", "n1", "film")], /circle/);
  assert.deepEqual(missing(cleanFlow({ steps: [step("n1", "idea"), step("n2", "concept")], links: [] })).map((m) => m.id), ["n1", "n2"]); assert.deepEqual(order({ steps: [step("n2", "concept"), step("n1", "idea")], links: [link("n1", "n2", "idea")] }).map((s) => s.id), ["n1", "n2"]);
});

/** A small studio in memory: enough of the endpoints for a whole flow, and a list of what was asked. */
function fake() {
  const log = [], st = { approved: false, version: 0, seen: 0, quality: null, exported: false }, film = { look: "aurora", scenes: [{ id: "a", type: "title", dur: 4, lines: ["Hello"] }, { id: "z", type: "cta", dur: 4 }] };
  const call = async (m, url, b) => {
    log.push(`${m} ${url}${b?.quality ? ` ${b.quality}` : ""}`);
    if (url === "/api/film/concepts") return { concepts: [{ id: "story", title: "Story", film }] }; if (url === "/api/film/voice") return { seconds: 3 };
    if (url === "/api/projects") { st.version = 1; return { id: "p1", briefIds: ["v1"] }; } if (m === "PATCH") { st.version++; st.approved = false; return { id: "p1", briefIds: ["v1"] }; }
    if (/render$/.test(url)) { st.seen = st.version; st.quality = b.quality; return { id: `j-${b.quality}` }; } if (m === "POST" && /^\/api\/exports/.test(url)) { st.exported = true; return { id: "j-export" }; }
    if (/^\/api\/exports/.test(url)) return [{ preset: "tiktok", problem: null, ready: st.exported ? { file: "outputs/v1/tiktok.mp4" } : null }];
    if (url === "/api/projects/p1") return { id: "p1", briefIds: ["v1"], renders: { v1: { quality: st.quality } }, exports: { v1: [{ ready: st.exported ? { file: "outputs/v1/tiktok.mp4" } : null }] }, approvalState: { approved: st.approved, previews: st.seen === st.version ? null : "render again" } };
    throw Object.assign(new Error(`not found ${url}`), { status: 404 });
  };
  const results = {}, go = (flow, o = {}) => { log.length = 0; return runFlow(flow, { results: structuredClone(results), call, wait: async () => ({ status: "done" }), onChange: (id, p) => (results[id] = { ...results[id], ...p }), ...o }); };
  return { log, st, call, results, go, states: (f) => f.steps.map((s) => results[s.id].status).join(" ") };
}
const full = (set = {}) => { const f = cleanFlow(STARTERS.ad); f.steps[0].set = { ...IDEA, ...set }; return f; };
test("a flow waits for approval, goes on after it, and makes only what changed again", async () => {
  const w = fake(), f = full();
  assert.equal(await w.go(f), "waiting"); assert.equal(w.states(f), "done done done done waiting blocked blocked"); assert.ok(!w.log.some((x) => /final/.test(x)), "no final video before a yes");
  w.st.approved = true; assert.equal(await w.go(f), "done"); assert.ok(!w.log.some((x) => /concepts|voice|preview/.test(x)), w.log.join()); assert.equal(w.log.filter((x) => /final$/.test(x)).length, 1); assert.deepEqual(w.results.n7.out.files, ["outputs/v1/tiktok.mp4"]);
  assert.equal(await w.go(f), "done"); assert.ok(!w.log.some((x) => /^POST|^PATCH/.test(x)), "nothing changed, nothing made");
  const g = full({ pain: "cold tea" }); assert.equal(await w.go(g), "waiting", "a changed film needs a new yes"); assert.ok(w.log.some((x) => /^PATCH/.test(x)) && !w.log.includes("POST /api/projects"), "a new version of the same project");
});
test("a step that fails stops what follows it, says why, and only the rest is made next time", async () => {
  const w = fake(), f = full(); let broken = true; const wait = async () => (broken ? { status: "failed", error: "no room on the disk" } : { status: "done" });
  assert.equal(await w.go(f, { wait }), "failed"); assert.match(w.results.n4.error, /no room/); assert.equal(w.results.n5.status, "blocked");
  broken = false; assert.equal(await w.go(f, { wait }), "waiting"); assert.ok(!w.log.includes("POST /api/projects"), "the project of the first try is used"); assert.equal(w.results.n4.error, null);
  const ac = new AbortController(), v = fake(), cancelled = []; const run = runFlow(full(), { call: async (m, u, b) => (/cancel$/.test(u) ? cancelled.push(u) : v.call(m, u, b)), signal: ac.signal, onChange: (id, p) => (v.results[id] = { ...v.results[id], ...p }), wait: () => new Promise((r) => { ac.signal.addEventListener("abort", () => r({ status: "cancelled" })); setTimeout(() => ac.abort(), 5); }) });
  assert.equal(await run, "cancelled"); assert.deepEqual(cancelled, ["/api/jobs/j-preview/cancel"]);
});

const exe = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium"].find((p) => p && fs.existsSync(p)); let s, ed, viewer;
before(async () => { s = await studio(); ed = await s.as("ed", ["read", "render"]); viewer = await s.as("viewer", ["read"]); }); after(cleanUp);
test("over the API: scopes hold, a promise is asked about, stopping stops the video too", async () => {
  await assert.rejects(viewer.createFlow({ starter: "ad" }), refused(403)); await assert.rejects(ed.createFlow({ starter: "toString" }), refused(400, /starter/)); await assert.rejects(ed.createFlow({ steps: [], links: [] }), refused(400));
  const f = await ed.createFlow({ starter: "ad" }); await assert.rejects(ed.runFlow(f.id), refused(400, /What is it about/)); assert.equal((await viewer.flow(f.id)).name, "Idea to finished ad"); await assert.rejects(viewer.runFlow(f.id), refused(403));
  const flow = { name: "Mine", steps: [step("n1", "idea", { ...IDEA, points: "Guaranteed results" }), step("n2", "concept"), step("n3", "preview", { aspects: ["1:1"] })], links: [link("n1", "n2", "idea"), link("n2", "n3", "film")] }; await ed.saveFlow(f.id, flow); await ed.runFlow(f.id);
  const asked = await ed.waitFlow(f.id, { intervalMs: 50 }); assert.equal(asked.run.status, "failed"); assert.deepEqual(asked.results.n3.unconfirmed, ["Guaranteed results"]); assert.equal(asked.results.n2.out, undefined, "the film itself stays on the server"); assert.equal((await ed.req("GET", "/api/projects")).length, 0, "nothing was kept without a yes");
  await ed.runFlow(f.id, { confirmed: ["Guaranteed results"] }); await assert.rejects(ed.runFlow(f.id), refused(409, /already running/)); await assert.rejects(ed.req("DELETE", `/api/flows/${f.id}`), refused(409));
  const job = await until(() => s.read("jobs").find((j) => ["queued", "running"].includes(j.status)), 20000, "a preview in the queue"); await ed.stopFlow(f.id); const end = await ed.waitFlow(f.id, { intervalMs: 50 }); assert.equal(end.run.status, "cancelled"); await until(() => s.read("jobs").find((j) => j.id === job.id).status === "cancelled", 20000, "the job to stop"); assert.equal((await ed.req("GET", "/api/projects")).length, 1);
  await ed.req("DELETE", `/api/flows/${f.id}`); await assert.rejects(ed.flow(f.id), refused(404));
});
test("after a restart a running flow is shown as interrupted and what it finished is kept", async () => {
  const x = await studio(), f = await x.admin.createFlow({ starter: "ad" }); await x.stop(); x.edit("flows", (fs) => fs.map((q) => ({ ...q, run: { status: "running" }, results: { n1: { status: "done", key: "k", out: { name: "A" } }, n2: { status: "running" } } })));
  const y = await studio({}, x.ws), g = await y.admin.flow(f.id); assert.deepEqual([g.run.status, g.results.n1.status, g.results.n2.status], ["interrupted", "done", "cancelled"]); await y.stop();
});
test("the canvas: add, join, refuse what does not fit, remove; typed text never becomes page code", { skip: !exe && "needs a browser: set CHROME_PATH", timeout: 60000 }, async () => {
  const browser = await chromium.launch({ executablePath: exe }); try {
    const f = await ed.createFlow({ name: "Canvas", steps: [step("n1", "idea", { name: `<img src=x onerror="window.bad=1">` })], links: [] }), pg = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors = []; pg.on("pageerror", (e) => errors.push(e.message)); pg.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await pg.setExtraHTTPHeaders({ authorization: `Bearer ${ed.key}` }); await pg.goto(`${s.base}/#/flow/${f.id}`); await pg.waitForSelector("#node-1"); const saved = (ok, what) => until(async () => { const x = await ed.flow(f.id); return ok(x) && x; }, 8000, what);
    await pg.click("#node-1 b"); await pg.click('[data-add="concept"]'); const one = await saved((x) => x.links.length === 1, "joined by itself"); assert.deepEqual(one.links[0], { from: "n1", to: "n2", input: "idea" }); assert.equal(await pg.locator("#w-canvas .connection").count(), 1);
    await pg.click('[data-add="files"]'); await pg.click("#w-fit"); await pg.locator("#node-3 .output").dragTo(pg.locator("#node-2 .input").nth(1)); await saved((x) => x.links.length === 2, "joined by hand");
    await pg.locator("#node-3 .output").dragTo(pg.locator("#node-2 .input").nth(0)); await pg.waitForFunction(() => /does not give/.test(document.querySelector("#toast").textContent)); assert.equal(await pg.locator("#w-canvas .connection").count(), 2);
    await pg.click("#node-1 b"); await pg.fill("#w-name", "Renamed"); await pg.fill('[data-k="pain"]', "cold coffee"); await saved((x) => x.name === "Renamed" && x.steps[0].set.pain === "cold coffee", "text is kept");
    await pg.click("#node-3 b"); await pg.click("#w-del"); const last = await saved((x) => x.steps.length === 2 && x.links.length === 1, "removed"); assert.ok(!last.steps.some((x) => x.type === "files"));
    await pg.reload(); await pg.waitForSelector("#node-2"); assert.equal(await pg.locator("#w-canvas .connection").count(), 1); assert.equal(await pg.evaluate(() => window.bad), undefined); assert.equal(await pg.locator("#w-canvas img").count(), 0); assert.deepEqual(errors, []);
    await pg.setViewportSize({ width: 390, height: 844 }); await pg.reload(); await pg.waitForSelector("#node-2"); assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "fits a phone");
  } finally { await browser.close(); }
});
