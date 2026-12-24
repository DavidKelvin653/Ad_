// Second spec slice: 3D models, background removal, 720p export, licences, sign-off, optional local model.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { ROOT, PKG_ROOT, validateBrief } from "../scripts/lib/brief.mjs";
import { inspectGlb } from "../adapters/media/glb.mjs";
import { cutout, cutoutReady, hasTransparency } from "../adapters/media/cutout.mjs";
import { ffmpeg, probe, run } from "../adapters/media/ffmpeg.mjs";
import { export720 } from "../engine/exports.mjs";
import { direct } from "../engine/director.mjs";
import { directWithModel } from "../engine/localmodel.mjs";
import { Studio } from "../sdk/client.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "acs-s2-")), mine = path.join(ROOT, "assets", "user", `_test-${process.pid}`), kids = [];
fs.mkdirSync(mine, { recursive: true });
const cut = [];
after(() => { kids.forEach((k) => k.kill()); for (const d of [tmp, mine, path.join(ROOT, "outputs", `t720-${process.pid}`), ...cut]) fs.rmSync(d, { recursive: true, force: true }); });
const flask = "assets/demo/nordlys-flask.glb";
const brief3d = () => JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "briefs/acceptance/accept-3d-16x9.json"), "utf8"));
function glbWith(patch) { // the demo model with an edited description
  const b = fs.readFileSync(path.join(PKG_ROOT, flask)), n = b.readUInt32LE(12), g = JSON.parse(b.toString("utf8", 20, 20 + n));
  patch(g); let j = Buffer.from(JSON.stringify(g)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
  const out = Buffer.concat([b.subarray(0, 12), Buffer.alloc(8), j, b.subarray(20 + n)]); out.writeUInt32LE(out.length, 8); out.writeUInt32LE(j.length, 12); out.write("JSON", 16);
  const f = path.join(mine, `m${fs.readdirSync(mine).length}.glb`); fs.writeFileSync(f, out); return f;
}

test("3D models: parts are listed; outside references, compression, junk and non-commercial models are refused", () => {
  assert.deepEqual(inspectGlb(path.join(PKG_ROOT, flask)).parts.map((p) => p.name), ["Lid", "Seal", "Inner wall", "Outer body", "Base"]);
  assert.match(inspectGlb(glbWith((g) => { g.images = [{ uri: "https://evil.example/x.png" }]; })).problems[0], /other files/);
  assert.match(inspectGlb(glbWith((g) => { g.extensionsRequired = ["KHR_draco_mesh_compression"]; })).problems[0], /Draco/);
  const junk = path.join(mine, "junk.glb"); fs.writeFileSync(junk, "hello, this is not a model at all"); assert.match(inspectGlb(junk).problems[0], /not a glTF/);
  const b = brief3d(); b.assets[0].path = path.relative(ROOT, glbWith((g) => { g.asset.copyright = "Someone, CC BY-NC 4.0"; }));
  assert.throws(() => validateBrief(b), /commercial use/);
  const c = brief3d(); c.content.parts[0].node = "Handle"; assert.throws(() => validateBrief(c), /no part called "Handle"/);
  const d = brief3d(); d.content.parts[0].title = "Unbreakable lid"; assert.throws(() => validateBrief(d), /not listed in verifiedClaims/);
  assert.doesNotThrow(() => validateBrief(brief3d()));
});
test("the director uses a supplied 3D model, exploded only when every point names a part", () => {
  const p = { name: "Nordlys", media: [flask], aspects: ["1:1"] };
  assert.ok(direct({ ...p, points: [{ node: "Lid", title: "Screw-top lid" }, { node: "Base", title: "Weighted base" }] }).briefs[0].content.parts);
  const b = direct({ ...p, points: [{ title: "Teal" }, { title: "Steel" }] }).briefs[0];
  assert.ok(b.content.benefits && !b.content.parts); assert.doesNotThrow(() => validateBrief(b));
});
test("background removal matches the true outline of a product on a busy background", { skip: !cutoutReady() && "needs npm run models:cutout" }, () => {
  const photo = path.join(mine, "photo.png"), can = path.join(PKG_ROOT, "assets/demo/aurora-can.png");
  const place = "[1]scale=-2:640[p];[0][p]overlay=(W-w)/2:80";
  ffmpeg(["-f", "lavfi", "-i", "gradients=s=800x800:c0=0xC9B79C:c1=0x6E8B74:d=1:seed=3", "-i", can, "-filter_complex", `${place},noise=alls=6:all_seed=3`, "-frames:v", "1", photo]);
  assert.equal(hasTransparency(photo), false); assert.equal(hasTransparency(can), true);
  const r = cutout(path.relative(ROOT, photo)); cut.push(path.join(ROOT, r.path));
  const gray = (args) => run("ffmpeg", ["-v", "error", ...args, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { encoding: "buffer" }).stdout;
  // compare both silhouettes cropped to their own outline
  const box = (f) => { const v = probe(f).streams[0]; const a = gray(["-i", f, "-vf", "format=rgba,alphaextract"]); let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0; a.forEach((p, i) => { if (p > 127) { const x = i % v.width, y = (i / v.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }); return gray(["-i", f, "-vf", `format=rgba,alphaextract,crop=${x1 - x0 + 1}:${y1 - y0 + 1}:${x0}:${y0},scale=128:256`]); };
  const A = box(can), B = box(path.join(ROOT, r.path)); let i = 0, u = 0; A.forEach((a, k) => { const p = a > 127, q = B[k] > 127; i += p && q; u += p || q; });
  assert.ok(i / u > 0.95, `overlap ${(i / u).toFixed(3)}`);
  assert.equal(cutout(path.relative(ROOT, can)).untouched, true);
  const d = direct({ name: "Aurora", media: [path.relative(ROOT, photo)], points: ["No added sugar", "Steeped for 18 hours"], aspects: ["1:1"] });
  assert.equal(d.briefs[0].assets[0].path, r.path);
});
test("720p export keeps length and sound; it needs a finished video", async () => {
  const id = `t720-${process.pid}`, dir = path.join(ROOT, "outputs", id);
  await assert.rejects(export720(id), /render the final/); await assert.rejects(export720("../x"), /bad project/);
  fs.mkdirSync(dir, { recursive: true });
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=1080x1920:d=2:r=30", "-f", "lavfi", "-i", "sine=d=2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", path.join(dir, "ad.mp4")]);
  const r = await export720(id); assert.deepEqual([r.width, r.height], [720, 1280]);
  assert.ok(!fs.readdirSync(dir).some((f) => f.includes("partial")));
});
test("media whose licence forbids commercial use is refused", () => {
  const b = brief3d(); b.assets[0].rights = "CC BY-NC 4.0, J. Doe"; assert.throws(() => validateBrief(b), /does not allow commercial use/);
  b.assets[0].rights = "CC BY 4.0, J. Doe"; assert.doesNotThrow(() => validateBrief(b));
});
test("a local model may only choose among the rules' own options; anything else falls back", async () => {
  let answer; const srv = http.createServer((q, r) => { r.end(JSON.stringify(q.url === "/api/tags" ? { models: [{ name: "tiny" }] } : { response: answer })); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const port = srv.address().port;
  const req = { name: "Aurora", hook: "Good coffee takes time", points: ["No added sugar", "Steeped for 18 hours"], aspects: ["1:1"] };
  answer = '{"order":[1,0]}'; const a = await directWithModel(req, { port });
  assert.deepEqual(a.briefs[0].content.benefits.map((x) => x.title), ["Steeped for 18 hours", "No added sugar"]); assert.match(a.plan.director, /tiny/);
  for (answer of ['{"order":[0,0]}', '{"order":["Cures headaches",1]}', "sorry", "null"]) { const f = await directWithModel(req, { port }); assert.equal(f.plan.director, "deterministic"); assert.deepEqual(f.briefs, direct(req).briefs); }
  srv.close(); assert.equal((await directWithModel(req, { port })).plan.director, "deterministic");
});
test("sign-off: finals wait for approval by someone allowed to give it; payment webhook needs a signature", async () => {
  const port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`, wsp = path.join(tmp, "ws"); fs.mkdirSync(wsp);
  const c = spawn(process.execPath, ["--no-warnings", path.join(PKG_ROOT, "server/index.mjs")], { env: { ...process.env, ACS_API_TOKEN: "master-token-here", ACS_PORT: String(port), ACS_WORKSPACE: wsp, ACS_PAYMENT_SECRET: "whsec" }, stdio: ["ignore", "pipe", "pipe"] }); kids.push(c);
  await new Promise((res, rej) => { c.stdout.on("data", (d) => String(d).includes("Studio") && res()); c.on("exit", () => rej(new Error("server exited"))); });
  const admin = new Studio({ baseUrl: base, apiKey: "master-token-here" });
  const k = await admin.req("POST", "/api/keys", { name: "editor", scopes: ["read", "render"] }), editor = new Studio({ baseUrl: base, apiKey: k.secret });
  await admin.req("PUT", "/api/settings", { requireApproval: true });
  await editor.req("PUT", "/api/settings", { requireApproval: false });
  const up = await editor.upload("a.png", fs.readFileSync(path.join(PKG_ROOT, "assets/demo/ledgerly-dashboard.png")));
  const pr = await editor.createProject({ name: "Sign", inputs: [up.path], aspects: ["1:1"], durations: [15] });
  const refused = (s, re) => (e) => e.status === s && re.test(e.message);
  await assert.rejects(editor.render(pr.id, "final"), refused(409, /needs approval/), "an editor cannot switch sign-off off");
  const m = await editor.upload("m.glb", fs.readFileSync(path.join(PKG_ROOT, flask))); assert.equal(m.parts.length, 5);
  const own = brief3d(); own.assets[0].path = m.path;
  await assert.rejects(editor.produce(own, "final"), refused(409, /requires approval/));
  await assert.rejects(editor.req("POST", `/api/projects/${pr.id}/approve`), refused(403, /approve scope/));
  await assert.rejects(admin.req("POST", `/api/projects/${pr.id}/approve`), refused(409, /previews first/));
  // previews are done (their results are written directly here; real renders are covered elsewhere)
  const store = (n) => path.join(wsp, "studio-data", `${n}.json`), edit = (n, fn) => fs.writeFileSync(store(n), JSON.stringify(fn(JSON.parse(fs.readFileSync(store(n), "utf8")))));
  const stop = async (id) => { await admin.cancel(id); await admin.wait(id, { intervalMs: 100, timeoutMs: 30000 }); };
  const preview = async () => {
    const { id } = await editor.render(pr.id); await stop(id);
    const { version } = JSON.parse(fs.readFileSync(store("jobs"), "utf8")).find((j) => j.id === id);
    edit("projects", (ps) => ps.map((p) => ({ ...p, renders: Object.fromEntries(p.briefIds.map((b) => [b, { quality: "preview", pass: true, video: "x", version }])) })));
  };
  assert.equal((await editor.project(pr.id)).approvalState.previews, "render the previews first");
  await preview();
  const ready = (await editor.project(pr.id)).approvalState; assert.deepEqual([ready.required, ready.approved, ready.previews], [true, false, null]);
  // a change after the previews: nobody has seen this version, so it cannot be approved
  const change = (cta) => edit("projects", (ps) => ps.map((p) => ({ ...p, options: { ...p.options, cta } })));
  change("Book a demo"); await assert.rejects(admin.approve(pr.id), refused(409, /changed after these videos/));
  await preview(); assert.equal((await admin.approve(pr.id)).by, "master");
  assert.equal((await editor.project(pr.id)).approvalState.approved, true);
  await stop((await editor.render(pr.id, "final")).id);
  change("Start now"); await assert.rejects(editor.render(pr.id, "final"), refused(409, /changed after it was approved/));
  // 720p through the server: it keeps answering, and a newer final makes the old copy count as missing
  const bid = pr.briefIds[0], dir = path.join(wsp, "outputs", bid); fs.mkdirSync(dir, { recursive: true });
  await assert.rejects(editor.export720(bid), refused(400, /render the final/));
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=1080x1080:d=6:r=30", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", path.join(dir, "ad.mp4")]);
  let busy = true, slowest = 0; const both = Promise.all([editor.export720(bid), editor.export720(bid)]).finally(() => { busy = false; });
  while (busy) { const t = Date.now(); await admin.me(); slowest = Math.max(slowest, Date.now() - t); await new Promise((r) => setTimeout(r, 30)); }
  const [a720] = await both; assert.equal(a720.width, 720); assert.ok(slowest < 500, `slowest answer ${slowest} ms`);
  assert.equal((await editor.project(pr.id)).exports720[bid], a720.file); assert.ok((await editor.download(a720.file)).length > 1000);
  fs.utimesSync(path.join(dir, "ad.mp4"), new Date(), new Date(Date.now() + 5000));
  assert.deepEqual((await editor.project(pr.id)).exports720, {});
  assert.equal((await fetch(`${base}/api/payments/webhook`, { method: "POST", body: "{}" })).status, 401);
});
