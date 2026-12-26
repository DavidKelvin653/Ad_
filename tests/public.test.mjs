// The public app: safe downloads, set-up over the API, the start file, and what may go into the archive.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { PKG_ROOT } from "../scripts/lib/brief.mjs";
import { download } from "../scripts/lib/download.mjs";
import { releaseFiles } from "../scripts/release.mjs";
import { HF_ENV } from "../scripts/lib/hf.mjs";
import { PARTS } from "../engine/setup.mjs";
import { studio, cleanUp, workspace, refused, until } from "./helpers.mjs";
after(cleanUp);

test("a download is kept only when it is the expected file, and goes on where it stopped", async () => {
  const good = crypto.randomBytes(200000), sha = (b) => crypto.createHash("sha256").update(b).digest("hex"), asked = []; let cut = true;
  const srv = http.createServer((q, r) => {
    asked.push(q.headers.range || "all"); if (q.url === "/gone") { r.writeHead(404); return r.end(); } if (q.url === "/bad") return r.end(crypto.randomBytes(200000)); if (q.url === "/big") return r.end(Buffer.alloc(900000));
    const from = Number(/bytes=(\d+)/.exec(q.headers.range || "")?.[1] || 0); r.writeHead(from ? 206 : 200, { "content-length": good.length - from });
    if (cut) { cut = false; r.write(good.subarray(0, 120000)); return setTimeout(() => r.destroy(), 100); } r.end(good.subarray(from));
  }).listen(0, "127.0.0.1"); await new Promise((r) => srv.on("listening", r));
  const dir = workspace(), url = `http://127.0.0.1:${srv.address().port}`, f = { url: `${url}/good`, file: path.join(dir, "a", "tool"), size: good.length, sha256: sha(good) };
  try {
    await assert.rejects(download(f), /goes on where it stopped/); assert.ok(!fs.existsSync(f.file)); let seen = 0;
    assert.equal(await download(f, { onBytes: (n) => { seen = n; } }), "downloaded"); assert.match(asked[1], /^bytes=\d+-$/); assert.equal(seen, good.length); assert.deepEqual(fs.readFileSync(f.file), good); assert.equal(await download(f), "ready");
    for (const [p, re] of [["bad", /fingerprint/], ["big", /larger than expected/], ["gone", /answered 404/]]) { const x = { ...f, url: `${url}/${p}`, file: path.join(dir, p) }; await assert.rejects(download(x), re); assert.ok(!fs.existsSync(x.file)); assert.ok(!fs.existsSync(`${x.file}.part`)); }
  } finally { srv.closeAllConnections(); srv.close(); }
});

test("nothing private can get into the archive, and no reporting is on", () => {
  const files = releaseFiles(); assert.ok(files.includes("desktop/start.mjs") && files.includes("templates/shared/motion.js") && ["requirements.txt", "requirements-hear.txt", "requirements-hear-mac.txt", "hear.py"].every((f) => files.includes(`adapters/voice/${f}`)) && files.includes("app/prompt.mjs") && files.includes("server/index.mjs"));
  assert.deepEqual(files.filter((f) => /^(campaigns|briefs|projects|outputs|studio-data|tests|docs|logs|assets\/(user|offers))\/|CLAUDE|BUILD_REPORT|\.env/.test(f)), []);
  for (const k of ["HYPERFRAMES_NO_TELEMETRY", "DO_NOT_TRACK", "ORT_DISABLE_TELEMETRY"]) assert.equal(HF_ENV[k], "1"); assert.equal(process.env.ORT_DISABLE_TELEMETRY, "1");
  assert.ok(!JSON.stringify(JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "package.json"), "utf8"))).includes("gsap"));
});

test("set-up over the API: says what is missing, needs the right to change things, refuses unknown parts", async () => {
  const s = await studio(), st = await s.admin.req("GET", "/api/setup"); assert.deepEqual(st.parts.map((p) => p.id), Object.keys(PARTS)); assert.equal(st.running, null); assert.equal(typeof st.ready, "boolean");
  for (const parts of [[], ["../x"], ["constructor"], "video"]) await assert.rejects(s.admin.req("POST", "/api/setup", { parts }), refused(400));
  const guest = await s.as("guest", ["read", "render"]); await assert.rejects(guest.req("POST", "/api/setup", { parts: ["video"] }), refused(403)); await assert.rejects(s.admin.req("POST", "/api/quit"), refused(404));
  const have = st.parts.filter((p) => p.ready).map((p) => p.id); if (have.length) { await s.admin.req("POST", "/api/setup", { parts: have.slice(0, 1) }); await until(async () => !(await s.admin.req("GET", "/api/setup")).running, 40000, "set-up"); assert.equal((await s.admin.req("GET", "/api/setup")).error, null); }
  await s.stop();
});

test("the start file: own folder, no limits, a second start finds the first, quit ends it", async () => {
  const ws = path.join(workspace(), "My Studio"), port = 41000 + Math.floor(Math.random() * 9000), env = { ...process.env, ACS_WORKSPACE: ws, ACS_NO_BROWSER: "1", ACS_PORT: String(port) }; delete env.ACS_API_TOKEN;
  const begin = () => { const c = spawn(process.execPath, ["--no-warnings", path.join(PKG_ROOT, "desktop/start.mjs")], { env }); c.said = ""; for (const x of [c.stdout, c.stderr]) x.on("data", (d) => { c.said += d; }); c.done = new Promise((r) => c.on("exit", r)); return c; };
  const busy = http.createServer((q, r) => r.end("other program")).listen(port, "127.0.0.1"); await new Promise((r) => busy.on("listening", r)); const one = begin();
  try {
    const url = await until(() => /browser: (\S+)/.exec(one.said)?.[1], 15000, one.said); assert.equal(url, `http://127.0.0.1:${port + 1}`); assert.ok(fs.existsSync(path.join(ws, "assets/demo/ledgerly-logo.png")));
    const c = await (await fetch(`${url}/api/config`)).json(); assert.equal(c.desktop, true); assert.equal(c.plan.plan, "desktop"); assert.equal(c.plan.watermark, null); assert.equal(c.plan.rendersPerMonth, null);
    const two = begin(); assert.equal(await two.done, 0); assert.match(two.said, /already open/);
    assert.equal((await fetch(`${url}/api/quit`, { method: "POST", headers: { origin: "http://evil.example" } })).status, 403); assert.equal((await fetch(`${url}/api/quit`, { method: "POST" })).status, 202); assert.equal(await one.done, 0); assert.ok(!fs.existsSync(path.join(ws, "studio-data/open.json")));
  } finally { busy.close(); one.kill(); }
});
