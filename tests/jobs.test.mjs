// The job queue and isolated tasks: progress, cancel, automatic and manual retry, recovery after a crash.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { workspace, studio, cleanUp, refused, until, PNG } from "./helpers.mjs";

process.env.ACS_WORKSPACE = workspace();
const { Jobs } = await import("../server/jobs.mjs"), { runTask } = await import("../engine/tasks.mjs"), store = await import("../engine/store.mjs");
after(cleanUp);
const awake = setInterval(() => {}, 1000); after(() => clearInterval(awake)); // the queue itself never keeps a process alive
let last; // one queue at a time owns the store
const queue = (render, o = {}) => { if (last) last.stopping = true; store.write("jobs", []); return last = new Jobs({ handlers: { render, export: render, cloud: render }, retryDelayMs: 20, ...o }); };
const children = (pid) => execFileSync("ps", ["-eo", "pid=,ppid="]).toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number)).reduce((s, _, __, rows) => { for (const [p, pp] of rows) if (s.has(pp)) s.add(p); return s; }, new Set([pid]));
const alive = (pid) => { try { process.kill(pid, 0); return !/^State:\s+Z/m.test(fs.readFileSync(`/proc/${pid}/status`, "utf8")); } catch { return false; } };

test("a hiccup is retried once by itself and finished videos are kept; a wrong request is not retried", async () => {
  let runs = 0; const seen = [];
  const q = queue(async (j, c) => { runs++; seen.push(j.results?.length || 0); c.progress({ percent: 40 }); if (runs === 1) { c.save({ results: [{ id: 1 }] }); throw new Error("hiccup"); } return [1, 2]; });
  let j = await q.wait(q.add({}).id); assert.deepEqual([j.status, j.attempt, runs, seen], ["done", 2, 2, [0, 1]]); assert.equal(q.get(j.id).progress.percent, 100);
  const bad = queue(async () => { runs++; throw Object.assign(new Error("x"), { problems: ["no hook"] }); }); runs = 0;
  j = await bad.wait(bad.add({}).id); assert.deepEqual([j.status, j.error, runs], ["failed", "no hook", 1]);
  assert.equal(bad.retry(j.id).status, "queued"); assert.equal(bad.retry(j.id), null, "a second click changes nothing"); assert.equal((await bad.wait(j.id)).retries, 1);
});
test("one render at a time, an export beside it, progress never runs backwards, cancel stops queued and running jobs", async () => {
  const on = []; let most = 0;
  const q = queue((j, c) => new Promise((_, no) => { on.push(j.id); most = Math.max(most, on.length); c.progress({ percent: 60 }); c.progress({ percent: 10 }); c.signal.addEventListener("abort", () => { on.splice(on.indexOf(j.id), 1); no(new Error("stopped")); }); }));
  const a = q.add({}), b = q.add({}), e = q.add({ lane: "export" }); await until(() => on.length === 2);
  assert.deepEqual([...on].sort(), [a.id, e.id].sort()); assert.equal(q.get(a.id).progress.percent, 60);
  assert.equal(q.cancel(b.id), "cancelled"); assert.equal(q.cancel(a.id), "cancelling"); assert.equal(q.get(a.id).progress.step, "cancelling"); assert.equal((await q.wait(a.id)).status, "cancelled");
  q.cancel(e.id); await q.wait(e.id); assert.equal(most, 2); assert.equal(q.cancel("nope"), null); assert.equal(q.cancel(a.id), "cancelled");
});
test("after a crash jobs go on, a job that keeps crashing the studio is given up, a paid job is never rerun", async () => {
  const ran = [], lost = [], q = queue(async (j) => { ran.push(j.id); return []; });
  store.write("jobs", [{ id: "a", status: "running", attempt: 1, notBefore: Date.now() + 1e9 }, { id: "b", status: "running", attempt: 1, interruptions: 2 }, { id: "c", lane: "cloud", status: "running", attempt: 1, args: {} }]);
  q.recover({ cloud: (j) => lost.push(j.id) }); await q.wait("a");
  assert.deepEqual([ran, lost, q.get("b").status, q.get("c").status], [["a"], ["c"], "failed", "failed"]);
});
test("a task that ignores the request to stop is killed; a crashed task is an error, not a hang", async () => {
  const ac = new AbortController(), t0 = Date.now(), p = runTask("hang", {}, { signal: ac.signal, graceMs: 300 }); setTimeout(() => ac.abort(), 700);
  await assert.rejects(p, (e) => e.cancelled); assert.ok(Date.now() - t0 < 5000); await assert.rejects(runTask("analyse", { file: "/nope.png", kind: "image" }));
});
test("a real render: kill the studio mid-way, nothing is left running, the next start finishes the job", { timeout: 170000 }, async () => {
  const s = await studio(), up = await s.admin.upload("a.png", PNG), pr = await s.admin.createProject({ name: "Crash", inputs: [up.path], aspects: ["1:1"], durations: [15] });
  const j = await s.admin.render(pr.id); assert.equal((await s.admin.render(pr.id)).id, j.id, "a double click is one job");
  const steps = new Set(); await until(async () => { const x = await s.admin.job(j.id); steps.add(x.progress?.step); return x.progress?.step === "render" && x.progress.percent > 12; }, 60000, "rendering");
  assert.ok(steps.has("create") || steps.has("check"), [...steps].join()); // the check runs beside the drawing, so its own step may pass unseen
  await assert.rejects(s.admin.updateProject(pr.id, { cta: "Now" }), refused(409, /still running/));
  const mine = [...children(s.child.pid)]; assert.ok(mine.length > 3, "the renderer runs in other processes");
  await s.stop("SIGKILL");
  await until(() => mine.filter(alive).filter((p) => !/warmCheck/.test((() => { try { return fs.readFileSync(`/proc/${p}/cmdline`, "utf8"); } catch { return ""; } })())).length === 0, 25000, "everything stopped");
  const again = await studio({}, s.ws), done = await again.admin.wait(j.id, { intervalMs: 300, timeoutMs: 120000 });
  assert.deepEqual([done.status, done.interruptions, done.results.length, done.results[0].pass], ["done", 1, 1, true]);
  const p = await again.admin.project(pr.id); assert.equal(p.exports[pr.briefIds[0]].find((x) => x.preset === "720p").problem, "render the final video first");
});
