// Premium motion-graphics ad: kinetic typography, colour-flood brand reveal,
// self-drawing icon cards and a hard CTA end card.
import { esc, words, icon, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf } from "../shared/base.mjs";

export const meta = {
  category: "motion-graphics",
  plan: [
    { id: "hook", dur: 3.5, label: "Hook" },
    { id: "problem", dur: 6, label: "Problem" },
    { id: "solution", dur: 8.5, label: "Solution / brand reveal" },
    { id: "benefits", dur: 7, label: "Benefits" },
    { id: "cta", dur: 5, label: "Logo and CTA" },
  ],
  requiredContent: ["hook", "problem", "solution", "benefits"],
};

export function build(brief, ctx) {
  const c = brief.content;
  const fps = brief.render.fps;
  const T = timeline(meta.plan, brief.durationSeconds, fps);
  const [dark, light, accent] = brief.brand.colors;
  const k = brief.durationSeconds / 30; // pacing factor for inner animation timings
  const logo = ctx.logo; // project-relative path or null
  const benefits = c.benefits.slice(0, 4);

  const nLines = c.hook.lines.length;
  const hookLines = c.hook.lines
    .map((l, i) => {
      const echo = i === nLines - 1
        ? `<div class="hook-echo" id="hook-echo-a" data-layout-ignore>${esc(l)}</div><div class="hook-echo" id="hook-echo-b" data-layout-ignore>${esc(l)}</div>`
        : "";
      return `<div class="hook-line" id="hook-l${i}">${echo}<div class="hook-words">${words(l, c.hook.accent)}</div></div>`;
    })
    .join("");

  const problemCards = c.problem.points
    .slice(0, 3)
    .map(
      (p, i) => `<div class="p-card" id="p-card-${i}"><span class="p-num">0${i + 1}</span><span class="p-text">${esc(p)}</span><i class="p-strike" data-layout-ignore></i></div>`,
    )
    .join("");

  const benefitCards = benefits
    .map(
      (b, i) => `<div class="b-card" id="b-card-${i}">
          <div class="b-ico">${icon(b.icon)}</div>
          <div class="b-title">${esc(b.title)}</div>
          ${b.text ? `<div class="b-text">${esc(b.text)}</div>` : ""}
          <i class="b-bar"></i>
        </div>`,
    )
    .join("");

  const logoHtml = (id) =>
    logo
      ? `<img id="${id}" class="logo-img" src="${esc(logo)}" alt="${esc(brief.brand.name)} logo" />`
      : `<div id="${id}" class="logo-word">${esc(brief.brand.name)}</div>`;

  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};}
#root{background:var(--dark);font-family:"ACS Inter";color:var(--light);}
#bg-grid{opacity:.5;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:6cqmin 6cqmin;}
#bg-orb{position:absolute;width:90cqmin;height:90cqmin;left:50%;top:50%;margin:-45cqmin 0 0 -45cqmin;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--accent) 38%,transparent) 0%,transparent 62%);}
/* hook */
#hook-in{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1cqmin;}
.hook-line{position:relative;font:900 11.5cqmin/1 "ACS Inter";letter-spacing:-.045em;text-align:center;}
.ar-tall .hook-line{position:relative;font-size:13cqmin;}
.accent{color:var(--accent);}
.hook-echo{position:absolute;left:0;right:0;top:0;text-align:center;font:900 11.5cqmin/1 "ACS Inter";letter-spacing:-.045em;color:transparent;-webkit-text-stroke:.18cqmin color-mix(in srgb,var(--light) 35%,transparent);}
.ar-tall .hook-echo{font-size:13cqmin;}
/* problem */
#problem-in{display:flex;flex-direction:column;justify-content:center;padding:0 9cqw;gap:3.2cqmin;}
.ar-tall #problem-in{padding:0 7cqw;}
#p-title{font:500 italic 5.2cqmin "ACS Serif";color:color-mix(in srgb,var(--light) 70%,transparent);}
.p-card{position:relative;display:flex;align-items:center;gap:3cqmin;padding:2.8cqmin 3.4cqmin;border-radius:2cqmin;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);}
.p-num{font:700 2.8cqmin "ACS Grotesk";color:var(--accent);}
.p-text{font:600 4.4cqmin/1.15 "ACS Inter";letter-spacing:-.02em;}
.ar-wide .p-card{width:62cqw;}
.p-strike{position:absolute;left:2.4cqmin;right:2.4cqmin;top:50%;height:.55cqmin;background:var(--accent);transform-origin:left center;border-radius:1cqmin;}
/* solution */
#flood-in{background:var(--accent);clip-path:circle(0% at 50% 50%);}
#solution-in{color:var(--dark);display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:0 9cqw;gap:3cqmin;}
.ar-tall #solution-in{padding:0 8cqw;}
#s-kicker{font:500 italic 5cqmin "ACS Serif";}
#s-line{font:900 9.4cqmin/1.02 "ACS Inter";letter-spacing:-.045em;max-width:84cqw;}
.ar-tall #s-line{font-size:11cqmin;}
#s-line .w{color:color-mix(in srgb,var(--dark) 22%,var(--accent));}
#s-line .w.accent{font-family:"ACS Serif";font-style:italic;font-weight:500;letter-spacing:-.02em;}
#s-sub{font:600 3.4cqmin/1.3 "ACS Inter";letter-spacing:-.01em;color:var(--dark);max-width:70cqw;}
#s-rings{position:absolute;width:120cqmin;height:120cqmin;right:-38cqmin;top:50%;margin-top:-60cqmin;color:var(--dark);opacity:.14;}
.ar-tall #s-rings{right:-60cqmin;top:78%;}
#s-rule{width:22cqmin;height:.8cqmin;background:var(--dark);transform-origin:left center;}
/* benefits */
#benefits-in{background:var(--light);color:var(--dark);display:flex;flex-direction:column;justify-content:center;padding:0 7cqw;gap:4.5cqmin;}
#b-head{font:800 6cqmin/1.05 "ACS Inter";letter-spacing:-.035em;}
#b-head em{font:500 italic 6cqmin "ACS Serif";color:color-mix(in srgb,var(--accent) 72%,#000);}
#b-grid{display:grid;grid-template-columns:repeat(${benefits.length},1fr);gap:2.6cqmin;}
.ar-tall #b-grid,.ar-square #b-grid{grid-template-columns:1fr;gap:2cqmin;}
.b-card{position:relative;overflow:hidden;background:#fff;border-radius:2.4cqmin;padding:4cqmin 3.6cqmin;display:flex;flex-direction:column;gap:1.6cqmin;box-shadow:0 2cqmin 5cqmin rgba(14,15,19,.08);}
.ar-tall .b-card,.ar-square .b-card{display:grid;grid-template-columns:auto 1fr;column-gap:2.6cqmin;row-gap:.6cqmin;align-items:center;padding:2.4cqmin 3cqmin;}
.b-ico{width:8cqmin;height:8cqmin;color:var(--accent);}
.ar-tall .b-ico,.ar-square .b-ico{grid-row:span 2;width:6.4cqmin;height:6.4cqmin;}
.ar-square .b-ico{width:5.6cqmin;height:5.6cqmin;}
.b-bar{position:absolute;left:0;right:0;bottom:0;height:.7cqmin;background:var(--accent);transform-origin:left center;transform:scaleX(0);}
.b-title{font:800 4cqmin/1.1 "ACS Inter";letter-spacing:-.02em;}
.b-text{font:400 2.7cqmin/1.35 "ACS Inter";color:color-mix(in srgb,var(--dark) 70%,transparent);}
.ar-square .b-title{font-size:3.1cqmin;}
.ar-tall .b-title{font-size:4.8cqmin;}
.ar-tall .b-text{font-size:3.1cqmin;}
.ar-tall .b-card{padding:3.4cqmin 3.6cqmin;}
.ar-tall #b-head{font-size:7.4cqmin;}
.ar-tall #b-head em{font-size:7.4cqmin;}
.ar-tall.caps-on .b-text{display:none;}
.ar-tall.caps-on #b-grid{gap:1.6cqmin;}
.ar-square .b-text{font-size:2.6cqmin;}
.ar-square #benefits-in{gap:3cqmin;}
/* cta */
#cta-in{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4cqmin;text-align:center;padding:0 8cqw;}
.logo-img{height:14cqmin;width:auto;display:block;}
.logo-word{font:800 8cqmin "ACS Grotesk";letter-spacing:-.03em;}
#cta-close{font:800 6.4cqmin/1.08 "ACS Inter";letter-spacing:-.035em;max-width:80cqw;}
#cta-close .accent{font-family:"ACS Serif";font-style:italic;font-weight:500;}
#cta-btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:1.8cqmin;background:var(--accent);color:var(--dark);font:800 3.6cqmin "ACS Inter";padding:2.4cqmin 4.4cqmin;border-radius:10cqmin;}
#cta-btn svg{width:3.6cqmin;height:3.6cqmin;}
#cta-shine{position:absolute;top:-20%;bottom:-20%;width:30%;left:0;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);}
#cta-url{font:500 2.8cqmin "ACS Grotesk";letter-spacing:.02em;opacity:.8;}
${CAPTION_CSS}`;

  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;

  const body = `
      <div id="bg" class="clip layer" data-start="0" data-duration="${brief.durationSeconds}" data-track-index="0" data-layout-ignore>
        <div id="bg-grid" class="layer"></div><div id="bg-orb"></div>
      </div>
      <section id="hook" class="clip scene" ${sc("hook")} data-track-index="1" style="z-index:2">
        <div class="inner" id="hook-in">${hookLines}</div>
      </section>
      <section id="problem" class="clip scene" ${sc("problem")} data-track-index="1" style="z-index:3">
        <div class="inner" id="problem-in"><div id="p-title">${esc(c.problem.title)}</div>
        ${problemCards}</div>
      </section>
      <div id="flood" class="clip layer" data-start="${(T.solution.start - 0.45).toFixed(3)}" data-duration="${(T.solution.dur + 0.45 + 0.6).toFixed(3)}" data-track-index="2" style="z-index:4" data-layout-ignore><div class="layer" id="flood-in"><svg id="s-rings" viewBox="0 0 200 200" fill="none" stroke="currentColor"><circle cx="100" cy="100" r="98" stroke-width=".6"/><circle cx="100" cy="100" r="80" stroke-width="1.4" stroke-dasharray="2 5"/><circle cx="100" cy="100" r="60" stroke-width=".6"/><circle cx="100" cy="100" r="38" stroke-width="10" stroke-dasharray="1 7"/></svg></div></div>
      <section id="solution" class="clip scene" ${sc("solution")} data-track-index="3" style="z-index:5">
        <div class="inner" id="solution-in"><div id="s-kicker">${esc(c.solution.kicker)}</div>
        <div id="s-line">${words(c.solution.line, c.solution.accent)}</div>
        <div id="s-rule"></div>
        ${c.solution.sub ? `<div id="s-sub">${words(c.solution.sub)}</div>` : ""}</div>
      </section>
      <section id="benefits" class="clip scene" ${sc("benefits")} data-track-index="1" style="z-index:6">
        <div class="inner" id="benefits-in"><div id="b-head">${esc(c.benefitsTitle || "What you get")} <em>${esc(c.benefitsAccent || "")}</em></div>
        <div id="b-grid">${benefitCards}</div></div>
      </section>
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:7">
        <div class="inner" id="cta-in">${logoHtml("cta-logo")}
        <div id="cta-close">${words(c.closing || brief.hook, c.closingAccent)}</div>
        <div id="cta-btn"><span id="cta-text" data-var-text="ctaText">${esc(brief.cta.text)}</span>${icon("arrow", "")}<i id="cta-shine" data-layout-ignore></i></div>
        ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
        </div>${noteHtml(brief, "Fictional demo brand · for demonstration only")}
      </section>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, brief.durationSeconds)}`;

  const S = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.start]));
  const E = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.end]));
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, K = ${k.toFixed(4)};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      // world behind: slow drift of the glow and grid, constant through the film
      tl.fromTo("#bg-orb", { x: -18 * W, y: -8 * H, scale: 0.9 }, { x: 16 * W, y: 10 * H, scale: 1.15, duration: ${brief.durationSeconds}, ease: "sine.inOut" }, 0);
      tl.fromTo("#bg-grid", { y: 0 }, { y: 24 * M, duration: ${brief.durationSeconds}, ease: "none" }, 0);
      // HOOK: per-word blur-in, no translate; echo outlines split away from the last line
      tl.fromTo("#hook-in", { y: 0 }, { y: -6 * H, duration: 0.9, ease: "power3.inOut" }, S.hook + 1.2 * K);
      tl.fromTo("#hook-in .hook-line:not(#hook-l0) .w", { opacity: 0, filter: "blur(14px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.16, stagger: 0.09, ease: "power2.out" }, S.hook + 0.45);
      tl.fromTo("#hook-echo-a", { opacity: 0, yPercent: 0 }, { opacity: 0.8, yPercent: 100, duration: 0.7, ease: "expo.out" }, S.hook + 1.35 * K);
      tl.fromTo("#hook-echo-b", { opacity: 0, yPercent: 0 }, { opacity: 0.4, yPercent: 200, duration: 0.7, ease: "expo.out" }, S.hook + 1.35 * K);
      tl.to("#hook-in .w", { opacity: 0, filter: "blur(10px)", duration: 0.18, stagger: 0.03, ease: "power2.in" }, E.hook - 0.42);
      tl.to(["#hook-echo-a", "#hook-echo-b"], { opacity: 0, duration: 0.2, ease: "power2.in" }, E.hook - 0.3);
      // PROBLEM: whip-in cards, strike through, desaturate
      tl.fromTo("#p-title", { opacity: 0, filter: "blur(8px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.2, ease: "power2.out" }, S.problem + 0.05);
      tl.fromTo(".p-card", { x: 40 * W, opacity: 0, filter: "blur(12px)" }, { x: 0, opacity: 1, filter: "blur(0px)", duration: 0.55, stagger: 0.32 * K, ease: "expo.out" }, S.problem + 0.25);
      tl.fromTo(".p-strike", { scaleX: 0 }, { scaleX: 1, duration: 0.32, stagger: 0.55 * K, ease: "power3.inOut" }, S.problem + 2.0 * K);
      tl.fromTo(".p-card", { opacity: 1 }, { opacity: 0.42, duration: 0.3, stagger: 0.55 * K, ease: "power1.out", immediateRender: false }, S.problem + 2.25 * K);
      tl.to("#problem-in", { scale: 0.94, filter: "blur(6px)", opacity: 0.6, duration: 0.45, ease: "power3.in" }, E.problem - 0.45);
      // SOLUTION: colour flood from centre, serif kicker, per-word grey -> ink
      tl.fromTo("#flood-in", { clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(75% at 50% 50%)", duration: 0.6, ease: "power2.inOut" }, S.solution - 0.45);
      tl.fromTo("#s-kicker", { opacity: 0, x: -3 * W }, { opacity: 1, x: 0, duration: 0.7, ease: "expo.out" }, S.solution + 0.2);
      tl.fromTo("#s-line .w", { opacity: 0, filter: "blur(10px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.15, stagger: 0.07, ease: "power2.out" }, S.solution + 0.6);
      tl.to("#s-line .w", { color: ${JSON.stringify(dark)}, duration: 0.12, stagger: 0.09, ease: "none" }, S.solution + 1.5 * K);
      tl.fromTo("#s-rule", { scaleX: 0 }, { scaleX: 1, duration: 0.8, ease: "expo.out" }, S.solution + 2.4 * K);
      tl.fromTo("#s-rings", { rotation: 0, scale: 0.85 }, { rotation: 40, scale: 1.05, duration: E.solution - S.solution + 0.45, ease: "none" }, S.solution - 0.45);
      if (document.querySelector("#s-sub")) {
        tl.fromTo("#s-sub .w", { opacity: 0, filter: "blur(8px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.15, stagger: 0.06 }, S.solution + 3.6 * K);
        tl.fromTo("#s-rule", { scaleX: 1 }, { scaleX: 2, duration: 0.8, ease: "expo.out", immediateRender: false }, S.solution + 3.6 * K);
        tl.to("#s-kicker", { opacity: 0.85, duration: 0.4 }, S.solution + 3.6 * K);
      }
      tl.to("#solution-in", { y: -4 * H, opacity: 0, duration: 0.4, ease: "power3.in" }, E.solution - 0.4);
      // BENEFITS: wipe up, cards rise, icons draw themselves
      tl.fromTo("#benefits-in", { clipPath: "inset(100% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.55, ease: "power3.inOut" }, S.benefits);
      tl.fromTo("#b-head", { opacity: 0, filter: "blur(8px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.2 }, S.benefits + 0.4);
      tl.fromTo(".b-card", { y: 6 * H, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.35 * K, ease: "expo.out" }, S.benefits + 0.6);
      tl.fromTo(".b-ico path", { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.9, stagger: 0.35 * K, ease: "power2.inOut" }, S.benefits + 0.8);
      // walk through the steps: each card's bar fills in turn and the card lifts
      {
        const n = document.querySelectorAll(".b-card").length, t0 = S.benefits + 0.9 + 0.35 * K * n, span = (E.benefits - 0.7 - t0) / n;
        document.querySelectorAll(".b-card").forEach((card, i) => {
          tl.fromTo(card.querySelector(".b-bar"), { scaleX: 0 }, { scaleX: 1, duration: span * 0.9, ease: "power1.inOut" }, t0 + i * span);
          tl.to(card, { y: -1.2 * H, boxShadow: "0 3cqmin 7cqmin rgba(14,15,19,.16)", duration: 0.35, ease: "power2.out" }, t0 + i * span);
          if (i < n - 1) tl.to(card, { y: 0, boxShadow: "0 2cqmin 5cqmin rgba(14,15,19,.08)", duration: 0.35, ease: "power2.inOut" }, t0 + (i + 1) * span);
        });
      }
      tl.to("#benefits-in", { yPercent: -100, duration: 0.5, ease: "power3.in" }, E.benefits - 0.5);
      // CTA: logo lands, closing line, button arrives and catches light; last line holds >2s
      tl.fromTo("#cta-logo", { opacity: 0, scale: 0.86, filter: "blur(10px)" }, { opacity: 1, scale: 1, filter: "blur(0px)", duration: 0.7, ease: "expo.out" }, S.cta + 0.1);
      tl.fromTo("#cta-close .w", { opacity: 0, filter: "blur(8px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.15, stagger: 0.07 }, S.cta + 0.5);
      tl.fromTo("#cta-btn", { opacity: 0, y: 3 * H, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: "back.out(1.4)" }, S.cta + 1.0);
      tl.fromTo("#cta-shine", { xPercent: -120 }, { xPercent: 420, duration: 0.9, ease: "power2.inOut" }, S.cta + 1.8);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 0.8, duration: 0.4 }, S.cta + 1.4);
      if (document.querySelector(".demo-note")) tl.fromTo(".demo-note", { opacity: 0 }, { opacity: 0.85, duration: 0.4 }, S.cta + 0.2);
${ctx.captionScript || ""}`;

  const variables = [
    { id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text },
    ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : []),
  ];

  return {
    html: documentHtml({ title: `${brief.brand.name} — motion ad`, brief, aspect: brief.aspectRatio, total: brief.durationSeconds, fps, variables, css, body, script, bg: dark }),
    timeline: T,
  };
}
