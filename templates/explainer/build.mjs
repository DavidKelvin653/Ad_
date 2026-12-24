// "Explainer" (educational animation): how something works, step by step.
//   intro – title + subject over a quiet grid
//   steps – a process diagram that builds itself: nodes appear one by one, connectors draw between them,
//           the active step is highlighted with its explanation
//   facts – key figures as cards; numbers count up (each fact must be in verifiedClaims)
//   cta   – summary line and call to action
// Layouts: steps run left→right in 16:9, top→bottom in 9:16, in a 2-column grid in 1:1 / 4:5.
import { esc, icon, words, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf, ICON_NAMES } from "../shared/base.mjs";

export const meta = { category: "explainer" };

export function plan(nSteps, hasFacts) {
  return [
    { id: "intro", dur: 3, label: "Title" },
    { id: "steps", dur: 1.2 + nSteps * 2.4, label: "How it works" },
    ...(hasFacts ? [{ id: "facts", dur: 4, label: "Key facts" }] : []),
    { id: "cta", dur: 4, label: "Summary + CTA" },
  ];
}

export function build(brief, ctx) {
  const c = brief.content;
  const fps = brief.render.fps;
  const total = brief.durationSeconds;
  const steps = c.steps.slice(0, 5);
  const facts = (c.facts || []).slice(0, 3);
  const T = timeline(plan(steps.length, facts.length > 0), total, fps);
  const [dark, light, accent, accent2 = light] = brief.brand.colors;
  const cls = layoutOf(brief.aspectRatio);
  const n = steps.length;

  // node centres (% of frame) per layout
  const pos = steps.map((_, i) => {
    if (cls === "ar-wide") return [10 + (80 * (i + 0.5)) / n, 46];
    if (cls === "ar-tall") return [34, 31 + (25 * (i + 0.5)) / n];
    const cols = 2, r = Math.floor(i / cols), col = i % cols, rows = Math.ceil(n / cols);
    return [col === 0 ? 28 : 72, 26 + (44 * (r + 0.5)) / rows];
  });
  const lines = pos.slice(1).map((p, i) => [pos[i], p]);

  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};--accent2:${accent2};}
#root{background:var(--light);font-family:"ACS Inter";color:var(--dark);}
.w{display:inline-block;}.w.accent{color:var(--accent);}
#grid{position:absolute;inset:0;background-image:linear-gradient(color-mix(in srgb,var(--dark) 7%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in srgb,var(--dark) 7%,transparent) 1px,transparent 1px);background-size:6cqmin 6cqmin;}
/* intro */
#intro-in{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:2.4cqmin;padding:0 10cqw;}
#kick{font:800 2.8cqmin "ACS Grotesk";letter-spacing:.16em;text-transform:uppercase;color:var(--accent);}
#title{font:900 8.4cqmin/1.04 "ACS Inter";letter-spacing:-.045em;max-width:84cqw;}
.ar-tall #title{font-size:9.6cqmin;}
#title-rule{width:16cqmin;height:.7cqmin;border-radius:1cqmin;background:var(--accent);}
/* steps diagram */
#st-head{position:absolute;font:800 4.4cqmin "ACS Inter";letter-spacing:-.03em;}
.ar-wide #st-head{left:6cqw;top:8cqh;}
.ar-tall #st-head{left:12cqw;top:12cqh;right:18.5cqw;font-size:5.4cqmin;}
.ar-square #st-head{left:6cqw;top:6cqh;right:6cqw;}
#wires{position:absolute;inset:0;width:100%;height:100%;overflow:visible;}
#wires line{stroke:var(--accent);stroke-width:.5;stroke-linecap:round;}
.node{position:absolute;width:0;height:0;}
.node .dot{position:absolute;left:-6cqmin;top:-6cqmin;width:12cqmin;height:12cqmin;border-radius:50%;background:#fff;border:.6cqmin solid color-mix(in srgb,var(--dark) 18%,transparent);display:flex;align-items:center;justify-content:center;color:var(--accent);box-shadow:0 1.4cqmin 3.6cqmin rgba(15,23,42,.12);}
.node .dot svg{width:5.4cqmin;height:5.4cqmin;}
.node .num{position:absolute;left:3cqmin;top:-7.4cqmin;width:4.4cqmin;height:4.4cqmin;border-radius:50%;background:var(--accent);color:#fff;font:900 2.4cqmin/4.4cqmin "ACS Inter";text-align:center;}
.node .lab{position:absolute;left:-13cqmin;width:26cqmin;top:7.6cqmin;text-align:center;font:800 3cqmin/1.15 "ACS Inter";letter-spacing:-.02em;}
.ar-tall .node .lab{left:8cqmin;top:-2.6cqmin;width:44cqw;text-align:left;font-size:3.4cqmin;}
.ar-tall .node .dot{left:-5cqmin;top:-5cqmin;width:10cqmin;height:10cqmin;}
.ar-tall .node .num{left:2.4cqmin;top:-6.4cqmin;}
.ring{position:absolute;left:-6cqmin;top:-6cqmin;width:12cqmin;height:12cqmin;border-radius:50%;border:.6cqmin solid var(--accent);opacity:0;}
.ar-tall .ring{left:-5cqmin;top:-5cqmin;width:10cqmin;height:10cqmin;}
.expl{position:absolute;display:flex;gap:2cqmin;align-items:flex-start;background:#fff;border-radius:2cqmin;padding:2.4cqmin 2.8cqmin;box-shadow:0 2cqmin 5cqmin rgba(15,23,42,.12);border-left:.8cqmin solid var(--accent);font:500 3cqmin/1.35 "ACS Inter";opacity:0;}
.expl b{display:block;font:800 3.3cqmin/1.2 "ACS Inter";margin-bottom:.6cqmin;}
.ar-wide .expl{left:18cqw;right:18cqw;bottom:17cqh;}
.ar-tall .expl{left:12cqw;right:18.5cqw;top:12cqh;font-size:3.2cqmin;}
.ar-square .expl{left:6cqw;right:6cqw;bottom:13cqh;}
.ar-tall #st-head{opacity:1;}
/* facts */
#facts-in{display:flex;flex-direction:column;justify-content:center;gap:3cqmin;padding:0 8cqw;}
#f-head{font:800 4.6cqmin "ACS Inter";letter-spacing:-.03em;}
#f-grid{display:grid;grid-template-columns:repeat(${Math.max(1, facts.length)},1fr);gap:2.4cqmin;}
.ar-tall #f-grid,.ar-square #f-grid{grid-template-columns:1fr;}
.fact{background:#fff;border-radius:2.2cqmin;padding:3cqmin;box-shadow:0 1.6cqmin 4cqmin rgba(15,23,42,.1);}
.fact .v{font:900 9cqmin/1 "ACS Inter";letter-spacing:-.05em;color:var(--accent);}
.ar-tall .fact .v,.ar-square .fact .v{font-size:7.4cqmin;}
.fact .l{margin-top:1cqmin;font:700 3cqmin/1.3 "ACS Inter";}
.ar-tall #facts-in{padding:12cqh 18.5cqw 0 12cqw;justify-content:flex-start;}
/* cta */
#cta-in{background:var(--dark);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3.2cqmin;text-align:center;padding:0 8cqw;}
#cta-name{font:900 7cqmin "ACS Inter";letter-spacing:-.05em;}
#cta-line{font:800 5.8cqmin/1.1 "ACS Inter";letter-spacing:-.035em;max-width:80cqw;}
.ar-tall #cta-line{max-width:70cqw;}
#cta-line .w.accent{color:var(--accent2);}
#cta-btn{display:inline-flex;align-items:center;gap:1.6cqmin;background:var(--accent);color:#fff;font:900 4cqmin "ACS Inter";padding:2.6cqmin 5.4cqmin;border-radius:10cqmin;}
#cta-btn svg{width:3.6cqmin;height:3.6cqmin;}
#cta-url{font:700 3.2cqmin "ACS Inter";opacity:.85;}
#cta .demo-note{color:#fff;}
${CAPTION_CSS}
.ar-wide .caption{bottom:var(--cap-bottom,4cqh);}
.ar-square .caption{bottom:var(--cap-bottom,3cqh);}`;

  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;
  const ico = (name, i) => icon(ICON_NAMES.includes(name) ? name : ["target", "layers", "bolt", "chart", "check"][i % 5], "");
  const nodeEls = steps.map((s, i) => `<div class="node" style="left:${pos[i][0]}%;top:${pos[i][1]}%"><div class="ring" id="rg-${i}"></div><div class="dot" id="nd-${i}">${ico(s.icon, i)}</div><div class="num" id="nm-${i}">${i + 1}</div><div class="lab" id="lb-${i}">${esc(s.title)}</div></div>`).join("");
  const wireEls = lines.map(([a, b], i) => `<line id="wr-${i}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>`).join("");
  const explEls = steps.map((s, i) => `<div class="expl" id="ex-${i}"><div><b>${i + 1}. ${esc(s.title)}</b>${esc(s.text || "")}</div></div>`).join("");
  // facts: a leading number counts up; the rest of the value stays as written
  const factEls = facts.map((f, i) => {
    const m = String(f.value).match(/^([^0-9-]*)(-?[0-9][0-9,.]*)(.*)$/);
    return `<div class="fact" id="fc-${i}"><div class="v">${m ? `${esc(m[1])}<span class="cnt" data-to="${esc(m[2].replace(/,/g, ""))}" data-dec="${(m[2].split(".")[1] || "").length}">${esc(m[2])}</span>${esc(m[3])}` : esc(f.value)}</div><div class="l">${esc(f.label)}</div></div>`;
  }).join("");

  const body = `
      <div id="grid" data-layout-ignore></div>
      <section id="intro" class="clip scene" ${sc("intro")} data-track-index="1" style="z-index:2"><div class="inner" id="intro-in">
        ${c.kicker ? `<div id="kick">${esc(c.kicker)}</div>` : ""}
        <div id="title">${(c.hookLines || [brief.hook]).map((l) => `<div>${words(l, c.hookAccent)}</div>`).join("")}</div>
        <div id="title-rule"></div>
      </div></section>
      <section id="steps" class="clip scene" ${sc("steps")} data-track-index="1" style="z-index:2"><div class="inner" id="steps-in" data-layout-allow-overlap>
        ${cls === "ar-tall" ? "" : `<div id="st-head">${esc(c.stepsTitle || "How it works")}</div>`}
        <svg id="wires" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${wireEls}</svg>
        ${nodeEls}${explEls}
      </div></section>
      ${facts.length ? `<section id="facts" class="clip scene" ${sc("facts")} data-track-index="1" style="z-index:2"><div class="inner" id="facts-in"><div id="f-head">${esc(c.factsTitle || "Key facts")}</div><div id="f-grid">${factEls}</div></div></section>` : ""}
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:8"><div class="inner" id="cta-in">
        ${ctx.logo ? `<img id="cta-logo" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" style="height:9cqmin"/>` : `<div id="cta-name">${esc(brief.brand.name)}</div>`}
        <div id="cta-line">${words(c.benefitLine || brief.hook, c.benefitAccent)}</div>
        <div id="cta-btn"><span data-var-text="ctaText">${esc(brief.cta.text)}</span>${icon("arrow", "")}</div>
        ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
        ${noteHtml(brief, "Illustrative explainer")}
      </div></section>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, total)}`;

  const S = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.start]));
  const E = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v.end]));
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, N = ${n}, TALL = ${cls === "ar-tall"};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      tl.fromTo("#grid", { opacity: 0.4 }, { opacity: 1, duration: E.cta, ease: "none" }, 0);
      // INTRO
      if (document.querySelector("#kick")) tl.fromTo("#kick", { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.45, ease: "expo.out" }, S.intro + 0.1);
      tl.fromTo("#title .w", { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.07, ease: "back.out(2)" }, S.intro + 0.3);
      tl.fromTo("#title-rule", { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: "expo.out" }, S.intro + 0.8);
      // STEPS: each step pops, its connector draws from the previous one, its explanation swaps in
      if (document.querySelector("#st-head")) tl.fromTo("#st-head", { opacity: 0, x: -3 * M }, { opacity: 1, x: 0, duration: 0.45, ease: "expo.out" }, S.steps + 0.1);
      const span = (E.steps - S.steps - 1.2) / N;
      for (let i = 0; i < N; i++) {
        const at = S.steps + 0.6 + i * span;
        if (i > 0) tl.fromTo("#wr-" + (i - 1), { attr: { "stroke-dashoffset": 1 } }, { attr: { "stroke-dashoffset": 0 }, duration: 0.5, ease: "power2.inOut" }, at - 0.45);
        tl.fromTo("#nd-" + i, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: "back.out(2.4)" }, at);
        tl.fromTo("#nm-" + i, { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(3)" }, at + 0.2);
        tl.fromTo("#lb-" + i, { opacity: 0, y: 1.5 * M }, { opacity: 1, y: 0, duration: 0.35, ease: "expo.out" }, at + 0.2);
        tl.fromTo("#rg-" + i, { opacity: 0.9, scale: 1 }, { opacity: 0, scale: 1.9, duration: 0.9, ease: "power2.out", immediateRender: false }, at + 0.15);
        tl.fromTo("#ex-" + i, { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.4, ease: "expo.out", immediateRender: false }, at + 0.35);
        if (i < N - 1) tl.to("#ex-" + i, { opacity: 0, duration: 0.2 }, at + span - 0.15);
      }
      // FACTS: cards rise, numbers count up from 0
      if (document.querySelector("#facts")) {
        tl.fromTo("#f-head", { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.4, ease: "expo.out" }, S.facts + 0.1);
        tl.fromTo(".fact", { opacity: 0, y: 4 * M }, { opacity: 1, y: 0, duration: 0.5, stagger: 0.18, ease: "expo.out" }, S.facts + 0.3);
        document.querySelectorAll(".cnt").forEach((el, i) => {
          const to = parseFloat(el.dataset.to), dec = +el.dataset.dec, o = { v: 0 };
          tl.fromTo(o, { v: 0 }, { v: to, duration: 1.2, ease: "power2.out", onUpdate: () => { el.textContent = o.v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }); } }, S.facts + 0.45 + i * 0.18);
        });
      }
      // CTA
      tl.fromTo("#cta-in > :first-child", { scale: 1.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: "power4.out" }, S.cta + 0.1);
      tl.fromTo("#cta-line .w", { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.35, stagger: 0.05, ease: "expo.out" }, S.cta + 0.35);
      tl.fromTo("#cta-btn", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(2)" }, S.cta + 0.75);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 0.85, duration: 0.35 }, S.cta + 0.9);
      if (document.querySelector("#cta .demo-note")) tl.fromTo("#cta .demo-note", { opacity: 0 }, { opacity: 0.85, duration: 0.35 }, S.cta + 0.2);`;

  const variables = [{ id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text }, ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : [])];
  return { html: documentHtml({ title: `${brief.brand.name} — explainer`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: light }), timeline: T };
}
