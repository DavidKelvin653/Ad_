// Phase B: scene-cache keys, cancellation with cleanup, time limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { sceneKeys } from "../engine/scenecache.mjs";
import { renderAd } from "../scripts/render-ad.mjs";
import { ROOT } from "../scripts/lib/brief.mjs";

const SAMPLE = path.join(ROOT, "projects", "accept-educational-16x9");
const have = fs.existsSync(path.join(SAMPLE, "index.html"));

function copyProject() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "acs-keys-"));
  fs.cpSync(SAMPLE, d, { recursive: true });
  return d;
}

test("scene keys: editing one scene changes only that scene's key; shared changes change all", { skip: !have && "needs projects/accept-educational-16x9" }, () => {
  const d = copyProject();
  try {
    const before = sceneKeys(d, { quality: "final", fps: 30 });
    const f = path.join(d, "index.html");
    const html = fs.readFileSync(f, "utf8");
    fs.writeFileSync(f, html.replace("Cut the dead air</b>", "Cut the idle time</b>"));
    const after = sceneKeys(d, { quality: "final", fps: 30 });
    const changed = before.filter((k, i) => k.key !== after[i].key).map((k) => k.id);
    assert.deepEqual(changed, ["steps"]);
    fs.writeFileSync(f, html.replace("--accent:", "--accent: #FF0000; --x:"));
    const shared = sceneKeys(d, { quality: "final", fps: 30 });
    assert.ok(shared.every((k, i) => k.key !== before[i].key), "a palette change re-renders every scene");
    // frame ranges tile the film exactly
    for (let i = 1; i < before.length; i++) assert.equal(before[i].f0, before[i - 1].f1);
    assert.equal(before.at(-1).f1, Math.round(JSON.parse(fs.readFileSync(path.join(d, "timeline.json"))).durationSeconds * 30));
    // a different quality never shares a cache entry
    assert.notEqual(sceneKeys(d, { quality: "preview", fps: 30 })[0].key, before[0].key);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

// everything this process started, however deep; other renders and HyperFrames' own warm browser do not count
const descendants = () => {
  const rows = execSync("ps -eo pid=,ppid=,args=", { maxBuffer: 32e6 }).toString().trim().split("\n").map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map(([, pid, ppid, args]) => ({ pid, ppid, args }));
  const mine = new Set([String(process.pid)]);
  for (let n = 0; n !== mine.size;) { n = mine.size; for (const r of rows) if (mine.has(r.ppid)) mine.add(r.pid); }
  return rows.filter((r) => mine.has(r.pid) && /hyperframes/.test(r.args));
};
const running = (list) => { const now = execSync("ps -eo pid=,args=", { maxBuffer: 32e6 }).toString().split("\n").map((l) => l.trim()); return list.filter((r) => now.some((l) => l.startsWith(`${r.pid} `) && l.includes("hyperframes"))); };

test("cancelling a render stops the renderer and leaves no partial output or temp copies", { skip: !have && "needs projects/accept-educational-16x9", timeout: 120000 }, async () => {
  const id = "accept-educational-16x9";
  const out = path.join(ROOT, "outputs", id);
  const old = path.join(out, "..preview.mp4.partial.hf-transaction-test"); fs.mkdirSync(old, { recursive: true }); // left by a render that was killed
  let started = [];
  const ac = new AbortController();
  // cancel in the middle of the work: once a browser of this render has been open for a moment, however busy the machine is
  (async () => { for (const end = Date.now() + 40000; Date.now() < end; await new Promise((r) => setTimeout(r, 300))) { const open = () => descendants().some((r) => r.args.includes("hyperframes-owned-browser")); if (!open()) continue; await new Promise((r) => setTimeout(r, 1000)); started = descendants(); if (started.some((r) => r.args.includes("hyperframes-owned-browser"))) break; } ac.abort(); })(); // the renderer may close a first browser and open another: cancel only while one is open
  await assert.rejects(renderAd({ project: id, quality: "preview", skipCheck: true, signal: ac.signal }), /cancel/);
  await new Promise((r) => setTimeout(r, 4000)); // SIGTERM, then SIGKILL after 3 s
  assert.ok(!fs.readdirSync(out).some((f) => f.includes(".partial")), "no partial mp4 left");
  assert.ok(!fs.readdirSync(os.tmpdir()).some((f) => f.startsWith(`acs-preview-${id}-${process.pid}`)), "temp preview copy removed");
  assert.ok(started.some((r) => r.args.includes("hyperframes-owned-browser")), "a renderer browser was running when cancelled");
  assert.deepEqual(running(started), [], "renderer and its browsers stopped");
});

test("a render over its time limit is stopped the same way", { skip: !have && "needs projects/accept-educational-16x9", timeout: 120000 }, async () => {
  await assert.rejects(renderAd({ project: "accept-educational-16x9", quality: "preview", skipCheck: true, timeoutMs: 4000 }), /limit|cancel/);
});

test("the renderer process never receives credentials", async () => {
  const { isCredential, HF_ENV } = await import("../scripts/lib/hf.mjs");
  for (const k of ["ACS_API_TOKEN", "OPENAI_API_KEY", "DB_PASSWORD", "AWS_SECRET_ACCESS_KEY"]) assert.ok(isCredential(k));
  assert.ok(!isCredential("PATH") && !isCredential("HOME"));
  assert.deepEqual(Object.keys(HF_ENV).filter(isCredential), []);
});
