// Shared building blocks for every ad template.
// Templates are deterministic functions: brief -> HyperFrames composition HTML.
// Layout uses container-query units (cqw/cqh/cqmin) so one design scales to
// 16:9, 9:16 and 1:1 canvases and to half-resolution previews without stretching.

import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

/** The studio's own timeline (templates/shared/motion.js), copied into every project. Its fingerprint stands in the page, so a changed engine never meets old cached scenes. */
export const MOTION_FILE = fileURLToPath(new URL("./motion.js", import.meta.url));
const motionHash = () => crypto.createHash("sha256").update(fs.readFileSync(MOTION_FILE)).digest("hex").slice(0, 16);

// `layout` is the design family a template lays out for; `cls` is what the root gets
// (4:5 feed ads use the square layout plus an `ar-feed` hook for small adjustments).
export const ASPECTS = {
  "16:9": { w: 1920, h: 1080, cls: "ar-wide", layout: "ar-wide", label: "landscape", use: "YouTube, web" },
  "9:16": { w: 1080, h: 1920, cls: "ar-tall", layout: "ar-tall", label: "portrait", use: "TikTok, Reels, Shorts, Stories" },
  "1:1": { w: 1080, h: 1080, cls: "ar-square", layout: "ar-square", label: "square", use: "Facebook/Instagram feed" },
  "4:5": { w: 1080, h: 1350, cls: "ar-square ar-feed", layout: "ar-square", label: "portrait", use: "Facebook/Instagram feed (recommended)" },
};
export const layoutOf = (aspect) => ASPECTS[aspect].layout;

// Fonts vendored from @fontsource (SIL OFL 1.1) into each project's assets/fonts.
export const FONT_FILES = [
  { family: "ACS Grotesk", weight: 500, file: "space-grotesk-latin-500-normal.woff2", pkg: "space-grotesk" },
  { family: "ACS Grotesk", weight: 700, file: "space-grotesk-latin-700-normal.woff2", pkg: "space-grotesk" },
  { family: "ACS Inter", weight: 400, file: "inter-latin-400-normal.woff2", pkg: "inter" },
  { family: "ACS Inter", weight: 600, file: "inter-latin-600-normal.woff2", pkg: "inter" },
  { family: "ACS Inter", weight: 800, file: "inter-latin-800-normal.woff2", pkg: "inter" },
  { family: "ACS Inter", weight: 900, file: "inter-latin-900-normal.woff2", pkg: "inter" },
  { family: "ACS Serif", weight: 500, style: "italic", file: "playfair-display-latin-500-italic.woff2", pkg: "playfair-display" },
  { family: "ACS Serif", weight: 700, style: "normal", file: "playfair-display-latin-700-normal.woff2", pkg: "playfair-display" },
  { family: "ACS Manrope", weight: 500, file: "manrope-latin-500-normal.woff2", pkg: "manrope" },
  { family: "ACS Manrope", weight: 800, file: "manrope-latin-800-normal.woff2", pkg: "manrope" },
];

export function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** JSON safe to embed inside a <script> block. */
export function js(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function fontFaceCss() {
  return FONT_FILES.map(
    (f) =>
      `@font-face{font-family:"${f.family}";src:url("assets/fonts/${f.file}") format("woff2");font-weight:${f.weight};font-style:${f.style || "normal"};font-display:block;}`,
  ).join("\n");
}

/**
 * Scale a storyboard plan (base durations, in seconds) to the requested total.
 * Returns { id: {start, dur, end} } rounded to whole frames.
 */
// Voice-led timing: create-ad sets measured scene lengths (seconds) before the final build.
let SCENE_OVERRIDES = null;
export function setSceneOverrides(map) {
  SCENE_OVERRIDES = map && Object.keys(map).length ? map : null;
}

export function timeline(plan, total, fps = 30, minLast = 4) {
  if (SCENE_OVERRIDES) {
    const k0 = total / plan.reduce((s, p) => s + p.dur, 0);
    plan = plan.map((p) => ({ ...p, dur: SCENE_OVERRIDES[p.id] != null ? Math.max(SCENE_OVERRIDES[p.id], p.dur * k0 * 0.55) : p.dur * k0 }));
  }
  // keep the end card (CTA + disclosure) readable in short cuts: last scene gets at least minLast s
  const last = plan[plan.length - 1];
  const base0 = plan.reduce((s, p) => s + p.dur, 0);
  if ((last.dur * total) / base0 < minLast && total > minLast * 2) {
    const rest = base0 - last.dur, restT = total - minLast;
    plan = plan.map((p, i) => ({ ...p, dur: i === plan.length - 1 ? (minLast * rest) / restT : p.dur }));
  }
  const base = plan.reduce((s, p) => s + p.dur, 0);
  const k = total / base;
  const out = {};
  let t = 0;
  plan.forEach((p, i) => {
    const start = Math.round(t * fps) / fps;
    t += p.dur * k;
    const end = i === plan.length - 1 ? total : Math.round(t * fps) / fps;
    out[p.id] = { start, dur: +(end - start).toFixed(4), end, label: p.label };
  });
  return out;
}

/** Split a line into word spans; words listed in accent get the accent class. */
export function words(text, accent = [], cls = "w") {
  const acc = new Set((accent || []).map((a) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")));
  return String(text)
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      const key = w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      return `<span class="${cls}${acc.has(key) ? " accent" : ""}">${esc(w)}</span>`;
    })
    .join(" ");
}

// Minimal original line-icon set (24x24 viewBox, stroke-based) for benefit cards.
const ICONS = {
  spark: "M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.5 3.5M15.5 15.5L19 19M19 5l-3.5 3.5M8.5 15.5L5 19",
  target: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2",
  layers: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5",
  rocket: "M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2M9 13l2 2M14.5 4.5C17 2 22 2 22 2s0 5-2.5 7.5L13 16l-5-5 6.5-6.5zM15 9a1 1 0 1 0 0-.01",
  check: "M4 12.5l5 5L20 6.5",
  shield: "M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6l8-3zM8.5 12l2.5 2.5 4.5-5",
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3.5 2.5",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7l1-8z",
  heart: "M12 20s-7.5-4.6-9.3-9.2C1.4 7.4 3.6 4 7 4c2.1 0 3.6 1.2 5 3 1.4-1.8 2.9-3 5-3 3.4 0 5.6 3.4 4.3 6.8C19.5 15.4 12 20 12 20z",
  leaf: "M5 19c0-9 6-14 15-14 0 9-5 15-14 15M5 19l7-7",
  drop: "M12 3s-6 6.5-6 11a6 6 0 0 0 12 0c0-4.5-6-11-6-11z",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0",
  users: "M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2.2.6 3.5 2.8 3.5 6",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6",
  pen: "M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3",
  arrow: "M4 12h16M14 6l6 6-6 6",
};
export const ICON_NAMES = Object.keys(ICONS);

export function icon(name, cls = "ico") {
  const d = ICONS[name] || ICONS.spark;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}" pathLength="1"/></svg>`;
}

/** Root composition document. */
export function documentHtml({ title, brief, aspect, total, fps, variables, css, body, script, bg }) {
  const A = ASPECTS[aspect];
  const capHi = brief.captionStyle?.highlight || "#FFD84D";
  const hasCaptions = body.includes('class="clip caption"');
  body += adTagHtml(brief, total) + watermarkHtml(brief, total);
  const vars = variables && variables.length ? ` data-composition-variables='${esc(JSON.stringify(variables))}'` : "";
  return `<!doctype html>
<!-- Generated by ai-commercial-studio from briefs/${esc(brief.projectId)}. Edit freely in HyperFrames preview;
     re-running ad:create with --force regenerates this file from the brief. -->
<html lang="${esc(brief.language || "en")}" data-resolution="${A.label}"${vars}>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${A.w}, height=${A.h}" />
    <title>${esc(title)}</title>
    <script src="assets/vendor/motion.js" data-version="${motionHash()}"></script>
    <style>
${fontFaceCss()}
*{margin:0;padding:0;box-sizing:border-box;}
html,body{width:${A.w}px;height:${A.h}px;overflow:hidden;background:${bg};}
#root{position:relative;width:100%;height:100%;overflow:hidden;container-type:size;-webkit-font-smoothing:antialiased;}
.scene{position:absolute;inset:0;overflow:hidden;}
.layer,.inner{position:absolute;inset:0;}
.w{display:inline-block;white-space:pre;}
.ico{width:100%;height:100%;display:block;}
.demo-note{position:absolute;left:0;right:0;bottom:2.4cqmin;text-align:center;font:500 2.8cqmin/1.35 "ACS Inter";letter-spacing:.02em;opacity:.85;padding:0 4cqw;}
#root{--cap-hi:${capHi};}
/* 9:16 safe zone (TikTok / Reels / Shorts UI): keep centred content in roughly 15-62% of the
   height and clear of the right-hand action rail; captions sit just below it. */
#root.ar-tall .scene > .inner{padding:0 18.5cqw 26cqh 12cqw;}
#root.ar-tall.caps-on .scene > .inner{padding:12cqh 18.5cqw 42cqh 12cqw;}
#root.ar-tall .demo-note{bottom:30cqh;left:12cqw;right:18.5cqw;}
${AD_TAG_CSS}
${css}
    </style>
  </head>
  <body>
    <div id="root" class="${A.cls}${hasCaptions ? " caps-on" : ""}" data-composition-id="main" data-start="0" data-duration="${total}" data-fps="${fps}" data-width="${A.w}" data-height="${A.h}">
${body}
    </div>
    <script>
      const tl = Motion.timeline({ paused: true });
${script}
${hasCaptions ? captionRuntime(capHi) : ""}
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
`;
}

/** Audio clip elements for the premixed soundtrack (if any). */
export function audioHtml(audio, total) {
  if (!audio) return "";
  return `      <audio id="soundtrack" class="clip" src="${esc(audio)}" data-start="0" data-duration="${total}" data-track-index="9" data-volume="1"></audio>`;
}

/**
 * Split narration segments into short caption "pages" (social-style: a few words at a time).
 * Time inside a segment is shared out by character count (+ a pause after punctuation),
 * which tracks Kokoro's even delivery closely enough for word-by-word highlighting.
 */
/** When each word is said, in seconds from the start of the line: long words and punctuation take longer. */
export function wordTimes(text, dur) {
  const ws = String(text).split(/\s+/).filter(Boolean), weight = (w) => w.length + 2 + (/[.,!?;:]$/.test(w) ? 4 : 0), total = ws.reduce((a, w) => a + weight(w), 0) || 1; let t = 0;
  return ws.map((w) => { const d = (dur * weight(w)) / total, at = t; t += d; return { w, at, d }; });
}
export function captionPages(segments, maxWords = 4, maxChars = 24) {
  const pages = [];
  for (const seg of segments || []) {
    const ws = String(seg.text).split(/\s+/).filter(Boolean);
    if (seg.at?.length === ws.length) { pages.push({ start: seg.start, dur: seg.dur, words: ws.map((text, i) => ({ text, at: seg.at[i] })) }); continue; } // heard in a recording: lines and word times are known
    const weight = (w) => w.length + 2 + (/[.,!?;:]$/.test(w) ? 4 : 0);
    const totalW = ws.reduce((a, w) => a + weight(w), 0) || 1;
    let t = seg.start, cur = [];
    const flush = () => {
      if (!cur.length) return;
      const dur = cur.reduce((a, x) => a + x.d, 0);
      pages.push({ start: cur[0].t, dur, words: cur.map((x) => ({ text: x.w, at: +(x.t - cur[0].t).toFixed(3) })) });
      cur = [];
    };
    ws.forEach((w) => {
      const d = (seg.dur * weight(w)) / totalW;
      const chars = cur.reduce((a, x) => a + x.w.length + 1, 0) + w.length;
      if (cur.length && (cur.length >= maxWords || chars > maxChars)) flush();
      cur.push({ w, t, d });
      t += d;
      if (/[.!?]$/.test(w)) flush();
    });
    flush();
  }
  // hold each page until the next one starts (max 0.6 s extra) so captions don't flicker
  pages.forEach((p, i) => {
    const next = pages[i + 1]?.start ?? Infinity;
    p.dur = +Math.min(p.dur + 0.6, next - p.start).toFixed(3);
  });
  return pages;
}

/** Animated caption elements (word spans) from measured narration segments. */
export function captionsHtml(segments) {
  // The end card already shows the call to action as on-screen text (with the disclosure under it),
  // so the CTA line is not captioned again.
  segments = (segments || []).filter((s) => s.scene !== "cta");
  if (!segments.length) return "";
  return captionPages(segments)
    .map(
      (p, i) =>
        `      <div id="cap-${i}" class="clip caption" data-start="${p.start.toFixed(3)}" data-duration="${p.dur.toFixed(3)}" data-track-index="8"><span class="cap-line">${p.words
          .map((w) => `<span class="cw" data-at="${w.at}">${esc(w.text)}</span>`)
          .join(" ")}</span></div>`,
    )
    .join("\n");
}

// Runs inside the composition: each word pops in when it is spoken and holds the highlight
// colour while it is the current word. Pure function of timeline time.
const captionRuntime = (hi) => `
      document.querySelectorAll(".clip.caption").forEach((c) => {
        const t0 = parseFloat(c.dataset.start), ws = [...c.querySelectorAll(".cw")];
        tl.fromTo(c.querySelector(".cap-line"), { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.18, ease: "back.out(2)" }, t0);
        ws.forEach((w, i) => {
          const at = t0 + parseFloat(w.dataset.at), nx = ws[i + 1] ? t0 + parseFloat(ws[i + 1].dataset.at) : at + 0.45;
          tl.fromTo(w, { opacity: 0.35, y: "0.18em", color: "#ffffff" }, { opacity: 1, y: 0, color: "${hi}", duration: 0.1, ease: "power2.out" }, Math.max(t0, at - 0.03));
          tl.fromTo(w, { color: "${hi}" }, { color: "#ffffff", duration: 0.12, immediateRender: false }, Math.max(at + 0.08, nx - 0.03));
        });
      });`;

/** Small persistent disclosure tag ("Ad · Affiliate link") for affiliate/sponsored ads. */
export function adTagHtml(brief, total) {
  const tag = brief.disclosure?.tag;
  if (!tag) return "";
  return `
      <div id="ad-tag" class="clip" data-start="0" data-duration="${total}" data-track-index="7" data-layout-ignore><span>${esc(tag)}</span></div>`;
}
/** Optional plan watermark (e.g. a free tier): small, bottom-right, never over captions' centre. */
export function watermarkHtml(brief, total) {
  const w = brief.render?.watermark;
  if (!w) return "";
  return `
      <div id="wm" class="clip" data-start="0" data-duration="${total}" data-track-index="7" data-layout-ignore><span>${esc(w)}</span></div>`;
}
const AD_TAG_CSS = `#wm{position:absolute;right:2.4cqmin;bottom:2.4cqmin;z-index:70;font:700 1.8cqmin "ACS Inter";letter-spacing:.04em;color:rgba(255,255,255,.88);background:rgba(10,12,18,.45);padding:.6cqmin 1.3cqmin;border-radius:1cqmin;}
.ar-tall #wm{bottom:auto;top:4.5cqh;right:18.5cqw;}
#ad-tag{position:absolute;top:2.4cqmin;right:2.4cqmin;z-index:70;font:600 1.9cqmin "ACS Inter";letter-spacing:.03em;color:#fff;background:rgba(10,12,18,.55);padding:.7cqmin 1.4cqmin;border-radius:1cqmin;}
.ar-tall #ad-tag{top:4.5cqh;right:auto;left:5cqw;font-size:2.4cqmin;}`;

/** Footnote under the CTA: affiliate disclosure and/or demo label. */
export function noteHtml(brief, demoText) {
  const parts = [brief.disclosure?.text, brief.demo ? demoText : null].filter(Boolean);
  return parts.length ? `<div class="demo-note">${parts.map(esc).join(" · ")}</div>` : "";
}

export const CAPTION_CSS = `
.caption{position:absolute;left:6cqw;right:6cqw;bottom:var(--cap-bottom,11cqh);top:var(--cap-top,auto);z-index:50;display:flex;justify-content:center;pointer-events:none;}
.ar-tall .caption{bottom:var(--cap-bottom,36cqh);left:12cqw;right:18.5cqw;}
.cap-line{display:inline-block;text-align:center;font:900 5.2cqmin/1.12 "ACS Inter";letter-spacing:-.02em;color:#fff;text-transform:var(--cap-case,none);
  -webkit-text-stroke:.3cqmin rgba(0,0,0,.85);paint-order:stroke fill;
  background:rgba(7,9,15,.66);padding:.22em .5em .26em;border-radius:.38em;box-shadow:0 .6cqmin 2.4cqmin rgba(0,0,0,.28);}
.ar-wide .cap-line{font-size:5.6cqmin;}
.ar-tall .cap-line{font-size:6.2cqmin;}
.cw{display:inline-block;}
`;

/** Browser-window frame around a genuine screenshot (screens stacked; templates swap them). */
export function browserFrame({ id = "frame", ratio, shots, domain = "" }) {
  return `<div class="bframe" id="${id}"><div class="bf-bar"><i></i><i></i><i></i>${domain ? `<span class="bf-url">${esc(domain)}</span>` : ""}</div><div class="bf-screen" style="aspect-ratio:${ratio.toFixed(5)}">${shots}</div></div>`;
}
export const FRAME_CSS = `
.bframe{background:#fff;border-radius:1.6cqmin;overflow:hidden;box-shadow:0 .4cqmin 1cqmin rgba(15,23,42,.08),0 4cqmin 10cqmin rgba(15,23,42,.22);}
.bf-bar{height:4.2cqmin;display:flex;align-items:center;gap:1cqmin;padding:0 1.8cqmin;background:#f1f3f7;border-bottom:1px solid #e3e6ec;}
.bf-bar i{width:1.2cqmin;height:1.2cqmin;border-radius:50%;background:#d0d4dc;}
.bf-bar i:nth-child(1){background:#ff5f57;}.bf-bar i:nth-child(2){background:#febc2e;}.bf-bar i:nth-child(3){background:#28c840;}
.bf-url{margin-left:2cqmin;flex:0 1 46%;background:#fff;border-radius:1cqmin;font:500 1.7cqmin "ACS Inter";color:#5b6170;padding:.5cqmin 1.6cqmin;}
.bf-screen{position:relative;width:100%;overflow:hidden;background:#fff;}
.bf-screen img{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover;object-position:0 0;}
`;
