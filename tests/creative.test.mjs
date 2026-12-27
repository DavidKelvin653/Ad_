// Creative direction, timeline edits, and film projects through the API.
import { promise } from "../app/claims.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as T from "../app/timeline.mjs";
import { concepts, readingTime, contrast } from "../engine/creative.mjs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { HF_ENV } from "../scripts/lib/hf.mjs";
import { PKG_ROOT } from "../scripts/lib/brief.mjs";
import { expressivePresent } from "../adapters/voice/expressive.mjs";
import { chooseConcept } from "../engine/localmodel.mjs";
import { speak, kokoroAvailable } from "../adapters/voice/voice.mjs";
import { kokoroModelPresent } from "../engine/capabilities.mjs";
import { probe, run } from "../adapters/media/ffmpeg.mjs";
import { filmBriefs, livePage } from "../engine/film.mjs";
import { filmProblems, filmClaims } from "../templates/film/scenes.mjs";
import { studio, cleanUp, refused } from "./helpers.mjs";
after(cleanUp);
const film = T.open({ scenes: [{ type: "title", dur: 3, lines: ["One"] }, { type: "clip", dur: 5, asset: "v", from: 2, rate: 2 }, { type: "cta", dur: 4 }] }), ids = (f) => f.scenes.map((s) => s.id);
test("edits: order, length, cuts, copies, keys; the original is never touched", () => {
  const was = JSON.stringify(film); assert.deepEqual(ids(T.move(film, "s3", 0)), ["s3", "s1", "s2"]); assert.equal(T.length(T.trim(film, "s1", 2.01)), 11); assert.equal(T.trim(film, "s1", 99).scenes[0].dur, 30); assert.deepEqual(T.starts(film).map((s) => s.start), [0, 3, 8]);
  const cut = T.split(film, "s2", 5); assert.deepEqual(cut.scenes.slice(1, 3).map((s) => [s.id, s.dur, s.from, s.skip, s.full]), [["s2", 2, 2, undefined, 5], ["s2-2", 3, 6, 2, 5]]); assert.equal(T.length(cut), 12); assert.throws(() => T.split(film, "s2", 3.5), /at least 1 second/); assert.throws(() => T.split(film, "zz", 1), /no scene/);
  const twice = T.split(cut, "s2-2", 6.5); assert.deepEqual(twice.scenes.slice(1, 4).map((s) => [s.dur, s.from, s.skip || 0, s.full]), [[2, 2, 0, 5], [1.5, 6, 2, 5], [1.5, 9, 3.5, 5]], "the motion runs on through every cut");
  assert.equal(T.trim(film, "s2", 4, "start").scenes[1].from, 4, "cutting the beginning skips one second at double speed"); assert.deepEqual(ids(T.remove(T.duplicate(film, "s1"), "s1")), ["s1-2", "s2", "s3"]); assert.throws(() => T.remove(T.open({ scenes: [{ type: "cta" }] }), "s1"), /at least one/);
  const k = T.setKey(T.setKey(film, "s1", { t: 2, yaw: 1 }), "s1", { t: 0, yaw: 0 }); assert.deepEqual(k.scenes[0].keys, [{ t: 0, yaw: 0 }, { t: 2, yaw: 1 }]); assert.equal(T.removeKey(T.removeKey(k, "s1", 0), "s1", 2).scenes[0].keys, undefined); assert.equal(JSON.stringify(film), was);
  assert.throws(() => T.apply(film, [{ op: "trim", id: "s1", dur: 2 }, { op: "constructor" }]), /edit 2/);
});
test("undo and redo, with typing counted as one step", () => {
  const h = new T.History(film); h.push(T.trim(h.film, "s1", 2), "a"); h.push(T.trim(h.film, "s1", 1.5), "a"); h.push(T.remove(h.film, "s2")); assert.equal(h.undo().scenes.length, 3); assert.equal(h.film.scenes[0].dur, 1.5); assert.equal(h.undo().scenes[0].dur, 3); assert.equal(h.dirty, false); h.redo(); assert.equal(h.film.scenes[0].dur, 1.5); h.push(T.duplicate(h.film, "s1")); assert.equal(h.next.length, 0);
});
const ask = { name: "Nordlys", pain: "cold coffee by noon", outcome: "warm drinks all day", audience: "commuters", points: ["Amber seal", "Steel inner wall"], facts: [{ value: 500, unit: " ml", label: "Volume" }], model: true, parts: [{ node: "Seal", title: "Amber seal" }, { node: "Inner wall", title: "Steel inner wall" }], seconds: 24 };
test("concepts differ, are valid, readable, near the asked length, and only say what the customer said", () => {
  const l = concepts(ask); assert.ok(l.length >= 3); assert.equal(new Set(l.map((c) => c.film.scenes.map((s) => s.type + (s.shot || s.world || "")).join())).size, l.length); assert.deepEqual(l.map((c) => c.score), [...l.map((c) => c.score)].sort((a, b) => b - a)); assert.deepEqual(concepts(ask), l, "the same request gives the same films");
  const said = new Set(JSON.stringify(ask).toLowerCase().match(/[\p{L}\p{N}]+/gu)), form = new Set("still by hand stop start without if you re pov again how helps with what if ran itself before after".split(" "));
  for (const c of l) { assert.deepEqual(filmProblems(c.film, { parts: ["Seal", "Inner wall"] }), []); assert.ok(Math.abs(c.seconds - 24) <= 3, `${c.id} ${c.seconds}`); assert.equal(c.film.scenes.at(-1).type, "cta"); for (const s of c.film.scenes) { assert.ok(s.dur + 0.06 >= Math.min(12, readingTime(s)), `${c.id} ${s.id}`); for (const w of [...(s.lines || []), s.text || ""].join(" ").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []) assert.ok(said.has(w) || form.has(w), `invented word "${w}" in ${c.id}`); } }
  assert.throws(() => concepts({}), /name is required/); assert.ok(concepts({ name: "Orbits", science: { sim: { kind: "waves" }, lines: ["Two waves"] } }).some((c) => c.id === "lesson")); assert.ok(contrast("#000000", "#ffffff") > 20.9);
});
test("long sentences are wrapped, broken requests are refused in words, and hostile text stays text", () => {
  const l = concepts({ name: "The Automatic Reporting Assistant for Small Accounting Teams", pain: "losing hours every week to copying numbers between five tools", outcome: "a calm morning where every report is already in your inbox!", seconds: 20 }); assert.ok(l.length >= 2); for (const c of l) for (const s of c.film.scenes) for (const x of s.lines || []) assert.ok(x.length <= 60);
  for (const r of [{ name: "x", points: [null] }, { name: "x", facts: "many" }, { name: "x", pain: 5 }, { name: "x", colors: ["red;}"] }, { name: "x".repeat(61) }]) assert.throws(() => concepts(r), (e) => e.status === 400);
  const [b] = filmBriefs({ film: { scenes: [{ type: "title", dur: 3, lines: ["<script>alert(1)</script>"], kicker: "</script>" }, { type: "plot", dur: 3, plot: { x: [0, 1], y: [0, 1], fns: [{ expr: "x", label: "<script>x" }] } }, { type: "cta" }] }, id: "zz", name: "</style><script>n", cta: "<script>c", music: false }); const { html } = livePage(b, { nonce: "N", fileUrl: (p) => p });
  assert.deepEqual([...html.matchAll(/<script[^>]*>/g)].map((m) => m[0].replace(/ data-version="[0-9a-f]{16}"/, "")), ['<script src="/live.js">', '<script src="/live/vendor/motion.js">', '<script src="/live/vendor/film.js">', '<script nonce="N">']); assert.equal(html.match(/<\/style/g).length, 1);
});
test("a local model may only choose among the concepts", async () => {
  const l = concepts(ask); let answer; const srv = http.createServer((q, r) => r.end(JSON.stringify(q.url === "/api/tags" ? { models: [{ name: "tiny" }] } : { response: answer }))); await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const o = { port: srv.address().port };
  try { answer = '{"choice":2,"title":"Buy now, 50% off"}'; const a = await chooseConcept(l, ask, o); assert.equal(a.director, "local model (tiny)"); assert.deepEqual(a.concepts[0], l[2]); assert.equal(a.concepts.length, l.length); for (answer of ['{"choice":99}', '{"choice":"0"}', "no", "null"]) { const b = await chooseConcept(l, ask, o); assert.equal(b.director, "rules"); assert.deepEqual(b.concepts, l); } } finally { srv.close(); }
  assert.match((await chooseConcept(l, ask, { port: 1 })).note, /unavailable/);
});
test("a film through the API: concept, confirmation of claims, edits as versions, live page", { timeout: 60000 }, async () => {
  const s = await studio(), app = await s.as("app", ["read", "render"]), viewer = await s.as("viewer", ["read"]), { concepts: l } = await app.filmConcepts({ name: "Lab", points: ["Free to use"], seconds: 14 }), pick = l[0].film;
  await assert.rejects(viewer.filmConcepts({ name: "x" }), refused(403)); await assert.rejects(app.createFilm({ name: "Lab", film: pick }), refused(400, /confirm that these statements are true: "Free to use"/));
  const p = await app.createFilm({ name: "Lab", film: { ...pick, claims: filmClaims(pick) }, aspects: ["16:9", "9:16"] }); assert.equal(p.briefIds.length, 2); assert.ok(p.briefMeta[p.briefIds[0]].duration > 8);
  const first = p.film.scenes[0].id, q = await app.editFilm(p.id, [{ op: "update", id: first, set: { lines: ["New words"] } }, { op: "duplicate", id: first }]); assert.equal(q.film.scenes.length, p.film.scenes.length + 1);
  const v = await app.versions(p.id); assert.deepEqual(v.map((x) => x.number), [2, 1]); const d = await app.compare(p.id, 1, 2); assert.ok(d.changes.some((c) => /New words/.test(c.after))); await assert.rejects(app.editFilm(p.id, [{ op: "trim", id: "nope", dur: 2 }]), refused(400, /no scene/));
  await assert.rejects(app.createFilm({ name: "x", film: { scenes: [{ type: "image", asset: "a" }], assets: [{ role: "a", path: "assets/user/uploads/../../../etc/passwd" }] } }), refused(400, /uploaded file/)); await assert.rejects(app.createFilm({ name: "x", film: { scenes: [{ type: "image", asset: "a" }], assets: [{ role: "../a", path: "assets/demo/x.png" }] } }), refused(400));
  const live = await app.livePreview({ film: { scenes: [{ type: "title", lines: ["<img src=x onerror=alert(1)>"] }, { type: "cta" }] } }), get = (c, u) => fetch(s.base + u, { headers: c ? { authorization: `Bearer ${c.key}` } : {} }), page = await get(app, live.url), html = await page.text();
  assert.equal(page.status, 200); assert.ok(!html.includes("<img src=x")); assert.match(page.headers.get("content-security-policy"), /script-src 'self' 'nonce-[^']{20,}';.*frame-ancestors 'self'/); assert.equal((await get(viewer, live.url)).status, 404, "only for the person who asked"); assert.equal((await get(null, live.url)).status, 404);
  for (const f of ["film.js", "geo.js"]) assert.equal((await get(null, `/live/vendor/${f}`)).status, 200); for (const u of ["/live/vendor/constructor", "/live/vendor/__proto__", "/live/page/constructor", "/live/vendor/package.json", "/live/fonts/..%2f..%2fpackage.json", "/live/vendor/..%2findex.mjs"]) assert.equal((await get(null, u)).status, 404);
  await assert.rejects(app.editFilm(p.id, [{ op: "film", set: { assets: [{ role: "x", path: "/etc/passwd" }] } }]), refused(400, /uploaded file/)); await assert.rejects(viewer.editFilm(p.id, []), refused(403));
  await assert.rejects(app.editFilm(p.id, [{ op: "insert", scene: { type: "points", items: [{ title: "Cures everything" }] } }]), refused(400, /confirm that these statements/));
  const copy = await app.req("POST", `/api/projects/${p.id}/remix`, {}); assert.ok(copy.film?.scenes.length, "a copy of a film is a film"); assert.ok(copy.briefIds.every((x) => !p.briefIds.includes(x)));
  const spec = await viewer.req("GET", "/api/openapi.json"); assert.equal(spec.paths["/api/projects/{id}"].patch["x-scope"], "render"); assert.equal(spec.paths["/api/film/concepts"].post.operationId, "postApiFilmConcepts"); assert.ok(Object.keys(spec.paths).length > 40);
  await s.stop();
});

test("voice: written from the words on screen, scenes grow to fit and never shrink, bad values are refused", () => {
  const f = T.open({ voice: "af_heart", scenes: [{ type: "title", dur: 2, lines: ["Hello", "there"] }, { type: "chart", dur: 9, items: [{ value: 20, unit: "%", label: "Oxygen" }] }, { type: "cta", dur: 3, say: "Mine." }] }), d = T.draftVoice(f);
  assert.deepEqual(d.scenes.map((x) => x.say), ["Hello there.", "Oxygen: 20 percent.", "Mine."]); assert.equal(f.scenes[0].say, undefined);
  assert.deepEqual(T.fitVoice(d, { s1: 4, s2: 1, s3: 3 }).scenes.map((x) => x.dur), [4.7, 9, 4.3]); assert.equal(T.split(d, "s1", 1).scenes[1].say, undefined, "a line is not said twice");
  const [b] = filmBriefs({ film: { ...d, claims: ["20% Oxygen"], captions: false, mood: "none" }, id: "v", name: "V" }); assert.deepEqual([b.voice.voiceId, b.voice.captions, b.voice.script.length, b.voice.script[0].scene], ["af_heart", false, 3, "s1"]);
  assert.equal(filmBriefs({ film: { ...d, claims: ["20% Oxygen"], voice: undefined }, id: "v", name: "V" })[0].voice, undefined, "no voice, no speech");
  for (const x of [{ voice: "../x" }, { voice: "constructor" }, { mood: "toString" }]) assert.throws(() => filmBriefs({ film: { ...d, claims: ["20% Oxygen"], ...x }, id: "v", name: "V" }), /voice: one of/);
  assert.match(filmProblems({ scenes: [{ id: "a", type: "title", dur: 3, lines: ["x"], say: "y".repeat(301) }] }).join(), /say/);
});
test("speaking styles: the film's, a scene's own, refusals, and films without one unchanged", async () => {
  const film = { voice: "am_fenrir", tone: "warm", scenes: [{ type: "title", dur: 4, lines: ["Hi"], say: "Hi.", tone: "excited" }, { type: "cta", dur: 4, say: "Bye." }] }, tones = (f) => filmBriefs({ film: f, id: "t", name: "T" })[0].voice.script.map((l) => l.tone);
  assert.deepEqual(tones(film), ["excited", "warm"]); assert.ok(filmBriefs({ film: { ...film, tone: undefined, scenes: [{ ...film.scenes[0], tone: undefined }, film.scenes[1]] }, id: "t", name: "T" })[0].voice.script.every((l) => !("tone" in l)));
  assert.throws(() => tones({ ...film, tone: "constructor" }), /tone: one of/); assert.throws(() => tones({ ...film, scenes: [{ ...film.scenes[0], tone: "loud" }, film.scenes[1]] }), /tone: one of/);
  const s = await studio(), a = await s.as("to", ["read", "render"]); await assert.rejects(a.speak("Hi", "af_heart", "toString"), refused(400, /tone/)); await assert.rejects(a.speak("Hi", "cx_lively", "warm", 1.5), refused(400, /take/)); assert.throws(() => tones({ ...film, scenes: [{ ...film.scenes[0], take: -1 }, film.scenes[1]] }), /take/); assert.equal(filmBriefs({ film: { ...film, scenes: [{ ...film.scenes[0], take: 2 }, film.scenes[1]] }, id: "t", name: "T" })[0].voice.script[0].take, 2); assert.equal((await a.createFilm({ name: "T", film })).film.tone, "warm");
});
test("a styled line is spoken, polished, evenly loud, made once, and calm styles take longer than lively ones", { skip: !(kokoroAvailable() && kokoroModelPresent()) && "needs the local voice" }, () => {
  const say = (tone) => speak("Your cup can wait.", { voiceId: "am_fenrir", tone }), [e, c, plain] = ["excited", "serious", undefined].map(say); assert.ok(c.seconds > e.seconds * 1.1, `${c.seconds} against ${e.seconds}`); assert.equal(new Set([e.key, c.key, plain.key]).size, 3); assert.equal(say("excited").key, e.key);
  for (const x of [e, c]) { const a = probe(x.file).streams[0]; assert.equal(a.sample_rate, "48000"); const v = Number(/mean_volume: (-?[\d.]+)/.exec(run("ffmpeg", ["-hide_banner", "-i", x.file, "-af", "volumedetect", "-f", "null", "-"]).stderr)[1]); assert.ok(v > -30 && v < -17, `level ${v}`); }
});
test("expressive voice: numbers and signs are said as words, and without the download it says how to get it", { skip: !kokoroAvailable() && "needs .venv-voice" }, () => {
  const py = HF_ENV.HYPERFRAMES_PYTHON || "python3", said = ["Save $20 in 3 days", "1,250 cups, 98.5% full", "Since 1995 & 2024", "$1.50 — “ok”…", "Room 1205"];
  const out = JSON.parse(run(py, ["-c", "import sys,json; sys.path.insert(0,sys.argv[1]); import expressive as e; print(json.dumps([e.words(t) for t in json.loads(sys.argv[2])]))", path.join(PKG_ROOT, "adapters/voice"), JSON.stringify(said)], { env: HF_ENV }).stdout);
  assert.deepEqual(out, ["Save twenty dollars in three days.", "One thousand two hundred fifty cups, ninety-eight point five percent full.", "Since nineteen ninety-five and two thousand twenty-four.", 'One dollar fifty, "ok"...', "Room twelve oh five."]);
  const bare = run(process.execPath, ["--no-warnings", "--input-type=module", "-e", `const { speak } = await import(${JSON.stringify(pathToFileURL(path.join(PKG_ROOT, "adapters/voice/voice.mjs")).href)}), { filmOptions } = await import(${JSON.stringify(pathToFileURL(path.join(PKG_ROOT, "engine/film.mjs")).href)}); console.log(filmOptions().voices.cx_lively); try { speak("Never said before ${Date.now()}", { voiceId: "cx_lively" }); } catch (e) { console.log(e.message); }`], { env: { ...process.env, HOME: os.tmpdir(), USERPROFILE: os.tmpdir() } }).stdout;
  assert.match(bare, /needs a free 1 GB download\n.*npm run models:expressive/); assert.equal(filmBriefs({ film: { voice: "cx_lively", tone: "excited", scenes: [{ type: "title", dur: 4, lines: ["Hi"], say: "Hi." }, { type: "cta", dur: 4 }] }, id: "x", name: "X" })[0].voice.voiceId, "cx_lively");
});
test("expressive voice speaks a line, evenly loud, once", { skip: !(kokoroAvailable() && expressivePresent()) && "needs npm run models:expressive", timeout: 120000 }, () => {
  const a = speak("Slow down.", { voiceId: "cx_standard", tone: "warm" }); assert.ok(a.seconds > 0.5 && a.seconds < 3, `${a.seconds} s`); assert.equal(probe(a.file).streams[0].sample_rate, "48000"); assert.equal(speak("Slow down.", { voiceId: "cx_standard", tone: "warm" }).key, a.key); assert.notEqual(speak("Slow down.", { voiceId: "am_fenrir", tone: "warm" }).key, a.key);
});
test("voice over the API: needs a key, only known voices, only its own files", async () => {
  const s = await studio(), a = await s.as("v", ["read", "render"]), viewer = await s.as("w", ["read"]);
  await assert.rejects(viewer.speak("Hi"), refused(403)); await assert.rejects(a.speak("Hi", "--output"), refused(400, /voice/)); await assert.rejects(a.speak(" "), refused(400)); await assert.rejects(a.speak("x".repeat(301)), refused(400));
  for (const k of ["..%2f..%2fkeys", "a".repeat(64)]) assert.equal((await fetch(`${s.base}/api/film/voice/${k}`, { headers: { authorization: `Bearer ${a.key}` } })).status, 404);
  assert.equal((await fetch(`${s.base}/api/film/voice/${"a".repeat(64)}`)).status, 401);
});

test("openings: one more video each, the same film after the first words, and clear refusals", async () => {
  const film = { voice: "af_heart", scenes: [{ type: "title", dur: 3, lines: ["Hello"], accent: ["Hello"], say: "Hello." }, { type: "title", dur: 3, lines: ["Middle"] }, { type: "cta", dur: 3, lines: ["Go"] }], openings: [{ lines: ["Cold coffee", "again?"] }, { lines: ["Warm all day"], say: "Warm. All day." }] }, all = filmBriefs({ film, id: "o", name: "O", aspects: ["16:9", "9:16"] });
  assert.deepEqual(all.map((b) => b.projectId), ["o-16x9", "o-9x16", "o-h2-16x9", "o-h2-9x16", "o-h3-16x9", "o-h3-9x16"]); assert.deepEqual([0, 2, 4].map((i) => [all[i].hook, all[i].variant.hook, all[i].voice.script[0].text]), [["Hello", 1, "Hello."], ["Cold coffee again?", 2, "Cold coffee again?"], ["Warm all day", 3, "Warm. All day."]]);
  assert.deepEqual(all[2].content.scenes.slice(1), all[0].content.scenes.slice(1)); assert.equal(all[2].content.scenes[0].accent, undefined);
  for (const [openings, m] of [[[{ lines: ["Hello"] }], /twice/], [[{ lines: ["x".repeat(61)] }], /60 letters/], [Array(6).fill({ lines: ["a"] }), /up to 5/], [[{}], /openings/], ["x", /openings/]]) assert.throws(() => filmBriefs({ film: { ...film, openings }, id: "o", name: "O" }), m);
  assert.throws(() => filmBriefs({ film: { openings: [{ lines: ["a"] }], scenes: [{ type: "cta", dur: 8 }] }, id: "o", name: "O" }), /no scene with words/);
  const s = await studio(), a = await s.as("op", ["read", "render"]), p = await a.createFilm({ name: "Open", film }), q = await a.editFilm(p.id, [{ op: "film", set: { openings: [{ lines: ["New one"] }] } }]); assert.deepEqual([p.briefIds.length, q.briefIds.length], [3, 2]); assert.match(JSON.stringify((await a.compare(p.id, 1, 2)).changes), /Other openings.*Cold coffee again\?; Warm all day.*New one/);
});

test("promises in any words need the owner's yes before a film is saved; plain words do not", async () => {
  for (const [t, why] of [["Earn while you sleep", /earnings/], ["Save $500 a month", /money/], ["Results guaranteed", /guarantee/], ["Trusted by teams", /others/], ["The best bottle", /better/], ["Keeps cold for 24 hours", /measured/], ["Grow 3x faster", /measured/], ["Cuts work by 40%", /measured/]]) assert.match(promise(t) || "", why, t);
  for (const t of ["Cold coffee by noon?", "Too many tabs open", "3 steps to start", "Made for busy mornings", "Learn more", undefined]) assert.equal(promise(t), null, String(t));
  const s = await studio(), a = await s.as("cl", ["read", "render"]), scenes = [{ id: "a", type: "title", dur: 4, lines: ["Hello"], say: "Hello." }, { id: "z", type: "cta", dur: 4 }], film = { voice: "af_heart", scenes };
  await assert.rejects(a.createFilm({ name: "C", film: { ...film, openings: [{ lines: ["Earn more", "every day"] }] } }), refused(400, /"Earn more every day" \(earnings\)/)); await assert.rejects(a.createFilm({ name: "C", film, cta: "Get the best deal" }), refused(400, /best deal/));
  const p = await a.createFilm({ name: "C", film: { ...film, openings: [{ lines: ["Earn more", "every day"] }], claims: ["Earn more every day"] } }); assert.equal(p.briefIds.length, 2, "the spoken form of a confirmed line is confirmed too");
  await assert.rejects(a.editFilm(p.id, [{ op: "update", id: "a", set: { say: "Trusted by thousands of teams." } }]), refused(400, /what others say/));
  const l = await a.livePreview({ film: { scenes: [{ ...scenes[0], lines: ["Number one", "in town"] }, scenes[1]] }, aspect: "16:9", name: "C" }); assert.deepEqual([l.unconfirmed, l.reasons], [["Number one in town"], { "Number one in town": "better than all others" }]);
  const long = `${"Quiet words come first. ".repeat(11)}Guaranteed.`; assert.ok(long.length > 200); await a.createFilm({ name: "C", film: { ...film, scenes: [{ ...scenes[0], say: long }, scenes[1]], claims: [long] } });
});

test("screen ads and brand kits ask about promises too; a confirmed line stays confirmed and does not hide a rejected copy", async () => {
  const s = await studio(), a = await s.as("sc", ["read", "render"]), PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"), up = await a.upload("p.png", PNG), kitBody = { name: "K", cta: "Start free", tagline: "The best way to work" };
  await assert.rejects(s.admin.req("POST", "/api/brand-kits", kitBody), (e) => e.status === 400 && /better than all/.test(e.message)); const kit = await s.admin.req("POST", "/api/brand-kits", { ...kitBody, confirmed: ["The best way to work"] }); assert.deepEqual(kit.claims, ["The best way to work"]);
  await assert.rejects(s.admin.req("PUT", `/api/brand-kits/${kit.id}`, { cta: "Double your sales" }), refused(400, /Double your sales/)); assert.equal((await s.admin.req("PUT", `/api/brand-kits/${kit.id}`, { cta: "Start now" })).cta, "Start now");
  const body = { name: "Ad", inputs: [up.path], brandKitId: kit.id, aspects: ["1:1"], durations: [15], hooks: [{ lines: ["Save 10 hours", "every week"] }] }; await assert.rejects(a.createProject(body), refused(400, /"Save 10 hours every week" \(a measured result\)/));
  const p = await a.createProject({ ...body, confirmed: ["Save 10 hours every week"] }); assert.deepEqual(p.options.confirmed, ["Save 10 hours every week"]);
  const edit = (b) => a.req("PATCH", `/api/projects/${p.id}`, b); await assert.rejects(edit({ cta: "Earn today" }), refused(400, /Earn today/)); const q = await edit({ cta: "Earn today", confirmed: ["Earn today"] }); assert.deepEqual(q.options.confirmed, ["Save 10 hours every week", "Earn today"]); await edit({ benefitLine: "Made for you" });
  await assert.rejects(a.req("POST", `/api/projects/${p.id}/remix`, { hooks: [{ lines: ["Results guaranteed"] }] }), refused(400, /guarantee/)); assert.equal((await a.req("POST", `/api/projects/${p.id}/remix`, { aspects: ["9:16"] })).briefIds.length, 1);
});

test("bright stages, fast moves, big words and the product on the end card: what is allowed, and captions that repeat a headline stay away", () => {
  const glb = "assets/demo/nordlys-flask.glb", make = (scenes, assets = [{ role: "model", path: glb }]) => filmBriefs({ film: { voice: "af_heart", assets, scenes }, id: "n", name: "N" }), end = { type: "cta", dur: 4, product: true, big: true, lines: ["Go"] };
  assert.equal(make([{ type: "product", shot: "fly", world: "studio", word: "NORDLYS", align: "lower", lines: ["Hi"] }, end]).length, 1);
  assert.throws(() => make([{ type: "title", dur: 4, lines: ["Hi"] }, end], []), /3D model/); assert.throws(() => make([{ type: "product", word: "MUCHTOOLONGWORD" }, end]), /up to 12 letters/); assert.throws(() => make([{ type: "title", lines: ["Hi"], word: "NO" }, end]), /only a product scene/); assert.throws(() => make([{ type: "product" }, { ...end, shot: "explode" }]), /other than explode/);
  const [b] = make([{ id: "a", type: "title", dur: 4, lines: ["Your cup", "can wait."], say: "Your cup can wait." }, { id: "b", type: "title", dur: 4, lines: ["Slow down."], say: "Take your time today." }, end]), said = (html) => [...html.matchAll(/class="cap-line">(.*?)<\/span><\/div>/g)].map((m) => m[1].replace(/<[^>]+>/g, "")).join(" ");
  const { html } = livePage(b, { nonce: "x", fileUrl: (p) => p }); assert.equal(said(html), "Take your time today."); assert.match(html.replaceAll("&quot;", '"'), /"type":"product"[^']*"shot":"rise"/);
  const l = concepts({ ...ask }); assert.ok(l.some((c) => c.film.scenes.some((s) => s.world === "studio" && s.type === "product")) && l.every((c) => c.film.scenes.at(-1).product), "suggested films use them");
});
