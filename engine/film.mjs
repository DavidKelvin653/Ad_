// Film projects: one film + a brand → one brief per format, and a page that plays the film live in a browser, unrendered.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { ROOT, PKG_ROOT, validateBrief } from "../scripts/lib/brief.mjs";
import { build, STAGE_FILE, GEO_FILE } from "../templates/film/build.mjs";
import { cinemaPython } from "../scripts/lib/tools.mjs";
import { TYPES, WORLDS, SHOTS, SETS, MOVES, FORMS, FINISHES, EFFECTS, SIMS, TRANSITIONS, LOOKS, LIMITS, PLACES, SHAPES, captionStyleProblem, filmClaims } from "../templates/film/scenes.mjs";
import { EXPRESSIVE, expressivePresent } from "../adapters/voice/expressive.mjs";
import { spoken, VOICES, TONES, placeNarration } from "../adapters/voice/voice.mjs";
import { speechTime, withOpening, MAX_OPENINGS, SCENE_LINES } from "../app/timeline.mjs";
import { glare } from "./edit.mjs";
import { placeAll } from "./faces.mjs";
import { playable } from "./clips.mjs";
import { ASPECTS, MOTION_FILE } from "../templates/shared/base.mjs";

/** White words on bright footage need more shade behind them. */
const glaring = (s, file) => !!file && ["clip", "image"].includes(s.type) && !!(s.lines?.length || s.text || s.kicker) && s.glare == null && (s.type === "image" ? glare(file, null, null, s.adjust?.light || 1) : glare(playable(file), s.from || 0, (s.from || 0) + (s.dur || 4) * (s.rate || 1), s.adjust?.light || 1));
export const filmOptions = () => ({ types: TYPES, worlds: WORLDS, shots: SHOTS, sets: SETS, moves: MOVES, forms: FORMS, finishes: FINISHES, effects: EFFECTS, cinema: !!cinemaPython(), sims: SIMS, transitions: TRANSITIONS, looks: Object.keys(LOOKS), limits: LIMITS, places: PLACES, shapes: SHAPES, aspects: Object.keys(ASPECTS), voices: expressivePresent() ? VOICES : Object.fromEntries(Object.entries(VOICES).map(([k, l]) => [k, Object.hasOwn(EXPRESSIVE, k) ? `${l}: needs a free 1 GB download` : l])), tones: Object.fromEntries(Object.entries(TONES).map(([k, t]) => [k, t.label])), moods: MOODS });
export const MOODS = { confident: "Confident", bright: "Bright", calm: "Calm", none: "No music" };
const COLORS = ["#0B1324", "#F4F6FA", "#2563EB", "#7AA7FF"];
/** `film`: {look, motionBlur, voice (a VOICES id: reads each scene's `say`), tone (a TONES id: how it is spoken; a scene's own `tone` wins), captions, mood, track: {path, from?} (the owner's music, repeated to the end), musicDb, openings: [{lines, say?}] (each makes one more video with other first words), scenes, assets: [{role, path}], claims: [statements the owner confirmed]} */
export function filmBriefs({ film, id, name, colors, logo, url, cta, tagline, disclosure, aspects = ["16:9"], music = true }) {
  const { scenes, look, motionBlur, assets = [], claims = [], voice, mood, track } = film, lines = voice && scenes ? scenes.flatMap((s, i) => (s?.say ? [{ scene: s.id ?? `s${i + 1}`, text: spoken(s.say), caption: s.say, ...(s.tone || film.tone ? { tone: s.tone || film.tone } : {}), ...(s.take ? { take: s.take } : {}) }] : [])) : [], first = scenes?.find((s) => s?.lines?.length), confirmed = new Set(claims);
  const missing = [...new Set(filmClaims({ scenes: scenes || [] }))].filter((c) => !confirmed.has(c));
  if (missing.length) throw Object.assign(new Error(`please confirm that these statements are true: ${missing.map((c) => `"${c}"`).join(", ")}`), { status: 400, unconfirmed: missing });
  if ((voice && !Object.hasOwn(VOICES, voice)) || (mood && !Object.hasOwn(MOODS, mood))) throw Object.assign(new Error(`voice: one of ${Object.keys(VOICES).join(", ")}; mood: one of ${Object.keys(MOODS).join(", ")}`), { status: 400 });
  if (film.tone != null && !Object.hasOwn(TONES, film.tone)) throw Object.assign(new Error(`tone: one of ${Object.keys(TONES).join(", ")}`), { status: 400 });
  if (track && (!/\.(mp3|wav|m4a)$/i.test(track.path) || !(Number.isFinite(track.from ?? 0) && (track.from ?? 0) >= 0 && (track.from ?? 0) <= 3600))) throw Object.assign(new Error("track: {path: an uploaded mp3, wav or m4a, from: seconds into it}"), { status: 400 });
  if (film.names != null && (typeof film.names !== "string" || film.names.length > 300)) throw Object.assign(new Error("names: one line of up to 300 letters, with commas between the names"), { status: 400 });
  { const p = captionStyleProblem(film.captionStyle); if (p) throw Object.assign(new Error(p), { status: 400 }); }
  if (film.musicDb != null && !(Number.isFinite(film.musicDb) && film.musicDb >= -24 && film.musicDb <= 6)) throw Object.assign(new Error("musicDb: -24 to 6"), { status: 400 });
  const others = film.openings ?? [], said = new Set([JSON.stringify(first?.lines)]);
  if (!Array.isArray(others) || others.length > MAX_OPENINGS || !others.every((o) => Array.isArray(o?.lines) && o.lines.length >= 1 && o.lines.length <= SCENE_LINES && o.lines.every((l) => typeof l === "string" && l.trim() && l.length <= 60) && (o.say == null || (typeof o.say === "string" && o.say.length <= 300)))) throw Object.assign(new Error(`openings: up to ${MAX_OPENINGS}, each with 1 to ${SCENE_LINES} lines of up to 60 letters`), { status: 400 });
  if (others.length && !first) throw Object.assign(new Error("openings: the film has no scene with words to change"), { status: 400 });
  for (const o of others) { const k = JSON.stringify(o.lines); if (said.has(k)) throw Object.assign(new Error(`openings: "${o.lines.join(" ")}" is there twice`), { status: 400 }); said.add(k); }
  if (others.length) { // the same film once for each opening, told apart by its number
    const named = { ...film, scenes: scenes.map((s, i) => ({ ...s, id: s.id ?? `s${i + 1}` })) }, rest = { name, colors, logo, url, cta, tagline, disclosure, aspects, music };
    return [0, ...others.keys().map((n) => n + 1)].flatMap((n) => filmBriefs({ ...rest, film: { ...withOpening(named, n), openings: undefined }, id: n ? `${id}-h${n + 1}` : id }).map((b) => ({ ...b, variant: { hook: n + 1, of: others.length + 1 } })));
  }
  return aspects.map((aspect) => {
    if (!Object.hasOwn(ASPECTS, aspect)) throw Object.assign(new Error(`format must be one of ${Object.keys(ASPECTS).join(", ")}`), { status: 400 });
    const brief = { projectId: `${id}-${aspect.replace(":", "x")}`, category: "film", ...(film.captionStyle ? { captionStyle: { ...film.captionStyle, highlight: film.captionStyle.color } } : {}), brand: { name, colors: colors?.length >= 3 ? colors : COLORS, ...(logo ? { logo } : {}) }, hook: (first?.lines || [name]).join(" "), cta: { text: cta || "Learn more", ...(url ? { url } : {}) }, ...(tagline ? { benefitLine: tagline } : {}), ...(disclosure ? { disclosure } : {}), durationSeconds: 20, aspectRatio: aspect, verifiedClaims: [...confirmed], assets: assets.map((a) => ({ role: a.role, path: a.path, rights: "supplied by user" })), ...(lines.length ? { voice: { mode: "kokoro", language: "en", voiceId: voice, captions: film.captions !== false, timing: "fixed", script: lines } } : {}), audio: { ...(!music || (mood === "none" && !track) ? { music: "none" } : track ? { music: "file", musicPath: track.path, musicLoop: true, ...(track.from ? { musicFrom: track.from } : {}) } : { music: "generate", ...(mood ? { mood } : {}) }), ...(music && film.musicDb ? { musicDb: film.musicDb } : {}) }, render: { fps: 30, allowPaidServices: false }, content: { scenes, ...(look ? { look } : {}), ...(motionBlur ? { motionBlur: true } : {}) } };
    const v = validateBrief(structuredClone(brief)); return { ...brief, content: { ...brief.content, scenes: placeAll(brief.content.scenes, v._media, aspect, { captions: !!lines.length && film.captions !== false }).map((s) => (glaring(s, v._media[s.asset]) ? { ...s, glare: true } : s)) }, durationSeconds: v.durationSeconds };
  });
}
/** Width and height of a picture, from its first bytes. */
export function pictureSize(file) {
  const fd = fs.openSync(file, "r"), b = Buffer.alloc(262144); let n; try { n = fs.readSync(fd, b, 0, b.length, 0); } finally { fs.closeSync(fd); }
  if (b.toString("latin1", 12, 16) === "IHDR") return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.toString("latin1", 8, 12) === "WEBP") { const k = b.toString("latin1", 12, 16); if (k === "VP8X") return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 }; if (k === "VP8L") { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; } return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }; }
  if (b.readUInt16BE(0) === 0xffd8) for (let i = 2; i + 9 < n && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
  return undefined;
}
/** The film as a page: the same markup the renderer gets, at a smaller size, with a small player added. `fileUrl` maps an asset path to a URL.
 * `spoken`: seconds of the voice lines already made, by scene id; captions of the others use an estimate. */
export function livePage(brief, { nonce, fileUrl, height = 540, spoken = {} }) {
  const b = validateBrief(structuredClone(brief)), url = (p) => fileUrl(path.relative(ROOT, p).split(path.sep).join("/")), media = Object.fromEntries((b.assets || []).filter((a) => b._media[a.role]).map((a) => [a.role, url(b._media[a.role])]));
  const ctx = { media, logo: b._media.logo ? url(b._media.logo) : undefined, sizes: Object.fromEntries(Object.entries(b._media).filter(([, f]) => /\.(png|jpe?g|webp)$/i.test(f)).map(([role, f]) => [role, pictureSize(f)])), captions: [], audio: null };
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
  if (kind === "vendor") return name === "motion.js" ? MOTION_FILE : name === "film.js" ? fileURLToPath(STAGE_FILE) : name === "geo.js" ? fileURLToPath(GEO_FILE) : null;
  if (kind !== "fonts" || !/^[a-z0-9-]+\.woff2$/.test(name)) return null;
  for (const p of ["inter", "manrope", "playfair-display", "space-grotesk"]) { const f = path.join(PKG_ROOT, "node_modules/@fontsource", p, "files", name); if (fs.existsSync(f)) return f; }
  return null;
}
export const newNonce = () => crypto.randomBytes(18).toString("base64");
