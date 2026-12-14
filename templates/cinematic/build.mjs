// "Cinematic" ad: dark, premium, slow. Letterbox open, light beam and grain, serif statements,
// a glowing brand reveal, then genuine screenshots floating through 3D depth (one per verified
// feature), each passing behind the next like a camera moving through space.
import { esc, words, icon, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf } from "../shared/base.mjs";

export const meta = { category: "cinematic" };

export function plan(n) {
  return [
    { id: "hook", dur: 3.5, label: "Hook" },
    { id: "problem", dur: 4.5, label: "Problem" },
    { id: "reveal", dur: 3.5, label: "Brand reveal" },
    ...Array.from({ length: n }, (_, i) => ({ id: `f${i}`, dur: 5, label: `Feature ${i + 1}` })),
    { id: "cta", dur: 4.5, label: "CTA" },
  ];
}

// static film grain (SVG turbulence), embedded so renders stay offline
const GRAIN = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .55 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>')}")`;

export function build(brief, ctx) {
  const c = brief.content;
  const fps = brief.render.fps;
  const total = brief.durationSeconds;
  const feats = c.features.slice(0, total < 20 ? 1 : 3);
  const T = timeline(plan(feats.length), total, fps);
  const [, , accent, accent2 = accent] = brief.brand.colors;
  const ink = c.cinematicBg || "#07080C";
  const cls = layoutOf(brief.aspectRatio);

  const css = `
:root{--ink:${ink};--accent:${accent};--accent2:${accent2};}
#root{background:var(--ink);font-family:"ACS Inter";color:#F3F1EC;}
#bg-in{background:radial-gradient(120cqmin 80cqmin at 50% 120%,color-mix(in srgb,var(--accent) 22%,transparent),transparent 60%),var(--ink);}
.beam-pos{position:absolute;left:30%;top:-40%;width:40%;height:180%;transform:rotate(24deg);}
#beam{width:100%;height:100%;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--accent2) 18%,transparent) 45%,rgba(255,255,255,.10) 50%,color-mix(in srgb,var(--accent2) 18%,transparent) 55%,transparent);filter:blur(4cqmin);}
.bokeh{position:absolute;border-radius:50%;background:color-mix(in srgb,var(--accent) 60%,#fff);filter:blur(1.4cqmin);opacity:.18;}
#grain{background-image:${GRAIN};background-size:240px 240px;opacity:.10;mix-blend-mode:overlay;}
#vig{background:radial-gradient(ellipse at center,transparent 50%,rgba(0,0,0,.65) 100%);}
.bar{position:absolute;left:0;right:0;height:50cqh;background:#000;z-index:60;}
#bar-t{top:0;transform-origin:50% 0;}
#bar-b{bottom:0;transform-origin:50% 100%;}
.accent{color:var(--accent);}
/* hook */
#hook-in,#problem-in{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 9cqw;}
#hk{font:700 9.6cqmin/1.08 "ACS Serif";letter-spacing:-.02em;}
#hk .accent{font-style:italic;font-weight:500;}
.ar-tall #hk{font-size:11cqmin;}
#hk-sub{margin-top:3cqmin;font:500 2.8cqmin "ACS Inter";letter-spacing:.32em;text-transform:uppercase;opacity:.7;}
/* problem: statements stack, older ones dim */
.pl{font:500 5.4cqmin/1.25 "ACS Serif";font-style:italic;margin:1.2cqmin 0;}
.ar-tall .pl{font-size:6.4cqmin;}
/* reveal */
#reveal-in{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3cqmin;text-align:center;padding:0 8cqw;}
#rv-glow{position:absolute;left:50%;top:50%;width:90cqmin;height:40cqmin;margin:-20cqmin 0 0 -45cqmin;border-radius:50%;background:radial-gradient(closest-side,color-mix(in srgb,var(--accent) 55%,transparent),transparent);filter:blur(3cqmin);}
#rv-flare{position:absolute;left:0;right:0;top:50%;height:.3cqmin;background:linear-gradient(90deg,transparent,rgba(255,255,255,.9),transparent);}
#rv-logo-wrap{background:#fff;border-radius:2.4cqmin;padding:2.4cqmin 3.6cqmin;box-shadow:0 0 8cqmin color-mix(in srgb,var(--accent) 60%,transparent);}
#rv-logo{height:10cqmin;display:block;}
#rv-name{font:800 12cqmin "ACS Manrope";letter-spacing:-.05em;}
#rv-line{font:500 3.6cqmin/1.3 "ACS Inter";letter-spacing:.02em;opacity:.85;max-width:76cqw;}
/* 3D screens */
#space{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;perspective:150cqmin;}
.ar-wide #space{left:34cqw;}
.ar-tall #space{top:30cqh;bottom:38cqh;right:6cqw;}
.ar-square #space{top:22cqh;bottom:12cqh;}
.panel{position:absolute;border-radius:1.4cqmin;overflow:hidden;border:1px solid rgba(255,255,255,.16);box-shadow:0 0 0 1px rgba(0,0,0,.4),0 4cqmin 12cqmin rgba(0,0,0,.6),0 0 10cqmin color-mix(in srgb,var(--accent) 30%,transparent);}
.ar-wide .panel{width:58cqw;}
.ar-tall .panel{width:auto;}
.ar-tall .panel img{width:auto;max-width:84cqw;max-height:30cqh;}
.ar-square .panel{width:76cqw;}
.panel img{display:block;width:100%;}
.panel .sheen{position:absolute;inset:0;background:linear-gradient(115deg,transparent 35%,rgba(255,255,255,.22) 50%,transparent 65%);background-size:260% 100%;}
/* feature lower-thirds */
.lt{position:absolute;}
.ar-wide .lt{left:6cqw;width:30cqw;top:50%;transform:translateY(-50%);}
.ar-tall .lt{left:10cqw;right:17cqw;top:14.5cqh;text-align:center;}
.ar-square .lt{left:8cqw;right:8cqw;top:6cqh;text-align:center;}
.lt-n{font:600 2.8cqmin "ACS Inter";letter-spacing:.34em;opacity:.7;}
.lt-rule{height:.3cqmin;width:14cqmin;background:var(--accent);margin:2cqmin 0;transform-origin:0 50%;}
.ar-tall .lt-rule,.ar-square .lt-rule{margin:1.6cqmin auto;transform-origin:50% 50%;}
.lt-t{font:700 6cqmin/1.08 "ACS Serif";letter-spacing:-.015em;}
.ar-square .lt-t{font-size:5.2cqmin;}
.lt-d{font:400 2.9cqmin/1.45 "ACS Inter";opacity:.75;margin-top:1.6cqmin;}
.ar-square .lt-d,.ar-tall.caps-on .lt-d{display:none;}
/* cta */
#cta-in{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3.4cqmin;text-align:center;padding:0 8cqw;}
#cta-line{font:700 7.6cqmin/1.08 "ACS Serif";max-width:84cqw;}
#cta-line .accent{font-style:italic;font-weight:500;}
#cta-logo-wrap{background:#fff;border-radius:2cqmin;padding:1.6cqmin 2.6cqmin;}
#cta-logo{height:7cqmin;display:block;}
#cta-logo-wrap.wordmark{background:none;padding:0;font:800 7cqmin "ACS Manrope";letter-spacing:-.045em;}
#cta-btn{position:relative;display:inline-flex;align-items:center;gap:1.6cqmin;color:#fff;font:700 3.6cqmin "ACS Inter";padding:2.3cqmin 4.8cqmin;border-radius:10cqmin;background:linear-gradient(135deg,var(--accent),var(--accent2));box-shadow:0 0 6cqmin color-mix(in srgb,var(--accent) 55%,transparent);}
#cta-btn svg{width:3.4cqmin;height:3.4cqmin;}
#cta-url{font:500 2.9cqmin "ACS Inter";letter-spacing:.06em;opacity:.85;}
${CAPTION_CSS}
.ar-wide .caption{bottom:var(--cap-bottom,12cqh);}
.ar-square .caption{bottom:var(--cap-bottom,3.5cqh);}`;

  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;
  const bokeh = Array.from({ length: 9 }, (_, i) => {
    const x = (i * 37 + 11) % 100, y = (i * 53 + 23) % 100, s = 2 + ((i * 7) % 5) * 1.3;
    return `<div class="bokeh" id="bk-${i}" style="left:${x}%;top:${y}%;width:${s}cqmin;height:${s}cqmin"></div>`;
  }).join("");
  const roles = feats.map((f) => f.screen);
  const panels = feats.map((f, i) => `<div class="panel" id="pn-${i}"><img src="${esc(ctx.media[f.screen])}" alt="${esc(f.title)} screen" /><div class="sheen" id="sh-${i}"></div></div>`).join("");
  const lts = feats.map((f, i) => `<section id="lt${i}" class="clip scene" ${sc(`f${i}`)} data-track-index="3" style="z-index:6"><div class="lt" id="lt-${i}"><div class="lt-n">${String(i + 1).padStart(2, "0")}</div><div class="lt-rule"></div><div class="lt-t">${esc(f.title)}</div>${f.text ? `<div class="lt-d">${esc(f.text)}</div>` : ""}</div></section>`).join("\n      ");
  const fS = T.f0.start, fE = T.cta.start;
  const bars = cls === "ar-wide" ? 8 : cls === "ar-tall" ? 5 : 6;

  const body = `
      <div id="bg" class="clip layer" data-start="0" data-duration="${total}" data-track-index="0" data-layout-ignore><div class="layer" id="bg-in"></div><div class="beam-pos"><div id="beam"></div></div>${bokeh}</div>
      <section id="hook" class="clip scene" ${sc("hook")} data-track-index="1" style="z-index:2"><div class="inner" id="hook-in"><div id="hk">${(c.hookLines || [brief.hook]).map((l) => `<div>${words(l, c.hookAccent)}</div>`).join("")}</div>${c.hookSub ? `<div id="hk-sub">${esc(c.hookSub)}</div>` : ""}</div></section>
      <section id="problem" class="clip scene" ${sc("problem")} data-track-index="1" style="z-index:2"><div class="inner" id="problem-in">${(c.problem?.lines || []).slice(0, 4).map((l, i) => `<div class="pl" id="pl-${i}">${esc(l)}</div>`).join("")}</div></section>
      <section id="reveal" class="clip scene" ${sc("reveal")} data-track-index="1" style="z-index:2"><div class="inner" id="reveal-in"><div id="rv-glow"></div><div id="rv-flare"></div>${ctx.logo ? `<div id="rv-logo-wrap"><img id="rv-logo" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" /></div>` : `<div id="rv-name">${esc(brief.brand.name)}</div>`}${c.revealLine ? `<div id="rv-line">${esc(c.revealLine)}</div>` : ""}</div></section>
      <div id="screens" class="clip layer" data-start="${fS}" data-duration="${(fE - fS + 0.6).toFixed(3)}" data-track-index="2" style="z-index:4" data-layout-ignore><div id="space">${panels}</div></div>
      ${lts}
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:8"><div class="inner" id="cta-in">
        ${ctx.logo ? `<div id="cta-logo-wrap"><img id="cta-logo" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" /></div>` : `<div id="cta-logo-wrap" class="wordmark">${esc(brief.brand.name)}</div>`}
        <div id="cta-line">${words(c.benefitLine || brief.hook, c.benefitAccent)}</div>
        <div id="cta-btn"><span data-var-text="ctaText">${esc(brief.cta.text)}</span>${icon("arrow", "")}</div>
        ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
        ${noteHtml(brief, "Fictional demo product and data")}
      </div></section>
      <div id="fx" class="clip layer" data-start="0" data-duration="${total}" data-track-index="7" style="z-index:55" data-layout-ignore><div class="layer" id="grain"></div><div class="layer" id="vig"></div><div class="bar" id="bar-t"></div><div class="bar" id="bar-b"></div></div>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, total)}`;

  const S = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.start]));
  const E = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.end]));
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, TOTAL = ${total}, NF = ${feats.length}, BAR = ${bars / 50};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      // letterbox: frame 0 already shows the hook through a narrow band, bars settle to scope
      tl.fromTo(".bar", { scaleY: 0.62 }, { scaleY: BAR, duration: 1.6, ease: "power3.inOut" }, 0);
      tl.fromTo(".bar", { scaleY: BAR }, { scaleY: 0, duration: 0.8, ease: "power2.inOut", immediateRender: false }, S.cta);
      tl.fromTo("#beam", { x: -12 * W, opacity: 0.6 }, { x: 12 * W, opacity: 1, duration: TOTAL, ease: "sine.inOut" }, 0);
      document.querySelectorAll(".bokeh").forEach((b, i) => tl.fromTo(b, { y: 0 }, { y: -(8 + (i % 4) * 5) * M, duration: TOTAL, ease: "none" }, 0));
      // HOOK: serif words rise slowly out of soft focus; the whole block pushes in
      tl.fromTo("#hk div:not(:first-child) .w", { opacity: 0, y: 2 * H, filter: "blur(8px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.7, stagger: 0.09, ease: "power2.out" }, 0.5);
      if (document.querySelector("#hk-sub")) tl.fromTo("#hk-sub", { opacity: 0 }, { opacity: 0.7, duration: 0.8 }, 1.4);
      tl.fromTo("#hook-in", { scale: 1 }, { scale: 1.06, duration: E.hook, ease: "none" }, 0);
      tl.to("#hook-in", { opacity: 0, filter: "blur(10px)", duration: 0.45, ease: "power2.in" }, E.hook - 0.45);
      // PROBLEM: one statement at a time; earlier ones recede
      const pls = [...document.querySelectorAll(".pl")], ps = (E.problem - S.problem - 0.6) / Math.max(1, pls.length);
      pls.forEach((p, i) => {
        tl.fromTo(p, { opacity: 0, y: 1.5 * H }, { opacity: 1, y: 0, duration: 0.6, ease: "power2.out" }, S.problem + 0.15 + i * ps);
        if (i < pls.length - 1) tl.fromTo(p, { opacity: 1 }, { opacity: 0.28, duration: 0.5, immediateRender: false }, S.problem + 0.15 + (i + 1) * ps);
      });
      tl.fromTo("#problem-in", { scale: 1 }, { scale: 1.05, duration: E.problem - S.problem, ease: "none" }, S.problem);
      tl.to("#problem-in", { opacity: 0, duration: 0.4 }, E.problem - 0.4);
      // REVEAL: flare streak, glow blooms, brand resolves from blur
      tl.fromTo("#rv-flare", { scaleX: 0, opacity: 1 }, { scaleX: 1, opacity: 0, duration: 1.0, ease: "power2.out" }, S.reveal + 0.1);
      tl.fromTo("#rv-glow", { scale: 0.4, opacity: 0 }, { scale: 1.1, opacity: 1, duration: 1.4, ease: "power2.out" }, S.reveal);
      tl.fromTo("#reveal-in > :nth-child(3)", { opacity: 0, scale: 1.25, filter: "blur(18px)" }, { opacity: 1, scale: 1, filter: "blur(0px)", duration: 1.1, ease: "power3.out" }, S.reveal + 0.2);
      if (document.querySelector("#rv-line")) tl.fromTo("#rv-line", { opacity: 0, y: 1.5 * H }, { opacity: 0.85, y: 0, duration: 0.8, ease: "power2.out" }, S.reveal + 1.0);
      tl.to("#reveal-in", { opacity: 0, scale: 0.96, duration: 0.4, ease: "power2.in" }, E.reveal - 0.4);
      // SCREENS: each flies out of depth, turns slowly while on screen, then passes behind
      for (let i = 0; i < NF; i++) {
        const s = S["f" + i], e = E["f" + i], pn = "#pn-" + i;
        tl.fromTo(pn, { x: 45 * W, z: -900, rotationY: -38, rotationX: 6, opacity: 0 }, { x: 0, z: 0, rotationY: -10, rotationX: 2, opacity: 1, duration: 1.2, ease: "expo.out" }, s - 0.15);
        tl.fromTo(pn, { rotationY: -10, rotationX: 2, z: 0 }, { rotationY: 8, rotationX: -2, z: 60, duration: e - s - 1.0, ease: "sine.inOut", immediateRender: false }, s + 1.05);
        tl.fromTo("#sh-" + i, { backgroundPosition: "120% 0" }, { backgroundPosition: "-40% 0", duration: 1.6, ease: "power2.inOut" }, s + 0.9);
        const last = i === NF - 1;
        tl.fromTo(pn, { x: 0, z: 60, rotationY: 8, opacity: 1 }, { x: last ? 0 : -60 * W, z: last ? -300 : -700, rotationY: last ? 0 : 40, opacity: 0, duration: 0.8, ease: "power3.in", immediateRender: false }, e - 0.35);
        tl.fromTo("#lt-" + i + " > *", { opacity: 0, y: 1.6 * H }, { opacity: 1, y: 0, duration: 0.7, stagger: 0.12, ease: "power2.out" }, s + 0.5);
        tl.fromTo("#lt-" + i + " .lt-rule", { scaleX: 0 }, { scaleX: 1, duration: 0.7, ease: "power3.inOut", immediateRender: false }, s + 0.6);
        tl.to("#lt-" + i, { opacity: 0, duration: 0.3 }, e - 0.35);
      }
      // CTA
      if (document.querySelector("#cta-logo-wrap")) tl.fromTo("#cta-logo-wrap", { opacity: 0, filter: "blur(10px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.8, ease: "power2.out" }, S.cta + 0.3);
      tl.fromTo("#cta-line .w", { opacity: 0, y: 2 * H }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.06, ease: "power2.out" }, S.cta + 0.5);
      tl.fromTo("#cta-btn", { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.6, ease: "power3.out" }, S.cta + 1.0);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 0.85, duration: 0.5 }, S.cta + 1.3);
      if (document.querySelector("#cta .demo-note")) tl.fromTo("#cta .demo-note", { opacity: 0 }, { opacity: 0.85, duration: 0.5 }, S.cta + 0.2);`;

  const variables = [
    { id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text },
    ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : []),
  ];
  return { html: documentHtml({ title: `${brief.brand.name} — cinematic ad`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: ink }), timeline: T };
}
