// "Film": an ordered list of scenes on one 3D stage. Product shots, procedural worlds, science animations, graphs,
// figures, pictures and clips can be mixed freely. Every scene's markup depends only on the scene itself.
import { sameWords } from "../../app/claims.mjs";
import fs from "node:fs";
import crypto from "node:crypto";
import { ASPECTS, wordTimes, esc, words, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf, icon } from "../shared/base.mjs";
import { mapOf } from "./geo.mjs";
import { layersOf, STAGES, OPENS, normaliseScene, LOOKS, TYPES } from "./scenes.mjs";
import { expression, samplePlot, MOLECULES, projectile, kepler } from "./physics.mjs";

export const meta = { category: "film" };
export const STAGE_FILE = new URL("./world.min.js", import.meta.url), STAGE_NAME = "film.js", GEO_FILE = new URL("./geo.min.js", import.meta.url);
const stageHash = () => crypto.createHash("sha256").update(fs.readFileSync(STAGE_FILE)).digest("hex").slice(0, 16);
const snap = (x, fps) => Math.round(x * fps) / fps;
/** Length of a film in seconds, on the frame grid. */
export const filmLength = (scenes, fps = 30) => +(scenes.reduce((s, x) => s + Math.round((x.dur ?? 4) * fps), 0) / fps).toFixed(4);

// where the subject sits and how much of the frame it may fill, given the side the words are on
const PLACE = {
  "ar-wide": { left: { at: [0.69, 0.5], fill: [0.46, 0.76] }, right: { at: [0.31, 0.5], fill: [0.46, 0.76] }, center: { at: [0.5, 0.5], fill: [0.7, 0.8] }, lower: { at: [0.5, 0.42], fill: [0.74, 0.64] } },
  "ar-tall": { left: { at: [0.47, 0.52], fill: [0.74, 0.32] }, right: { at: [0.47, 0.52], fill: [0.74, 0.32] }, center: { at: [0.47, 0.42], fill: [0.74, 0.5] }, lower: { at: [0.47, 0.32], fill: [0.74, 0.4] } },
  "ar-square": { left: { at: [0.5, 0.66], fill: [0.8, 0.5] }, right: { at: [0.5, 0.66], fill: [0.8, 0.5] }, center: { at: [0.5, 0.5], fill: [0.76, 0.74] }, lower: { at: [0.5, 0.38], fill: [0.76, 0.6] } },
};
// the product on the end card leaves room for the button
const ENDCARD = { "ar-wide": PLACE["ar-wide"].left, "ar-tall": { at: [0.47, 0.56], fill: [0.7, 0.34] }, "ar-square": { at: [0.79, 0.6], fill: [0.36, 0.66] } };
const TOUR = { "ar-wide": { left: { at: [0.7, 0.5], fill: [0.44, 0.84] }, right: { at: [0.3, 0.5], fill: [0.44, 0.84] } }, "ar-tall": { left: { at: [0.47, 0.56], fill: [0.8, 0.46] }, right: { at: [0.47, 0.56], fill: [0.8, 0.46] } }, "ar-square": { left: { at: [0.52, 0.71], fill: [0.84, 0.5] }, right: { at: [0.52, 0.71], fill: [0.84, 0.5] } } };
export const EXPLODE = { "ar-wide": { at: [0.3, 0.5], fill: [0.36, 0.86] }, "ar-tall": { at: [0.27, 0.4], fill: [0.36, 0.48] }, "ar-square": { at: [0.26, 0.56], fill: [0.4, 0.76] } };
const READ = { projectile: [["time", "Time"], ["height", "Height"], ["distance", "Distance"], ["speed", "Speed"]], pendulum: [["time", "Time"], ["angle", "Angle"], ["period", "Period"]], orbits: [["time", "Elapsed"]], waves: [["wavelength", "Wavelength"]], fall: [["time", "Time"], ["landed", "Landed"], ["gravity", "Gravity"]], rain: [], dominoes: [["time", "Time"], ["fallen", "Fallen"]], tower: [["time", "Time"], ["ball", "Speed"], ["down", "Blocks moved"]], molecule: [], dna: [["pairs", "Base pairs"], ["turns", "Turns"]] };

function plotSvg(g, i) {
  const [x0, x1] = g.x, [y0, y1] = g.y, W = 100, H = 62, X = (x) => ((x - x0) / (x1 - x0)) * W, Y = (y) => H - ((y - y0) / (y1 - y0)) * H, tick = (a, b) => { const raw = (b - a) / 5, m = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].map((k) => k * m).find((k) => k >= raw); return Array.from({ length: 12 }, (_, j) => Math.ceil(a / s) * s + j * s).filter((v) => v <= b + 1e-9).map((v) => +v.toFixed(6)); };
  const zero = (v, a, b) => Math.min(b, Math.max(a, v));
  return `<svg class="plot" viewBox="-7 -4 114 74" aria-hidden="true"><clipPath id="pc-${i}"><rect width="${W}" height="${H}"/></clipPath>${tick(x0, x1).map((v) => `<line class="g" x1="${X(v)}" x2="${X(v)}" y1="0" y2="${H}"/><text x="${X(v)}" y="${H + 5}" text-anchor="middle">${v}</text>`).join("")}${tick(y0, y1).map((v) => `<line class="g" x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}"/><text x="-1.6" y="${Y(v) + 1.2}" text-anchor="end">${v}</text>`).join("")}
    <line class="ax" x1="0" x2="${W}" y1="${Y(zero(0, y0, y1))}" y2="${Y(zero(0, y0, y1))}"/><line class="ax" y1="0" y2="${H}" x1="${X(zero(0, x0, x1))}" x2="${X(zero(0, x0, x1))}"/>
    <g clip-path="url(#pc-${i})">${g.fns.map((f, j) => samplePlot(expression(f.expr), g.x, g.y).map((run) => `<path class="fn f${j}" pathLength="1" d="${run.map(([x, y], k) => `${k ? "L" : "M"}${X(x).toFixed(2)} ${Y(y).toFixed(2)}`).join("")}"/>`).join("")).join("")}</g></svg>
    <div class="legend">${g.fns.map((f, j) => `<span class="f${j}">${esc(f.label || `y = ${f.expr}`)}</span>`).join("")}</div>`;
}
const head = (s, tag = "div") => `${s.kicker ? `<div class="k">${esc(s.kicker)}</div>` : ""}${s.lines?.length ? `<${tag} class="h${s.big ? " big" : Math.max(...s.lines.map((l) => l.length)) > (["screen", "alerts"].includes(s.type) ? 14 : 22) ? " long" : ""}"${s.big ? ` style="--n:${(Math.max(4, ...s.lines.map((l) => l.length)) * 0.56).toFixed(2)}"` : ""}>${s.lines.map((l) => `<div>${words(l, s.accent)}</div>`).join("")}</${tag}>` : ""}${s.text ? `<div class="txt">${esc(s.text)}</div>` : ""}`;

/** A caption that says what the headline says, give or take one word, would only be read twice. */
const repeats = (text, s) => { const a = sameWords(text), b = sameWords((s?.lines || []).join(" ")); return !!b && (` ${a} `).includes(` ${b} `) && a.split(" ").length - b.split(" ").length <= 1; };
const bare = (t) => sameWords(t).split(" ").filter((w) => w && !["a", "an", "the", "and", "or", "of", "with", "its", "your", "then"].includes(w));
/** The same for a tour, which shows each name as it is said. */
const named = (text, s) => { const names = s?.shot === "tour" || s?.type === "screen" ? s.parts : null; if (!names) return false; const seen = new Set(bare([...(s.lines || []), ...names.map((x) => x.title)].join(" "))); return bare(text).every((w) => seen.has(w)); };
/** When a tour reaches each stop: as the voice names it, else evenly. Seconds into the scene. */
const stops = (titles, at, said) => {
  const n = titles.length, even = titles.map((_, i) => +(1.1 + (i * (at.dur - 1.9)) / n).toFixed(3)), line = (said || []).find((c) => c.scene === at.id); if (!line) return even;
  const words = wordTimes(line.text, line.dur).map((x) => ({ w: sameWords(x.w), at: x.at + line.start - at.start })), out = []; let from = 0;
  for (const t of titles) { const want = bare(t.cue || t.title), i = words.findIndex((x, j) => j >= from && want.length && want.every((w, k) => words[j + k]?.w === w)); if (i < 0) return even; out.push(+Math.max(0.7, words[i].at - 0.2).toFixed(3)); from = i + 1; }
  return out.every((t, i) => t - (out[i - 1] ?? -1) >= 0.45) && out.at(-1) <= at.dur - 0.9 ? out : even;
};
/** About how wide a line of heavy letters is, in letter sizes. */
const ems = (l) => [...l].reduce((n, c) => n + (c === " " ? 0.24 : /[MWmw@%]/.test(c) ? 0.98 : /[ijl.,:;!'|I1]/.test(c) ? 0.36 : /[\p{Lu}\d&?]/u.test(c) ? 0.74 : 0.62), 0);
/** What stays in view when the format is narrower than the picture. */
const view = (s) => (s.focus == null ? "" : ` style="object-position:${Number(s.focus)}% 50%"`);
/** How the picture moves with someone who walks, in seconds of this scene: [[at, focus]]. `off`: where it starts, in seconds of the clip. */
const drift = (s, off, dur) => {
  const r = s.rate || 1, k = (Array.isArray(s.walk) ? s.walk : []).map(([t, x]) => [(Number(t) - off) / r, Number(x)]).filter((p) => p.every(Number.isFinite)); if (k.length < 2) return undefined;
  const at = (t) => { const i = k.findIndex((p) => p[0] > t); return i < 0 ? k.at(-1)[1] : !i ? k[0][1] : k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (t - k[i - 1][0])) / (k[i][0] - k[i - 1][0]); };
  return [[0, at(0)], ...k.filter((p) => p[0] > 0 && p[0] < dur), [dur, at(dur)]].map(([t, x]) => [+t.toFixed(3), +x.toFixed(2)]);
};
/** Each side of a change takes half its length, and never more than half of the scene it is in. */
const half = (total, dur) => (total == null ? 0.35 : +Math.min(total / 2, dur / 2).toFixed(3));
const showsProduct = (s) => s.type === "product" || (s.type === "cta" && !!s.product);
const usesProduct = (s) => showsProduct(s) || (s.type === "science" && (s.sim.kind === "rain" || !!s.sim.product)); // the 3D model has to be loaded for it
const worldOf = (s, cls) => ({ type: showsProduct(s) ? "product" : ["science", "map"].includes(s.type) ? s.type : "world", map: s.type === "map" ? mapOf(s) : undefined, world: s.type === "map" ? undefined : s.world, seed: s.seed, shot: s.shot, sim: s.sim, keys: s.keys, skip: s.skip || undefined, full: s.full, parts: OPENS.includes(s.shot) ? s.parts.map((p) => ({ node: p.node })) : undefined, place: s.shot === "explode" ? EXPLODE[cls] : s.shot === "tour" ? TOUR[cls][s.align] || PLACE[cls][s.align] : s.type === "cta" && s.product && s.align === "left" ? ENDCARD[cls] : PLACE[cls][s.align], dim: ["plot", "chart", "points"].includes(s.type) ? 0.38 : undefined, usesModel: usesProduct(s) || undefined, word: s.word || undefined }); // figures come first, scenery second
/** Where the window with the screenshot is, as parts of the frame. */
const WINDOW = { "ar-wide": { left: [0.46, 0.1, 0.49, 0.67], right: [0.05, 0.1, 0.49, 0.67] }, "ar-tall": { left: [0.07, 0.285, 0.8, 0.31] }, "ar-square": { left: [0.07, 0.35, 0.86, 0.46] } };
const windowOf = (s, cls) => WINDOW[cls][s.align] || WINDOW[cls].left;
/** How the picture lies in its window at the start and at each part: [scale, x %, y %] of the picture's own size at window width. */
const views = (s, size, aspect, cls) => {
  const A = ASPECTS[aspect], [, , fw, fh] = windowOf(s, cls), w = fw * A.w, h = fh * A.h, { w: iw, h: ih } = size || { w: 16, h: 10 }, H = (w * ih) / iw, z0 = Math.max(1, h / H), zMax = Math.max(z0, (iw / w) * 2.6);
  const at = (z, cx, cy) => { const x = Math.min(0, Math.max(w - z * w, w / 2 - z * cx * w)), y = Math.min(0, Math.max(h - z * H, h / 2 - z * cy * H)); return [+z.toFixed(4), +((100 * x) / w).toFixed(3), +((100 * y) / H).toFixed(3)]; };
  return [at(z0, s.parts[0].box[0], 0), ...s.parts.map(({ box: [x, y, bw, bh] }) => at(Math.min(zMax, Math.max(z0, Math.min(w / (bw * w * 1.16), h / (bh * H * 1.3)))), x + bw / 2, y + bh / 2))];
};
const screenHtml = (s, ctx, v, cls) => { const [x, y, w, h] = windowOf(s, cls).map((n) => (100 * n).toFixed(2)), z = ctx.sizes[s.asset] || { w: 16, h: 10 }; return `<div class="deep" style="left:${x}cqw;top:${y}cqh;width:${w}cqw;height:${h}cqh"><div class="win" data-layout-allow-overflow><div class="shot" style="aspect-ratio:${z.w}/${z.h}"><img src="${esc(ctx.media[s.asset])}" alt=""/>${s.parts.map(({ box }, i) => `<div class="ring" style="left:${(100 * box[0]).toFixed(3)}%;top:${(100 * box[1]).toFixed(3)}%;width:${(100 * box[2]).toFixed(3)}%;height:${(100 * box[3]).toFixed(3)}%;--z:${v[i + 1][0]}"></div>`).join("")}</div></div></div>`; };
/** When each message lands: slowly at first, then faster and faster. With `done` they are there from the start and get their stamp one by one. */
const pops = (s, d) => { const n = s.items.length, from = s.done ? 0.7 : 0.3, room = Math.max(0.2, d - from - (s.done ? 1.1 : 0.9)); return s.items.map((_, i) => +(from + (n > 1 ? room * (i / (n - 1)) ** 0.7 : 0)).toFixed(3)); };
const stopsHtml = (s, list) => `<div class="tx stops"><div class="first">${head({ ...s, text: null })}</div>${list.map((x, i) => `<div class="stop">${list.length > 1 ? `<div class="k">${i + 1} / ${list.length}</div>` : ""}<div class="h${x.title.length > 14 ? " long" : ""}">${esc(x.title)}</div>${x.text ? `<div class="txt">${esc(x.text)}</div>` : ""}</div>`).join("")}</div>`;
/** The adjusted picture lies in a window of its own; the filters belong to the window, so the renderer's frames get them too. */
const adjusted = (s, aspect, html, key = s.id) => {
  const a = s.adjust; if (!a) return html; const A = ASPECTS[aspect], side = a.turn === 90 || a.turn === 270, k = (a.zoom ?? 1) * (side ? Math.max(A.w / A.h, A.h / A.w) : 1), w = a.warmth || 0, sh = a.sharpen || 0, own = w || sh, id = `aj-${key}`;
  const f = [own ? `url(#${id})` : "", a.light != null ? `brightness(${a.light})` : "", a.contrast != null ? `contrast(${a.contrast})` : "", a.colour != null ? `saturate(${a.colour})` : "", a.blur ? `blur(${a.blur}cqmin)` : ""].filter(Boolean).join(" ");
  const defs = own ? `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="${id}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">${w ? `<feColorMatrix type="matrix" values="${(1 + 0.18 * w).toFixed(3)} 0 0 0 0 0 ${(1 + 0.03 * w).toFixed(3)} 0 0 0 0 0 ${(1 - 0.2 * w).toFixed(3)} 0 0 0 0 0 1 0"/>` : ""}${sh ? `<feConvolveMatrix order="3" edgeMode="duplicate" preserveAlpha="true" kernelMatrix="0 ${-sh} 0 ${-sh} ${1 + 4 * sh} ${-sh} 0 ${-sh} 0"/>` : ""}</filter></svg>` : "";
  return `${defs}<div class="adj" style="scale:${(a.flip === "side" ? -k : k).toFixed(4)} ${(a.flip === "over" ? -k : k).toFixed(4)};${a.turn ? `rotate:${a.turn}deg;` : ""}${f ? `filter:${f};` : ""}"><div class="adj-in"${a.move ? ` data-move="${a.move}"` : ""}>${html}</div></div>`;
};
/** What is said in a clip, as captions in film time. `subs` are in seconds of the clip, so cutting and changing speed never puts them out of step. */
const heardIn = (scenes, T) => scenes.flatMap((s) => { if (s.type !== "clip" || !s.subs) return []; const at = T[s.id], r = s.rate || 1, d = at.end - at.start; return s.subs.flatMap((x) => { const a = Math.max(0, (x.from - (s.from || 0)) / r), b = Math.min(d, (x.to - (s.from || 0)) / r); return b - a > 0.12 ? [{ start: +(at.start + a).toFixed(3), dur: +(b - a).toFixed(3), text: x.text, scene: s.id, ...(x.at ? { at: x.at.map((t) => +Math.max(0, (x.from + t - (s.from || 0)) / r - a).toFixed(3)) } : {}) }] : []; }); });
/** The picture or video lying on the scene. It comes in once, and stays put when the next scene has the same one. */
const overHtml = (s, at, prev, ctx, cls) => layersOf(s).map((o, k) => {
  const z = ctx.sizes[o.asset], src = esc(ctx.media[o.asset]), wide = 100 * (o.size ?? (z ? 0.18 : cls === "ar-tall" ? 0.34 : 0.3)), shape = o.shape || (z ? null : "wide"), ratio = { round: "1/1", square: "1/1", wide: "16/9", tall: "9/16" }[shape] || `${z.w}/${z.h}`, [v, h] = o.at === "center" ? [] : o.at.split("-");
  const style = `width:${wide.toFixed(2)}cqw;aspect-ratio:${ratio};${v ? `${v}:${cls === "ar-tall" ? (v === "bottom" ? 3 : 6) : 4}cqh;${h}:${cls === "ar-tall" ? 5 : 3}cqw;` : "left:0;right:0;top:0;bottom:0;margin:auto;"}${shape ? `border-radius:${shape === "round" ? "50%" : "2cqmin"};box-shadow:0 1cqmin 4cqmin rgb(0 0 0/.35);` : ""}`, common = `id="ov${k || ""}-${s.id}" class="clip over" data-start="${at.start}" data-duration="${at.dur}" data-track-index="${k ? 10 + k : 6}" data-layout-ignore data-op="${o.opacity ?? 1}"${prev && layersOf(prev.s).some((y) => y.asset === o.asset && y.at === o.at) ? "" : " data-new"}`;
  return z ? `      <div ${common} style="${style}"><img src="${src}" alt=""/></div>\n` : `      <video ${common} style="${style}" src="${src}" data-media-start="${(o.from || 0).toFixed(3)}" muted playsinline></video>\n`;
}).join("");
/** Lettering that belongs to a look. */
const LETTERS = {
  documentary: `#root .h{font-family:"ACS Serif";font-weight:700;letter-spacing:-.01em;line-height:1.08;font-size:7.6cqmin;}#root .h.long{font-size:5.8cqmin;}#root .k{font-weight:600;letter-spacing:.24em;color:var(--light);}#root .w.accent{color:inherit;background:none;padding:0;}`,
  fashion: `#root .h{font-family:"ACS Serif";font-weight:500;font-style:italic;letter-spacing:-.02em;line-height:1.02;}#root.ar-tall .h{font-size:8cqmin;}#root.ar-tall .h.long{font-size:6.4cqmin;}#root .k{font-weight:500;letter-spacing:.42em;color:var(--light);}#root .w.accent{color:inherit;background:none;padding:0;}`,
};
const CAP_SIZE = { small: [4.2, 4.5, 5], large: [7, 7.6, 8.6] };
const captionLook = (c) => (c ? `${c.size ? ["square", "wide", "tall"].map((k, i) => `#root.ar-${k} .cap-line{font-size:${CAP_SIZE[c.size][i]}cqmin;}`).join("") : ""}${c.place ? `#root .caption{top:${c.place === "top" ? "14cqh" : "46cqh"};bottom:auto;}` : ""}${c.box === false ? "#root .cap-line{background:none;box-shadow:none;}" : ""}` : "");
function sceneHtml(s, i, at, next, brief, ctx, cls, prev) {
  const mix = s.in === "dissolve", cfg = { ...worldOf(s, cls), ...(["clip", "image"].includes(s.type) ? { covered: true } : {}), in: s.in, out: next ? next.in || "cut" : s.out || "cut", inD: mix ? +Math.min(s.inFor ?? 0.7, at.dur / 2).toFixed(3) : half(s.inFor, at.dur), outD: next?.in === "dissolve" ? Math.min(0.35, at.dur / 2) : half(next?.inFor, at.dur) };
  // a dissolve happens at the start of the new scene: the picture of the scene before goes on for that long, on top, and fades away
  if (s.type === "clip") cfg.walk = drift(s, s.from || 0, at.dur);
  if (s.leads) cfg.leads = s.leads; // where the parts are in the picture, as Blender filmed it
  let ghost = "", old = "";
  if (mix) {
    if (prev.s.type === "image") ghost = `<div class="ghost">${adjusted(prev.s, brief.aspectRatio, `<img src="${esc(ctx.media[prev.s.asset])}" alt=""${view(prev.s)}/>`, `g-${s.id}`)}</div>`;
    else if (prev.s.type === "clip") cfg.walked = drift(prev.s, (prev.s.from || 0) + prev.at.dur * (prev.s.rate || 1), cfg.inD), old = `      ${adjusted(prev.s, brief.aspectRatio, `<video id="vg-${s.id}" class="clip ghost"${view(prev.s)} src="${esc(ctx.media[prev.s.asset])}" data-start="${at.start}" data-duration="${cfg.inD}" data-media-start="${((prev.s.from || 0) + prev.at.dur * (prev.s.rate || 1)).toFixed(3)}" data-playback-rate="${prev.s.rate || 1}" data-track-index="4" muted playsinline></video>`, `g-${s.id}`)}\n`;
    else { cfg.from = { ...worldOf(prev.s, cls), dur: prev.at.dur }; ghost = `<canvas class="ghost" data-layout-ignore></canvas>`; }
    cfg.zoomed = prev.s.type === "image" && !prev.s.still ? +(0.1 / prev.at.dur).toFixed(5) : undefined;
  }
  let inner = `<div class="tx">${head(s)}</div>`, under = "", video = ""; const focus = view(s);
  if (s.shot === "explode") inner = `<svg class="lead" data-layout-ignore aria-hidden="true">${s.parts.map(() => "<line/>").join("")}</svg><div class="tx top">${head({ ...s, text: null })}</div><div class="cards">${s.parts.map((p) => `<div class="pt"><b>${esc(p.title)}</b>${p.text ? `<span>${esc(p.text)}</span>` : ""}</div>`).join("")}</div>`;
  if (s.type === "title" && s.shoot && ctx.logo) inner = `<div class="tx"><img class="logo solo" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo"/>${head(s)}</div>`; // a flat stand-in until it is filmed
  if (s.shot === "tour") { cfg.stops = stops(s.parts, { ...at, id: s.id }, ctx.captions); inner = stopsHtml(s, s.parts); }
  if (s.type === "screen") { cfg.stops = stops(s.parts, { ...at, id: s.id }, ctx.captions); cfg.views = views(s, ctx.sizes[s.asset], brief.aspectRatio, cls); inner = stopsHtml(s, s.parts) + screenHtml(s, ctx, cfg.views, cls); }
  if (s.type === "alerts") { cfg.pops = pops(s, at.dur); inner = `<div class="tx">${head(s)}</div><div class="pile">${s.items.map((x, j) => { const n = s.items.length, side = (j * 0.618 + s.seed * 0.37) % 1; return `<div class="al" style="top:${n > 1 ? ((78 * j) / (n - 1)).toFixed(2) : 30}%;left:${(side * 12).toFixed(2)}%;--r:${((side - 0.5) * 7).toFixed(2)}deg"><i>${icon(x.icon || "bell")}</i><div><b>${esc(x.title)}</b>${x.text ? `<span data-layout-allow-overlap data-layout-allow-occlusion>${esc(x.text)}</span>` : ""}</div>${s.done ? `<em>${icon("check")}${esc(s.done)}</em>` : ""}</div>`; }).join("")}</div>`; }
  if (s.type === "science") {
    const m = MOLECULES[s.sim.molecule], reads = READ[s.sim.kind], bodies = s.sim.kind === "orbits" ? s.sim.bodies : [];
    inner = `<div class="tx">${head(s)}${reads.length ? `<div class="reads">${reads.map(([k, l]) => `<div><span>${l}</span><b data-read="${k}"></b></div>`).join("")}</div>` : ""}${m ? `<div class="reads"><div><span>${esc(m.name)}</span><b>${esc(m.formula)}</b></div><div><span>Shape</span><b class="sm">${esc(m.fact)}</b></div></div>` : ""}</div>${bodies.map((b, j) => (b.name ? `<span class="lab" data-lab="${j}" data-layout-ignore>${esc(b.name)}</span>` : "")).join("")}`;
  }
  if (s.type === "plot") inner = `<div class="tx">${head(s)}</div><div class="panel">${plotSvg(s.plot, s.id)}</div>`;
  if (s.type === "chart") { const max = Math.max(...s.items.map((x) => x.value)) || 1; inner = `<div class="tx">${head(s)}</div><div class="panel bars${s.items.length > 3 ? " many" : ""}">${s.items.map((x, j) => { const dp = (String(x.value).split(".")[1] || "").length; return `<div class="bar"><div class="bl"><span>${esc(x.label)}</span><b data-count="${x.value}" data-at="${(0.4 + j * 0.15).toFixed(2)}" data-dp="${dp}" data-pre="${esc(x.prefix || "")}" data-post="${esc(x.unit || "")}">${esc(`${x.prefix || ""}${x.value}${x.unit || ""}`)}</b></div><div class="bt"><i style="width:${((100 * x.value) / max).toFixed(2)}%"></i></div></div>`; }).join("")}</div>`; }
  if (s.type === "points") inner = `<div class="tx">${head(s)}</div><div class="panel list${s.items.length > 3 ? " many" : ""}">${s.items.map((x) => `<div class="it">${x.icon ? `<i>${icon(x.icon)}</i>` : ""}<div><b>${esc(x.title)}</b>${x.text ? `<span>${esc(x.text)}</span>` : ""}</div></div>`).join("")}</div>`;
  if (s.type === "image") { under = `<div class="pic">${adjusted(s, brief.aspectRatio, `<img src="${esc(ctx.media[s.asset])}" alt=""${s.still ? " data-still" : ""}${focus}/>`)}</div><div class="shade"></div>`; }
  if (s.type === "clip") { video = `      ${adjusted(s, brief.aspectRatio, `<video id="v-${s.id}" class="clip pic"${focus} src="${esc(ctx.media[s.asset])}" data-start="${at.start}" data-duration="${at.dur}" data-media-start="${(s.from || 0).toFixed(3)}" data-playback-rate="${s.rate || 1}" data-track-index="2" muted playsinline></video>`)}\n`; under = `<div class="shade"></div>`; } // beside its scene, not inside it: the renderer cannot time a video within another timed element
  const front = s.type === "clip" && s.front ? `      ${adjusted(s, brief.aspectRatio, `<video id="fr-${s.id}" class="clip front"${focus} src="${esc(ctx.media[s.front.asset])}" data-start="${at.start}" data-duration="${at.dur}" data-media-start="${Math.max(0, (s.from || 0) - s.front.from).toFixed(3)}" data-playback-rate="${s.rate || 1}" data-track-index="7" data-layout-ignore muted playsinline></video>`, `fr-${s.id}`).replace('class="adj"', 'class="adj up"')}\n` : ""; // the same person once more, above the words
  if (front) inner = `<div class="tx" data-layout-allow-occlusion style="--y:${(100 * Math.min(0.6, Math.max(0, s.head ?? 0.3))).toFixed(1)}cqh;--n:${Math.max(2.4, ...(s.lines || []).map(ems)).toFixed(2)};--r:${(s.lines || []).length || 1}">${head({ ...s, big: false }).replaceAll("<span", "<span data-layout-allow-occlusion")}</div>`;
  if (s.type === "cta") inner = `<div class="tx">${ctx.logo ? `<img class="logo" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo"/>` : `<div class="k">${esc(brief.brand.name)}</div>`}${head({ ...s, kicker: null, lines: s.lines?.length ? s.lines : [brief.hook] })}<div class="btn"><span>${esc(brief.cta.text)}</span>${icon("arrow", "")}</div>${brief.cta.url ? `<div class="url">${esc(brief.cta.url)}</div>` : ""}</div>${note(brief, ctx.media.model ? "Fictional product, illustrative animation" : "Demonstration film")}`;
  // a fading clip or picture gives way to black or white, not to the drifting background: this lies between the two
  const lit = [cfg.in, cfg.out].filter((k) => k === "fade" || k === "flash"), back = ["clip", "image"].includes(s.type) && lit.length ? `      <div id="bk-${s.id}" class="clip back" data-start="${at.start}" data-duration="${at.dur}" data-track-index="5" data-layout-ignore style="background:${lit.includes("fade") ? "#000" : "#fff"}"></div>\n` : "";
  if (front) under = `<div class="shade" style="--dim:${s.glare ? 52 : 30}%"></div>`; // only what is behind the words gets darker, not the person
  const wordy = s.lines?.length || s.text || s.kicker, over = overHtml(s, at, prev, ctx, cls); if (!wordy || ((s.glare || s.ink) && !front)) under = under.replace(`<div class="shade"></div>`, ""); // footage without words stays as bright as it was filmed
  return `${back || video || old || over ? "      <!--scene-->\n" : ""}${back}${video}${old}${front}${over}      <section id="${s.id}" class="clip scene t-${s.type}${front ? " deep-words" : ""} al-${front ? "center" : s.align}${STAGES.includes(s.world) ? " lit" : ""}${wordy && s.ink && !front ? " ink" : wordy && s.glare && !front ? " glare" : ""}" data-start="${at.start}" data-duration="${at.dur}" data-track-index="1" data-film='${esc(JSON.stringify(cfg))}'>${under}${ghost}<div class="inner${["plot", "chart", "points"].includes(s.type) ? " flow" : ""}">${inner}</div>${s.in === "panel" ? `<div class="wipe in" data-layout-ignore></div>` : ""}${next?.in === "panel" ? `<div class="wipe out" data-layout-ignore></div>` : ""}</section>`;
}

/** The affiliate notice must be readable on any backdrop. Styled in place, so that only the scene which has it is rendered again. */
const note = (...a) => noteHtml(...a).replace(/>(.+)<\/div>/, ' style="opacity:1"><span style="display:inline-block;color:#fff;text-shadow:none;background:rgba(10,12,18,.66);border-radius:1.4cqmin;padding:1cqmin 2.2cqmin">$1</span></div>');
export function build(brief, ctx) {
  const c = brief.content, fps = brief.render.fps, cls = layoutOf(brief.aspectRatio), scenes = c.scenes.map((s, i) => normaliseScene(s, i, c.scenes.length)), T = {}, [dark, light, accent, accent2 = accent] = brief.brand.colors;
  if (scenes[0].in === "dissolve") scenes[0].in = "cut"; // there is nothing before it
  let f = 0; for (const s of scenes) { const n = Math.round(s.dur * fps); T[s.id] = { start: +(f / fps).toFixed(4), dur: +(n / fps).toFixed(4), end: +((f + n) / fps).toFixed(4), label: `${TYPES[s.type].label}${s.lines?.length ? `: ${s.lines.join(" ")}` : ""}`, ...(s.type === "alerts" ? { dings: pops(s, n / fps).map((t) => +(f / fps + t).toFixed(3)) } : {}) }; f += n; }
  const total = +(f / fps).toFixed(4), look = { ...LOOKS[c.look || "cinematic"], motionBlur: !!c.motionBlur }, needsModel = scenes.some(usesProduct);
  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};--accent2:${accent2};}
#root{background:var(--dark);font-family:"ACS Inter";color:var(--light);}
#gl{position:absolute;inset:0;width:100%;height:100%;z-index:1;}
section{z-index:3;}.inner{z-index:3;}
.w.accent{color:var(--accent2);}.lit .k{color:var(--light);}.lit .demo-note{color:var(--light);opacity:1;text-shadow:0 0 1.2cqmin var(--dark);}.lit .w.accent{color:var(--dark);background:var(--light);border-radius:.14em;padding:0 .1em;text-shadow:none;} /* on a bright backdrop coloured words would vanish */
.tx{position:absolute;display:flex;flex-direction:column;gap:2cqmin;text-shadow:0 .2cqmin 2.4cqmin color-mix(in srgb,var(--dark) 80%,transparent);}
.k{font:800 2.5cqmin "ACS Grotesk";letter-spacing:.18em;text-transform:uppercase;color:var(--accent2);}
.h{font:900 10.4cqmin/1.02 "ACS Inter";letter-spacing:-.045em;}.h.long{font-size:7cqmin;}
.txt{font:500 3.2cqmin/1.42 "ACS Inter";max-width:78cqmin;}
.ar-wide .tx{left:6cqw;width:39cqw;top:8cqh;bottom:8cqh;justify-content:center;}
.ar-wide .al-right .tx{left:auto;right:6cqw;}
.al-center .tx{left:8cqw!important;right:8cqw;width:auto!important;align-items:center;text-align:center;}
.ar-wide .al-center .h{font-size:12cqmin;}.ar-wide .al-center .h.long{font-size:8cqmin;}
.ar-wide .al-lower .tx{width:auto;right:6cqw;top:auto;bottom:9cqh;}
.ar-tall .tx{left:9cqw;right:18.5cqw;top:11cqh;bottom:auto;}.ar-tall .al-center .tx{left:9cqw!important;right:18.5cqw;top:24cqh;}
.ar-tall .h{font-size:10.4cqmin;}.ar-tall .h.long{font-size:8cqmin;}.ar-tall .txt{font-size:3.9cqmin;}
.ar-tall .al-lower .tx{top:auto;bottom:40cqh;}
.ar-square .tx{left:7cqw;right:7cqw;top:7cqh;}.ar-square .al-center .tx{top:10cqh;bottom:10cqh;justify-content:center;}.ar-square .al-lower .tx{top:auto;bottom:8cqh;}
.lead{position:absolute;inset:0;width:100%;height:100%;overflow:visible;}.lead line{stroke:var(--accent2);stroke-width:.28cqmin;opacity:0;}
.cards,.panel{position:absolute;display:flex;flex-direction:column;justify-content:center;gap:2cqmin;}
.ar-wide .cards,.ar-wide .panel{left:53cqw;right:6cqw;top:8cqh;bottom:8cqh;}.ar-wide .al-right .panel{left:6cqw;right:53cqw;}.ar-wide .tx.top{left:auto;right:6cqw;width:41cqw;top:6cqh;bottom:auto;}.ar-wide .tx.top .h{font-size:5cqmin;}.ar-wide .tx.top + .cards{top:18cqh;}
.ar-tall .cards{left:47cqw;right:18.5cqw;top:24cqh;bottom:36cqh;}
.caps-on.ar-square .cards{bottom:14cqh!important;}
#root.ar-tall .inner.flow,#root.ar-square .inner.flow{display:flex;flex-direction:column;gap:3cqmin;padding:7cqh 7cqw 6cqh;}#root.ar-square.caps-on .inner.flow{padding-bottom:14cqh;}#root.ar-tall .inner.flow,#root.ar-tall.caps-on .inner.flow{padding:11cqh 18.5cqw 33cqh 9cqw;}
.ar-tall .flow .tx,.ar-square .flow .tx{position:static;flex:none;}.ar-tall .flow .panel,.ar-square .flow .panel{position:static;flex:1 1 0;min-height:0;}.flow .plot{min-height:0;flex:0 1 auto;}.flow .legend{flex:none;}
.panel.many{gap:1.2cqmin;}.ar-tall .flow:has(.many) .h{font-size:8cqmin;}.ar-square .flow:has(.many) .h{font-size:7cqmin;}.many .it{padding:1cqmin 2cqmin;}.many .it b{font-size:3.2cqmin!important;}.many .it span{font-size:2.3cqmin!important;margin-top:.3cqmin;}.many .bar b{font-size:4.6cqmin;}.many .bt{height:1.4cqmin;margin-top:.4cqmin;}.ar-square .cards{left:51cqw;right:5cqw;top:22cqh;bottom:5cqh;}.ar-square .tx.top .h{font-size:6cqmin;}
.pt,.it{border-left:.6cqmin solid var(--accent2);background:color-mix(in srgb,var(--dark) 80%,transparent);border-radius:0 1.4cqmin 1.4cqmin 0;padding:1.6cqmin 2.2cqmin;opacity:0;}
.pt b,.it b{display:block;font:800 3.5cqmin/1.15 "ACS Inter";letter-spacing:-.02em;}.pt span,.it span{display:block;margin-top:.5cqmin;font:500 2.5cqmin/1.35 "ACS Inter";}
.it{display:flex;gap:2cqmin;align-items:center;}.it i{flex:0 0 5cqmin;height:5cqmin;color:var(--accent2);}.ar-tall .it b,.ar-tall .pt b{font-size:4cqmin;}.ar-tall .it span,.ar-tall .pt span{font-size:2.9cqmin;}
.reads{display:flex;flex-wrap:wrap;gap:1.6cqmin;margin-top:1cqmin;text-shadow:none;}.reads div{background:color-mix(in srgb,var(--dark) 82%,transparent);border:.16cqmin solid color-mix(in srgb,var(--light) 26%,transparent);border-radius:1.2cqmin;padding:1.2cqmin 1.8cqmin;min-width:19cqmin;}
.reads span{display:block;font:600 2.1cqmin "ACS Inter";}.reads b{display:block;margin-top:.4cqmin;font:800 3.6cqmin "ACS Grotesk";font-variant-numeric:tabular-nums;color:var(--accent2);min-height:1.1em;}.reads b.sm{font-size:2.8cqmin;}
.lab{position:absolute;font:700 2.3cqmin "ACS Inter";translate:-50% -100%;text-shadow:0 0 1cqmin var(--dark),0 0 .4cqmin var(--dark);}
.bar .bl{display:flex;justify-content:space-between;align-items:baseline;gap:2cqmin;}.bar span{font:700 3cqmin/1.2 "ACS Inter";}.bar b{font:900 5.6cqmin "ACS Inter";letter-spacing:-.04em;color:var(--accent2);font-variant-numeric:tabular-nums;white-space:nowrap;}
.bt{height:1.8cqmin;margin-top:.8cqmin;border-radius:1cqmin;background:color-mix(in srgb,var(--light) 16%,transparent);overflow:hidden;}.bt i{display:block;height:100%;border-radius:1cqmin;background:linear-gradient(90deg,var(--accent),var(--accent2));transform-origin:0 50%;}
.plot{width:100%;max-height:100%;background:color-mix(in srgb,var(--dark) 84%,transparent);border-radius:2cqmin;overflow:visible;}.plot text{font:600 3px "ACS Grotesk";fill:var(--light);}.plot .g{stroke:var(--light);stroke-opacity:.14;stroke-width:.2;}.plot .ax{stroke:var(--light);stroke-width:.4;stroke-opacity:.7;}
.fn{fill:none;stroke-width:1;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;}.fn.f0{stroke:var(--accent2);}.fn.f1{stroke:var(--accent);}.fn.f2{stroke:var(--light);}
.legend{display:flex;width:fit-content;padding:.8cqmin 1.6cqmin;border-radius:1.2cqmin;background:color-mix(in srgb,var(--dark) 84%,transparent);gap:3cqmin;flex-wrap:wrap;font:700 2.7cqmin "ACS Grotesk";}.legend .f0{color:var(--accent2);}.legend .f1{color:color-mix(in srgb,var(--accent) 60%,#fff);}
video.pic,video.ghost{z-index:2!important;}video.front{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:5!important;}.adj.up{z-index:5;}#root .deep-words .tx{--s:min(calc(90cqw / var(--n)),calc(56cqh / var(--r)),32cqh);top:max(var(--y),calc(var(--s) * var(--r) * .5 + 2cqh))!important;left:3cqw!important;right:auto!important;width:94cqw!important;bottom:auto;translate:0 -50%;align-items:center;text-align:center;}#root .deep-words .shade{background:color-mix(in srgb,var(--dark) var(--dim),transparent);}#root .deep-words .h{font-size:var(--s);line-height:.94;letter-spacing:-.03em;white-space:nowrap;text-shadow:0 .4cqmin 4cqmin rgb(0 0 0/.35);}.over{position:absolute;z-index:30!important;object-fit:cover;overflow:hidden;}.over img{width:100%;height:100%;object-fit:cover;display:block;}.back{position:absolute;inset:0;z-index:1!important;}.adj{position:absolute;inset:0;z-index:2;}.adj-in{position:absolute;inset:0;}.ghost{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;z-index:2;object-fit:cover;}.ghost img{width:100%;height:100%;object-fit:cover;display:block;}.pic{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;z-index:1;object-fit:cover;}.pic img{width:100%;height:100%;object-fit:cover;display:block;}.shade{position:absolute;inset:0;z-index:2;background:linear-gradient(90deg,color-mix(in srgb,var(--dark) 82%,transparent),transparent 75%);}.al-center .shade{background:color-mix(in srgb,var(--dark) 48%,transparent);}.al-lower .shade,.ar-square .shade{background:linear-gradient(0deg,color-mix(in srgb,var(--dark) 85%,transparent),transparent 70%);}.ar-tall .shade,.ar-square .al-left .shade{background:linear-gradient(180deg,color-mix(in srgb,var(--dark) 85%,transparent),transparent 60%);}.glare .tx{width:fit-content!important;max-width:84cqw;height:auto!important;padding:3cqmin 3.6cqmin;border-radius:2.4cqmin;background:color-mix(in srgb,var(--dark) 86%,transparent);}.glare.al-center .tx{left:50%!important;right:auto!important;translate:-50% 0;}.ar-wide .glare:not(.al-lower) .tx{top:50%;bottom:auto;translate:0 -50%;}.ar-wide .glare.al-center .tx,.ar-square .glare.al-center .tx{top:50%;bottom:auto;translate:-50% -50%;}.ar-wide .glare.al-lower .tx{right:auto;}
.ink .tx{color:var(--dark);text-shadow:0 0 3cqmin color-mix(in srgb,var(--light) 55%,transparent);}.ink .k,.ink .txt{color:var(--dark);}.ar-wide .ink:not(.al-center,.al-lower) .tx{width:fit-content;max-width:52cqw;}.ar-tall .ink:not(.al-center,.al-lower) .tx{width:fit-content;max-width:88cqw;}.ink .w.accent{color:color-mix(in srgb,var(--accent) 75%,var(--dark));}
.logo{height:9cqmin;align-self:center;}.logo.solo{height:auto;max-height:26cqmin;max-width:60cqw;object-fit:contain;}.btn{display:inline-flex;align-items:center;align-self:center;gap:1.4cqmin;margin-top:1.4cqmin;background:var(--accent);color:#fff;font:900 3.8cqmin "ACS Inter";padding:2.2cqmin 4.6cqmin;border-radius:10cqmin;text-shadow:none;}.btn svg{width:3.2cqmin;height:3.2cqmin;}.url{font:700 3cqmin "ACS Inter";}
.t-cta .h{font-size:8.4cqmin!important;}.t-cta .h.long{font-size:6.4cqmin!important;}
#root .h.big{font-size:min(21cqmin,calc(var(--w,41cqw) / var(--n)))!important;line-height:.94;letter-spacing:-.055em;}.ar-wide .al-center,.ar-wide .al-lower{--w:84cqw;}.ar-tall{--w:71cqw;}.ar-square{--w:84cqw;}.ar-square .t-cta.al-left{--w:54cqw;}
.t-cta.al-left .logo,.t-cta.al-left .btn,.t-cta.al-right .logo,.t-cta.al-right .btn{align-self:flex-start;}
.deep{position:absolute;perspective:150cqmin;}.win{position:absolute;inset:0;overflow:hidden;border-radius:2.4cqmin;background:#fff;box-shadow:0 0 0 .5cqmin color-mix(in srgb,var(--light) 85%,transparent),0 5cqmin 12cqmin color-mix(in srgb,#000 55%,transparent);}
.shot{position:absolute;left:0;top:0;width:100%;transform-origin:0 0;}.shot img{position:absolute;inset:0;width:100%;height:100%;display:block;}
.ring{position:absolute;opacity:0;border-radius:calc(1.2cqmin / var(--z));box-shadow:0 0 0 calc(.6cqmin / var(--z)) var(--accent),0 0 0 200cqmin color-mix(in srgb,var(--dark) 42%,transparent);}
.pile{position:absolute;left:52cqw;right:6cqw;top:12cqh;bottom:12cqh;}.ar-wide .al-right .pile{left:6cqw;right:52cqw;}.ar-wide.caps-on .pile{bottom:19cqh;top:8cqh;}.ar-tall .pile{left:8cqw;right:16cqw;top:29cqh;bottom:41cqh;}.ar-square .pile{left:12cqw;right:12cqw;top:33cqh;bottom:17cqh;}.ar-tall .pile .al,.ar-square .pile .al{width:88%;}
.al{position:absolute;width:84%;display:flex;gap:2.4cqmin;align-items:center;padding:2.2cqmin 2.6cqmin;border-radius:2.6cqmin;background:#fff;color:#111827;box-shadow:0 1.4cqmin 4cqmin color-mix(in srgb,#000 38%,transparent);opacity:0;}
.al i{flex:0 0 7cqmin;height:7cqmin;border-radius:1.8cqmin;background:var(--accent);color:#fff;display:grid;place-items:center;}.al i svg{width:4.2cqmin;height:4.2cqmin;}.al b{display:block;font:800 3.9cqmin/1.12 "ACS Inter";letter-spacing:-.02em;}.al span{display:block;margin-top:.4cqmin;font:500 2.8cqmin/1.2 "ACS Inter";color:#4B5563;}
.al em{position:absolute;right:-2cqmin;top:-2.6cqmin;height:5.6cqmin;display:flex;align-items:center;gap:.8cqmin;padding:0 2.2cqmin;border-radius:3cqmin;background:#15803D;color:#fff;font:800 3cqmin/1 "ACS Inter";box-shadow:0 .8cqmin 2cqmin rgb(0 0 0/.3);opacity:0;}.al em svg{width:3.4cqmin;height:3.4cqmin;}
.tx.stops{display:grid!important;align-content:center;}.stops>div{grid-area:1/1;align-self:center;display:flex;flex-direction:column;gap:1.6cqmin;}.ar-tall .stops>div,.ar-square .stops>div{align-self:start;}.stop{opacity:0;}.ar-wide .stop .h{font-size:11.5cqmin;}
.wipe{position:absolute;inset:0;z-index:20;background:linear-gradient(120deg,var(--accent),var(--accent2));}
${CAPTION_CSS}
${LETTERS[c.look] || ""}${captionLook(brief.captionStyle)}
.ar-tall .caption{--cap-bottom:23cqh;}
.ar-wide .caption{bottom:4cqh;}.ar-square .caption{bottom:3cqh;}`;
  const body = `
      ${needsModel ? `<link rel="preload" as="fetch" crossorigin href="${esc(ctx.media.model)}" />` : ""}
      <canvas id="gl" data-stage="${stageHash()}" data-layout-ignore></canvas>
${scenes.map((s, i) => sceneHtml(s, i, T[s.id], scenes[i + 1], brief, ctx, cls, i ? { s: scenes[i - 1], at: T[scenes[i - 1].id] } : null)).join("\n")}
${scenes.some((s) => s.type === "map") ? `      <script src="assets/vendor/geo.js"></script>\n` : ""}      <script src="assets/vendor/${STAGE_NAME}"></script>
${captionsHtml([...(ctx.captions || []), ...heardIn(scenes, T)].sort((a, b) => a.start - b.start).filter((x) => { const s = scenes.find((y) => y.id === x.scene); return s?.type !== "cta" && !repeats(x.text, s) && !named(x.text, s); }))}
${audioHtml(ctx.audio, total)}`;
  const script = `
      const M = Math.min(document.getElementById("root").clientWidth, document.getElementById("root").clientHeight) / 100, q = (el, s) => [...el.querySelectorAll(s)], pics = (el) => [...q(el, ".pic, .shade"), document.getElementById("v-" + el.id), document.getElementById("fr-" + el.id)].filter(Boolean), lit = (k) => k === "fade" || k === "flash"; // a picture gives way to the black or white behind it
      const hf = (window.__hf = window.__hf || {}); (hf.buildReady = hf.buildReady || {})["acs-film"] = window.ACSFilm.mount({ canvas: document.getElementById("gl"), fps: ${fps}, colors: ${JSON.stringify([dark, light, accent, accent2])}, level: ${JSON.stringify(brief.render.fx || "standard")}, look: ${JSON.stringify(look)}, model: ${needsModel ? JSON.stringify(ctx.media.model) : "null"} });
      document.querySelectorAll("section[data-film]").forEach((el) => {
        const s = parseFloat(el.dataset.start), d = parseFloat(el.dataset.duration), cfg = JSON.parse(el.dataset.film), rise = (t, at, gap) => t.length && tl.fromTo(t, { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.5, stagger: gap, ease: "expo.out" }, s + at);
        rise(q(el, ".k, .logo"), 0.15, 0); const punch = q(el, ".h.big .w"); if (punch.length) tl.fromTo(punch, { opacity: 0, scale: 1.7, y: 0 }, { opacity: 1, scale: 1, y: 0, duration: 0.34, stagger: Math.min(0.13, 0.8 / punch.length), ease: "power4.out" }, s + 0.12); rise(q(el, ".h:not(.big) .w"), 0.22, Math.min(0.09, 0.7 / Math.max(1, q(el, ".h .w").length))); rise(q(el, ".txt"), 0.7, 0); rise(q(el, ".reads > div"), 0.8, 0.1); rise(q(el, ".btn, .url"), 0.8, 0.15); rise(q(el, ".it"), 0.6, Math.min(0.7, (d - 2) / Math.max(1, q(el, ".it").length)));
        q(el, ".bt i").forEach((b, i) => tl.fromTo(b, { scaleX: 0 }, { scaleX: 1, duration: 1.2, ease: "power3.out" }, s + 0.4 + i * 0.15));
        q(el, ".fn").forEach((p) => tl.fromTo(p, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: Math.max(1, d * 0.6), ease: "power1.inOut" }, s + 0.6));
        if (cfg.stops) { const n = cfg.stops.length, S = q(el, ".stop"); if (cfg.stops[0]) tl.fromTo(q(el, ".first"), { opacity: 1, y: 0 }, { opacity: 0, y: -4 * M, duration: 0.22, ease: "power2.in", immediateRender: false }, s + cfg.stops[0] - 0.2); S.forEach((c, i) => { const at = s + cfg.stops[i]; tl.fromTo(c, { opacity: 0, y: 7 * M }, { opacity: 1, y: 0, duration: 0.4, ease: "expo.out" }, at); if (i < n - 1) tl.fromTo(c, { opacity: 1, y: 0 }, { opacity: 0, y: -4 * M, duration: 0.18, ease: "power2.in", immediateRender: false }, s + cfg.stops[i + 1] - 0.18); }); }
        if (cfg.views) {
          const shot = q(el, ".shot"), rings = q(el, ".ring"), view = ([scale, xPercent, yPercent]) => ({ scale, xPercent, yPercent, force3D: false }), n = cfg.stops.length;
          tl.fromTo(q(el, ".win"), { rotationY: -24, rotationX: 9, scale: 0.86, y: 14 * M, opacity: 0 }, { rotationY: -9, rotationX: 3, scale: 1, y: 0, opacity: 1, duration: 0.7, ease: "expo.out" }, s); tl.fromTo(q(el, ".win"), { rotationY: -9, rotationX: 3 }, { rotationY: 5, rotationX: -2, duration: d - 0.7, ease: "none", immediateRender: false }, s + 0.7);
          cfg.stops.forEach((at, i) => { tl.fromTo(shot, view(cfg.views[i]), { ...view(cfg.views[i + 1]), duration: 0.55, ease: "power3.inOut", immediateRender: !i }, s + Math.max(0, at - 0.3)); tl.fromTo(rings[i], { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2)" }, s + at + 0.15); if (i < n - 1) tl.fromTo(rings[i], { opacity: 1 }, { opacity: 0, duration: 0.2, immediateRender: false }, s + cfg.stops[i + 1] - 0.3); });
        }
        if (cfg.pops) q(el, ".al").forEach((c, i) => {
          const at = s + cfg.pops[i], turn = parseFloat(getComputedStyle(c).getPropertyValue("--r")), stamp = q(c, "em"), n = cfg.pops.length;
          if (!stamp.length) return tl.fromTo(c, { opacity: 0, scale: 1.55, y: -9 * M, rotation: turn * 3 }, { opacity: 1, scale: 1, y: 0, rotation: turn, duration: 0.32, ease: "back.out(1.6)" }, at);
          tl.fromTo(c, { opacity: 0, y: 5 * M, rotation: turn }, { opacity: 1, y: 0, rotation: turn, duration: 0.3, ease: "expo.out" }, s + 0.08 + i * 0.03); tl.fromTo(stamp, { opacity: 0, scale: 2.2, rotation: 14 }, { opacity: 1, scale: 1, rotation: -4, duration: 0.26, ease: "power4.out" }, at); tl.fromTo(c, { rotation: turn }, { rotation: 0, duration: 0.3, ease: "back.out(3)", immediateRender: false }, at + 0.05);
        });
        const cards = q(el, ".pt"), span = (d - 1.8) / Math.max(1, cards.length); cards.forEach((c, i) => { tl.fromTo(c, { opacity: 0, x: 3 * M }, { opacity: 1, x: 0, duration: 0.45, ease: "expo.out" }, s + 0.9 + i * span); tl.fromTo(q(el, ".lead line")[i], { opacity: 0 }, { opacity: 0.8, duration: 0.35 }, s + 1 + i * span); });
        const bk = cfg.in === "dissolve" && document.getElementById("bk-" + el.id); if (bk) tl.fromTo(bk, { opacity: 0 }, { opacity: 1, duration: 0.02 }, s + cfg.inD);
        for (const k of ["", 1, 2, 3]) { const ov = document.getElementById("ov" + k + "-" + el.id); if (!ov) continue; const op = Number(ov.dataset.op); if ("new" in ov.dataset) tl.fromTo(ov, { opacity: 0, scale: 0.8 }, { opacity: op, scale: 1, duration: 0.35, ease: "back.out(1.4)" }, s + 0.05); else tl.set(ov, { opacity: op }, s); }
        for (const w of [document.getElementById("v-" + el.id), document.getElementById("fr-" + el.id), ...q(el, ".pic img")].filter(Boolean)) { const p = w.closest("[data-move]"); if (p) tl.fromTo(p, { scale: p.dataset.move === "in" ? 1 : 1.18 }, { scale: p.dataset.move === "in" ? 1.18 : 1, duration: d, ease: "none" }, s); }
        q(el, ".pic img:not([data-still])").forEach((p) => tl.fromTo(p, { scale: 1.02 }, { scale: 1.12, duration: d, ease: "none" }, s));
        for (const [w, from, to, at] of [[q(el, ".wipe.in")[0], 0, 100, s], [q(el, ".wipe.out")[0], -100, 0, s + d - cfg.outD]]) if (w) tl.fromTo(w, { xPercent: from }, { xPercent: to, duration: from ? cfg.outD : cfg.inD, ease: from ? "power2.in" : "power2.out" }, at);
        for (const [who, keys] of [["v-", cfg.walk], ["fr-", document.getElementById("fr-" + el.id) && cfg.walk], ["vg-", cfg.walked]]) for (let i = 1; keys && i < keys.length; i++) { const [a, x] = keys[i - 1], [b, y] = keys[i]; if (b > a) tl.fromTo("#" + who + el.id, { objectPosition: x + "% 50%" }, { objectPosition: y + "% 50%", duration: b - a, ease: "none", immediateRender: i === 1 }, s + a); }
        if (cfg.in === "dissolve") {
          const oldClip = document.getElementById("vg-" + el.id), under = oldClip && q(el, ".pic").length; // a picture lies above every clip, so there it is the new one that fades in
          tl.fromTo(under ? pics(el) : [...q(el, ".ghost"), oldClip].filter(Boolean), { opacity: under ? 0 : 1 }, { opacity: under ? 1 : 0, duration: cfg.inD, ease: "sine.inOut" }, s);
          if (el.classList.contains("glare")) tl.fromTo(q(el, ".tx"), { opacity: 0 }, { opacity: 1, duration: Math.max(0.3, cfg.inD || 0), ease: "sine.inOut" }, s); // the plate behind the words
          if (oldClip && !under && q(el, ".shade").length) tl.fromTo(q(el, ".shade"), { opacity: 0 }, { opacity: 1, duration: cfg.inD, ease: "sine.inOut" }, s); // the shade lies above the old clip
          if (cfg.zoomed) tl.fromTo(q(el, ".ghost img"), { scale: 1.12 }, { scale: 1.12 + cfg.zoomed * cfg.inD, duration: cfg.inD, ease: "none" }, s);
        }
        if (lit(cfg.in) && (cfg.in === "fade" || pics(el).length)) tl.fromTo([...(cfg.in === "fade" ? q(el, ".inner") : []), ...pics(el)], { opacity: 0 }, { opacity: 1, duration: cfg.inD }, s);
        if (cfg.out !== "cut" && cfg.out !== "panel") tl.fromTo([...q(el, ".inner"), ...(lit(cfg.out) ? pics(el) : cfg.out === "dissolve" ? q(el, ".shade") : [])], { opacity: 1 }, { opacity: 0, duration: cfg.outD * 0.85, immediateRender: false }, s + d - cfg.outD * 0.85);
      });`;
  const html = documentHtml({ title: `${brief.brand.name} film`, brief, aspect: brief.aspectRatio, total, fps, variables: [], css, body, script, bg: dark });
  return { html: html.replace('data-composition-id="main"', 'data-composition-id="main" data-scene-local'), timeline: T };
}
