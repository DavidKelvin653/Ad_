// The film editor in a real browser: what a person clicks is what gets saved, and the live picture shows it.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { PKG_ROOT } from "../scripts/lib/brief.mjs";
import { studio, cleanUp, workspace } from "./helpers.mjs";

const exe = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium"].find((p) => p && fs.existsSync(p)), opts = { skip: !exe && "needs a browser: set CHROME_PATH", timeout: 90000 };
const dir = workspace(), f = (n) => path.join(dir, n); let s, a, browser;
before(async () => {
  if (!exe) return; s = await studio(); a = await s.as("ed", ["read", "render"]); browser = await chromium.launch({ executablePath: exe, args: ["--autoplay-policy=no-user-gesture-required"] });
  ffmpeg(["-f", "lavfi", "-i", "color=c=0x00ff00:s=640x360:d=5:r=30", "-f", "lavfi", "-i", "sine=frequency=3000:duration=5", "-pix_fmt", "yuv420p", "-c:a", "aac", f("green.mp4")]); ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=640x360", "-frames:v", "1", f("red.png")]);
});
after(async () => { await browser?.close(); await cleanUp(); });
async function open(film, more = {}) {
  const p = await a.createProject({ name: "Editor", film, aspects: ["16:9"], ...more }), pg = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errors = [];
  pg.on("pageerror", (e) => errors.push(e.message)); pg.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} ${m.location().url}`)); await pg.setExtraHTTPHeaders({ authorization: `Bearer ${a.key}` }); await pg.goto(`${s.base}/#/film/${p.id}`); await pg.waitForSelector("#p-mood");
  const settled = async () => { await pg.waitForFunction(() => document.querySelector("#f-stage").getAttribute("aria-busy") === "false" && document.querySelectorAll("#f-stage iframe").length === 1, null, { timeout: 30000 }); };
  const file = async (click, name) => { const c = pg.waitForEvent("filechooser"); await click(); await (await c).setFiles(name); };
  const save = async () => { await pg.click("#f-save"); await pg.waitForURL(/#\/project\//); return (await a.project(p.id)).film; };
  return { p, pg, errors, settled, file, save, live: () => pg.frames().find((x) => /\/live\/page\//.test(x.url())) };
}
const base = { scenes: [{ id: "a", type: "title", dur: 4, lines: ["Hello"] }, { id: "z", type: "cta", dur: 4 }] };
test("files join a film that already exists: each brings its scene, undo takes both away, clip sound can be kept", opts, async () => {
  const e = await open(base), { pg } = e; await e.settled();
  await e.file(() => pg.click("#f-file"), f("green.mp4")); await pg.waitForSelector("#p-sound"); await e.settled();
  assert.deepEqual(await e.live().evaluate(() => { const v = document.querySelector("video"); return [v.style.visibility, v.videoWidth]; }), ["visible", 640]);
  await pg.check("#p-sound"); await pg.selectOption("#p-music", "off"); await e.file(() => pg.selectOption("#f-add", "image"), f("red.png")); await pg.waitForFunction(() => document.querySelectorAll("[data-scene]").length === 4);
  await e.file(() => pg.click("#f-file"), path.join(PKG_ROOT, "assets/demo/nordlys-flask.glb")); await pg.waitForFunction(() => document.querySelectorAll("[data-scene]").length === 5); await pg.click("#f-undo"); await pg.waitForFunction(() => document.querySelectorAll("[data-scene]").length === 4); await e.settled();
  const film = await e.save(); assert.deepEqual(film.scenes.map((x) => [x.type, x.asset, x.sound]), [["title", undefined, undefined], ["clip", "video", true], ["image", "image", undefined], ["cta", undefined, undefined]]);
  assert.equal(film.scenes[1].music, "off"); assert.deepEqual(film.assets.map((x) => x.role), ["video", "image"], "the undone model is gone"); assert.deepEqual(e.errors, []);
});
test("captions show in the live picture at the moment they are said, and can be switched off", opts, async () => {
  const e = await open({ ...base, voice: "af_heart", scenes: [{ ...base.scenes[0], say: "Every word can be read." }, base.scenes[1]] }), { pg } = e; await e.settled();
  const words = async (t) => { await e.live().evaluate((t) => film.seek(t), t); return e.live().evaluate(() => [...document.querySelectorAll(".clip.caption")].filter((c) => getComputedStyle(c).visibility === "visible").map((c) => c.textContent.trim()).join("|")); };
  assert.equal(await words(0.1), ""); assert.match(await words(0.6), /^Every word/); assert.equal(await words(6), "");
  await pg.uncheck("#v-caps"); await e.settled(); assert.equal(await words(0.6), ""); assert.equal((await e.save()).captions, false); assert.deepEqual(e.errors, []);
});

test("formats, button text and the part of a picture in view are changed in the editor; every format gets a video", opts, async () => {
  const up = await a.upload("red.png", fs.readFileSync(f("red.png"))), e = await open({ assets: [{ role: "i", path: up.path }], scenes: [{ id: "p", type: "image", asset: "i", dur: 4 }, base.scenes[1]] }), { pg } = e; await e.settled();
  assert.equal(await pg.isDisabled("#f-save"), true); await pg.locator("#p-focus").fill("20"); await pg.click('[data-shape="9:16"]'); await pg.fill("#p-cta", "Shop now"); await e.settled();
  assert.deepEqual(await e.live().evaluate(() => [document.querySelector("#root").className.includes("ar-tall"), document.querySelector(".btn").textContent.trim(), getComputedStyle(document.querySelector(".pic img")).objectPosition]), [true, "Shop now", "20% 50%"]);
  await pg.click('[data-shape="16:9"]'); await pg.click('[data-shape="9:16"]'); assert.match(await pg.textContent("body"), /at least one format/); await pg.click('[data-shape="1:1"]'); await e.save();
  const p = await a.project(e.p.id); assert.deepEqual([p.options.aspects, p.options.cta, p.film.scenes[0].focus, p.briefIds.length], [["1:1", "9:16"].sort((x, y) => p.options.aspects.indexOf(x) - p.options.aspects.indexOf(y)), "Shop now", 20, 2]); assert.deepEqual(e.errors, []);
});
test("other openings: suggested or typed, seen in the live picture, and each becomes its own video", opts, async () => {
  const e = await open(base, { hookSlots: { product: "Nordlys", pain: "cold coffee", outcome: "warm drinks" } }), { pg } = e; await e.settled(); assert.equal(await pg.isVisible("#f-open"), false);
  await pg.fill("#p-open", "Cold coffee | by noon?"); await e.settled(); await pg.selectOption("#f-open", "1"); await e.settled(); const words = () => e.live().evaluate(() => [...document.querySelectorAll("#a .h > div")].map((x) => x.textContent.trim()));
  assert.deepEqual(await words(), ["Cold coffee", "by noon?"]); await pg.click("#p-ideas"); await pg.waitForFunction(() => document.querySelector("#p-open").value.split("\n").length > 1); await pg.selectOption("#f-open", "0"); await e.settled(); assert.deepEqual(await words(), ["Hello"]);
  const film = await e.save(), p = await a.project(e.p.id); assert.deepEqual(film.openings[0], { lines: ["Cold coffee", "by noon?"] }); assert.equal(p.briefIds.length, film.openings.length + 1); assert.equal(p.briefMeta[p.briefIds[1]].hook, "Cold coffee by noon?"); assert.equal(film.scenes[0].lines[0], "Hello", "the film's own words stay"); assert.deepEqual(e.errors, []);
});
test("a promise in an opening that is not on screen is asked about, and can be saved once confirmed", opts, async () => {
  const e = await open(base), { pg } = e; await e.settled(); await pg.fill("#p-open", "Results guaranteed"); await e.settled(); assert.match(await pg.textContent("#f-claims"), /Results guaranteed.*prove it.*guarantee/); await pg.click("#f-save"); await pg.waitForFunction(() => /please confirm/.test(document.body.textContent)); assert.match(pg.url(), /#\/film\//);
  await pg.check("[data-claim]"); const film = await e.save(); assert.deepEqual([film.claims, film.openings.length], [["Results guaranteed"], 1]); assert.deepEqual(e.errors.filter((x) => !/status of 400/.test(x)), []);
});
test("a screen ad with a promise opens a question; a no saves nothing, a yes saves", opts, async () => {
  const up = await a.upload("red.png", fs.readFileSync(f("red.png"))), p = await a.createProject({ name: "Ad", inputs: [up.path], aspects: ["1:1"], durations: [15], hooks: [{ lines: ["Plain words"] }] }), pg = await browser.newPage(); await pg.setExtraHTTPHeaders({ authorization: `Bearer ${a.key}` }); await pg.goto(`${s.base}/#/edit/${p.id}`); await pg.waitForSelector("#e-hooks");
  await pg.fill("#e-hooks", "Earn more | today"); await pg.click("#e-save"); await pg.waitForSelector("#c-yes"); assert.match(await pg.textContent("#dialog"), /Earn more today.*earnings/); assert.equal(await pg.isDisabled("#c-yes"), true); await pg.click("#c-no"); await pg.waitForFunction(() => /Not saved/.test(document.body.textContent)); assert.equal((await a.project(p.id)).options.hooks[0].lines[0], "Plain words");
  await pg.click("#e-save"); await pg.check("[data-true]"); await pg.click("#c-yes"); await pg.waitForURL(/#\/project\//); assert.deepEqual((await a.project(p.id)).options.confirmed, ["Earn more today"]);
});
test("a dissolve chosen in the editor shows both pictures at once, for every kind of scene, and is gone afterwards", opts, async () => {
  const red = await a.upload("red.png", fs.readFileSync(f("red.png"))), clip = await a.upload("green.mp4", fs.readFileSync(f("green.mp4"))), e = await open({ assets: [{ role: "i", path: red.path }, { role: "k", path: clip.path }], scenes: [{ id: "a", type: "title", dur: 4, lines: ["Hello"] }, { id: "i", type: "image", asset: "i", dur: 4, in: "dissolve", inFor: 1 }, { id: "k", type: "clip", asset: "k", dur: 4, in: "dissolve", inFor: 1 }, { id: "j", type: "image", asset: "i", dur: 4, in: "dissolve", inFor: 1 }, { id: "l", type: "clip", asset: "k", dur: 4 }, { id: "m", type: "clip", asset: "k", dur: 4, in: "dissolve", inFor: 1 }, { id: "z", type: "cta", dur: 4 }] }), { pg } = e; await e.settled();
  const at = (t) => e.live().evaluate((t) => { film.seek(t); const o = (q) => { const x = document.querySelector(q); return x ? +Number(getComputedStyle(x).opacity).toFixed(2) : null; }, c = document.querySelector("#i canvas.ghost"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let lit = 0; for (let i = 0; i < d.length; i += 4) lit += d[i] + d[i + 1] + d[i + 2] > 30; return { world: o("#i canvas.ghost"), drawn: lit > 0, image: o("#k .ghost"), clip: o("#vg-j"), next: o("#j .pic"), shade: o("#m .shade"), shown: getComputedStyle(document.querySelector("#vg-j")).visibility }; }, t);
  const one = await at(4.5); assert.deepEqual([one.world, one.drawn], [0.5, true]); assert.equal((await at(5.2)).world, 0); assert.equal((await at(8.5)).image, 0.5); const three = await at(12.5); assert.deepEqual([three.clip, three.next, three.shown], [1, 0.5, "visible"], "a picture lies above every clip, so the new picture fades in"); assert.equal((await at(14)).shown, "hidden");
  assert.equal((await at(20.5)).shade, 0.5); await pg.click('[data-scene="z"]'); await pg.selectOption("#p-in", "dissolve"); await e.settled(); assert.equal((await e.save()).scenes[6].in, "dissolve"); assert.deepEqual(e.errors, []);
});
test("stage, word, big letters and the product on the end card are set in the editor and drawn", opts, async () => {
  const glb = await a.upload("m.glb", fs.readFileSync(path.join(PKG_ROOT, "assets/demo/nordlys-flask.glb"))), e = await open({ assets: [{ role: "model", path: glb.path }], scenes: [{ id: "a", type: "product", dur: 4, lines: ["Hello"] }, { id: "z", type: "cta", dur: 4, lines: ["Go"] }] }), { pg } = e; await e.settled();
  const look = (t) => e.live().evaluate((t) => { film.seek(t); const g = document.querySelector("#gl"), c = document.createElement("canvas"); c.width = 64; c.height = 36; const x = c.getContext("2d"); x.drawImage(g, 0, 0, 64, 36); const d = x.getImageData(0, 0, 64, 36).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2]; return sum / (64 * 36 * 3); }, t);
  const dark = await look(2); await pg.selectOption("#p-world", "studio"); await pg.selectOption("#p-shot", "fly"); await pg.fill("#p-word", "HELLO"); await pg.press("#p-word", "Tab"); await pg.check("#p-big"); await e.settled(); const lit = await look(2); assert.ok(lit > dark * 1.8, `the studio is bright: ${lit} against ${dark}`);
  await pg.selectOption("#p-voice", "am_fenrir"); assert.equal(await pg.inputValue("#f-tone"), "natural"); await pg.selectOption("#f-tone", "warm"); await pg.fill("#p-say", "Hello there."); await pg.press("#p-say", "Tab"); await pg.selectOption("#p-tone", "excited"); const quiet = Buffer.alloc(844); quiet.write("RIFF"); quiet.writeUInt32LE(836, 4); quiet.write("WAVEfmt ", 8); quiet.writeUInt32LE(16, 16); quiet.writeUInt16LE(1, 20); quiet.writeUInt16LE(1, 22); quiet.writeUInt32LE(8000, 24); quiet.writeUInt32LE(16000, 28); quiet.writeUInt16LE(2, 32); quiet.writeUInt16LE(16, 34); quiet.write("data", 36); quiet.writeUInt32LE(800, 40); await pg.route("**/none.wav", (r) => r.fulfill({ contentType: "audio/wav", body: quiet }));
  const asked = []; await pg.route("**/api/film/voice", (r) => { asked.push(r.request().postDataJSON()); return r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ seconds: 1, url: "/none.wav" }) }); }); assert.equal(await pg.locator("#p-take").count(), 0, "only for voices that vary");
  await pg.selectOption("#p-voice", "cx_lively"); await pg.click("#p-take"); await pg.waitForFunction(() => /1\.0 s to say/.test(document.querySelector("#p-secs")?.textContent)); assert.deepEqual([asked.at(-1).voice, asked.at(-1).tone, asked.at(-1).take], ["cx_lively", "excited", 1]); await pg.unroute("**/api/film/voice"); await pg.selectOption("#p-voice", "am_fenrir"); await pg.click('[data-scene="z"]'); await pg.check("#p-product"); await e.settled(); const film = await e.save(); assert.deepEqual([film.voice, film.tone, film.scenes[0].tone], ["am_fenrir", "warm", "excited"]); assert.deepEqual([film.scenes[0].world, film.scenes[0].shot, film.scenes[0].word, film.scenes[0].big, film.scenes[1].product], ["studio", "fly", "HELLO", true, true]); assert.deepEqual(e.errors, []);
});
test("full scenes with captions fit every format: nothing leaves the frame, nothing covers anything else", opts, async () => {
  const glb = await a.upload("m.glb", fs.readFileSync(path.join(PKG_ROOT, "assets/demo/nordlys-flask.glb"))), lines = ["The bottle that", "keeps its promise"], text = "Double walls and an amber seal keep drinks warm all day.", five = [1, 2, 3, 4, 5];
  const scenes = [{ type: "title", lines, text, kicker: "NORDLYS" }, { type: "product", lines, text }, { type: "product", shot: "explode", lines: ["Every part counts"], parts: glb.parts.slice(0, 5).map((node) => ({ node, title: "Steel inner wall", text: "Stays cool to touch" })) }, { type: "points", lines, text, items: five.map((i) => ({ title: `Strong point number ${i}`, text: "A short explanation of why it matters" })) },
    { type: "chart", lines, text, items: five.map((i) => ({ value: i * 100, unit: " ml", label: `Measured volume ${i}` })) }, { type: "plot", lines, text, plot: { x: [0, 10], y: [-1.5, 1.5], fns: [{ expr: "sin(x)" }, { expr: "cos(x)" }] } }, { type: "science", lines, text, sim: { kind: "projectile" } }, { type: "cta", lines }].map((x, i) => ({ id: `s${i + 1}`, dur: 5, say: "A caption of several words sits right here.", ...x }));
  const wrong = (await Promise.all(["9:16", "4:5", "1:1", "16:9"].map(async (aspect) => {
    const r = await a.livePreview({ film: { voice: "af_heart", assets: [{ role: "model", path: glb.path }], scenes }, aspect, name: "Nordlys" }), pg = await browser.newPage({ viewport: { width: r.width, height: r.height } }), out = []; await pg.setExtraHTTPHeaders({ authorization: `Bearer ${a.key}` }); await pg.goto(s.base + r.url); await pg.evaluate(() => film.ready);
    for (const [i, x] of scenes.entries()) { await pg.evaluate((t) => film.seek(t), i * 5 + 3); out.push(...(await pg.evaluate((id) => {
      const box = (el) => el.getBoundingClientRect(), all = [...document.getElementById(id).querySelectorAll(".h,.txt,.k,.pt,.it,.bar,.plot,.legend,.reads>div,.btn")].map((el) => [el.classList[0] || el.tagName, box(el)]), cap = [...document.querySelectorAll(".clip.caption")].find((c) => c.style.visibility === "visible"), bad = []; if (cap) all.push(["caption", box(cap.querySelector(".cap-line"))]);
      all.forEach(([n, p], i) => { if (p.left < -1 || p.top < -1 || p.right > innerWidth + 1 || p.bottom > innerHeight + 1) bad.push(`${n} leaves the frame`); for (const [m, q] of all.slice(i + 1)) if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 3) bad.push(`${n} touches ${m}`); }); return [...new Set(bad)];
    }, x.id)).map((m) => `${aspect} ${x.type}: ${m}`)); }
    await pg.close(); return out;
  }))).flat(); assert.deepEqual(wrong, []);
});
