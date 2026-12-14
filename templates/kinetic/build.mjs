// "Kinetic" ad: fast colour-cut beats with giant type, one verified capability per beat,
// each with a genuine screenshot card; then everything stacks into one list and the CTA.
// Built for sound-off feeds (TikTok/Reels/Shorts): hard cuts every ~2 s, flash frames,
// words that slam rather than fade.
import { esc, icon, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf } from "../shared/base.mjs";

export const meta = { category: "kinetic" };

export function plan(n) {
  return [
    { id: "hook", dur: 2.6, label: "Hook" },
    ...Array.from({ length: n }, (_, i) => ({ id: `b${i}`, dur: 2.6, label: `Beat ${i + 1}` })),
    { id: "all", dur: 2.8, label: "All together" },
    { id: "cta", dur: 4, label: "CTA" },
  ];
}

const chars = (text) =>
  String(text)
    .split(/(\s+)/)
    .map((part) => (/^\s+$/.test(part) ? " " : `<span class="wd">${[...part].map((ch) => `<span class="mk"><span class="ch">${esc(ch)}</span></span>`).join("")}</span>`))
    .join("");

export function build(brief, ctx) {
  const c = brief.content;
  const fps = brief.render.fps;
  const total = brief.durationSeconds;
  const beats = c.beats.slice(0, total < 20 ? 3 : 5);
  const T = timeline(plan(beats.length), total, fps);
  const [dark, light, accent, accent2 = light] = brief.brand.colors;
  const cls = layoutOf(brief.aspectRatio);
  const pal = [[accent, "#fff"], [dark, "#fff"], [light, dark]];
  // usable width (cqmin) for the giant beat word; Inter Black runs ~0.6 em per character
  const room = { "ar-wide": 80, "ar-tall": 72, "ar-square": 86 }[cls], cap = { "ar-wide": 19, "ar-tall": 17, "ar-square": 15 }[cls];
  const fit = (w) => Math.min(cap, room / (0.6 * Math.max(...String(w).split(/\s+/).map((x) => x.length)))).toFixed(2);
  const hookCap = { "ar-wide": 15, "ar-tall": 17, "ar-square": 15 }[cls];
  const fitHook = (w) => Math.min(hookCap, room / (0.6 * (String(w).length + 0.5))).toFixed(2); // +0.5: the highlight pill's side padding
  const hl = (c.hookAccent || []).map((a) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));

  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};--accent2:${accent2};}
#root{background:var(--dark);font-family:"ACS Inter";color:#fff;}
.mk{display:inline-block;overflow:hidden;vertical-align:bottom;padding-bottom:.24em;margin-bottom:-.2em;}
.ch,.wd{display:inline-block;}
/* hook: one word at a time, punched */
#hook-in{background:var(--dark);display:flex;align-items:center;justify-content:center;}
.hw{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;font:900 17cqmin/1 "ACS Inter";letter-spacing:-.05em;}
.ar-wide .hw{font-size:15cqmin;}
.hw span{display:inline-block;padding:0 .12em;}
.hw.hot span{background:var(--accent);color:#fff;border-radius:.12em;}
/* beats */
.beat-in{display:block;}
.b-idx{position:absolute;left:6cqw;top:7cqh;z-index:2;font:700 3.2cqmin "ACS Grotesk";letter-spacing:.1em;opacity:.7;}
.ar-tall .b-idx{top:15cqh;left:10cqw;}
.b-word{position:absolute;font:900 17cqmin/.92 "ACS Inter";letter-spacing:-.055em;white-space:nowrap;}
.ar-wide .b-word{left:6cqw;top:30cqh;font-size:19cqmin;}
.ar-tall .b-word{left:10cqw;top:19cqh;}
.ar-square .b-word{left:6cqw;top:12cqh;}
.b-claim{position:absolute;display:inline-flex;align-items:center;gap:1.4cqmin;font:700 3.4cqmin "ACS Inter";padding:1.4cqmin 2.6cqmin;border-radius:10cqmin;background:rgba(255,255,255,.16);}
.b-claim svg{width:3.4cqmin;height:3.4cqmin;}
.ar-wide .b-claim{left:6cqw;top:66cqh;}
.ar-tall .b-claim{left:10cqw;top:33cqh;}
.ar-square .b-claim{left:6cqw;top:34cqh;}
.ar-feed .b-claim{top:31cqh;}
.on-light .b-claim{background:color-mix(in srgb,var(--dark) 10%,transparent);}
.b-card-pos{position:absolute;}
.ar-wide .b-card-pos{right:-2cqw;width:46cqw;top:16cqh;transform:rotate(-5deg);}
.ar-tall .b-card-pos{left:10cqw;right:-8cqw;top:40cqh;transform:rotate(-4deg);}
.ar-square .b-card-pos{left:22cqw;right:-6cqw;top:45cqh;transform:rotate(-4deg);}
.ar-feed .b-card-pos{top:42cqh;}
.b-card{border-radius:2cqmin;overflow:hidden;background:#fff;box-shadow:0 3cqmin 9cqmin rgba(0,0,0,.35);border:.5cqmin solid rgba(255,255,255,.9);}
.b-card .crop{position:relative;width:100%;overflow:hidden;}
.b-card img{display:block;width:100%;}
.stripe-pos{position:absolute;left:-20%;right:-20%;height:22cqmin;top:58%;transform:rotate(-8deg);}
.stripe{width:100%;height:100%;background:rgba(255,255,255,.08);}
.on-light .stripe{background:color-mix(in srgb,var(--accent) 14%,transparent);}
/* all together */
#all-in{background:var(--light);color:var(--dark);display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:2.2cqmin;padding:0 10cqw;}
.ar-wide #all-in{padding:0 0 0 30cqw;}
.al{display:flex;align-items:center;gap:2cqmin;font:900 7cqmin/1 "ACS Inter";}
.ar-tall .al{font-size:8.6cqmin;letter-spacing:-.045em;}
.al svg{width:6cqmin;height:6cqmin;color:#fff;background:var(--accent);border-radius:50%;padding:1.2cqmin;}
#all-claim{margin-top:2cqmin;font:800 5cqmin/1.1 "ACS Inter";letter-spacing:-.03em;color:var(--accent);}
/* flashes */
.flash{position:absolute;inset:0;background:#fff;z-index:40;opacity:0;}
/* cta */
#cta-in{background:var(--dark);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3.4cqmin;text-align:center;padding:0 8cqw;}
#cta-logo-wrap{background:#fff;border-radius:2.4cqmin;padding:2cqmin 3.2cqmin;}
#cta-logo{height:8cqmin;display:block;}
#cta-name{font:900 9cqmin "ACS Inter";letter-spacing:-.05em;}
#cta-line{font:900 7.4cqmin/1.04 "ACS Inter";letter-spacing:-.045em;max-width:86cqw;}
#cta-line em{font-style:normal;color:var(--accent);}
#cta-btn{display:inline-flex;align-items:center;gap:1.6cqmin;background:var(--accent);color:#fff;font:900 4cqmin "ACS Inter";padding:2.6cqmin 5.4cqmin;border-radius:10cqmin;}
#cta-btn svg{width:3.6cqmin;height:3.6cqmin;}
#cta-url{font:700 3.2cqmin "ACS Inter";}
#cta .demo-note{color:#fff;}
${CAPTION_CSS}
.ar-wide .caption{left:auto;right:4cqw;width:46cqw;bottom:var(--cap-bottom,8cqh);}`;

  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;
  const hookWords = (c.hookLines || [brief.hook]).join(" ").split(/\s+/).filter(Boolean);
  // each hook word gets an equal slice of the hook; they replace one another
  const hookEls = hookWords.map((w, i) => `<div class="hw${hl.includes(w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")) ? " hot" : ""}" id="hw-${i}" style="font-size:${fitHook(w)}cqmin"><span>${esc(w)}</span></div>`).join("");
  const beatEls = beats.map((b, i) => {
    const [bg, fg] = pal[i % pal.length];
    const scr = b.screen && ctx.media[b.screen];
    const sz = (b.screen && ctx.sizes[b.screen]) || { w: 16, h: 10 };
    const crop = b.crop || null; // optional [x,y,w,h] (0-1) region of the screenshot to show
    const img = scr
      ? `<div class="b-card-pos"><div class="b-card" id="bc-${i}"><div class="crop" style="aspect-ratio:${crop ? ((crop[2] * sz.w) / (crop[3] * sz.h)).toFixed(4) : (sz.w / sz.h).toFixed(4)}"><img id="bi-${i}" src="${esc(scr)}" alt="${esc(b.title)} screen" style="${crop ? `position:absolute;width:${(100 / crop[2]).toFixed(3)}%;left:${(-100 * crop[0] / crop[2]).toFixed(3)}%;top:${(-100 * crop[1] / crop[3]).toFixed(3)}%;` : ""}"/></div></div></div>`
      : "";
    return `<section id="b${i}" class="clip scene${fg === dark ? " on-light" : ""}" ${sc(`b${i}`)} data-track-index="1" style="z-index:2"><div class="inner beat-in" id="bt-${i}" data-layout-allow-occlusion style="background:${bg};color:${fg}">
        <div class="stripe-pos"><div class="stripe" id="sp-${i}"></div></div>
        <div class="b-idx">${String(i + 1).padStart(2, "0")} / ${String(beats.length).padStart(2, "0")}</div>
        <div class="b-word" id="bw-${i}" style="font-size:${fit(b.word || b.title)}cqmin">${chars(b.word || b.title)}</div>
        ${img}
        <div class="b-claim" id="bcl-${i}">${icon("check", "")}${esc(b.title)}</div>
      </div></section>`;
  }).join("\n      ");
  const allEls = beats.map((b, i) => `<div class="al" id="al-${i}">${icon("check", "")}${esc(b.word || b.title)}</div>`).join("");
  const flashes = beats.map((_, i) => `<div class="clip flash" id="fl-${i}" data-start="${T[`b${i}`].start}" data-duration="0.2" data-track-index="6" data-layout-ignore></div>`).join("\n      ");

  const body = `
      <section id="hook" class="clip scene" ${sc("hook")} data-track-index="1" style="z-index:2"><div class="inner" id="hook-in">${hookEls}</div></section>
      ${beatEls}
      ${flashes}
      <section id="all" class="clip scene" ${sc("all")} data-track-index="1" style="z-index:2"><div class="inner" id="all-in">${allEls}${c.together?.line ? `<div id="all-claim">${esc(c.together.line)}</div>` : ""}</div></section>
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:8"><div class="inner" id="cta-in">
        ${ctx.logo ? `<div id="cta-logo-wrap"><img id="cta-logo" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" /></div>` : `<div id="cta-name">${esc(brief.brand.name)}</div>`}
        <div id="cta-line">${esc(c.benefitLine || brief.hook)}</div>
        <div id="cta-btn"><span data-var-text="ctaText">${esc(brief.cta.text)}</span>${icon("arrow", "")}</div>
        ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
        ${noteHtml(brief, "Fictional demo product and data")}
      </div></section>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, total)}`;

  const S = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.start]));
  const E = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.end]));
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, NB = ${beats.length}, NH = ${hookWords.length};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      // HOOK: words punch in one after another (first word already on screen at frame 0)
      const hs = (E.hook - S.hook - 0.2) / NH;
      for (let i = 0; i < NH; i++) {
        const at = S.hook + i * hs;
        if (i > 0) tl.fromTo("#hw-" + i, { opacity: 0, scale: 1.5 }, { opacity: 1, scale: 1, duration: 0.14, ease: "power4.out" }, at);
        if (i < NH - 1) tl.to("#hw-" + i, { opacity: 0, duration: 0.01 }, at + hs);
      }
      // BEATS: flash cut, giant word slams up letter by letter, card flies in and keeps drifting
      for (let i = 0; i < NB; i++) {
        const s = S["b" + i], e = E["b" + i], d = e - s;
        tl.fromTo("#fl-" + i, { opacity: 0.85 }, { opacity: 0, duration: 0.18, ease: "power2.out" }, s);
        tl.fromTo("#bw-" + i + " .ch", { yPercent: 130 }, { yPercent: 0, duration: 0.42, stagger: 0.022, ease: "expo.out" }, s + 0.02);
        tl.fromTo("#bw-" + i, { x: 0 }, { x: -3 * M, duration: d, ease: "none" }, s);
        tl.fromTo("#sp-" + i, { x: -30 * W }, { x: 30 * W, duration: d, ease: "none" }, s);
        tl.fromTo("#bcl-" + i, { opacity: 0, y: 2 * H }, { opacity: 1, y: 0, duration: 0.35, ease: "back.out(2)" }, s + 0.35);
        if (document.getElementById("bc-" + i)) {
          tl.fromTo("#bc-" + i, { x: 70 * W, rotation: 10 }, { x: 0, rotation: 0, duration: 0.55, ease: "expo.out" }, s + 0.15);
          tl.fromTo("#bc-" + i, { y: 0 }, { y: -3 * M, duration: d - 0.7, ease: "sine.inOut", immediateRender: false }, s + 0.7);
          tl.fromTo("#bi-" + i, { scale: 1.12 }, { scale: 1, duration: d, ease: "power1.out" }, s);
        }
      }
      // ALL TOGETHER: the beat words stack into a checklist, then the claim
      tl.fromTo(".al", { opacity: 0, x: -6 * W }, { opacity: 1, x: 0, duration: 0.35, stagger: 0.16, ease: "expo.out" }, S.all + 0.1);
      tl.fromTo(".al svg", { scale: 0 }, { scale: 1, duration: 0.3, stagger: 0.16, ease: "back.out(3)" }, S.all + 0.25);
      if (document.querySelector("#all-claim")) tl.fromTo("#all-claim", { opacity: 0, y: 2 * H }, { opacity: 1, y: 0, duration: 0.45, ease: "expo.out" }, S.all + 0.3 + NB * 0.16);
      // CTA: logo slams, line, button pulses
      tl.fromTo("#cta-in > :first-child", { scale: 1.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: "power4.out" }, S.cta + 0.05);
      tl.fromTo("#cta-line", { opacity: 0, y: 3 * H }, { opacity: 1, y: 0, duration: 0.45, ease: "expo.out" }, S.cta + 0.35);
      tl.fromTo("#cta-btn", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(2)" }, S.cta + 0.7);
      tl.fromTo("#cta-btn", { scale: 1 }, { scale: 1.06, duration: 0.5, repeat: 3, yoyo: true, ease: "sine.inOut", immediateRender: false }, S.cta + 1.3);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 1, duration: 0.35 }, S.cta + 0.9);
      if (document.querySelector("#cta .demo-note")) tl.fromTo("#cta .demo-note", { opacity: 0 }, { opacity: 0.85, duration: 0.35 }, S.cta + 0.2);`;

  const variables = [
    { id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text },
    ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : []),
  ];
  return { html: documentHtml({ title: `${brief.brand.name} — kinetic ad`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: dark }), timeline: T };
}
