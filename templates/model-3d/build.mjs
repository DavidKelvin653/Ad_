// 3D product film from a supplied .glb: silhouette → lit turntable → exploded view (or benefits) → end card.
// Shows only the geometry and materials in the file; nothing about the product is made up.
import fs from "node:fs";
import crypto from "node:crypto";
import { esc, words, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf, icon } from "../shared/base.mjs";

export const meta = { category: "model-3d" };
export const STAGE_FILE = new URL("./stage.min.js", import.meta.url);
const stageHash = () => crypto.createHash("sha256").update(fs.readFileSync(STAGE_FILE)).digest("hex").slice(0, 16);
export const plan = (n) => [{ id: "hook", dur: 3, label: "Silhouette" }, { id: "reveal", dur: 4.5, label: "Turntable reveal" }, { id: "parts", dur: 1.8 + n * 1.7, label: "Exploded view / benefits" }, { id: "cta", dur: 4, label: "CTA" }];

// where the model sits (centre, fraction of the frame) and how much of the frame it may fill, per scene
const VIEW = {
  "ar-wide": { hook: { at: [0.68, 0.5], fill: [0.42, 0.76] }, reveal: { at: [0.68, 0.5], fill: [0.42, 0.74] }, parts: { at: [0.3, 0.49], fill: [0.36, 0.86] }, cta: { at: [0.27, 0.5], fill: [0.34, 0.66] } },
  "ar-tall": { hook: { at: [0.47, 0.52], fill: [0.66, 0.42] }, reveal: { at: [0.47, 0.54], fill: [0.66, 0.4] }, parts: { at: [0.28, 0.37], fill: [0.36, 0.48] }, cta: { at: [0.47, 0.26], fill: [0.5, 0.26] } },
  "ar-square": { hook: { at: [0.7, 0.54], fill: [0.46, 0.72] }, reveal: { at: [0.7, 0.54], fill: [0.46, 0.7] }, parts: { at: [0.26, 0.48], fill: [0.4, 0.8] }, cta: { at: [0.24, 0.5], fill: [0.36, 0.6] } },
};

export function build(brief, ctx) {
  const c = brief.content, fps = brief.render.fps, total = brief.durationSeconds, cls = layoutOf(brief.aspectRatio);
  const exploded = !!c.parts?.length, items = (exploded ? c.parts : c.benefits).slice(0, 5), n = items.length;
  const T = timeline(plan(n), total, fps);
  const [dark, light, accent, accent2 = accent] = brief.brand.colors;
  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};--accent2:${accent2};}
#root{background:radial-gradient(90cqmax 70cqmax at 62% 42%,color-mix(in srgb,var(--accent) 26%,var(--dark)),var(--dark) 72%);font-family:"ACS Inter";color:var(--light);}
#gl{position:absolute;inset:0;width:100%;height:100%;z-index:1;}
.w.accent{color:var(--accent2);}
.inner{z-index:3;}
#hook-in,#reveal-in{display:flex;flex-direction:column;justify-content:center;gap:2cqmin;padding:0 0 0 6cqw;}
#hook-in>div,#reveal-in>div{max-width:44cqw;}
.h{font:900 9.4cqmin/1.02 "ACS Inter";letter-spacing:-.05em;}
#kick{font:800 2.6cqmin "ACS Grotesk";letter-spacing:.18em;text-transform:uppercase;color:var(--accent2);}
#desc{font:500 3.3cqmin/1.4 "ACS Inter";opacity:.86;}
.ar-tall #hook-in,.ar-tall #reveal-in{justify-content:flex-start;padding-top:12cqh!important;}
.ar-tall #hook-in>div,.ar-tall #reveal-in>div{max-width:69cqw;}
.ar-square .h{font-size:7.6cqmin;}
#lead{position:absolute;inset:0;width:100%;height:100%;overflow:visible;z-index:2;}
#lead line{stroke:var(--accent2);stroke-width:.28cqmin;opacity:0;}
#cards{position:absolute;display:flex;flex-direction:column;justify-content:center;gap:2.2cqmin;left:54cqw;right:6cqw;top:8cqh;bottom:${ctx.captions?.length ? 17 : 8}cqh;}
.ar-tall #cards{left:48cqw;right:18.5cqw;top:12cqh;bottom:${ctx.captions?.length ? 45 : 38}cqh;gap:1.6cqmin;}
.ar-square #cards{left:52cqw;right:5cqw;}
.pt{border-left:.6cqmin solid var(--accent2);background:color-mix(in srgb,var(--dark) 78%,transparent);border-radius:0 1.4cqmin 1.4cqmin 0;padding:1.7cqmin 2.2cqmin;opacity:0;}
.pt b{display:block;font:800 3.7cqmin/1.15 "ACS Inter";letter-spacing:-.02em;}
.pt span{display:block;margin-top:.5cqmin;font:500 2.5cqmin/1.35 "ACS Inter";opacity:.85;}
.ar-tall .pt b{font-size:4.1cqmin;}.ar-tall .pt span{font-size:2.9cqmin;}
.ar-square .pt b{font-size:3.4cqmin;}
#cta-in{display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:2.8cqmin;padding:0 6cqw 0 50cqw;}
.ar-tall #cta-in{align-items:center;text-align:center;justify-content:flex-start;padding-top:42cqh!important;}
#cta-name{font:900 7.6cqmin/1.02 "ACS Inter";letter-spacing:-.05em;}
#cta-line{font:600 4cqmin/1.25 "ACS Inter";opacity:.92;}
#cta-btn{display:inline-flex;align-items:center;gap:1.4cqmin;background:var(--accent);color:#fff;font:900 3.8cqmin "ACS Inter";padding:2.2cqmin 4.6cqmin;border-radius:10cqmin;}
#cta-btn svg{width:3.2cqmin;height:3.2cqmin;}
#cta-url{font:700 3cqmin "ACS Inter";}
${CAPTION_CSS}
.ar-wide .caption{bottom:5cqh;}.ar-square .caption{bottom:4cqh;}`;
  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;
  const body = `
      <link rel="preload" as="fetch" crossorigin href="${esc(ctx.media.model)}" />
      <canvas id="gl" data-stage="${stageHash()}" data-layout-ignore></canvas>
      <section id="hook" class="clip scene" ${sc("hook")} data-track-index="1" style="z-index:3"><div class="inner" id="hook-in">
        <div class="h">${(c.hookLines || [brief.hook]).map((l) => `<div>${words(l, c.hookAccent)}</div>`).join("")}</div>
      </div></section>
      <section id="reveal" class="clip scene" ${sc("reveal")} data-track-index="1" style="z-index:3"><div class="inner" id="reveal-in">
        ${c.kicker ? `<div id="kick">${esc(c.kicker)}</div>` : ""}<div class="h">${words(c.productName, [])}</div>${c.descriptor ? `<div id="desc">${esc(c.descriptor)}</div>` : ""}
      </div></section>
      <section id="parts" class="clip scene" ${sc("parts")} data-track-index="1" style="z-index:3">
        ${exploded ? `<svg id="lead" data-layout-ignore aria-hidden="true">${items.map((_, i) => `<line id="ln-${i}"/>`).join("")}</svg>` : ""}
        <div id="cards">${items.map((p, i) => `<div class="pt" id="pt-${i}"><b>${esc(p.title)}</b>${p.text ? `<span>${esc(p.text)}</span>` : ""}</div>`).join("")}</div>
      </section>
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:3"><div class="inner" id="cta-in">
        ${ctx.logo ? `<img src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" style="height:9cqmin"/>` : `<div id="cta-name">${esc(brief.brand.name)}</div>`}
        <div id="cta-line">${esc(c.closing || brief.hook)}</div>
        <div id="cta-btn"><span data-var-text="ctaText">${esc(brief.cta.text)}</span>${icon("arrow", "")}</div>
        ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
      </div>${noteHtml(brief, "Fictional product, illustrative 3D model")}</section>
      <script src="assets/vendor/stage3d.js"></script>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, total)}`;
  const pick = (k) => JSON.stringify(Object.fromEntries(Object.entries(T).map(([id, v]) => [id, v[k]])));
  const script = `
      const S = ${pick("start")}, E = ${pick("end")}, N = ${n}, M = Math.min(document.getElementById("root").clientWidth, document.getElementById("root").clientHeight) / 100;
      const hf = (window.__hf = window.__hf || {}); (hf.buildReady = hf.buildReady || {})["acs-stage3d"] = window.ACSStage.mount({ canvas: document.getElementById("gl"), url: ${JSON.stringify(ctx.media.model)}, S, E, parts: ${JSON.stringify(items.map((p) => ({ node: exploded ? p.node : null }))).replace(/</g, "\\u003c")}, view: ${JSON.stringify(VIEW[cls])}, accent: ${JSON.stringify(accent2)}, leaders: ${exploded ? `[...document.querySelectorAll("#lead line")]` : "null"} });
      tl.fromTo("#hook .w", { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.09, ease: "expo.out" }, S.hook + 0.25);
      if (document.querySelector("#kick")) tl.fromTo("#kick", { opacity: 0 }, { opacity: 1, duration: 0.4 }, S.reveal + 0.2);
      tl.fromTo("#reveal .w", { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.08, ease: "expo.out" }, S.reveal + 0.3);
      if (document.querySelector("#desc")) tl.fromTo("#desc", { opacity: 0 }, { opacity: 0.86, duration: 0.5 }, S.reveal + 0.8);
      const span = (E.parts - S.parts - 1.6) / N;
      for (let i = 0; i < N; i++) {
        const at = S.parts + 0.8 + i * span;
        tl.fromTo("#pt-" + i, { opacity: 0, x: 3 * M }, { opacity: 1, x: 0, duration: 0.45, ease: "expo.out" }, at);
        ${exploded ? `tl.fromTo("#ln-" + i, { opacity: 0 }, { opacity: 0.8, duration: 0.35 }, at + 0.1); tl.to("#ln-" + i, { opacity: 0, duration: 0.25 }, E.parts - 0.8);` : ""}
      }
      tl.fromTo("#cta-in > *", { opacity: 0, y: 2.5 * M }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.14, ease: "expo.out" }, S.cta + ${cls === "ar-tall" ? 0.8 : 0.45});`;
  const variables = [{ id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text }, ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : [])];
  return { html: documentHtml({ title: `${brief.brand.name} — 3D product film`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: dark }), timeline: T };
}
