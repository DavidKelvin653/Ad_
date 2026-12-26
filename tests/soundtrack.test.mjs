// The sound of films: the owner's music, levels, the sound of clips, and listening before rendering. Measured, not assumed.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ffmpeg, run, probe, mixSoundtrack } from "../adapters/media/ffmpeg.mjs";
import { filmBriefs } from "../engine/film.mjs";
import * as T from "../app/timeline.mjs";
import { build } from "../templates/film/build.mjs";
import { musicDips } from "../engine/soundtrack.mjs";
import { filmProblems } from "../templates/film/scenes.mjs";
import { sceneKeys } from "../engine/scenecache.mjs";
import { validateBrief, PKG_ROOT } from "../scripts/lib/brief.mjs";
import { HF_BIN, HF_ENV } from "../scripts/lib/hf.mjs";
import { studio, cleanUp, refused, workspace } from "./helpers.mjs";

const dir = workspace(), f = (n) => path.join(dir, n), tone = (hz, s, out) => ffmpeg(["-f", "lavfi", "-i", `sine=frequency=${hz}:duration=${s}`, "-ac", "2", f(out)]);
before(() => {
  tone(300, 2, "low.mp3"); tone(3000, 2, "high.wav"); ffmpeg(["-f", "lavfi", "-i", "color=c=blue:s=320x180:d=4:r=30", "-pix_fmt", "yuv420p", f("silent.mp4")]);
  ffmpeg(["-f", "lavfi", "-i", "color=c=blue:s=320x180:d=6:r=30", "-f", "lavfi", "-i", "aevalsrc='if(gte(t,2),0.3*sin(2*PI*3000*t),0)':d=6", "-pix_fmt", "yuv420p", "-c:a", "aac", f("talk.mp4")]); // silent for 2 s, then a tone
});
after(cleanUp);
/** Loudness in dB of one part of the spectrum between two moments. */
const level = (file, from, to, hz) => Number(/mean_volume: (-?[\d.]+)/.exec(run("ffmpeg", ["-hide_banner", "-nostats", "-ss", String(from), "-t", String(to - from), "-i", file, "-af", `bandpass=f=${hz}:width_type=h:w=${hz / 5},volumedetect`, "-f", "null", "-"]).stderr)[1]);

test("short music repeats to the end; quieter music sits further under a voice", () => {
  const mix = (o) => { const out = f(`m${Object.keys(o).join("")}${o.musicGainDb ?? ""}.wav`); mixSoundtrack({ out, total: 8, music: f("low.mp3"), ...o }); return out; };
  assert.ok(level(mix({ musicLoop: true }), 5.5, 7, 300) > -30, "still playing"); assert.ok(level(mix({}), 5.5, 7, 300) < -60, "a plain mix does not repeat");
  const voices = [{ file: f("high.wav"), start: 3 }], gap = (g) => { const m = mix({ musicLoop: true, voices, musicGainDb: g }); return level(m, 3.6, 4.6, 3000) - level(m, 3.6, 4.6, 300); };
  assert.ok(gap(-14) - gap(0) > 1.5, `${gap(-14)} against ${gap(0)}`);
});
test("music can be quieter or silent in chosen scenes, and comes back", () => {
  const sc = (id, music) => ({ id, type: "title", dur: 4, lines: ["x"], music }), T0 = { a: { start: 0, end: 4 }, b: { start: 4, end: 8 }, c: { start: 8, end: 12 }, d: { start: 12, end: 16 } }, brief = (...m) => ({ category: "film", durationSeconds: 16, content: { scenes: ["a", "b", "c", "d"].map((x, i) => sc(x, m[i])) } });
  assert.deepEqual(musicDips(brief("off", "quiet", "quiet"), T0), [{ start: -1, end: 4, gain: 0 }, { start: 4, end: 12, gain: 0.2 }]);
  const part = (m) => { const out = f(`d${m}.wav`); mixSoundtrack({ out, total: 16, music: f("low.mp3"), musicLoop: true, dips: musicDips(brief(...m), T0) }); return [[1, 3], [5, 7], [13, 15]].map(([x, y]) => level(out, x, y, 300)); };
  const [a, off, back] = part([null, "off"]), [b, quiet] = part([null, "quiet"]); assert.ok(off < -60, `silent: ${off}`); assert.ok(back - a > -4, `back: ${a}, ${back}`); assert.ok(b - quiet > 7, `quieter: ${b}, ${quiet}`);
  assert.match(filmProblems({ scenes: [sc("a", "loud")] }).join(), /music: quiet or off/);
});
test("a film's own rules for music, clip sound and transition length", () => {
  const film = { scenes: [{ id: "a", type: "title", dur: 3, lines: ["Hi"] }, { id: "b", type: "cta", dur: 3, in: "fade", inFor: 1.4 }] }, brief = (x) => filmBriefs({ film: { ...film, ...x }, id: "t", name: "T" })[0], demo = "assets/demo/none.mp3";
  for (const [x, m] of [[{ track: { path: "assets/demo/a.exe" } }, /track/], [{ track: { path: demo, from: -1 } }, /track/], [{ musicDb: 60 }, /musicDb/], [{ track: { path: demo } }, /file not found/], [{ scenes: [{ type: "title", lines: ["x"], in: "fade", inFor: 9 }] }, /inFor/]]) assert.throws(() => brief(x), m);
  assert.deepEqual(brief({ mood: "none" }).audio, { music: "none" }); assert.deepEqual(brief({ musicDb: -7 }).audio, { music: "generate", musicDb: -7 });
  assert.equal(T.split(film, "b", 4.5).scenes[2].inFor, undefined, "a cut inside a scene is a plain cut");
});
test("over the API: own music and a clip's own sound are heard at the right moments, before any rendering", { timeout: 120000 }, async () => {
  const s = await studio(), a = await s.as("ed", ["read", "render"]), up = async (n) => (await a.upload(n, fs.readFileSync(f(n)))).path, [music, talk, silent] = [await up("low.mp3"), await up("talk.mp4"), await up("silent.mp4")];
  await assert.rejects(a.upload("x.mp3", Buffer.from("not music")), refused(422));
  const film = { track: { path: music, from: 0.5 }, assets: [{ role: "talk", path: talk }, { role: "mute", path: silent }], scenes: [{ id: "a", type: "title", dur: 3, lines: ["Listen"] }, { id: "b", type: "clip", dur: 3, asset: "talk", from: 2, sound: true }, { id: "c", type: "clip", dur: 2, asset: "mute", sound: true }] };
  const get = async (r) => { const x = await fetch(s.base + r.url, { headers: { authorization: `Bearer ${a.key}`, range: "bytes=0-" } }); assert.equal(x.status, 206, "a browser can seek in it"); const p = f(`${Math.random()}.m4a`); fs.writeFileSync(p, Buffer.from(await x.arrayBuffer())); return p; };
  const r = await a.filmSound({ film, name: "L" }), file = await get(r); assert.equal(r.seconds, 8); assert.ok(Math.abs(Number(probe(file).format.duration) - 8) < 0.1);
  assert.ok(level(file, 3.5, 5.5, 3000) - level(file, 0.5, 2.5, 3000) > 25, "the clip is heard in its scene only"); assert.ok(level(file, 6.5, 7.3, 300) > -35, "music goes on to the end");
  assert.equal((await a.filmSound({ film, name: "L" })).url, r.url, "made once"); assert.notEqual((await a.filmSound({ film: { ...film, musicDb: -14 }, name: "L" })).url, r.url);
  assert.equal((await a.filmSound({ film: { mood: "none", scenes: [{ ...film.scenes[0], dur: 8 }] }, name: "L" })).url, null);
  for (const m of ["filmSound", "livePreview"]) await assert.rejects(a[m]({ film: { scenes: [film.scenes[0]] }, name: "L" }), refused(400, /from 6 to 180/), "a film that is too short is explained");
  await assert.rejects(a.filmSound({ film: { ...film, track: { path: "studio-data/keys.json" } }, name: "L" }), refused(400, /uploaded/)); await assert.rejects(a.filmSound({ film: { ...film, track: { path: "assets/user/uploads/../../x.mp3" } }, name: "L" }), refused(400));
  assert.equal((await fetch(s.base + r.url)).status, 401); await assert.rejects((await s.as("v", ["read"])).filmSound({ film, name: "L" }), refused(403));
  const p = await a.createFilm({ name: "Listen", film }); assert.ok(p.inputs.includes(music)); const q = await a.editFilm(p.id, [{ op: "film", set: { musicDb: -7 } }]); assert.equal(q.film.track.path, music); assert.match((await a.compare(p.id, 1, 2)).changes[0].after, /low\.mp3 from 0\.5 s, -7 dB/);
});

test("a film with a clip: the renderer accepts it, and its cached picture depends on the clip alone", () => {
  const scenes = [{ id: "a", type: "title", dur: 3, lines: ["Hi"] }, { id: "b", type: "clip", dur: 3, asset: "talk", from: 1, in: "flash", inFor: 1 }, { id: "c", type: "cta", dur: 3 }], [raw] = filmBriefs({ film: { scenes: [scenes[0], scenes[2]] }, id: "t", name: "T" });
  const make = (list, name) => { const d = f(name), b = { ...validateBrief(structuredClone(raw)), content: { scenes: list } }, { html, timeline } = build(b, { media: { talk: "assets/media/talk.mp4" }, sizes: {}, captions: [], audio: null }); fs.mkdirSync(path.join(d, "assets/media"), { recursive: true }); fs.copyFileSync(f("talk.mp4"), path.join(d, "assets/media/talk.mp4")); fs.writeFileSync(path.join(d, "index.html"), html); fs.writeFileSync(path.join(d, "meta.json"), JSON.stringify({ id: "t", name: "t" })); fs.writeFileSync(path.join(d, "timeline.json"), JSON.stringify({ durationSeconds: list.reduce((t, s) => t + s.dur, 0), scenes: timeline })); return d; };
  const keys = (d) => Object.fromEntries(sceneKeys(d, { quality: "preview", fps: 30 }).map((k) => [k.id, k.key])), d = make(scenes, "one"), one = keys(d), two = keys(make([scenes[0], { ...scenes[1], from: 2 }, scenes[2]], "two")), later = keys(make([{ ...scenes[0], dur: 4 }, ...scenes.slice(1)], "three"));
  assert.deepEqual([one.a === two.a, one.b === two.b, one.c === two.c], [true, false, true], "another part of the clip changes its scene only"); assert.equal(one.b, later.b, "a clip that moves is not rendered again");
  const lit = (adjust, first = 3) => keys(make([{ ...scenes[0], dur: first }, { ...scenes[1], adjust }, scenes[2]], `adj${JSON.stringify(adjust).length}-${first}`)), warm = lit({ warmth: 0.5 }), cool = lit({ warmth: -0.25 }); assert.deepEqual([warm.a === cool.a, warm.b === cool.b, warm.c === cool.c, warm.b === lit({ warmth: 0.5 }, 4).b], [true, false, true, true], "a change of colour belongs to its own scene");
  const r = run(process.execPath, [HF_BIN, "lint", d, "--json"], { env: HF_ENV, allowFail: true }), j = JSON.parse(r.stdout.slice(r.stdout.indexOf("{"))); assert.equal(j.errorCount, 0, JSON.stringify(j.findings?.filter((x) => x.severity === "error")).slice(0, 600));
});
