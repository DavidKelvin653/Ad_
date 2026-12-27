#!/usr/bin/env node
// Create (or regenerate) a HyperFrames project from a structured brief.
//   npm run ad:create -- --brief briefs/motion.example.json [--aspect 9:16] [--id my-variant] [--force]
import { promisesIn, sameWords } from "../app/claims.mjs";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { loadBrief, BriefError, ROOT, PKG_ROOT } from "./lib/brief.mjs";
import { FONT_FILES, ASPECTS, MOTION_FILE, setSceneOverrides } from "../templates/shared/base.mjs";
import { playable } from "../engine/clips.mjs";
import { makeSoundtrack } from "../engine/soundtrack.mjs";
import { durationOf, probe } from "../adapters/media/ffmpeg.mjs";
import { makeNarration, sceneNeeds, placeNarration, isExpressive } from "../adapters/voice/voice.mjs";

const TEMPLATES = {
  "motion-graphics": () => import("../templates/motion-graphics/build.mjs"),
  "product-commercial": () => import("../templates/product-commercial/build.mjs"),
  "software-business": () => import("../templates/software-business/build.mjs"),
  "tool-stack": () => import("../templates/tool-stack/build.mjs"),
  kinetic: () => import("../templates/kinetic/build.mjs"),
  cinematic: () => import("../templates/cinematic/build.mjs"),
  story: () => import("../templates/story/build.mjs"),
  screencast: () => import("../templates/screencast/build.mjs"),
  explainer: () => import("../templates/explainer/build.mjs"),
  "model-3d": () => import("../templates/model-3d/build.mjs"),
  film: () => import("../templates/film/build.mjs"),
};

export async function createAd({ briefPath, aspect, id, force = false, duration, quiet = false }) {
  const log = (...a) => !quiet && console.log(...a);
  const brief = loadBrief(briefPath);
  if (aspect) {
    if (!ASPECTS[aspect]) throw new BriefError([`--aspect must be one of ${Object.keys(ASPECTS).join(", ")}`]);
    brief.aspectRatio = aspect;
  }
  if (duration != null) {
    const d = Number(duration);
    if (!Number.isFinite(d) || d < 6 || d > 60) throw new BriefError([`--duration must be 6-60 seconds (got ${duration})`]);
    brief.durationSeconds = d;
  }
  if (id) {
    if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(id)) throw new BriefError(["--id must be 2-63 chars of a-z, 0-9 and '-'"]);
    brief.projectId = id;
  }
  const dir = path.join(ROOT, "projects", brief.projectId);
  if (fs.existsSync(path.join(dir, "index.html")) && !force) {
    throw new Error(`projects/${brief.projectId} already exists. Pass --force to regenerate it from the brief (your manual edits to index.html would be replaced).`);
  }
  const tpl = await TEMPLATES[brief.category]();
  log(`• ${brief.projectId}: ${brief.category}, ${brief.aspectRatio}, ${brief.durationSeconds}s`);

  // Project skeleton + vendored runtime (Motion and fonts are local: no CDN at render time)
  for (const sub of ["assets/vendor", "assets/fonts", "assets/media", "assets/audio"]) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  fs.copyFileSync(MOTION_FILE, path.join(dir, "assets/vendor/motion.js"));
  for (const f of FONT_FILES) fs.copyFileSync(path.join(PKG_ROOT, "node_modules/@fontsource", f.pkg, "files", f.file), path.join(dir, "assets/fonts", f.file));

  if (tpl.GEO_FILE && brief.content.scenes.some((s) => s.type === "map")) fs.copyFileSync(tpl.GEO_FILE, path.join(dir, "assets/vendor/geo.js"));
  if (tpl.STAGE_FILE) fs.copyFileSync(tpl.STAGE_FILE, path.join(dir, "assets/vendor", tpl.STAGE_NAME || "stage3d.js"));

  // Copy media into the project; templates reference project-relative paths only.
  const media = {};
  const sizes = {};
  const rights = [];
  const copyIn = (role, abs, declared) => {
    const from = brief.category === "film" && /\.(mp4|mov|webm)$/i.test(abs) ? playable(abs) : abs; // phone clips: a plain copy
    const name = `${role}${path.extname(from).toLowerCase()}`;
    fs.copyFileSync(from, path.join(dir, "assets/media", name));
    media[role] = `assets/media/${name}`;
    if (/\.(png|jpe?g|webp)$/i.test(name)) {
      const st = probe(abs).streams.find((x) => x.width);
      if (st) sizes[role] = { w: st.width, h: st.height };
    }
    rights.push({ role, source: path.relative(ROOT, abs).split(path.sep).join("/"), projectPath: media[role], rights: declared });
  };
  for (const a of brief.assets || []) if (a.role && brief._media[a.role]) copyIn(a.role, brief._media[a.role], a.rights);
  if (brief._media.logo) copyIn("logo", brief._media.logo, brief.brand.logoRights || "brand owner (as supplied in brief)");

  // Timeline (needed for narration placement and audio cues)
  setSceneOverrides(null);
  let T = tpl.build(brief, { logo: media.logo, media, sizes, captions: [], audio: null }).timeline;

  // Audio: narration -> music -> mix
  let audioRel = null;
  let captions = [];
  const audioDir = path.join(dir, "assets/audio");
  let narration = makeNarration(brief, T, audioDir);
  if (narration.length && brief.voice.mode === "kokoro" && brief.voice.timing !== "fixed") {
    // voice-led: scene lengths follow the measured lines, then the lines are placed on the cuts
    setSceneOverrides(sceneNeeds(narration));
    T = tpl.build(brief, { logo: media.logo, media, sizes, captions: [], audio: null }).timeline;
    narration = placeNarration(narration, T, { total: brief.durationSeconds });
    const speech = narration.reduce((a, n) => a + n.dur, 0);
    log(`  narration: ${speech.toFixed(1)} s of speech in ${brief.durationSeconds} s, voice ends at ${(narration.at(-1).start + narration.at(-1).dur).toFixed(2)} s`);
  }
  const voiceEnd = narration.length ? Math.max(...narration.map((n) => n.start + n.dur)) : 0;
  if (voiceEnd > brief.durationSeconds - 0.2) throw new Error(`narration ends at ${voiceEnd.toFixed(2)} s but the ad is ${brief.durationSeconds} s: shorten the script, slow fewer lines into one scene, or raise durationSeconds`);
  if (narration.length) rights.push({ role: "narration", projectPath: "assets/audio/", rights: brief.voice.mode === "kokoro" ? isExpressive(brief.voice.voiceId) ? "generated locally with Chatterbox (MIT licence)" : "generated locally with Kokoro-82M (Apache-2.0 weights)" : "supplied by user" });
  rights.push({ role: "fonts", projectPath: "assets/fonts/", rights: "Inter, Space Grotesk, Playfair Display, Manrope: SIL OFL 1.1 (via @fontsource)" }, { role: "animation library", projectPath: "assets/vendor/motion.js", rights: "Motion, part of this studio" });
  const sound = makeSoundtrack(brief, T, narration, audioDir);
  rights.push(...sound.rights.map(({ file, ...r }) => ({ role: r.role, projectPath: path.relative(dir, file).split(path.sep).join("/"), rights: r.rights })));
  if (sound.file) {
    audioRel = "assets/audio/soundtrack.wav";
    log(`  audio: ${path.relative(ROOT, sound.file)} (${durationOf(sound.file).toFixed(2)}s)`);
  }
  if (brief.voice.captions !== false) captions = narration.filter((s) => s.text).map((s) => ({ start: s.start, dur: s.dur, text: s.caption || s.text, scene: s.scene })); // caption may differ from the spoken spelling

  const { html, timeline } = tpl.build(brief, { logo: media.logo, media, sizes, captions, audio: audioRel });
  setSceneOverrides(null);
  fs.writeFileSync(path.join(dir, "index.html"), html);

  // HyperFrames project files (same shape as `hyperframes init`)
  fs.writeFileSync(path.join(dir, "hyperframes.json"), JSON.stringify({ paths: { blocks: "compositions", components: "compositions/components", assets: "assets" }, media: { autoProxy: true } }, null, 2) + "\n");
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ id: brief.projectId, name: `${brief.brand.name} — ${brief.category}` }, null, 2) + "\n");
  const pub = { ...brief };
  delete pub._media;
  fs.writeFileSync(path.join(dir, "brief.json"), JSON.stringify(pub, null, 2) + "\n");
  fs.writeFileSync(path.join(dir, "assets-manifest.json"), JSON.stringify({ projectId: brief.projectId, demo: !!brief.demo, assets: rights }, null, 2) + "\n");
  fs.writeFileSync(path.join(dir, "STORYBOARD.md"), storyboard(brief, timeline, narration));
  fs.writeFileSync(path.join(dir, "timeline.json"), JSON.stringify({ durationSeconds: brief.durationSeconds, fps: brief.render.fps, scenes: timeline, narration: narration.map(({ file, ...n }) => ({ ...n, file: path.relative(dir, file).split(path.sep).join("/") })), expectAudio: !!audioRel }, null, 2) + "\n");
  log(`  wrote projects/${brief.projectId}/index.html (${Object.keys(timeline).length} scenes)`);
  return { brief, dir, timeline, narration, audio: audioRel };
}

/** Promises in the opening, end card, button and voice that are not among the verified claims. */
export function promisesToCheck(b) {
  const said = new Set((b.verifiedClaims || []).map(sameWords)), lines = b.voice?.script || [];
  return promisesIn([b.hook, b.content?.benefitLine, b.benefitLine, b.cta?.text, ...lines.map((l) => l.caption || l.text)]).filter((x) => !said.has(sameWords(x.text)));
}
function storyboard(brief, T, narration) {
  const lines = [
    `# Storyboard — ${brief.projectId}`,
    "",
    `- Brand: ${brief.brand.name}${brief.demo ? " (fictional demo brand)" : ""}`,
    `- Category: ${brief.category} · ${brief.aspectRatio} · ${brief.durationSeconds}s @ ${brief.render.fps} fps`,
    `- Objective: ${brief.objective || "—"}`,
    `- Audience: ${brief.audience || "—"}`,
    `- Hook: ${brief.hook}`,
    `- CTA: ${brief.cta.text}${brief.cta.url ? ` → ${brief.cta.url}` : ""}`,
    `- Verified claims used: ${(brief.verifiedClaims || []).join("; ") || "none"}`,
    `- Promises to check: ${promisesToCheck(brief).map((x) => `"${x.text}" (${x.why})`).join("; ") || "none found"}`,
    "",
    "| Scene | Start | End | Duration |",
    "|---|---:|---:|---:|",
    ...Object.entries(T).map(([id, s]) => `| ${s.label || id} | ${s.start.toFixed(2)}s | ${s.end.toFixed(2)}s | ${s.dur.toFixed(2)}s |`),
  ];
  if (narration.length) {
    lines.push("", "## Narration (measured)", "", "| Start | Duration | Line |", "|---:|---:|---|");
    for (const n of narration) lines.push(`| ${n.start.toFixed(2)}s | ${n.dur.toFixed(2)}s | ${n.text ?? "(supplied file)"} |`);
  }
  return lines.join("\n") + "\n";
}

// CLI
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("create-ad.mjs")) {
  const { values } = parseArgs({
    options: { brief: { type: "string" }, aspect: { type: "string" }, id: { type: "string" }, duration: { type: "string" }, force: { type: "boolean", default: false } },
  });
  if (!values.brief) {
    console.error("Usage: npm run ad:create -- --brief <file.json> [--aspect 16:9|9:16|1:1] [--duration 15] [--id <projectId>] [--force]");
    process.exit(2);
  }
  createAd({ briefPath: values.brief, aspect: values.aspect, id: values.id, duration: values.duration, force: values.force }).catch((e) => {
    console.error(e instanceof BriefError ? e.message : `Error: ${e.message}`);
    process.exit(1);
  });
}
