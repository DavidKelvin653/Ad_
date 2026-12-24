#!/usr/bin/env node
// Batch-produce a campaign: every brief in a campaign module -> project -> MP4 -> QC,
// then a summary (CAMPAIGN.md + CSV) and a poster wall under outputs/_campaigns/<name>/.
//   npm run campaign -- --campaign campaigns/systeme-io.mjs [--only id1,id2] [--quality preview|final] [--create-only]
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { ROOT } from "./lib/brief.mjs";
import { createAd } from "./create-ad.mjs";
import { renderAd } from "./render-ad.mjs";
import { verifyAd } from "./verify-ad.mjs";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";

const { values } = parseArgs({ options: { campaign: { type: "string" }, only: { type: "string" }, quality: { type: "string", default: "final" }, "create-only": { type: "boolean", default: false }, "skip-done": { type: "boolean", default: false } } });
if (!values.campaign) {
  console.error("Usage: npm run campaign -- --campaign campaigns/<name>.mjs [--only id1,id2] [--quality preview|final] [--create-only] [--skip-done]");
  process.exit(2);
}
const camp = await import(pathToFileURL(path.resolve(values.campaign)).href);
const only = values.only ? new Set(values.only.split(",").map((s) => s.trim())) : null;
const list = camp.briefs.filter((b) => !only || only.has(b.projectId) || [...only].some((o) => b.projectId.startsWith(o + "-")));
const briefDir = path.join(ROOT, "briefs", camp.name);
const outDir = path.join(ROOT, "outputs", "_campaigns", camp.name);
fs.mkdirSync(briefDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
const q = values.quality;
const resultsFile = path.join(outDir, `results-${q}.json`);
const results = fs.existsSync(resultsFile) ? JSON.parse(fs.readFileSync(resultsFile, "utf8")) : {};

for (const [i, b] of list.entries()) {
  const id = b.projectId;
  const file = path.join(briefDir, `${id}.json`);
  fs.writeFileSync(file, JSON.stringify(b, null, 2) + "\n");
  const mp4 = path.join(ROOT, "outputs", id, q === "final" ? "ad.mp4" : "preview.mp4");
  if (values["skip-done"] && results[id]?.pass && fs.existsSync(mp4)) { console.log(`\n[${i + 1}/${list.length}] ${id}: done, skipped`); continue; }
  console.log(`\n[${i + 1}/${list.length}] ${id}`);
  const t0 = Date.now();
  try {
    const { narration } = await createAd({ briefPath: file, force: true });
    if (values["create-only"]) { results[id] = { created: true }; continue; }
    await renderAd({ project: id, quality: q });
    const qc = await verifyAd({ project: id, quality: q });
    const lastVo = narration.length ? Math.max(...narration.map((n) => n.start + n.dur)) : null;
    results[id] = { pass: qc.pass, style: b.category, aspect: b.aspectRatio, duration: b.durationSeconds, hook: b.hook, voice: b.voice.voiceId, seconds: +((Date.now() - t0) / 1000).toFixed(1), voiceEndsAt: lastVo && +lastVo.toFixed(2), warnings: (qc.results || []).filter((c) => !c.pass && !c.hard).map((c) => `${c.name}: ${c.detail}`), file: path.relative(ROOT, mp4) };
  } catch (e) {
    console.error(`  ✗ ${id}: ${e.problems ? e.message : e.message}`);
    results[id] = { pass: false, error: String(e.problems ? e.problems.join("; ") : e.message).slice(0, 500), style: b.category, aspect: b.aspectRatio, duration: b.durationSeconds };
  }
  fs.writeFileSync(resultsFile, JSON.stringify(results, null, 2) + "\n");
}

// Summary
const rows = camp.briefs.map((b) => [b.projectId, results[b.projectId]]).filter(([, r]) => r);
const md = [
  `# Campaign: ${camp.name} (${q})`,
  "",
  camp.destinationUrl ? `Ad destination (click-through URL to set in each ad platform): ${camp.destinationUrl}` : "",
  "",
  "| # | Video | Style | Format | Length | Voice | Hook | QC | Build time |",
  "|---|---|---|---|---|---|---|---|---|",
  ...rows.map(([id, r], i) => `| ${i + 1} | ${r.file || id} | ${r.style} | ${r.aspect} | ${r.duration}s | ${r.voice || ""} | ${(r.hook || "").replace(/\|/g, "/")} | ${r.pass ? "PASS" : "FAIL" + (r.error ? `: ${r.error}` : "")}${r.warnings?.length ? ` (advisory: ${r.warnings.join("; ")})` : ""} | ${r.seconds ?? ""}s |`),
  "",
  camp.CLAIM_SOURCES ? "## Claim sources\n\n" + Object.entries(camp.CLAIM_SOURCES).map(([k, v]) => `- **${k}**: ${v}`).join("\n") : "",
].join("\n");
fs.writeFileSync(path.join(outDir, `CAMPAIGN-${q}.md`), md + "\n");

// Poster wall (one frame from the end card of each video)
const posters = rows.map(([id]) => path.join(ROOT, "outputs", id, q === "final" ? "poster.jpg" : "preview-poster.jpg")).filter((p) => fs.existsSync(p));
if (posters.length) {
  const cols = Math.min(5, posters.length), rowsN = Math.ceil(posters.length / cols), cw = 384, ch = 384;
  const inputs = posters.flatMap((p) => ["-i", p]);
  const scaled = posters.map((_, i) => `[${i}]scale=${cw}:${ch}:force_original_aspect_ratio=decrease,pad=${cw}:${ch}:(ow-iw)/2:(oh-ih)/2:color=0x111111[s${i}]`).join(";");
  const layout = posters.map((_, i) => `${(i % cols) * cw}_${Math.floor(i / cols) * ch}`).join("|");
  ffmpeg([...inputs, "-filter_complex", `${scaled};${posters.map((_, i) => `[s${i}]`).join("")}xstack=inputs=${posters.length}:layout=${layout}:fill=0x111111`, "-frames:v", "1", "-q:v", "3", path.join(outDir, `posters-${q}.jpg`)]);
  void rowsN;
}
const passed = rows.filter(([, r]) => r.pass).length;
console.log(`\nCampaign ${camp.name}: ${passed}/${rows.length} passed QC -> outputs/_campaigns/${camp.name}/CAMPAIGN-${q}.md`);
process.exit(passed === rows.length ? 0 : 1);
