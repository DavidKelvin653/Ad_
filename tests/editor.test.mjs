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
async function open(film) {
  const p = await a.createFilm({ name: "Editor", film }), pg = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errors = [];
  pg.on("pageerror", (e) => errors.push(e.message)); pg.on("console", (m) => m.type() === "error" && errors.push(`${m.text()} ${m.location().url}`)); await pg.setExtraHTTPHeaders({ authorization: `Bearer ${a.key}` }); await pg.goto(`${s.base}/#/film/${p.id}`); await pg.waitForSelector("#p-mood");
  const settled = async () => { await pg.waitForTimeout(500); await pg.waitForFunction(() => { const f = document.querySelectorAll("#f-stage iframe"); return f.length === 1 && f[0].style.visibility === ""; }, null, { timeout: 30000 }); };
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
