// Shared building blocks for every ad template.
// Templates are deterministic functions: brief -> HyperFrames composition HTML.
// Layout uses container-query units (cqw/cqh/cqmin) so one design scales to
// 16:9, 9:16 and 1:1 canvases and to half-resolution previews without stretching.

export const ASPECTS = {
  "16:9": { w: 1920, h: 1080, cls: "ar-wide", label: "landscape" },
  "9:16": { w: 1080, h: 1920, cls: "ar-tall", label: "portrait" },
  "1:1": { w: 1080, h: 1080, cls: "ar-square", label: "square" },
};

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
export function timeline(plan, total, fps = 30) {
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
  const vars = variables && variables.length ? ` data-composition-variables='${esc(JSON.stringify(variables))}'` : "";
  return `<!doctype html>
<!-- Generated by ai-commercial-studio from briefs/${esc(brief.projectId)}. Edit freely in HyperFrames preview;
     re-running ad:create with --force regenerates this file from the brief. -->
<html lang="${esc(brief.language || "en")}" data-resolution="${A.label}"${vars}>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${A.w}, height=${A.h}" />
    <title>${esc(title)}</title>
    <script src="assets/vendor/gsap.min.js"></script>
    <style>
${fontFaceCss()}
*{margin:0;padding:0;box-sizing:border-box;}
html,body{width:${A.w}px;height:${A.h}px;overflow:hidden;background:${bg};}
#root{position:relative;width:100%;height:100%;overflow:hidden;container-type:size;-webkit-font-smoothing:antialiased;}
.scene{position:absolute;inset:0;overflow:hidden;}
.layer,.inner{position:absolute;inset:0;}
.w{display:inline-block;white-space:pre;}
.ico{width:100%;height:100%;display:block;}
.demo-note{position:absolute;left:0;right:0;bottom:2.4cqmin;text-align:center;font:400 2.6cqmin "ACS Inter";letter-spacing:.04em;opacity:.55;}
${css}
    </style>
  </head>
  <body>
    <div id="root" class="${A.cls}" data-composition-id="main" data-start="0" data-duration="${total}" data-fps="${fps}" data-width="${A.w}" data-height="${A.h}">
${body}
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
${script}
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

/** Caption overlay elements from measured narration segments. */
export function captionsHtml(segments) {
  if (!segments || !segments.length) return "";
  return segments
    .map(
      (s, i) =>
        `      <div id="cap-${i}" class="clip caption" data-start="${s.start.toFixed(3)}" data-duration="${s.dur.toFixed(3)}" data-track-index="8"><span>${esc(s.text)}</span></div>`,
    )
    .join("\n");
}

export const CAPTION_CSS = `
.caption{position:absolute;left:8cqw;right:8cqw;bottom:11cqh;z-index:50;display:flex;justify-content:center;}
.ar-tall .caption{bottom:16cqh;}
.caption span{background:rgba(8,10,16,.82);color:#fff;font:600 3cqmin/1.3 "ACS Inter";padding:1.1cqmin 2.2cqmin;border-radius:1.4cqmin;text-align:center;max-width:100%;}
.ar-tall .caption span{font-size:4cqmin;}
`;
