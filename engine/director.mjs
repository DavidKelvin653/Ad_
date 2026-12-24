// Deterministic director: a short production request → complete, validated briefs, by rules over the
// validated scene primitives (templates). No language model is needed or called, so it works offline and
// gives the same output for the same input. Facts and features always come from the request (the user's
// own statements); the director only chooses the template, structure, timing, palette and layout.
//
//   direct({ kind: "commercial" | "software" | "educational", name, url?, cta?, points?, steps?, facts?,
//            media?, hook?, aspects?, duration?, voice?, disclosure? }) -> { briefs, plan }
import path from "node:path";
import { ROOT } from "../scripts/lib/brief.mjs";
import { analyzeImage, brandPalette } from "../adapters/media/analyze.mjs";
import { screenBriefs } from "./screen.mjs";
import { cutout, hasTransparency } from "../adapters/media/cutout.mjs";
import { suggestHooks } from "./hooks.mjs";
import { timeline } from "../templates/shared/base.mjs";
import { plan as explainerPlan } from "../templates/explainer/build.mjs";

const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 36) || "video";
const isVideo = (p) => /\.(mp4|webm|mov|mkv|gif|m4v)$/i.test(p);
const isImage = (p) => /\.(png|jpe?g|webp)$/i.test(p);
const DEFAULT_COLORS = ["#0B1324", "#F4F6FA", "#2563EB", "#7AA7FF"];

function paletteFrom(media, given) {
  if (given?.length >= 3) return given;
  const imgs = (media || []).filter(isImage).slice(0, 3);
  if (!imgs.length) return DEFAULT_COLORS;
  try { return brandPalette(imgs.map((f) => analyzeImage(path.resolve(ROOT, f)).palette)); } catch { return DEFAULT_COLORS; }
}
const lines2 = (t) => {
  const w = String(t).trim().split(/\s+/);
  if (w.length <= 3) return [w.join(" ")];
  const cut = Math.ceil(w.length / 2);
  return [w.slice(0, cut).join(" "), w.slice(cut).join(" ")];
};
const lastWord = (t) => String(t).trim().split(/\s+/).at(-1).toLowerCase();

function base(r, colors, id, category, aspect) {
  return {
    projectId: `${id}-${aspect.replace(":", "x")}`.slice(0, 63),
    category,
    brand: { name: r.name, colors },
    objective: r.objective || "",
    audience: r.audience || "",
    cta: { text: r.cta || "Learn more", url: r.url || null },
    durationSeconds: r.duration || 20,
    aspectRatio: aspect,
    captionStyle: { highlight: colors[3] || colors[2] },
    voice: { mode: "none" },
    audio: { music: r.music === false ? "none" : "generate", mood: r.mood || "confident", seed: r.seed ?? 21 },
    render: { quality: "final", fps: 30, allowPaidServices: false },
    ...(r.disclosure ? { affiliate: true, disclosure: r.disclosure } : {}),
  };
}

/** Plan the production (which template and why) and build one brief per aspect ratio. */
export function direct(r) {
  if (!r?.name) throw new Error("direct(): name is required");
  const kind = r.kind || (r.steps?.length ? "educational" : (r.media || []).some(isVideo) ? "software" : "commercial");
  const aspects = r.aspects?.length ? r.aspects : ["16:9", "9:16"];
  const id = r.id || slug(`${r.name}-${kind}`);
  const media = r.media || [];
  const colors = paletteFrom(media, r.colors);
  const points = (r.points || []).slice(0, 5);
  const hookLines = r.hook ? (Array.isArray(r.hook) ? r.hook : lines2(r.hook)) : null;
  const glb = media.find((m) => /\.glb$/i.test(m));
  let plan, briefs, usedColors = colors;
  const warnings = [];

  if (kind === "software") {
    if (!media.length) throw new Error("software walkthroughs need a screen recording or screenshots in media");
    plan = { kind, template: "screencast", why: media.some(isVideo) ? "a screen recording was supplied: auto-edit it with smart zoom" : "screenshots were supplied: animate them as a guided tour" };
    const hk = hookLines || suggestHooks({ product: r.name, pain: r.pain, outcome: r.outcome })[0]?.lines || [`See ${r.name}`, "in action."];
    const sb = screenBriefs({
      // no colours given: let the recording's own pixels decide
      input: media, name: r.name, id, url: r.url, domain: r.url, colors: r.colors?.length >= 3 ? r.colors : undefined, aspects, duration: r.duration || 20,
      headline: hk, hookAccent: [lastWord(hk.at(-1))], callouts: r.callouts || points.map((p, i) => ({ at: i + 1, text: p.title || p })),
      benefitLine: r.benefitLine, cta: r.cta, disclosure: r.disclosure, narrate: r.voice ? { voiceId: r.voice } : undefined,
    });
    ({ briefs, colors: usedColors } = sb);
  } else if (kind === "educational") {
    const steps = (r.steps || []).slice(0, 5);
    if (steps.length < 2) throw new Error("educational explainers need 2-5 steps");
    const facts = (r.facts || []).slice(0, 3);
    plan = { kind, template: "explainer", why: `${steps.length} steps → process diagram${facts.length ? `, ${facts.length} verified facts → counting cards` : ""}` };
    const title = hookLines || lines2(r.title || `How ${r.name} works`);
    const dur = r.duration || Math.min(45, Math.round(3 + 1.2 + steps.length * 2.4 + (facts.length ? 4 : 0) + 4));
    // each step's line is spoken as that step appears (same arithmetic as the template's step reveal)
    const T = timeline(explainerPlan(steps.length, facts.length > 0), dur, 30);
    const stepAt = (i) => +(0.6 + (i * (T.steps.dur - 1.2)) / steps.length + 0.15).toFixed(2);
    briefs = aspects.map((a) => ({
      ...base({ ...r, duration: dur }, colors, id, "explainer", a),
      hook: title.join(" "),
      verifiedClaims: [...steps.map((s) => s.title), ...facts.map((f) => `${f.value} ${f.label}`)],
      content: { kicker: r.subject || r.name, hookLines: title, hookAccent: [lastWord(title.at(-1))], steps: steps.map((s, i) => ({ title: s.title, text: s.text || "", icon: s.icon || ["target", "layers", "bolt", "chart", "check"][i] })), facts, stepsTitle: r.stepsTitle || "How it works", factsTitle: r.factsTitle || "Key facts", benefitLine: r.benefitLine || title.join(" ") },
      ...(r.voice ? { voice: { mode: "kokoro", voiceId: r.voice, captions: true, timing: "fixed", script: [{ scene: "intro", text: title.join(" ") }, ...steps.map((s, i) => ({ scene: "steps", offset: stepAt(i), text: `${s.title}.` })), ...(facts.length ? [{ scene: "facts", text: facts.map((f) => `${f.value} ${f.label}`).join(". ") + "." }] : []), { scene: "cta", text: r.cta || "Learn more" }] } } : {}),
    }));
  } else {
    if (points.length < 2) throw new Error("commercials need 2-4 points (benefits you can back up), e.g. points: [{title: \"No added sugar\"}, {title: \"Steeped for 18 hours\"}]");
    let product = media.find(isImage);
    if (glb) {
      const parts = points.every((p) => p.node);
      plan = { kind, template: "model-3d", why: `a 3D model was supplied: turntable${parts ? " and exploded view of its named parts" : " with benefit callouts"}` };
      const hk = hookLines || lines2(r.tagline || r.name);
      briefs = aspects.map((a) => ({
        ...base(r, colors, id, "model-3d", a), hook: hk.join(" "), verifiedClaims: points.map((p) => p.title || p),
        assets: [{ type: "model", role: "model", path: glb, rights: r.rights || "supplied by the user" }],
        content: { hookLines: hk, hookAccent: [lastWord(hk.at(-1))], kicker: "Introducing", productName: r.name, descriptor: r.descriptor || r.tagline || "", [parts ? "parts" : "benefits"]: points.map((p) => (parts ? { node: p.node, title: p.title, text: p.text || "" } : { title: p.title || p, text: p.text || "" })), closing: r.benefitLine || r.tagline || r.name },
      }));
    } else if (product) {
      // an ordinary photo is cut out locally when the model is installed; otherwise it is used as it is, and said so
      if (r.cutout !== false && !hasTransparency(path.resolve(ROOT, product))) {
        try { const c = cutout(product); product = c.path; if (c.warning) warnings.push(c.warning); } catch (e) { warnings.push(`the photo's background was kept: ${e.message}`); }
      }
      plan = { kind, template: "product-commercial", why: "a product image was supplied: hero reveal + benefit callouts" };
      briefs = aspects.map((a) => ({
        ...base(r, colors, id, "product-commercial", a),
        hook: (hookLines || [r.name]).join(" "),
        verifiedClaims: points.map((p) => p.title || p),
        assets: [{ type: "image", role: "product", path: product, rights: r.rights || "supplied by the user" }],
        content: { hookLines: hookLines || lines2(r.tagline || r.name), hookAccent: [lastWord((hookLines || lines2(r.tagline || r.name)).at(-1))], kicker: "Introducing", productName: r.name, descriptor: r.descriptor || r.tagline || "", backType: r.name.toUpperCase().slice(0, 10), benefits: points.map((p) => ({ kicker: p.kicker || "", title: p.title || p, text: p.text || "" })), closing: r.benefitLine || r.tagline || r.name, closingAccent: [] },
      }));
    } else {
      plan = { kind, template: "motion-graphics", why: "no media supplied: typography, shapes and benefit cards" };
      const hk = hookLines || lines2(r.tagline || r.name);
      briefs = aspects.map((a) => ({
        ...base(r, colors, id, "motion-graphics", a),
        hook: hk.join(" "),
        verifiedClaims: points.map((p) => p.title || p),
        content: { hook: { lines: hk, accent: [lastWord(hk.at(-1))] }, problem: { title: r.problemTitle || "Sound familiar?", points: (r.problems || ["Too many tools", "Too little time"]).slice(0, 3) }, solution: { kicker: `Meet ${r.name}.`, line: r.tagline || r.name, accent: [], sub: r.descriptor || "" }, benefitsTitle: "Why it", benefitsAccent: "works.", benefits: points.map((p, i) => ({ icon: ["target", "bolt", "check"][i], title: p.title || p, text: p.text || "" })), closing: r.benefitLine || r.tagline || r.name, closingAccent: [] },
      }));
    }
  }
  return { briefs, plan: { ...plan, aspects, colors: usedColors, director: "deterministic", warnings } };
}
