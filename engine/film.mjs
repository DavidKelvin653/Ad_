// Film projects: one film + a brand → one brief per format, and a page that plays the film live in a browser, unrendered.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { ROOT, PKG_ROOT, validateBrief } from "../scripts/lib/brief.mjs";
import { build, STAGE_FILE } from "../templates/film/build.mjs";
import { TYPES, WORLDS, SHOTS, SIMS, TRANSITIONS, LOOKS, LIMITS, filmClaims } from "../templates/film/scenes.mjs";
import { spoken, VOICES, placeNarration } from "../adapters/voice/voice.mjs";
import { speechTime } from "../app/timeline.mjs";
import { ASPECTS } from "../templates/shared/base.mjs";

export const filmOptions = () => ({ types: TYPES, worlds: WORLDS, shots: SHOTS, sims: SIMS, transitions: TRANSITIONS, looks: Object.keys(LOOKS), limits: LIMITS, aspects: Object.keys(ASPECTS), voices: VOICES, moods: MOODS });
export const MOODS = { confident: "Confident", bright: "Bright", calm: "Calm", none: "No music" };
const COLORS = ["#0B1324", "#F4F6FA", "#2563EB", "#7AA7FF"];
/** `film`: {look, motionBlur, voice (a VOICES id: reads each scene's `say`), captions, mood, track: {path, from?} (the owner's music, repeated to the end), musicDb, scenes, assets: [{role, path}], claims: [statements the owner confirmed]} */
export function filmBriefs({ film, id, name, colors, logo, url, cta, tagline, disclosure, aspects = ["16:9"], music = true }) {
  const { scenes, look, motionBlur, assets = [], claims = [], voice, mood, track } = film, lines = voice && scenes ? scenes.flatMap((s, i) => (s?.say ? [{ scene: s.id ?? `s${i + 1}`, text: spoken(s.say), caption: s.say }] : [])) : [], first = scenes?.find((s) => s?.lines?.length), confirmed = new Set(claims);
  const missing = [...new Set(filmClaims({ scenes: scenes || [] }))].filter((c) => !confirmed.has(c));
  if (missing.length) throw Object.assign(new Error(`please confirm that these statements are true: ${missing.map((c) => `"${c}"`).join(", ")}`), { status: 400, unconfirmed: missing });
  if ((voice && !Object.hasOwn(VOICES, voice)) || (mood && !Object.hasOwn(MOODS, mood))) throw Object.assign(new Error(`voice: one of ${Object.keys(VOICES).join(", ")}; mood: one of ${Object.keys(MOODS).join(", ")}`), { status: 400 });
  if (track && (!/\.(mp3|wav|m4a)$/i.test(track.path) || !(Number.isFinite(track.from ?? 0) && (track.from ?? 0) >= 0 && (track.from ?? 0) <= 3600))) throw Object.assign(new Error("track: {path: an uploaded mp3, wav or m4a, from: seconds into it}"), { status: 400 });
  if (film.musicDb != null && !(Number.isFinite(film.musicDb) && film.musicDb >= -24 && film.musicDb <= 6)) throw Object.assign(new Error("musicDb: -24 to 6"), { status: 400 });
  return aspects.map((aspect) => {
    if (!Object.hasOwn(ASPECTS, aspect)) throw Object.assign(new Error(`format must be one of ${Object.keys(ASPECTS).join(", ")}`), { status: 400 });
    const brief = { projectId: `${id}-${aspect.replace(":", "x")}`, category: "film", brand: { name, colors: colors?.length >= 3 ? colors : COLORS, ...(logo ? { logo } : {}) }, hook: (first?.lines || [name]).join(" "), cta: { text: cta || "Learn more", ...(url ? { url } : {}) }, ...(tagline ? { benefitLine: tagline } : {}), ...(disclosure ? { disclosure } : {}), durationSeconds: 20, aspectRatio: aspect, verifiedClaims: [...confirmed], assets: assets.map((a) => ({ role: a.role, path: a.path, rights: "supplied by user" })), ...(lines.length ? { voice: { mode: "kokoro", language: "en", voiceId: voice, captions: film.captions !== false, timing: "fixed", script: lines } } : {}), audio: { ...(!music || (mood === "none" && !track) ? { music: "none" } : track ? { music: "file", musicPath: track.path, musicLoop: true, ...(track.from ? { musicFrom: track.from } : {}) } : { music: "generate", ...(mood ? { mood } : {}) }), ...(music && film.musicDb ? { musicDb: film.musicDb } : {}) }, render: { fps: 30, allowPaidServices: false }, content: { scenes, ...(look ? { look } : {}), ...(motionBlur ? { motionBlur: true } : {}) } };
    const v = validateBrief(structuredClone(brief)); return { ...brief, durationSeconds: v.durationSeconds };
  });
}
/** The film as a page: the same markup the renderer gets, at a smaller size, with a small player added. `fileUrl` maps an asset path to a URL.
 * `spoken`: seconds of the voice lines already made, by scene id; captions of the others use an estimate. */
export function livePage(brief, { nonce, fileUrl, height = 540, spoken = {} }) {
  const b = validateBrief(structuredClone(brief)), url = (p) => fileUrl(path.relative(ROOT, p).split(path.sep).join("/")), media = Object.fromEntries((b.assets || []).filter((a) => b._media[a.role]).map((a) => [a.role, url(b._media[a.role])]));
  const ctx = { media, logo: b._media.logo ? url(b._media.logo) : undefined, sizes: {}, captions: [], audio: null };
  if (b.voice.mode === "kokoro" && b.voice.captions !== false) {
    const known = (id) => (Object.hasOwn(spoken || {}, id) && spoken[id] > 0 && spoken[id] < 60 ? spoken[id] : null);
    ctx.captions = placeNarration(b.voice.script.map((l) => ({ scene: l.scene, text: l.caption, dur: known(l.scene) ?? speechTime(l.text) })), build(b, ctx).timeline, { warn: false }).filter((c) => c.start < b.durationSeconds);
  }
  let { html } = build(b, ctx);
  const A = ASPECTS[b.aspectRatio], k = height / Math.min(A.w, A.h), w = Math.round(A.w * k), h = Math.round(A.h * k);
  html = html.replace(`html,body{width:${A.w}px;height:${A.h}px;`, `html,body{width:${w}px;height:${h}px;`).replaceAll('"assets/vendor/', '"/live/vendor/').replaceAll("assets/fonts/", "/live/fonts/").replace("<head>", `<head><script src="/live.js"></script>`).replaceAll("<script>", `<script nonce="${nonce}">`);
  return { html, width: w, height: h, seconds: b.durationSeconds };
}
/** Library files a live page asks for. Nothing else can be reached through here. */
export function liveFile(kind, name) {
  if (kind === "vendor") return name === "gsap.min.js" ? path.join(PKG_ROOT, "node_modules/gsap/dist/gsap.min.js") : name === "film.js" ? fileURLToPath(STAGE_FILE) : null;
  if (kind !== "fonts" || !/^[a-z0-9-]+\.woff2$/.test(name)) return null;
  for (const p of ["inter", "manrope", "playfair-display", "space-grotesk"]) { const f = path.join(PKG_ROOT, "node_modules/@fontsource", p, "files", name); if (fs.existsSync(f)) return f; }
  return null;
}
export const newNonce = () => crypto.randomBytes(18).toString("base64");
