// "Tool stack" ad: a scattered pile of separate tools, wired together, collapses into one
// platform; then genuine screenshots in a browser frame, one verified feature at a time.
// Bright, airy look (light background, floating cards, colour blobs), distinct from the
// dark kinetic and cinematic templates.
import { esc, words, icon, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf, browserFrame, FRAME_CSS } from "../shared/base.mjs";

export const meta = { category: "tool-stack" };

export function plan(n) {
  return [
    { id: "hook", dur: 3, label: "Hook" },
    { id: "stack", dur: 4.5, label: "The tool pile" },
    { id: "merge", dur: 3, label: "Collapse into one" },
    ...Array.from({ length: n }, (_, i) => ({ id: `f${i}`, dur: 4.5, label: `Feature ${i + 1}` })),
    { id: "cta", dur: 4.5, label: "CTA" },
  ];
}

// tile positions (% of canvas) per layout
const POS = {
  "ar-wide": [[17, 40], [39, 32], [61, 40], [83, 32], [24, 68], [46, 76], [68, 68], [86, 74]],
  "ar-tall": [[29, 28], [64, 32], [28, 39], [65, 43], [29, 50], [64, 54], [28, 61], [63, 64]],
  "ar-square": [[21, 42], [50, 36], [79, 42], [22, 64], [50, 72], [78, 64], [34, 87], [66, 87]],
};
const TOOL_ICONS = ["layers", "mail", "users", "eye", "bolt", "chart", "bell", "pen"];

export function build(brief, ctx) {
  const c = brief.content;
  const fps = brief.render.fps;
  const total = brief.durationSeconds;
  const feats = c.features.slice(0, total < 20 ? 1 : 3);
  const T = timeline(plan(feats.length), total, fps);
  const [dark, light, accent, accent2 = accent] = brief.brand.colors;
  const cls = layoutOf(brief.aspectRatio);
  const tools = c.stack.tools.slice(0, 8);
  const pos = POS[cls];
  const roles = [...new Set(feats.map((f) => f.screen))];
  const hs = ctx.sizes[roles[0]] || { w: 16, h: 10 };
  const ratio = hs.w / hs.h;

  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};--accent2:${accent2};}
#root{background:var(--light);font-family:"ACS Inter";color:var(--dark);}
#bg-in{background:var(--light);}
.blob{position:absolute;border-radius:50%;filter:blur(9cqmin);opacity:.55;}
#blob-a{width:70cqmin;height:70cqmin;left:-18cqmin;top:-20cqmin;background:color-mix(in srgb,var(--accent) 55%,transparent);}
#blob-b{width:60cqmin;height:60cqmin;right:-16cqmin;bottom:-18cqmin;background:color-mix(in srgb,var(--accent2) 45%,transparent);}
.accent{color:var(--accent);}
/* hook: lines rise out of masks */
#hook-in{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 7cqw;}
.mline{overflow:hidden;padding:0 .06em .08em;}
.mline > div{font:800 11cqmin/1.04 "ACS Manrope";letter-spacing:-.045em;}
.ar-wide .mline > div{font-size:10cqmin;}
#hk-bar{height:1.1cqmin;width:30cqmin;margin-top:3cqmin;border-radius:1cqmin;background:var(--accent);transform-origin:0 50%;}
/* stack */
#st-title{position:absolute;left:6cqw;right:6cqw;top:9cqh;text-align:center;font:800 6.4cqmin/1.08 "ACS Manrope";letter-spacing:-.035em;}
.ar-tall #st-title{top:15.5cqh;left:10cqw;right:17cqw;font-size:6.6cqmin;}
#wires{position:absolute;inset:0;width:100%;height:100%;}
#wires path{fill:none;stroke:color-mix(in srgb,var(--dark) 30%,transparent);stroke-width:2;stroke-dasharray:1;stroke-dashoffset:1;}
.tpos{position:absolute;transform:translate(-50%,-50%);}
.tile{display:flex;align-items:center;gap:1.6cqmin;background:#fff;border-radius:2.2cqmin;padding:2cqmin 2.6cqmin;box-shadow:0 1.2cqmin 4cqmin rgba(15,23,42,.14);white-space:nowrap;font:700 3cqmin "ACS Inter";}
.ar-tall .tile{font-size:3.3cqmin;padding:2cqmin 2.6cqmin;}
.tile .ti{width:4.6cqmin;height:4.6cqmin;border-radius:1.2cqmin;padding:.9cqmin;color:#fff;background:color-mix(in srgb,var(--dark) 78%,var(--accent));}
.tile .ti svg{width:100%;height:100%;}
/* merge */
#core-wrap{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4cqmin;padding:0 8cqw;text-align:center;}
.ar-tall.caps-on #core-wrap{inset:12cqh 17cqw 42cqh 10cqw;padding:0;}
#core{position:relative;display:flex;align-items:center;justify-content:center;background:#fff;border-radius:4cqmin;padding:4.4cqmin 6cqmin;box-shadow:0 2cqmin 8cqmin color-mix(in srgb,var(--accent) 35%,transparent);}
#core img{height:11cqmin;display:block;}
#core-name{font:800 9cqmin "ACS Manrope";letter-spacing:-.04em;color:var(--dark);}
#ring{position:absolute;left:50%;top:50%;width:60cqmin;height:60cqmin;margin:-30cqmin 0 0 -30cqmin;border-radius:50%;border:.5cqmin solid var(--accent);}
#merge-line{font:800 6cqmin/1.1 "ACS Manrope";letter-spacing:-.035em;max-width:84cqw;}
/* features */
#fstage{position:absolute;perspective:180cqmin;}
.ar-wide #fstage{left:40cqw;right:5cqw;top:50%;transform:translateY(-50%);}
.ar-tall #fstage{left:6cqw;right:10cqw;top:29cqh;}
.ar-square #fstage{left:9cqw;right:9cqw;top:25cqh;}
.ar-feed #fstage{left:6cqw;right:6cqw;top:24cqh;}
.ft{position:absolute;}
.ar-wide .ft{left:6cqw;width:31cqw;top:50%;transform:translateY(-50%);}
.ar-tall .ft,.ar-square .ft{left:7cqw;right:7cqw;top:7cqh;text-align:center;}
.ar-tall .ft{top:14.5cqh;left:10cqw;right:17cqw;}
.ft-k{display:inline-flex;align-items:center;gap:1.2cqmin;font:700 2.6cqmin "ACS Inter";letter-spacing:.12em;color:var(--accent);text-transform:uppercase;}
.ft-k svg{width:3.2cqmin;height:3.2cqmin;}
.ft-t{font:800 6cqmin/1.06 "ACS Manrope";letter-spacing:-.035em;margin-top:1.6cqmin;}
.ar-square .ft-t{font-size:5.4cqmin;}
.ft-d{font:500 3cqmin/1.4 "ACS Inter";color:color-mix(in srgb,var(--dark) 70%,transparent);margin-top:1.6cqmin;}
.ar-square .ft-d{display:none;}
.ar-tall.caps-on .ft-d{display:none;}
/* cta */
#cta-in{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3.6cqmin;text-align:center;padding:0 8cqw;}
#cta-line{font:800 8cqmin/1.05 "ACS Manrope";letter-spacing:-.045em;max-width:86cqw;}
#cta-logo{height:8cqmin;}
.wordmark{height:auto!important;font:800 6.4cqmin "ACS Manrope";letter-spacing:-.04em;color:var(--accent);}
#cta-btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:1.6cqmin;background:var(--dark);color:#fff;font:800 3.8cqmin "ACS Inter";padding:2.4cqmin 5cqmin;border-radius:10cqmin;}
#cta-btn svg{width:3.4cqmin;height:3.4cqmin;}
#cta-shine{position:absolute;top:-20%;bottom:-20%;width:30%;left:0;background:linear-gradient(100deg,transparent,rgba(255,255,255,.45),transparent);}
#cta-url{font:700 3cqmin "ACS Inter";color:var(--accent);}
#cta .demo-note{color:var(--dark);}
${FRAME_CSS}
${CAPTION_CSS}
.ar-square .caption{bottom:var(--cap-bottom,4cqh);}`;

  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;
  const tiles = tools.map((t, i) => `<div class="tpos" style="left:${pos[i][0]}%;top:${pos[i][1]}%"><div class="tile" id="tile-${i}"><span class="ti">${icon(TOOL_ICONS[i % 8], "")}</span>${esc(t)}</div></div>`).join("");
  // tangled wiring between the tools (viewBox in % of canvas)
  const wires = tools.map((_, i) => {
    const a = pos[i], b = pos[(i * 3 + 2) % tools.length];
    if (a === b) return "";
    const mx = (a[0] + b[0]) / 2 + ((i % 2) ? 12 : -12), my = (a[1] + b[1]) / 2 + ((i % 3) - 1) * 10;
    return `<path pathLength="1" d="M${a[0]} ${a[1]} Q${mx} ${my} ${b[0]} ${b[1]}" vector-effect="non-scaling-stroke"/>`;
  }).join("");
  const shots = roles.map((r) => `<img id="shot-${r}" src="${esc(ctx.media[r])}" alt="${esc(r)} screen" />`).join("");
  const fts = feats.map((f, i) => `<section id="ft${i}" class="clip scene" ${sc(`f${i}`)} data-track-index="3" style="z-index:6"><div class="ft" id="ft-${i}"><div class="ft-k">${icon("check", "")}${esc(c.featureKicker || brief.brand.name)}</div><div class="ft-t">${esc(f.title)}</div>${f.text ? `<div class="ft-d">${esc(f.text)}</div>` : ""}</div></section>`).join("\n      ");
  const fStart = T.f0.start, fEnd = T.cta.start;

  const body = `
      <div id="bg" class="clip layer" data-start="0" data-duration="${total}" data-track-index="0" data-layout-ignore><div class="layer" id="bg-in"><div class="blob" id="blob-a"></div><div class="blob" id="blob-b"></div></div></div>
      <section id="hook" class="clip scene" ${sc("hook")} data-track-index="1" style="z-index:2"><div class="inner" id="hook-in">${(c.hookLines || [brief.hook]).map((l) => `<div class="mline"><div>${words(l, c.hookAccent)}</div></div>`).join("")}<div id="hk-bar"></div></div></section>
      <section id="stack" class="clip scene" data-start="${T.stack.start}" data-duration="${(T.stack.dur + T.merge.dur * 0.5).toFixed(3)}" data-track-index="1" style="z-index:2"><div class="inner" id="stack-in">
        <svg id="wires" viewBox="0 0 100 100" preserveAspectRatio="none">${wires}</svg>${tiles}
        <div id="st-title">${words(c.stack.title, c.stack.accent)}</div>
      </div></section>
      <section id="merge" class="clip scene" ${sc("merge")} data-track-index="2" style="z-index:3"><div class="inner" id="merge-in"><div id="core-wrap"><div id="ring"></div><div id="core">${ctx.logo ? `<img src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" />` : `<div id="core-name">${esc(brief.brand.name)}</div>`}</div><div id="merge-line">${words(c.stack.claim, c.stack.claimAccent)}</div></div></div></section>
      <div id="fwrap" class="clip layer" data-start="${fStart}" data-duration="${(fEnd - fStart + 0.5).toFixed(3)}" data-track-index="2" style="z-index:4" data-layout-ignore><div id="fstage"><div id="ftilt">${browserFrame({ ratio, shots, domain: c.domain || "" })}</div></div></div>
      ${fts}
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:8"><div class="inner" id="cta-in">
        ${ctx.logo ? `<img id="cta-logo" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" />` : `<div id="cta-logo" class="wordmark">${esc(brief.brand.name)}</div>`}
        <div id="cta-line">${words(c.benefitLine || brief.hook, c.benefitAccent)}</div>
        <div id="cta-btn"><span data-var-text="ctaText">${esc(brief.cta.text)}</span>${icon("arrow", "")}<i id="cta-shine" data-layout-ignore></i></div>
        ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
        ${noteHtml(brief, "Fictional demo product and data")}
      </div></section>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, total)}`;

  const S = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.start]));
  const E = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.end]));
  const F = feats.map((f) => f.screen);
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, TOTAL = ${total}, F = ${JSON.stringify(F)}, P = ${JSON.stringify(pos.slice(0, tools.length))};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      // background blobs drift the whole film
      tl.fromTo("#blob-a", { x: 0, y: 0 }, { x: 18 * M, y: 10 * M, duration: TOTAL, ease: "sine.inOut" }, 0);
      tl.fromTo("#blob-b", { x: 0, y: 0 }, { x: -16 * M, y: -12 * M, duration: TOTAL, ease: "sine.inOut" }, 0);
      // HOOK: first line visible at frame 0, others rise from their masks
      Motion.set(".mline:first-child > div", { yPercent: 0 });
      tl.fromTo(".mline:not(:first-child) > div", { yPercent: 110 }, { yPercent: 0, duration: 0.6, stagger: 0.18, ease: "expo.out" }, 0.3);
      tl.fromTo("#hk-bar", { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: "power3.inOut" }, 0.9);
      tl.to(".mline > div", { yPercent: -110, duration: 0.4, stagger: 0.06, ease: "power3.in" }, E.hook - 0.45);
      tl.to("#hk-bar", { scaleX: 0, transformOrigin: "100% 50%", duration: 0.3, ease: "power2.in" }, E.hook - 0.4);
      // STACK: tools pop in one by one, wires tangle between them, everything jitters
      tl.fromTo("#st-title .w", { opacity: 0, y: 3 * H }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.05, ease: "expo.out" }, S.stack + 0.1);
      const tiles = [...document.querySelectorAll(".tile")];
      // odd repeat count so every bob ends back at y = 0 just before the merge
      const bobs = (at) => { let n = Math.floor((E.stack - at - 0.55) / 0.45); if (n % 2 === 0) n -= 1; return Math.max(1, n); };
      const step = Math.min(0.32, (E.stack - S.stack - 1.6) / Math.max(1, tiles.length));
      tiles.forEach((t, i) => {
        const at = S.stack + 0.5 + i * step;
        tl.fromTo(t, { scale: 0, rotation: (i % 2 ? 9 : -9), opacity: 0 }, { scale: 1, rotation: (i % 2 ? 3 : -3), opacity: 1, duration: 0.5, ease: "back.out(2.2)" }, at);
        tl.fromTo(t, { y: 0 }, { y: (i % 2 ? -1.2 : 1.2) * M, duration: 0.45, repeat: bobs(at), yoyo: true, ease: "sine.inOut", immediateRender: false }, at + 0.5);
      });
      tl.fromTo("#wires path", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.2, stagger: 0.12, ease: "power1.inOut" }, S.stack + 0.9);
      // MERGE: every tile flies into the centre and the platform card appears in their place
      tl.to("#st-title", { opacity: 0, y: -3 * H, duration: 0.35, ease: "power2.in" }, S.merge - 0.1);
      tl.to("#wires", { opacity: 0, duration: 0.3 }, S.merge);
      tiles.forEach((t, i) => {
        tl.fromTo(t, { x: 0, scale: 1, opacity: 1 }, { x: (50 - P[i][0]) * W, y: (50 - P[i][1]) * H, scale: 0.2, rotation: 0, opacity: 0, duration: 0.55, ease: "power3.in", immediateRender: false }, S.merge + i * 0.04);
      });
      tl.fromTo("#core", { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.7, ease: "back.out(1.8)" }, S.merge + 0.5);
      tl.fromTo("#ring", { scale: 0.3, opacity: 0.9 }, { scale: 1.8, opacity: 0, duration: 1.1, ease: "power2.out" }, S.merge + 0.55);
      tl.fromTo("#merge-line .w", { opacity: 0, y: 2 * H }, { opacity: 1, y: 0, duration: 0.45, stagger: 0.05, ease: "expo.out" }, S.merge + 0.95);
      tl.to("#merge-in", { opacity: 0, scale: 1.06, duration: 0.35, ease: "power2.in" }, E.merge - 0.35);
      // FEATURES: browser frame tilts up out of the page, screens wipe from one to the next
      [...new Set(F)].forEach((r, j) => Motion.set("#shot-" + r, { opacity: j === 0 ? 1 : 0 }));
      tl.fromTo("#ftilt", { rotationX: 24, y: 30 * H, opacity: 0, scale: 0.92 }, { rotationX: 0, y: 0, opacity: 1, scale: 1, duration: 1.0, ease: "expo.out" }, S.f0);
      tl.fromTo("#ftilt", { rotationY: 0 }, { rotationY: ${cls === "ar-wide" ? -7 : 0}, rotationX: ${cls === "ar-wide" ? 3 : 4}, duration: E.f${feats.length - 1} - S.f0 - 1, ease: "sine.inOut", immediateRender: false }, S.f0 + 1);
      let shown = F[0];
      F.forEach((r, i) => {
        const s = S["f" + i], e = E["f" + i];
        if (r !== shown) {
          tl.fromTo("#shot-" + r, { opacity: 1, clipPath: "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.6, ease: "power3.inOut", immediateRender: false }, s);
          tl.to("#shot-" + shown, { opacity: 0, duration: 0.01 }, s + 0.6);
          shown = r;
        }
        tl.fromTo("#shot-" + r, { scale: 1 }, { scale: 1.07, duration: e - s, ease: "sine.inOut", immediateRender: false }, s);
        tl.fromTo("#ft-" + i + " > *", { opacity: 0, y: 2.5 * H }, { opacity: 1, y: 0, duration: 0.55, stagger: 0.1, ease: "expo.out" }, s + 0.25);
        tl.to("#ft-" + i, { opacity: 0, duration: 0.25 }, e - 0.3);
      });
      tl.to("#ftilt", { opacity: 0, y: -6 * H, scale: 0.96, duration: 0.4, ease: "power2.in" }, S.cta - 0.1);
      // CTA
      if (document.querySelector("#cta-logo")) tl.fromTo("#cta-logo", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.6, ease: "back.out(1.6)" }, S.cta + 0.2);
      tl.fromTo("#cta-line .w", { opacity: 0, y: 3 * H }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.05, ease: "expo.out" }, S.cta + 0.45);
      tl.fromTo("#cta-btn", { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.55, ease: "back.out(1.6)" }, S.cta + 0.9);
      tl.fromTo("#cta-shine", { xPercent: -120 }, { xPercent: 420, duration: 0.9, ease: "power2.inOut" }, S.cta + 1.5);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 1, duration: 0.4 }, S.cta + 1.1);
      if (document.querySelector("#cta .demo-note")) tl.fromTo("#cta .demo-note", { opacity: 0 }, { opacity: 0.85, duration: 0.4 }, S.cta + 0.2);`;

  const variables = [
    { id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text },
    ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : []),
  ];
  return { html: documentHtml({ title: `${brief.brand.name} — tool stack ad`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: light }), timeline: T };
}
