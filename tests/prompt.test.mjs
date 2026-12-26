// Editing by telling: sentences become exact edits, what is not understood changes nothing, and footage is really cut.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";
import { editByPrompt, wishes } from "../app/prompt.mjs";
import * as T from "../app/timeline.mjs";
import { behind, PERSON_MODEL } from "../engine/edit.mjs";
import { studio, cleanUp, workspace } from "./helpers.mjs";

const film = { voice: "af_heart", mood: "confident", assets: [{ role: "video", path: "a.mp4" }, { role: "image", path: "b.png" }], scenes: [{ id: "a", type: "title", dur: 4, lines: ["Cold coffee", "by noon?"] }, { id: "b", type: "clip", asset: "video", dur: 10, sound: true }, { id: "c", type: "image", asset: "image", dur: 4, lines: ["Look here"] }, { id: "d", type: "points", dur: 4, items: [{ title: "Fast" }] }, { id: "e", type: "cta", dur: 4 }] };
const tell = (p, more) => editByPrompt(film, p, { sel: "b", ...more }), ids = (r) => r.film.scenes.map((s) => s.id).join(""), of = (r, id) => r.film.scenes.find((s) => s.id === id);

test("sentences become the edits they say", async () => {
  const is = async (p, check) => { const r = await tell(p); assert.deepEqual(r.missed, [], p); assert.ok(check(r), `${p} → ${r.did.join(" | ")}`); };
  await is("Make it 15 seconds", (r) => Math.abs(T.length(r.film) - 15) < 0.1); await is("delete scenes 2 and 3", (r) => ids(r) === "ade"); await is("move the last scene to the start", (r) => ids(r) === "eabcd"); await is("swap scene 1 and 3", (r) => ids(r) === "cbade"); await is("move scene 2 after scene 4", (r) => ids(r) === "acdbe");
  await is("Delete the last scene and make the first scene 6 seconds long", (r) => ids(r) === "abcd" && of(r, "a").dur === 6); await is("play scene 2 in slow motion", (r) => of(r, "b").rate === 0.5 && of(r, "b").dur === 20); await is("make scene 2 half as long", (r) => of(r, "b").dur === 5); await is("cut from 5 to 8 seconds", (r) => T.length(r.film) === 23); await is("keep only 0:03 to 0:09", (r) => T.length(r.film) === 6); await is("trim the last 2 seconds of the clip", (r) => of(r, "b").dur === 8);
  await is("make scene 2 brighter and warmer", (r) => of(r, "b").adjust.light === 1.2 && of(r, "b").adjust.warmth === 0.35 && !of(r, "c").adjust); await is("make all clips and pictures black and white except the last", (r) => of(r, "b").adjust.colour === 0); await is("rotate the clip 90 degrees", (r) => of(r, "b").adjust.turn === 90); await is("zoom in slowly on the picture", (r) => of(r, "c").adjust.move === "in"); await is("the clip is too dark", (r) => of(r, "b").adjust.light > 1);
  await is('change "cold coffee" to "Warm tea"', (r) => of(r, "a").lines[0] === "Warm tea"); await is("make the button say Buy now", (r) => r.cta === "Buy now"); await is('add a title "The end" at the end', (r) => r.film.scenes.at(-1).lines[0] === "The end"); await is('Put the text "Wow" on scene 2', (r) => of(r, "b").lines[0] === "Wow"); await is("make vertical and square versions", (r) => r.aspects.includes("9:16") && r.aspects.includes("1:1"));
  await is("remove the music", (r) => r.film.mood === "none"); await is("calmer music, a bit quieter", (r) => r.film.mood === "calm" && r.film.musicDb < 0); await is("mute the clip", (r) => !of(r, "b").sound); await is("make the clip 50% louder", (r) => of(r, "b").volume === 1.5); await is("use a male british voice", (r) => r.film.voice === "bm_george"); await is("add dissolves between the scenes", (r) => r.film.scenes.slice(1).every((s) => s.in === "dissolve") && !of(r, "a").in); await is("fade in at the start and fade out at the end", (r) => of(r, "a").in === "fade" && of(r, "e").out === "fade");
});
test("what is not understood or not possible changes nothing and is said", async () => {
  for (const p of ["Remove the person from the video", "Translate it to French", "Delete everything", "Delete scene 9", "Make it 500 seconds", "Add glitter"]) { const r = await tell(p); assert.equal(r.did.length, 0, `${p}: ${r.did}`); assert.equal(r.missed.length, 1); assert.deepEqual(r.film.scenes, T.open(film).scenes, p); }
  const r = await tell("Don't change the music, but make the clip brighter and add glitter"); assert.equal(r.film.mood, "confident"); assert.equal(of(r, "b").adjust.light, 1.2); assert.equal(r.missed[0].text, "add glitter"); assert.equal(film.scenes[1].adjust, undefined, "the film given stays as it was");
  assert.deepEqual(wishes('Change the title to "Fast, easy. And cheap", then make it brighter').map((w) => w.text), ['Change the title to "Fast, easy. And cheap"', "make it brighter"]); assert.equal((await tell("undo")).undo, true);
});
test("layers, freeze frames and caption style: by sentence, in step after cuts, and bad values are refused", async () => {
  const two = { ...film, assets: [...film.assets, { role: "video2", path: "c.mp4" }, { role: "image2", path: "my-logo.png" }], scenes: [film.scenes[0], film.scenes[1], { id: "g", type: "clip", asset: "video2", from: 1, dur: 6, sound: true }, ...film.scenes.slice(2)] }, say = (f, p) => editByPrompt(f, p, { sel: "b", media: { still: () => "assets/user/uploads/s.png", length: () => 60 } }), get = (r, id) => r.film.scenes.find((x) => x.id === id);
  const r = await say(two, "Put scene 3 in the bottom left corner of scene 2, round. Then put my logo in the top right corner of scene 1"); assert.deepEqual(r.missed, []); assert.deepEqual(get(r, "b").over, { asset: "video2", at: "bottom-left", shape: "round", from: 1, sound: true }); assert.deepEqual(get(r, "a").over, { asset: "image2", at: "top-right" }); assert.ok(!get(r, "g"));
  assert.equal(T.split(T.open(r.film), "b", 4, true).scenes[2].over.from, 5, "the video on top goes on where it was");
  const every = await say(r.film, "Put my logo in the top left corner"); assert.deepEqual(get(every, "b").over.map((o) => [o.asset, o.at]), [["video2", "bottom-left"], ["image2", "top-left"]], "a logo lies beside the video on top"); assert.equal(get(every, "e").over.asset, "image2"); assert.equal(T.split(T.open(every.film), "b", 4, true).scenes[2].over[0].from, 5); assert.equal(get(await say(every.film, "Remove the logo"), "b").over.asset, "video2"); assert.deepEqual(get(await say(every.film, "Make the logo bigger"), "b").over.map((o) => o.size), [undefined, 0.24]);
  const off = await say(r.film, "Remove the logo"); assert.ok(off.film.scenes.every((x) => x.over?.asset !== "image2"), "the logo is gone"); assert.ok(get(off, "b").over, "the other video stays");
  const z = await say(film, "Freeze the last frame of scene 2 for 3 seconds"), k = z.film.scenes.findIndex((x) => x.still); assert.deepEqual([z.film.scenes[k - 1].id, z.film.scenes[k].type, z.film.scenes[k].dur], ["b", "image", 3]);
  const c = await say(film, "Make the captions yellow, bigger and at the top"); assert.deepEqual(c.missed, []); assert.deepEqual(c.film.captionStyle, { color: "#FFD84D", size: "large", place: "top" });
  const { filmProblems, captionStyleProblem } = await import("../templates/film/scenes.mjs"), bad = (o) => filmProblems({ scenes: [{ type: "title", dur: 6, lines: ["A"], over: o }] }, { assets: { p: "image" } }).length; assert.equal(bad({ asset: "p", at: "top-left" }), 0); for (const o of [{ asset: "q", at: "center" }, { asset: "p", at: "x" }, { asset: "p", at: "center", size: 9 }, 5, [], Array(5).fill({ asset: "p", at: "center" }), [{ asset: "p", at: "center" }, null]]) assert.ok(bad(o)); assert.equal(bad([{ asset: "p", at: "top-left" }, { asset: "p", at: "center" }]), 0); for (const x of [{ color: "red;}" }, { size: "9" }, { font: "x" }, []]) assert.ok(captionStyleProblem(x));
});
test("captions break where a reader would, and a word ends where its sound ends", async () => {
  const { captions, mend } = await import("../engine/edit.mjs");
  let t = 0; const w = (s) => s.split(" ").map((x) => { t += 0.3; return [t - 0.3, t - 0.02, x]; }), lines = captions({ words: w("Is that just from the main, I mean, we have a menu and you can put it on the right click.") }).map((c) => c.text);
  assert.ok(lines.every((l) => l.split(" ").length > 1 && l.length < 32), lines.join(" | ")); assert.ok(lines.slice(0, -1).every((l) => !/\b(the|a|I|on|and|can)$/.test(l)), lines.join(" | ")); assert.equal(lines.join(" ").split(" ").length, 21);
  assert.deepEqual(mend([[0, 0.5, "double"], [0.5, 0.9, "-click"], [1, 3, "don't"], [3.2, 5, "to"]], [[1.1, 2.6], [3.6, 5.2]]), [[0, 0.9, "double-click"], [2.52, 3, "don't"], [3.2, 3.68, "to"]]);
});
test("the coloured word follows the voice: known word times reach the page, and bad ones are refused", async () => {
  const { captionPages } = await import("../templates/shared/base.mjs"), { filmProblems } = await import("../templates/film/scenes.mjs");
  assert.deepEqual(captionPages([{ start: 1, dur: 2, text: "when you left click it,", at: [0, 0.2, 0.9, 1.2, 1.5] }]).map((p) => p.words.map((x) => x.at)), [[0, 0.2, 0.9, 1.2, 1.5]]); assert.equal(captionPages([{ start: 1, dur: 2, text: "one two three four five six", at: [0] }]).length, 2);
  const clip = (at) => filmProblems({ scenes: [{ type: "clip", asset: "v", dur: 6, subs: [{ from: 0, to: 1, text: "Hello", at }] }] }, { assets: { v: "video" } }).length; assert.equal(clip([0]), 0); for (const x of ["0", ['"><script>'], [NaN], [-1]]) assert.ok(clip(x));
});
test("names given by hand or in a sentence reach the listener, and captions are heard again with them", async () => {
  let asked = 0; const media = { captions: () => (asked++, [{ from: 1, to: 2, text: "Hi Adaeze" }]), length: () => 60 }, say = (f, p) => editByPrompt(f, p, { sel: "b", media });
  const r = await say(film, "The names are Adaeze, Kowrywise and Systeme.io. Add captions"); assert.deepEqual(r.missed, []); assert.equal(r.film.names, "Adaeze, Kowrywise, Systeme.io"); assert.equal(asked, 1);
  const more = await say(r.film, "Names: Ngozi, Adaeze"); assert.equal(more.film.names, "Adaeze, Kowrywise, Systeme.io, Ngozi"); assert.equal(asked, 2); assert.match(more.did[0], /heard again/);
  assert.equal((await say(film, "Rename the names")).film.names, undefined); assert.equal((await say(film, `Names: ${"a".repeat(301)}`)).film.names, undefined);
  const { namesOf } = await import("../engine/edit.mjs"), { filmBriefs } = await import("../engine/film.mjs"); assert.equal(namesOf(" Ada\n eze ,B "), "Ada eze ,B"); assert.throws(() => filmBriefs({ film: { scenes: [{ type: "title", dur: 6, lines: ["A"] }], names: ["x"] }, id: "x", name: "x" }), /names/);
});
test("behind a person: sentences reach the right clip, clips without anyone are left alone, and sound or words are not meant", async () => {
  const calls = [], media = { behind: (x, w) => { if (x.id === "b2") throw new Error("no person stands out in this clip"); calls.push([x.id, w]); return { path: "assets/n.mp4", set: { from: null } }; }, asFilmed: () => ({ path: "a.mp4", set: { from: 3 } }), length: () => 60, silences: () => [] }, two = { ...film, scenes: [...film.scenes.slice(0, 2), { id: "b2", type: "clip", asset: "video", dur: 4 }, ...film.scenes.slice(2)] }, say = (f, p) => editByPrompt(f, p, { sel: "b", media });
  const r = await say(two, "Blur the background a lot"); assert.deepEqual(calls.pop(), ["b", { blur: 1.8 }]); assert.match(r.did[0], /scene 2: blurred\. Nobody stands out in scene 3/); assert.notEqual(of(r, "b").asset, "video"); assert.equal(of(r, "b2").asset, "video");
  await say(film, "Put the picture behind me"); assert.deepEqual(calls.pop(), ["b", { asset: "image" }]); await say(film, "Change the background of scene 2 to #112233"); assert.deepEqual(calls.pop(), ["b", { colour: "#112233" }]); await say(film, 'Change the background to "image"'); assert.deepEqual(calls.pop(), ["b", { asset: "image" }]);
  await say(film, "Put the picture behind me in scene 2"); assert.deepEqual(calls.pop(), ["b", { asset: "image" }]); await say(two, "Put scene 3 behind me in scene 2"); assert.equal(calls.length, 0, "the same clip"); const other = { ...film, assets: [...film.assets, { role: "video2", path: "c.mp4" }], scenes: [...film.scenes, { id: "z", type: "clip", asset: "video2", dur: 4 }] }; await say(other, `Put scene ${other.scenes.length} behind me in scene 2`); assert.deepEqual(calls.pop(), ["b", { asset: "video2" }]);
  assert.equal(of(await say(film, "Bring back the original background"), "b").from, 3); for (const p of ["Remove the background noise", "Lower the background music", "Put the title behind me", "Change the background of scene 1 to the city"]) await say(film, p); assert.equal(calls.length, 0); assert.equal((await say(film, "Change the background of scene 1 to the city")).film.scenes[0].world, "city");
});
test("clips: a cut or a new speed keeps the right piece, and a long recording is laid over several scenes", () => {
  const r = T.cutRange(T.open(film), 6, 8), [, b1, b2] = r.scenes; assert.deepEqual([b1.dur, b2.dur, b2.from], [2, 6, 4]);
  const one = { scenes: [{ id: "v", type: "clip", asset: "video", dur: 30 }] }, l = T.continueClip(T.open(one), "v", 75); assert.deepEqual(l.scenes.map((s) => [s.from || 0, s.dur]), [[0, 30], [30, 30], [60, 15]]); assert.equal(T.length(T.continueClip(T.open(one), "v", 4000)), 180);
});

const dir = workspace(), f = (n) => path.join(dir, n), exe = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium"].find((p) => p && fs.existsSync(p)); let s, a, up;
before(async () => {
  s = await studio(); a = await s.as("ed", ["read", "render"]); // 2 s of tone, 2 s of nothing, 2 s of tone; the picture always moves
  ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=6", "-f", "lavfi", "-i", "sine=frequency=500:duration=6", "-af", "volume='if(between(t,2,4),0.0005,1)':eval=frame", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", f("talk.mp4")]);
  ffmpeg(["-f", "lavfi", "-i", "color=c=orange:s=200x100", "-frames:v", "1", f("logo.png")]);
  up = await (await fetch(`${s.base}/api/uploads?name=talk.mp4`, { method: "POST", headers: { authorization: `Bearer ${a.key}` }, body: fs.readFileSync(f("talk.mp4")) })).json();
});
after(cleanUp);
test("hearing words: ums, a phrase and captions keep their place in a shortened clip", async () => {
  const { fillers, saying, captions, moved, minus } = await import("../engine/edit.mjs"), h = { words: [[0, 0.4, "Um,"], [0.5, 0.9, "welcome"], [1, 1.3, "back."], [3, 3.4, "Start"], [3.5, 3.9, "again."]] };
  assert.equal(fillers(h).length, 1); assert.deepEqual(saying(h, "start again").map(([a, b]) => [a.toFixed(2), b.toFixed(2)]), [["2.96", "3.96"]]); const c = captions(h); assert.deepEqual(c.map((x) => x.text), ["welcome back.", "Start again."]);
  const keep = minus([[0, 5]], [[1.5, 2.8]]); assert.deepEqual(keep, [[0, 1.5], [2.8, 5]]); assert.equal(moved(c, keep)[1].from, 1.7);
});
const own = () => ({ mood: "none", assets: [{ role: "video", path: up.path }], scenes: [{ id: "v", type: "clip", asset: "video", dur: 6, sound: true }] });
test("through the API: pauses leave the clip, the original stays, and the edited film can be saved", { timeout: 60000 }, async () => {
  const r = await a.tellFilm({ film: own(), prompt: "Cut the pauses. Make it warmer and square. Remove the background noise" }); assert.deepEqual(r.missed, []); assert.deepEqual(r.aspects, ["1:1"]);
  const [v] = r.film.scenes; assert.ok(v.dur > 3.8 && v.dur < 4.8, `${v.dur} s`); assert.equal(v.clean, true); assert.equal(v.adjust.warmth, 0.35); assert.match(r.film.assets[0].path, /^assets\/user\/uploads\/.*-tight-[0-9a-f]{10}\.mp4$/); assert.notEqual(r.film.assets[0].path, up.path);
  const p = await a.createProject({ name: "Told", film: r.film, aspects: r.aspects }); assert.deepEqual((await a.project(p.id)).film.scenes[0].adjust, { warmth: 0.35 });
  const back = await a.tellFilm({ film: own(), prompt: "Play it backwards and steady it" }); assert.deepEqual(back.missed, []); assert.match(back.film.assets[0].path, /-steady-/);
  await assert.rejects(a.tellFilm({ film: { ...own(), assets: [{ role: "video", path: "../../etc/passwd" }] }, prompt: "Cut the pauses" })); await assert.rejects(a.tellFilm({ film: own(), prompt: " " }));
});
test("in the app: a video goes in with a wish, the edit is shown, one press takes it back", { skip: !exe && "needs a browser: set CHROME_PATH", timeout: 90000 }, async () => {
  const b = await chromium.launch({ executablePath: exe }), pg = await b.newPage({ viewport: { width: 1280, height: 900 } }), errors = []; pg.on("pageerror", (e) => errors.push(e.message));
  try {
    await pg.setExtraHTTPHeaders({ authorization: `Bearer ${a.key}` }); await pg.goto(`${s.base}/#/film`); await pg.setInputFiles("#o-files", f("talk.mp4")); await pg.fill("#o-names", "Adaeze, Paystack"); await pg.fill("#o-say", "Cut the pauses, make it vertical and add glitter"); await pg.click("#o-go"); await pg.waitForSelector("#f-did .notice.info", { timeout: 40000 });
    assert.match(await pg.innerText("#f-did"), /Cut the pauses[\s\S]*Format: 9:16[\s\S]*Not done:[\s\S]*add glitter/); assert.equal(await pg.inputValue("#f-aspect"), "9:16"); assert.match(await pg.innerText("#f-state"), / 4\.\d s/);
    await pg.click("#f-unsay"); assert.match(await pg.innerText("#f-state"), / 6\.0 s$/); assert.equal(await pg.inputValue("#f-aspect"), "16:9"); 
    assert.ok((await pg.locator("#b-what option").evaluateAll((l) => l.map((o) => o.value))).includes("Change the background of # to white")); await pg.click("#p-look-more summary"); await pg.$eval("#a-light", (e) => { e.value = 1.5; e.oninput(); }); await pg.setInputFiles("#f-opick", f("logo.png")); await pg.waitForSelector("#o-at"); await pg.setInputFiles("#f-opick", f("talk.mp4")); await pg.waitForSelector("#o-which"); assert.equal(await pg.inputValue("#o-at"), "bottom-right"); await pg.selectOption("#o-which", "0"); await pg.selectOption("#o-at", "bottom-left"); const place = async () => { const fr = pg.frames().find((x) => /\/live\/page\//.test(x.url())); return fr?.evaluate(() => { const r = document.querySelector(".over")?.getBoundingClientRect(); return r && [r.left / innerWidth, r.bottom / innerHeight, document.querySelector(".adj").outerHTML.slice(0, 300)]; }).catch(() => null); };
    let box; for (const end = Date.now() + 20000; Date.now() < end; await pg.waitForTimeout(100)) { box = await place(); if (box?.[0] < 0.1) break; } assert.ok(box?.[0] < 0.1 && box[1] > 0.85, `${box}`); assert.match(box[2], /brightness\(1\.5\)/);
    await pg.$eval("#f-seek", (e) => { e.value = 3; e.oninput({ target: e }); }); await pg.click("#f-freeze"); await pg.waitForFunction(() => /3 scenes/.test(document.querySelector("#f-state").innerText), null, { timeout: 30000 });
    await pg.click("#f-save"); await pg.waitForURL(/#\/project\//); const saved = (await a.project(pg.url().split("/").at(-1))).film.scenes[0]; assert.deepEqual(saved.over.map((o) => o.at), ["bottom-left", "bottom-right"]); assert.equal(saved.adjust.light, 1.5); assert.equal((await a.project(pg.url().split("/").at(-1))).film.names, "Adaeze, Paystack"); assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
test("words on bright footage get a stronger shade, words on dark footage do not", async () => {
  const { glare } = await import("../engine/edit.mjs"); for (const [n, c, is] of [["white", "0xF4F1EA", true], ["dark", "0x202830", false]]) { ffmpeg(["-f", "lavfi", "-i", `color=c=${c}:s=320x180:r=30:d=2`, "-pix_fmt", "yuv420p", f(`${n}.mp4`)]); assert.equal(glare(f(`${n}.mp4`), 0, 2), is, n); assert.equal(glare(f(`${n}.mp4`), 0, 2), is, "again, from what was kept"); } assert.equal(glare(f("white.mp4"), 0, 2, 0.4), false, "darkened by hand");
});
// last, because it keeps this process busy for a few seconds
test("behind a person: a clip without anyone, or a very long one, is refused", { skip: !fs.existsSync(PERSON_MODEL.file) && "needs the background tool: npm run models:person" }, async () => {
  ffmpeg(["-f", "lavfi", "-i", "gradients=s=320x180:r=30:d=2:c0=0x334455:c1=0x99aabb", "-pix_fmt", "yuv420p", f("empty.mp4")]); assert.throws(() => behind(f("empty.mp4"), 0, 0.5, { blur: 1 }), /no person stands out/); assert.throws(() => behind(f("empty.mp4"), 0, 70, { blur: 1 }), /1 minute/);
});
