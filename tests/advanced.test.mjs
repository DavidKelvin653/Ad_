// Maps, words behind a person, and speed ramps.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { findPlace, findCountry, mapOf } from "../templates/film/geo.mjs";
import { filmProblems } from "../templates/film/scenes.mjs";
import { build } from "../templates/film/build.mjs";
import { editByPrompt } from "../app/prompt.mjs";
import * as T from "../app/timeline.mjs";
import { ramp } from "../engine/edit.mjs";
import { validateBrief, PKG_ROOT } from "../scripts/lib/brief.mjs";

const near = (p, lat, lon) => assert.ok(p && Math.abs(p.lat - lat) < 1 && Math.abs(p.lon - lon) < 1, JSON.stringify(p));
const page = (scenes, media = {}) => { const b = validateBrief({ projectId: "a-1", category: "film", brand: { name: "A", colors: ["#0a1420", "#ffffff", "#127c8a", "#f2a24b"] }, hook: "Hi", cta: { text: "Go" }, aspectRatio: "16:9", verifiedClaims: [], content: { scenes: [{ type: "title", dur: 8, lines: ["Hi"] }] } }); b.content.scenes = scenes; return build(b, { media, sizes: {}, captions: [], audio: null }).html; };

test("places are found by the names people use, without the internet", () => {
  near(findPlace("Lagos"), 6.45, 3.4); near(findPlace("sao paulo"), -23.5, -46.6); near(findPlace("Birmingham, USA"), 33.5, -86.8); near(findPlace("Birmingham"), 52.5, -1.9); near(findPlace("Washington"), 38.9, -77);
  for (const n of ["USA", "UK", "UAE", "DRC", "Ivory Coast", "South Korea", "the Netherlands", "Trinidad and Tobago"]) assert.ok(findCountry(n)?.country >= 0, n);
  near(findPlace({ name: "Our farm", lat: 7, lon: 4 }), 7, 4); for (const x of ["Atlantis", "", "Lagos, Ghana", "__proto__", { name: "x", lat: 99, lon: 0 }, { lat: 1, lon: 1 }]) assert.equal(findPlace(x), null, JSON.stringify(x));
  assert.deepEqual(mapOf({ places: ["lagos", "UK"], countries: ["Ghana"] }).stops.map((s) => s.name), ["Lagos", "UK"]);
});
test("a map scene is checked in words, and only a film with a map carries the borders", () => {
  const p = (s) => filmProblems({ scenes: [{ type: "map", dur: 8, ...s }] }).join("; ");
  assert.equal(p({ places: ["Lagos", "London"] }), ""); assert.match(p({}), /places: 1-8/); assert.match(p({ places: ["Atlantis"] }), /does not know “Atlantis”/); assert.match(p({ places: ["Lagos", "London", "Accra"], dur: 3 }), /at least 4\.7 seconds/); assert.match(p({ places: ["Lagos"], countries: ["Lagos"] }), /does not know the country/); assert.match(p({ places: Array(9).fill("Lagos") }), /1-8/);
  const map = page([{ id: "m", type: "map", dur: 6, places: ["Lagos", "London"] }]), none = page([{ id: "t", type: "title", dur: 3, lines: ["Hi"] }]); assert.match(map, /vendor\/geo\.js/); assert.doesNotMatch(none, /geo\.js/); assert.match(map, /&quot;stops&quot;/);
});
test("maps by sentence", async () => {
  const film = { scenes: [{ id: "a", type: "title", dur: 3, lines: ["Hi"] }, { id: "b", type: "title", dur: 3, lines: ["Two"] }, { id: "z", type: "cta", dur: 3 }], assets: [] }, media = { see() {}, place: findPlace, country: findCountry }, run = (p, f = film) => editByPrompt(f, p, { sel: "a", media }), map = (r) => r.film.scenes.find((s) => s.type === "map");
  let r = await run("Add a map from Lagos to London via Accra at the start"); assert.deepEqual(r.missed, []); assert.equal(r.film.scenes[0].type, "map"); assert.deepEqual(map(r).places, ["Lagos", "Accra", "London"]); assert.equal(map(r).route, undefined); assert.deepEqual(filmProblems(r.film), []);
  r = await run("Add a map of Lagos, Accra and Dakar after scene 2"); assert.equal(r.film.scenes[2].type, "map"); assert.equal(map(r).route, false, "places in a list are not a journey");
  r = await run("show our offices in Birmingham, USA and Nairobi on a map"); assert.deepEqual(map(r).places, ["Birmingham, USA", "Nairobi"]); const has = r.film;
  assert.deepEqual(map(await run("add Kano to the map", has)).places, ["Birmingham, USA", "Nairobi", "Kano"]); assert.deepEqual(map(await run("highlight Ghana on the map", has)).countries, ["Ghana"]); assert.deepEqual(map(await run("remove Nairobi from the map", has)).places, ["Birmingham, USA"]); assert.equal(map(await run("delete the map", has)), undefined);
  for (const [p, why] of [["Add a map of Atlantis", /does not know/], ["Add a map", /say which places/]]) { r = await run(p); assert.match(r.missed[0].why, why); assert.deepEqual(r.film.scenes, T.open(film).scenes, "nothing changes"); }
});
test("words go behind a person, stay with their clip, and come back to the front", async () => {
  const film = { scenes: [{ id: "a", type: "clip", asset: "video", dur: 4 }, { id: "b", type: "clip", asset: "video", from: 4, dur: 5, lines: ["Hello you"], align: "left" }], assets: [{ role: "video", path: "v.mp4" }] }, media = { see() {}, length: () => 60, front: (s) => ({ path: `${s.id}.webm`, from: 3, to: 10 }), reversed: () => ({ path: "r.mp4", set: {} }) }, run = (p, f = film) => editByPrompt(f, p, { sel: "a", media });
  let r = await run("Put the words behind me"); assert.deepEqual(r.missed, []); const s = r.film.scenes[1]; assert.deepEqual(s.front, { asset: "front2", from: 3, to: 10 }); assert.equal(s.align, undefined); assert.equal(r.film.scenes[0].front, undefined, "a clip without words stays as it is");
  r.film.assets.forEach((a) => a.role === "front2" && assert.equal(a.path, "b.webm")); const kinds = { assets: { video: "video", front2: "video" } }; assert.deepEqual(filmProblems(r.film, kinds), []); assert.match(filmProblems(T.update(r.film, "b", { dur: 9 }), kinds).join(), /cut out from 3 to 10/);
  assert.deepEqual(T.split(r.film, "b", 2, true).scenes.map((x) => T.frontReaches(x)), [true, true, true]); assert.equal(T.update(r.film, "b", { asset: "other" }).scenes[1].front, undefined, "another clip, another person");
  const html = page([{ ...s, head: 0.2 }], { video: "v.mp4", front2: "p.webm" }); assert.match(html, /id="fr-b"[^>]*src="p\.webm"[^>]*data-media-start="1\.000"/); assert.match(html, /deep-words/); assert.doesNotMatch(html.match(/<section[^>]*>/)[0], / glare/);
  const back = await run("bring the words to the front again", r.film); assert.equal(back.film.scenes[1].front, undefined); assert.deepEqual(back.film.assets.map((a) => a.role), ["video"]);
  r = await run('Put "BIG SALE" behind the person in scene 1'); assert.deepEqual(r.film.scenes[0].lines, ["BIG SALE"]); assert.ok(r.film.scenes[0].front); assert.match((await run("put the logo behind me")).missed[0].why, /logo cannot/);
});
test("a speed ramp takes the same time, is slow at the moment asked for and quick at the edges", () => {
  const dir = fs.mkdtempSync(path.join(PKG_ROOT, "assets/user/.t-ramp-")), clip = path.join(dir, "grey.mp4"); let out;
  try { // the picture gets brighter by the same amount each second, so its brightness tells the time
    assert.equal(spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:r=60:d=4,format=gray,geq=lum='20+50*T'", "-pix_fmt", "yuv420p", "-crf", "8", clip]).status, 0); out = ramp(clip, 0, 4, 2, 0.35);
    const px = [...spawnSync("ffmpeg", ["-v", "error", "-i", out, "-vf", "scale=1:1,format=gray", "-f", "rawvideo", "-"]).stdout], at = (t) => (px[Math.round(t * 30)] - px[0]) / 50 * (4 / ((px.at(-1) - px[0]) / 50)); assert.ok(Math.abs(px.length - 120) <= 2, `${px.length} frames`);
    assert.ok(Math.abs(at(2) - 2) < 0.12, `half way at half time, not ${at(2)}`); const v = (t) => (at(t + 0.2) - at(t - 0.2)) / 0.4; assert.ok(v(2) < 0.55, `slow in the middle: ${v(2)}`); assert.ok(v(0.3) > 1.8 && v(3.6) > 1.8, `quick at the edges: ${v(0.3)}, ${v(3.6)}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); if (out) fs.rmSync(out, { force: true }); }
});
