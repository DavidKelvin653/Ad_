#!/usr/bin/env node
// Make every film of a campaign file, one after another, on this computer. Stop it any time: what is finished is kept.
//   node scripts/film-batch.mjs campaigns/systeme-io-films.mjs [--only film-01,film-02] [--voices] [--build]
// --voices: only speak the lines. --build: only write the projects. Finished videos: outputs/<id>-9x16/ad.mp4
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import * as T from "../app/timeline.mjs";
import { filmBriefs } from "../engine/film.mjs";
import { promises } from "../app/claims.mjs";
import { speak, spoken } from "../adapters/voice/voice.mjs";
import { ROOT } from "./lib/brief.mjs";
import { createAd } from "./create-ad.mjs";
import { renderAd } from "./render-ad.mjs";
import { verifyAd } from "./verify-ad.mjs";

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { only: { type: "string" }, voices: { type: "boolean" }, build: { type: "boolean" } } });
if (!positionals[0]) { console.error("usage: node scripts/film-batch.mjs <campaign.mjs> [--only a,b] [--voices] [--build]"); process.exit(1); }
const { films, brand } = await import(pathToFileURL(path.resolve(positionals[0])).href), only = o.only?.split(","), list = films.filter((f) => !only || only.includes(f.id)), since = Date.now(), clock = () => `${Math.round((Date.now() - since) / 60000)} min`;
const asked = list.flatMap((f) => promises({ ...f.film, claims: f.film.claims }).map((p) => `${f.id}: ${p.text}`));
if (asked.length) { console.error(`these lines promise something nobody confirmed:\n${asked.join("\n")}`); process.exit(1); }
let bad = 0;
for (const f of list) {
  const out = path.join(ROOT, "outputs", `${f.id}-9x16`), mark = path.join(out, "batch.json"), stamp = JSON.stringify([f, brand]);
  try {
    if (!o.voices && !o.build && fs.existsSync(mark) && JSON.parse(fs.readFileSync(mark, "utf8")).stamp === stamp) { console.log(`kept ${f.id}`); continue; }
    const seconds = {}; for (const s of f.film.scenes) if (s.say) seconds[s.id] = speak(spoken(s.say), { voiceId: f.film.voice, tone: s.tone || f.film.tone, take: s.take }).seconds;
    if (o.voices) { console.log(`voice ${f.id} ${Object.values(seconds).map((x) => x.toFixed(1)).join(" ")} (${clock()})`); continue; }
    const [b] = filmBriefs({ film: T.fitVoice(f.film, seconds), id: f.id, ...brand, colors: f.colors, aspects: ["9:16"] }), file = path.join(ROOT, ".cache", `${f.id}.json`); fs.writeFileSync(file, JSON.stringify(b));
    await createAd({ briefPath: file, force: true, quiet: true }); fs.rmSync(file); if (o.build) { console.log(`built ${f.id} ${b.durationSeconds} s`); continue; }
    await renderAd({ project: b.projectId, quality: "final", cache: true }); const v = await verifyAd({ project: b.projectId, quality: "final" }), failed = (v.checks || []).filter?.((c) => !c.pass) || [];
    if (v.pass) fs.writeFileSync(mark, JSON.stringify({ stamp, seconds: b.durationSeconds })); else bad++; console.log(`DONE ${f.id} ${b.durationSeconds} s, quality check ${v.pass ? "passed" : `failed: ${JSON.stringify(failed)}`} (${clock()})`);
  } catch (e) { bad++; console.log(`FAILED ${f.id}: ${String(e.message).slice(0, 1500)}`); }
}
console.log(`BATCH END ${list.length - bad} of ${list.length} (${clock()})`); process.exit(bad ? 1 : 0);
