// Brief loading and validation. Errors are collected and thrown together so a
// user sees every problem with a brief at once.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspectGlb } from "../../adapters/media/glb.mjs";
import { ASPECTS } from "../../templates/shared/base.mjs";
import { filmProblems, filmClaims } from "../../templates/film/scenes.mjs";
import { filmLength } from "../../templates/film/build.mjs";

// PKG_ROOT: where the engine's code and node_modules live. ROOT: the workspace (assets/, projects/,
// outputs/, briefs/). They are the same folder unless an embedding app sets ACS_WORKSPACE.
export const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const ROOT = process.env.ACS_WORKSPACE ? path.resolve(process.env.ACS_WORKSPACE) : PKG_ROOT;
export const CATEGORIES = ["motion-graphics", "product-commercial", "software-business", "tool-stack", "kinetic", "cinematic", "story", "screencast", "explainer", "model-3d", "film"];
export const MEDIA_TYPES = {
  image: [".png", ".jpg", ".jpeg", ".webp", ".svg"],
  audio: [".wav", ".mp3", ".m4a"],
  video: [".mp4", ".webm", ".mov"],
  model: [".glb"],
};
// Media may only come from these folders (relative to the repository root).
export const ALLOWED_MEDIA_ROOTS = ["assets", "projects"];

export class BriefError extends Error {
  constructor(problems) {
    super(`Brief is invalid:\n  - ${problems.join("\n  - ")}`);
    this.problems = problems;
  }
}

/** Resolve a brief media path and refuse anything outside the allowed roots. */
export function resolveMedia(rel, problems, label) {
  if (typeof rel !== "string" || !rel.trim()) {
    problems.push(`${label}: path is missing`);
    return null;
  }
  if (/^[a-z]+:\/\//i.test(rel)) {
    problems.push(`${label}: remote URLs are not fetched automatically (${rel}); download the file into assets/user/ first`);
    return null;
  }
  const abs = path.resolve(ROOT, rel);
  const inside = ALLOWED_MEDIA_ROOTS.some((r) => abs.startsWith(path.join(ROOT, r) + path.sep));
  if (!inside) {
    problems.push(`${label}: ${rel} is outside the allowed media folders (${ALLOWED_MEDIA_ROOTS.join(", ")})`);
    return null;
  }
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    problems.push(`${label}: file not found: ${rel}`);
    return null;
  }
  return abs;
}

function typeOf(file) {
  const ext = path.extname(file).toLowerCase();
  return Object.keys(MEDIA_TYPES).find((t) => MEDIA_TYPES[t].includes(ext)) || null;
}

export function loadBrief(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new BriefError([`brief file not found: ${file}`]);
  let brief;
  try {
    brief = JSON.parse(fs.readFileSync(abs, "utf8"));
  } catch (e) {
    throw new BriefError([`brief is not valid JSON: ${e.message}`]);
  }
  return validateBrief(brief);
}

export function validateBrief(b) {
  const p = [];
  const need = (cond, msg) => {
    if (!cond) p.push(msg);
  };
  need(b && typeof b === "object", "brief must be a JSON object");
  if (p.length) throw new BriefError(p);

  need(typeof b.projectId === "string" && /^[a-z0-9][a-z0-9-]{1,62}$/.test(b.projectId), "projectId must be 2-63 chars of a-z, 0-9 and '-'");
  need(CATEGORIES.includes(b.category), `category must be one of: ${CATEGORIES.join(", ")}`);
  need(b.brand && typeof b.brand.name === "string" && b.brand.name.trim(), "brand.name is required");
  const colors = b.brand?.colors;
  need(Array.isArray(colors) && colors.length >= 3 && colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)), "brand.colors needs 3 hex colours: [dark, light, accent]");
  need(typeof b.hook === "string" && b.hook.trim(), "hook is required");
  need(b.cta && typeof b.cta.text === "string" && b.cta.text.trim(), "cta.text is required");
  need(b.cta?.url == null || typeof b.cta.url === "string", "cta.url must be a string or null");
  // a film is as long as its scenes
  if (b.category === "film" && Array.isArray(b.content?.scenes) && b.content.scenes.every((s) => s && (s.dur == null || Number.isFinite(s.dur)))) { b.durationSeconds = filmLength(b.content.scenes, b.render?.fps || 30); b.voice = { ...(b.voice || {}), timing: "fixed" }; }
  const d = b.durationSeconds;
  const longest = b.category === "film" ? 600 : 60; // a film is built from separate scenes, so length costs time but no memory
  const shortest = b.category === "film" && b.content?.scenes?.some?.((x) => x?.type === "clip") ? 3 : 6; // someone's own footage may be short
  need(Number.isFinite(d) && d >= shortest && d <= longest, `durationSeconds must be a number from ${shortest} to ${longest} (got ${JSON.stringify(d)})`);
  need(Object.keys(ASPECTS).includes(b.aspectRatio), `aspectRatio must be one of: ${Object.keys(ASPECTS).join(", ")}`);
  need(Array.isArray(b.verifiedClaims), "verifiedClaims must be an array (may be empty)");
  need(b.content && typeof b.content === "object", "content is required (category-specific copy)");
  if (b.affiliate) {
    need(typeof b.disclosure?.text === "string" && b.disclosure.text.trim().length >= 10, "affiliate ads need disclosure.text (shown under the CTA), e.g. \"Affiliate link: I may earn a commission\"");
    need(typeof b.disclosure?.tag === "string" && b.disclosure.tag.trim(), "affiliate ads need disclosure.tag (small on-screen label for the whole ad), e.g. \"Ad · affiliate link\"");
  }

  b.render = { quality: "preview", fps: 30, allowPaidServices: false, ...(b.render || {}) };
  need(b.render.fx == null || ["lite", "standard", "full"].includes(b.render.fx), "render.fx must be lite, standard or full");
  need([24, 25, 30].includes(b.render.fps), "render.fps must be 24, 25 or 30");
  need(["preview", "final"].includes(b.render.quality), "render.quality must be preview or final");
  need(b.render.watermark == null || (typeof b.render.watermark === "string" && b.render.watermark.length <= 40), "render.watermark must be a short string");
  need(b.render.allowPaidServices === false, "render.allowPaidServices must be false: the core workflow never calls paid services");
  b.voice = { mode: "none", language: "en", ...(b.voice || {}) };
  need(["none", "kokoro", "file"].includes(b.voice.mode), "voice.mode must be none, kokoro or file");
  b.audio = { music: "none", soundEffects: [], ...(b.audio || {}) };
  if (b.audio.musicPath && b.audio.music === "none") b.audio.music = "file";
  need(["none", "generate", "file"].includes(b.audio.music), "audio.music must be none, generate or file");

  // Media
  b._media = {};
  for (const [i, a] of (b.assets || []).entries()) {
    const label = `assets[${i}]`;
    need(a && typeof a.rights === "string" && a.rights.trim(), `${label}: rights is required (who owns it / licence)`);
    if (typeof a?.rights === "string" && /non-?commercial|\bBY-NC|\bNC\b|editorial (use )?only|all rights reserved by (?!me|us)/i.test(a.rights)) p.push(`${label}: rights say "${a.rights}", which does not allow commercial use; replace the file`);
    // the role becomes a file name inside the project
    need(a?.role == null || (typeof a.role === "string" && /^[A-Za-z][\w-]{0,40}$/.test(a.role)), `${label}: role must be a short name of letters, digits, _ and -`);
    const abs = resolveMedia(a?.path, p, label);
    if (abs) {
      const t = typeOf(abs);
      if (!t) p.push(`${label}: unsupported file type ${path.extname(abs)}`);
      else if (a.type && a.type !== t) p.push(`${label}: declared type ${a.type} but file is ${t}`);
      if (a.role) b._media[a.role] = abs;
    }
  }
  if (b.brand?.logo) {
    const abs = resolveMedia(b.brand.logo, p, "brand.logo");
    if (abs && typeOf(abs) !== "image") p.push("brand.logo must be an image");
    b._media.logo = abs;
  }
  if (b.audio.music === "file") b._media.music = resolveMedia(b.audio.musicPath, p, "audio.musicPath");
  if (b.voice.mode === "file") b._media.voice = resolveMedia(b.voice.path, p, "voice.path");
  if (b.voice.mode !== "none") {
    need(Array.isArray(b.voice.script) && b.voice.script.length > 0, "voice.script must list narration lines ({scene, text}) when voice is enabled");
  }

  // Claims: every benefit shown on screen must be in verifiedClaims.
  const verified = new Set((b.verifiedClaims || []).map((s) => String(s).trim().toLowerCase()));
  const claims = [];
  const c = b.content || {};
  if (Array.isArray(c.benefits)) claims.push(...c.benefits.map((x) => x.title));
  if (Array.isArray(c.features)) claims.push(...c.features.map((x) => x.title));
  if (Array.isArray(c.beats)) claims.push(...c.beats.map((x) => x.title));
  if (c.stack?.claim) claims.push(c.stack.claim);
  if (c.together?.line) claims.push(c.together.line);
  if (Array.isArray(c.fixes)) claims.push(...c.fixes.map((x) => x.title));
  if (Array.isArray(c.callouts)) claims.push(...c.callouts.map((x) => x.text));
  if (Array.isArray(c.parts)) claims.push(...c.parts.map((x) => x.title));
  if (b.category === "explainer") {
    if (Array.isArray(c.steps)) claims.push(...c.steps.map((x) => x.title));
    if (Array.isArray(c.facts)) claims.push(...c.facts.map((f) => `${f.value} ${f.label}`));
  }
  if (b.category === "film") claims.push(...filmClaims(c));
  for (const claim of claims) {
    if (claim && !verified.has(String(claim).trim().toLowerCase())) {
      p.push(`claim "${claim}" is not listed in verifiedClaims; add it there only once it is verified`);
    }
  }

  // Category content
  if (b.category === "film") {
    const types = Object.fromEntries((b.assets || []).filter((a) => a?.role && b._media[a.role]).map((a) => [a.role, typeOf(b._media[a.role])])), g = types.model === "model" ? inspectGlb(b._media.model) : null;
    p.push(...(g?.problems || []).map((x) => `model: ${x}`), ...filmProblems(c, { parts: g && g.parts.map((x) => x.name), assets: types, logo: !!b._media.logo }));
  }
  if (b.category === "motion-graphics") {
    need(Array.isArray(c.hook?.lines) && c.hook.lines.length >= 1 && c.hook.lines.length <= 3, "content.hook.lines: 1-3 lines");
    need(c.problem && Array.isArray(c.problem.points) && c.problem.points.length >= 1, "content.problem.points: at least one");
    need(c.solution && c.solution.line, "content.solution.line is required");
    need(Array.isArray(c.benefits) && c.benefits.length >= 2 && c.benefits.length <= 4, "content.benefits: 2-4 items");
  }
  if (b.category === "product-commercial") {
    need(b._media.product, "an asset with role \"product\" (the real product photo, ideally transparent PNG) is required");
    need(c.productName, "content.productName is required");
    need(Array.isArray(c.benefits) && c.benefits.length >= 1 && c.benefits.length <= 3, "content.benefits: 1-3 items");
  }
  if (b.category === "model-3d") {
    need(b._media.model && b._media.model.endsWith(".glb"), "an asset with role \"model\" (a self-contained .glb of the product) is required");
    need(c.productName, "content.productName is required");
    const items = c.parts || c.benefits;
    need(Array.isArray(items) && items.length >= 2 && items.length <= 5 && items.every((x) => x.title), "content.parts (exploded view: {node, title, text?}) or content.benefits: 2-5 items");
    if (b._media.model) {
      const g = inspectGlb(b._media.model);
      p.push(...g.problems.map((x) => `model: ${x}`));
      if (/non-?commercial|\bBY-NC/i.test(g.copyright || "")) p.push(`model: its own copyright note says "${g.copyright}", which does not allow commercial use`);
      const names = g.parts.map((x) => x.name);
      for (const x of c.parts || []) if (!names.includes(x.node)) p.push(`content.parts: the model has no part called "${x.node}" (it has: ${names.slice(0, 20).join(", ") || "no named parts"})`);
    }
  }
  if (b.category === "software-business") {
    need(Array.isArray(c.features) && c.features.length >= 1 && c.features.length <= 3, "content.features: 1-3 items");
    for (const [i, f] of (c.features || []).entries()) {
      need(f.screen && b._media[f.screen], `content.features[${i}].screen must name an asset role that exists`);
    }
    need(b._media.hero, "an asset with role \"hero\" (main UI screenshot) is required");
  }

  const screensExist = (list, key) => {
    for (const [i, f] of (list || []).entries()) if (f.screen) need(b._media[f.screen], `content.${key}[${i}].screen must name an asset role that exists`);
  };
  if (b.category === "tool-stack") {
    need(Array.isArray(c.stack?.tools) && c.stack.tools.length >= 3 && c.stack.tools.length <= 8, "content.stack.tools: 3-8 generic tool categories (no competitor brand names)");
    need(c.stack?.title && c.stack?.claim, "content.stack.title and content.stack.claim (a verified claim) are required");
    need(Array.isArray(c.features) && c.features.length >= 1 && c.features.length <= 3 && c.features.every((f) => f.screen), "content.features: 1-3 items, each with a screen");
    screensExist(c.features, "features");
  }
  if (b.category === "kinetic") {
    need(Array.isArray(c.beats) && c.beats.length >= 2 && c.beats.length <= 5, "content.beats: 2-5 items ({word, title, screen?})");
    screensExist(c.beats, "beats");
  }
  if (b.category === "cinematic") {
    need(Array.isArray(c.problem?.lines) && c.problem.lines.length >= 1, "content.problem.lines: at least one");
    need(Array.isArray(c.features) && c.features.length >= 1 && c.features.length <= 3 && c.features.every((f) => f.screen), "content.features: 1-3 items, each with a screen");
    screensExist(c.features, "features");
  }

  if (b.category === "explainer") {
    need(Array.isArray(c.steps) && c.steps.length >= 2 && c.steps.length <= 5 && c.steps.every((s) => s.title), "content.steps: 2-5 items, each {title, text?, icon?}");
    need(c.facts == null || (Array.isArray(c.facts) && c.facts.length <= 3 && c.facts.every((f) => f.value != null && f.label)), "content.facts: up to 3 items {value, label}; list each as \"<value> <label>\" in verifiedClaims");
  }
  if (b.category === "screencast") {
    const dm = c.demo || {};
    need(dm.kind === "video" || dm.kind === "images", "content.demo.kind must be video or images (build it with npm run screen)");
    if (dm.kind === "video") {
      need(dm.screen && b._media[dm.screen], "content.demo.screen must name a video asset role");
      need(Number.isFinite(dm.w) && Number.isFinite(dm.h), "content.demo.w and .h (source pixel size) are required");
      need(Array.isArray(dm.edl) && dm.edl.length > 0 && dm.edl.every((g) => g.src1 > g.src0 && g.rate >= 0.25 && g.rate <= 10 && Number.isFinite(g.out0)), "content.demo.edl: segments {src0, src1, rate (0.25-10), out0, out1}");
    }
    if (dm.kind === "images") {
      need(Array.isArray(dm.slides) && dm.slides.length >= 1 && dm.slides.every((sl) => sl.screen && b._media[sl.screen]), "content.demo.slides: 1+ items, each with a screen (image asset role)");
    }
    for (const [i, r] of (c.ripples || []).entries()) need(Number.isFinite(r.t) && r.x >= 0 && r.x <= 1 && r.y >= 0 && r.y <= 1, `content.ripples[${i}]: {t, x, y} with x/y 0-1`);
    for (const [i, r] of (c.redact || []).entries()) need(Array.isArray(r) && r.length === 4 && r.every((v) => v >= 0 && v <= 1), `content.redact[${i}]: [x, y, w, h] as 0-1 of the source frame`);
    for (const [i, k] of (c.callouts || []).entries()) need(Number.isFinite(k.at) && k.at >= 0 && typeof k.text === "string" && k.text.trim(), `content.callouts[${i}]: {at (seconds into the demo), text}`);
  }
  if (b.category === "story") {
    need(Array.isArray(c.chores) && c.chores.length >= 3 && c.chores.length <= 6, "content.chores: 3-6 short to-do items (the manual work being replaced)");
    need(Array.isArray(c.fixes) && c.fixes.length >= 1 && c.fixes.length <= 2 && c.fixes.every((f) => f.screen && Array.isArray(f.steps) && f.steps.length >= 1 && f.steps.length <= 4), "content.fixes: 1-2 items, each {title, screen, steps: 1-4 [{x, y, label}]} with x/y as 0-1 positions on the screenshot");
    screensExist(c.fixes, "fixes");
    for (const [i, f] of (c.fixes || []).entries()) for (const [k, st] of (f.steps || []).entries()) need(st.x >= 0 && st.x <= 1 && st.y >= 0 && st.y <= 1 && st.label, `content.fixes[${i}].steps[${k}]: x and y in 0-1 and a label`);
  }

  if (p.length) throw new BriefError(p);
  return b;
}
