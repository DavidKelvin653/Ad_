#!/usr/bin/env node
// Screen recording or screenshots → finished motion-graphics ads in one command.
//   npm run screen -- --input assets/user/my-recording.mp4 --name "Acme" --url acme.com \
//     --headline "Invoices that chase themselves" --callouts "2:Search any client;5:Send in one click" \
//     --aspects 16:9,9:16,1:1,4:5 --duration 20 [--quality preview|final] [--create-only] [--cta "Try it free"]
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { ROOT } from "./lib/brief.mjs";
import { screenBriefs, writeSrt } from "../engine/screen.mjs";
import { createAd } from "./create-ad.mjs";
import { renderAd } from "./render-ad.mjs";
import { verifyAd } from "./verify-ad.mjs";
import { exportPack } from "../engine/pack.mjs";

const { values: v } = parseArgs({
  options: {
    input: { type: "string" }, name: { type: "string" }, id: { type: "string" }, url: { type: "string" },
    headline: { type: "string" }, accent: { type: "string" }, kicker: { type: "string" }, benefit: { type: "string" },
    callouts: { type: "string" }, cta: { type: "string" }, aspects: { type: "string" }, duration: { type: "string" },
    frame: { type: "string" }, background: { type: "string" }, colors: { type: "string" }, disclosure: { type: "string" },
    hooks: { type: "string" }, durations: { type: "string" }, redact: { type: "string" }, watermark: { type: "string" },
    pack: { type: "boolean", default: false }, narrate: { type: "string" }, "no-ripples": { type: "boolean", default: false },
    quality: { type: "string", default: "preview" }, "create-only": { type: "boolean", default: false },
  },
});
if (!v.input || !v.name) {
  console.error('Usage: npm run screen -- --input assets/user/<recording.mp4|gif|folder of screenshots> --name "Product" [--url site.com] [--headline "Line one|Line two"] [--callouts "2:Step text;5:Step text" (seconds into YOUR recording, or screenshot number)] [--aspects 16:9,9:16,1:1,4:5] [--duration 20] [--quality preview|final] [--hooks "A|B ;; C|D"] [--durations 15,30] [--redact "x,y,w,h;..."] [--pack]');
  process.exit(2);
}
const split = (s) => (s ? s.split("|").map((x) => x.trim()).filter(Boolean) : undefined);
const { briefs, analysis, colors } = screenBriefs({
  input: v.input, name: v.name, id: v.id, url: v.url, domain: v.url,
  headline: split(v.headline), hookAccent: v.accent ? v.accent.split(",") : [], kicker: v.kicker, benefitLine: v.benefit,
  callouts: v.callouts ? v.callouts.split(";").map((x) => { const [at, ...t] = x.split(":"); return { at: Number(at), text: t.join(":").trim() }; }) : [],
  cta: v.cta, aspects: v.aspects?.split(","), duration: v.duration ? Number(v.duration) : undefined,
  frame: v.frame, background: v.background, colors: v.colors?.split(","),
  disclosure: v.disclosure ? { text: v.disclosure, tag: "Ad · Affiliate" } : undefined,
  // --hooks "Line one|Line two ;; Another|hook" → one variant per hook (creative testing)
  hooks: v.hooks ? v.hooks.split(";;").map((h) => ({ lines: split(h), accent: [] })) : undefined,
  durations: v.durations?.split(",").map(Number),
  redact: v.redact ? v.redact.split(";").map((b) => b.split(",").map(Number)) : undefined,
  watermark: v.watermark,
  // --narrate af_heart  → local voice-over (Kokoro) reading the hook, the step labels and the CTA
  narrate: v.narrate ? { voiceId: v.narrate === "true" ? "af_heart" : v.narrate } : undefined,
  ripples: !v["no-ripples"],
});
console.log(`• analysed ${analysis.source}: ${JSON.stringify(analysis)}`);
console.log(`• palette ${colors.join(" ")}`);
const dir = path.join(ROOT, "briefs/screen");
fs.mkdirSync(dir, { recursive: true });
let ok = 0;
for (const b of briefs) {
  const file = path.join(dir, `${b.projectId}.json`);
  fs.writeFileSync(file, JSON.stringify(b, null, 2) + "\n");
  console.log(`\n${b.projectId} (${b.aspectRatio}) → ${path.relative(ROOT, file)}`);
  const { dir: pdir } = await createAd({ briefPath: file, force: true });
  if (v["create-only"]) continue;
  await renderAd({ project: b.projectId, quality: v.quality });
  const qc = await verifyAd({ project: b.projectId, quality: v.quality });
  const srt = writeSrt(pdir, path.join(ROOT, "outputs", b.projectId, "captions.srt"));
  if (srt) console.log(`  captions: ${path.relative(ROOT, srt)}`);
  if (qc.pass) ok++;
  if (v.pack && qc.pass) console.log(`  upload pack: ${path.relative(ROOT, exportPack(b.projectId, { quality: v.quality }).dir)}`);
}
if (!v["create-only"]) {
  console.log(`\n${ok}/${briefs.length} passed QC`);
  process.exit(ok === briefs.length ? 0 : 1);
}
