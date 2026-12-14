// "Story" ad: a relatable workload problem told as a tiny comedy, then the automation that fixes it.
//   hook   – a punchy line while notifications pile in
//   chaos  – the to-do list as sticky notes slapping onto the board, a clock spinning, everything shakes
//   flip   – "what if it ran itself?" and a Manual → Automatic switch flips
//   fix_i  – a genuine screenshot with numbered pins walking through the automation step by step
//   pay    – the same sticky notes come back, each one stamped AUTOMATED
//   cta
// Screenshots are shown as supplied (cropped only); step labels describe what the screenshot shows.
import { esc, icon, words, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf, ASPECTS } from "../shared/base.mjs";

export const meta = { category: "story" };

export function plan(nFix) {
  return [
    { id: "hook", dur: 3, label: "Hook" },
    { id: "chaos", dur: 5, label: "The mess" },
    { id: "flip", dur: 2, label: "The switch" },
    ...Array.from({ length: nFix }, (_, i) => ({ id: `fix${i}`, dur: 5, label: `Automation ${i + 1}` })),
    { id: "pay", dur: 3.5, label: "Payoff" },
    { id: "cta", dur: 4.5, label: "CTA" },
  ];
}

// sticky-note slots per layout: [left %, top %, rotation°]
const SLOTS = {
  "ar-wide": [[35, 16, -6], [59, 12, 5], [79, 22, -3], [37, 52, 4], [60, 49, -5], [80, 58, 6]],
  "ar-tall": [[12, 23, -5], [47, 22, 4], [13, 33, 3], [48, 32, -4], [12, 43, -3], [47, 42, 5]],
  "ar-square": [[6, 24, -5], [37, 21, 4], [67, 25, -3], [8, 50, 3], [38, 48, -4], [66, 52, 5]],
};
const NOTE_COLORS = ["#FFE27A", "#FFB8C9", "#A8E6FF", "#B9F5C4", "#FFD3A3", "#D9C8FF"];
// screenshot box per layout (cqw/cqh of the frame) that the card is fitted into
const BOX = {
  "ar-wide": { l: 34, t: 15, w: 60, h: 68 },
  "ar-tall": { l: 12, t: 28, w: 68, h: 22 },
  "ar-square": { l: 6, t: 23, w: 88, h: 50 },
};

export function build(brief, ctx) {
  const c = brief.content;
  const fps = brief.render.fps;
  const total = brief.durationSeconds;
  const fixes = c.fixes.slice(0, total < 20 ? 1 : 2);
  const T = timeline(plan(fixes.length), total, fps);
  const [dark, light, accent, accent2 = light] = brief.brand.colors;
  const cls = layoutOf(brief.aspectRatio);
  const { w: FW, h: FH } = ASPECTS[brief.aspectRatio];
  const chores = c.chores.slice(0, total < 20 ? 4 : 6);
  const slots = SLOTS[cls];
  // hook headline: largest size (cqmin) whose wrapped lines fit the block; Inter Black ~0.56 em per char
  const HOOKBOX = { "ar-wide": [80, 46, 9], "ar-tall": [69, 31, 9.6], "ar-square": [86, 29, 7.6] }[cls];
  const fitText = (lines, [w, h, max]) => {
    for (let f = max; f > 3; f -= 0.2) {
      const n = lines.reduce((a, l) => a + Math.ceil((String(l).replace(/<[^>]+>/g, "").length * 0.56 * f) / w), 0);
      if (n * 1.08 * f <= h) return f.toFixed(2);
    }
    return "3.2";
  };
  // board titles (chaos / payoff): [width, height, max] in cqmin
  const TITLEBOX = { "ar-wide": [46, 30, 6.4], "ar-tall": [56, 15, 6.6], "ar-square": [68, 13, 5.8] }[cls];
  const chaosTitleHtml = c.chaosTitle || "Today&rsquo;s <em>to-do</em> list";
  const chaosFont = fitText([chaosTitleHtml.replace(/&rsquo;/g, "'")], TITLEBOX);
  const payFont = fitText([c.payoffTitle || "Meanwhile…"], TITLEBOX);
  const hookFont = (() => {
    const lines = c.hookLines || [brief.hook];
    for (let f = HOOKBOX[2]; f > 3; f -= 0.2) {
      const n = lines.reduce((a, l) => a + Math.ceil((String(l).length * 0.56 * f) / HOOKBOX[0]), 0);
      if (n * 1.04 * f <= HOOKBOX[1]) return f.toFixed(2);
    }
    return "4";
  })();

  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};--accent2:${accent2};}
#root{background:var(--dark);font-family:"ACS Inter";color:#fff;}
.w{display:inline-block;}
.w.accent{color:var(--accent2);}
/* HOOK */
#hook-in{background:radial-gradient(120% 90% at 20% 10%,color-mix(in srgb,var(--accent) 35%,var(--dark)) 0%,var(--dark) 60%);}
#h-time{position:absolute;display:inline-flex;align-items:center;gap:1.2cqmin;font:700 3cqmin "ACS Grotesk";letter-spacing:.06em;padding:1cqmin 2.2cqmin;border-radius:10cqmin;background:rgba(255,255,255,.1);}
#h-time svg{width:3.2cqmin;height:3.2cqmin;}
#h-line{position:absolute;font:900 8.4cqmin/1.02 "ACS Inter";letter-spacing:-.045em;}
.ar-wide #h-time{left:6cqw;top:22cqh;}
.ar-wide #h-line{left:6cqw;top:32cqh;width:46cqw;}
.ar-tall #h-time{left:12cqw;top:13cqh;}
.ar-tall #h-line{left:12cqw;top:19cqh;right:18.5cqw;font-size:9.6cqmin;}
.ar-square #h-time{left:6cqw;top:8cqh;}
.ar-square #h-line{left:6cqw;top:15cqh;right:6cqw;font-size:7.6cqmin;}
#pings{position:absolute;display:flex;flex-direction:column;gap:1.6cqmin;}
.ar-wide #pings{left:58cqw;right:6cqw;top:18cqh;}
.ar-tall #pings{left:12cqw;right:18.5cqw;top:37cqh;gap:1.2cqmin;}
.ar-square #pings{left:30cqw;right:6cqw;top:46cqh;}
.ping{display:flex;align-items:center;gap:2cqmin;background:#fff;color:#14161C;border-radius:2.2cqmin;padding:1.8cqmin 2.4cqmin;box-shadow:0 1.6cqmin 4cqmin rgba(0,0,0,.35);font:600 3.2cqmin/1.2 "ACS Inter";}
.ar-tall .ping{font-size:3.4cqmin;padding:1.6cqmin 2.2cqmin;}
.ping .p-ico{flex:none;width:6cqmin;height:6cqmin;border-radius:1.6cqmin;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;}
.ping .p-ico svg{width:3.6cqmin;height:3.6cqmin;}
.ping b{display:block;font:800 2.4cqmin "ACS Grotesk";letter-spacing:.08em;text-transform:uppercase;color:#6B7280;margin-bottom:.4cqmin;}
.ping .p-dot{margin-left:auto;flex:none;width:2.2cqmin;height:2.2cqmin;border-radius:50%;background:#EF4444;}
/* CHAOS + PAYOFF board */
.board{background:var(--light);color:#14161C;}
.board::before{content:"";position:absolute;inset:0;background-image:radial-gradient(rgba(20,22,28,.12) .25cqmin,transparent .3cqmin);background-size:3.6cqmin 3.6cqmin;}
.b-title{position:absolute;font:900 6.4cqmin/1.05 "ACS Inter";letter-spacing:-.04em;}
.b-title em{font:italic 500 1em "ACS Serif";color:var(--accent);}
.ar-wide .b-title{left:6cqw;top:24cqh;width:26cqw;}
.ar-tall .b-title{left:12cqw;top:13cqh;right:32cqw;font-size:6.6cqmin;}
.ar-square .b-title{left:6cqw;top:7cqh;right:26cqw;font-size:5.8cqmin;}
#clock{position:absolute;}
.ar-wide #clock{left:6cqw;top:56cqh;width:15cqmin;height:15cqmin;}
.ar-tall #clock{left:64cqw;top:12cqh;width:13cqmin;height:13cqmin;}
.ar-square #clock{right:7cqw;top:7cqh;width:12cqmin;height:12cqmin;}
#c-notes,#p-notes{position:absolute;inset:0;}
.note-pos{position:absolute;}
.ar-wide .note-pos{width:18cqw;}
.ar-tall .note-pos{width:32cqw;}
.ar-square .note-pos{width:27cqw;}
.note{position:relative;padding:2.6cqmin 2.4cqmin 3cqmin;font:700 3.3cqmin/1.22 "ACS Manrope";color:#1E1E1E;box-shadow:0 1.4cqmin 3cqmin rgba(20,22,28,.22);border-radius:.6cqmin;}
.ar-tall .note{font-size:3.6cqmin;}
.note::before{content:"";position:absolute;left:38%;top:-1.4cqmin;width:24%;height:2.8cqmin;background:rgba(255,255,255,.55);border-radius:.4cqmin;}
.stamp{position:absolute;inset:auto -1cqmin -1.6cqmin auto;display:inline-flex;align-items:center;gap:.8cqmin;font:900 2.7cqmin "ACS Grotesk";letter-spacing:.08em;color:#0E9F5A;border:.5cqmin solid #0E9F5A;border-radius:1cqmin;padding:.6cqmin 1.4cqmin;background:rgba(255,255,255,.92);}
.stamp svg{width:2.8cqmin;height:2.8cqmin;}
.strike{position:absolute;left:8%;right:8%;top:50%;height:.5cqmin;background:#0E9F5A;border-radius:.3cqmin;}
/* FLIP */
#flip-in{background:var(--accent);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6cqmin;text-align:center;}
.ar-tall #flip-in{padding:12cqh 18.5cqw 42cqh 12cqw;}
#f-line{font:900 8cqmin/1.04 "ACS Inter";letter-spacing:-.045em;max-width:84cqw;}
.ar-tall #f-line{font-size:9cqmin;}
#switch{display:flex;align-items:center;gap:3cqmin;font:800 4cqmin "ACS Grotesk";letter-spacing:.02em;}
.ar-tall #switch{font-size:4.2cqmin;gap:2.4cqmin;}
#sw-track{position:relative;width:20cqmin;height:10cqmin;border-radius:10cqmin;background:rgba(0,0,0,.3);}
#sw-fill{position:absolute;inset:0;border-radius:10cqmin;background:#14D37A;opacity:0;}
#sw-knob{position:absolute;left:1cqmin;top:1cqmin;width:8cqmin;height:8cqmin;border-radius:50%;background:#fff;box-shadow:0 .8cqmin 2cqmin rgba(0,0,0,.3);}
#sw-off{opacity:1;}
#sw-on{opacity:.45;}
#f-burst{position:absolute;left:50%;top:50%;width:10cqmin;height:10cqmin;margin:-5cqmin 0 0 -5cqmin;border-radius:50%;border:1cqmin solid rgba(255,255,255,.7);opacity:0;}
/* FIX */
.fix-in{background:var(--light);color:#14161C;}
.fx-head{position:absolute;display:flex;flex-direction:column;gap:1.4cqmin;}
.fx-kick{display:inline-flex;align-items:center;gap:1cqmin;font:800 2.6cqmin "ACS Grotesk";letter-spacing:.12em;text-transform:uppercase;color:var(--accent);}
.fx-kick svg{width:3cqmin;height:3cqmin;}
.fx-title{font:900 5.4cqmin/1.06 "ACS Inter";letter-spacing:-.035em;}
.ar-wide .fx-head{left:6cqw;top:24cqh;width:25cqw;}
.ar-wide .fx-title{font-size:4.6cqmin;}
.ar-tall .fx-head{left:12cqw;top:12.5cqh;right:18.5cqw;}
.ar-tall .fx-title{font-size:5.6cqmin;}
.ar-square .fx-head{left:6cqw;top:6cqh;right:6cqw;}
.ar-square .fx-title{font-size:4.8cqmin;}
.fx-card-pos{position:absolute;}
.fx-card{position:relative;width:100%;height:100%;border-radius:1.8cqmin;background:#fff;box-shadow:0 2.4cqmin 6cqmin rgba(20,22,28,.18),0 0 0 .3cqmin rgba(20,22,28,.06);}
.fx-crop{position:absolute;inset:0;overflow:hidden;border-radius:1.8cqmin;}
.fx-crop img{position:absolute;display:block;}
.pin{position:absolute;width:6cqmin;height:6cqmin;margin:-3cqmin 0 0 -3cqmin;border-radius:50%;background:var(--accent);color:#fff;font:900 3cqmin/6cqmin "ACS Inter";text-align:center;box-shadow:0 0 0 .7cqmin #fff,0 1cqmin 2.4cqmin rgba(0,0,0,.3);}
.ring{opacity:0;position:absolute;width:6cqmin;height:6cqmin;margin:-3cqmin 0 0 -3cqmin;border-radius:50%;border:.6cqmin solid var(--accent);}
.steps{position:absolute;height:7cqmin;display:flex;justify-content:center;z-index:3;}
.step{position:absolute;top:0;display:inline-flex;align-items:center;gap:1.4cqmin;white-space:nowrap;background:#14161C;color:#fff;font:700 3.2cqmin "ACS Inter";padding:1.5cqmin 2.6cqmin;border-radius:10cqmin;box-shadow:0 1cqmin 3cqmin rgba(0,0,0,.25);}
.ar-tall .step{font-size:3.4cqmin;}
.step i{font-style:normal;display:inline-flex;align-items:center;justify-content:center;width:4.4cqmin;height:4.4cqmin;border-radius:50%;background:var(--accent);font:900 2.6cqmin "ACS Inter";}
/* CTA */
#cta-in{background:var(--dark);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3.4cqmin;text-align:center;padding:0 8cqw;}
#cta-name{font:900 8cqmin "ACS Inter";letter-spacing:-.05em;}
#cta-line{font:900 6.6cqmin/1.06 "ACS Inter";letter-spacing:-.04em;max-width:84cqw;}
.ar-tall #cta-line{max-width:70cqw;}
#cta-line .w.accent{color:var(--accent2);}
#cta-btn{display:inline-flex;align-items:center;gap:1.6cqmin;background:var(--accent);color:#fff;font:900 4cqmin "ACS Inter";padding:2.6cqmin 5.4cqmin;border-radius:10cqmin;}
#cta-btn svg{width:3.6cqmin;height:3.6cqmin;}
#cta-url{font:700 3.2cqmin "ACS Inter";opacity:.85;}
#cta .demo-note{color:#fff;}
${CAPTION_CSS}
.ar-wide .caption{bottom:var(--cap-bottom,7cqh);}
.ar-square .caption{bottom:var(--cap-bottom,5cqh);}`;

  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;
  const pingIcons = ["mail", "bell", "users", "mail", "bell"];
  const pings = (c.pings || []).slice(0, cls === "ar-tall" ? 3 : 4).map((p, i) =>
    `<div class="ping" id="pg-${i}"><span class="p-ico">${icon(pingIcons[i % pingIcons.length], "")}</span><span><b>${esc(p.from || "Notification")}</b>${esc(p.text || p)}</span><span class="p-dot"></span></div>`).join("");
  const noteEls = (prefix, stamped) => chores.map((t, i) => {
    const [l, tp] = slots[i % slots.length];
    return `<div class="note-pos" style="left:${l}cqw;top:${tp}cqh"><div class="note" id="${prefix}-${i}" style="background:${NOTE_COLORS[i % NOTE_COLORS.length]}">${esc(t)}${stamped ? `<span class="strike" id="${prefix}s-${i}"></span><span class="stamp" id="${prefix}t-${i}">${icon("check", "")}AUTOMATED</span>` : ""}</div></div>`;
  }).join("");
  const clock = `<svg id="clock" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="#fff" stroke="#14161C" stroke-width="5"/>${Array.from({ length: 12 }, (_, k) => { const a = (k * Math.PI) / 6; return `<line x1="${50 + 36 * Math.sin(a)}" y1="${50 - 36 * Math.cos(a)}" x2="${50 + 41 * Math.sin(a)}" y2="${50 - 41 * Math.cos(a)}" stroke="#14161C" stroke-width="3"/>`; }).join("")}<g id="hand-h"><line x1="50" y1="50" x2="50" y2="28" stroke="#14161C" stroke-width="6" stroke-linecap="round"/></g><g id="hand-m"><line x1="50" y1="50" x2="50" y2="16" stroke="#EF4444" stroke-width="4" stroke-linecap="round"/></g><circle cx="50" cy="50" r="5" fill="#14161C"/></svg>`;

  // screenshot cards, fitted into the layout box keeping the crop's aspect ratio
  const box = BOX[cls];
  const PANS = [];
  const fixEls = fixes.map((f, i) => {
    const src = ctx.media[f.screen];
    const sz = ctx.sizes[f.screen] || { w: 16, h: 10 };
    const [cx, cy, cw, ch] = f.crop || [0, 0, 1, 1];
    const ratio = (cw * sz.w) / (ch * sz.h);
    const boxW = (box.w / 100) * FW, boxH = (box.h / 100) * FH;
    let wPx = Math.min(boxW, boxH * ratio), hPx = wPx / ratio;
    // a very wide screen in a tall frame would shrink to a sliver: show it large, bleeding off the
    // frame, and pan to each step instead
    const bleed = hPx < 0.55 * boxH;
    if (bleed) { hPx = 0.85 * boxH; wPx = hPx * ratio; }
    const left = bleed ? (box.l / 100) * FW : (box.l / 100) * FW + (boxW - wPx) / 2, top = (box.t / 100) * FH + (boxH - hPx) / 2;
    const pos = `left:${((100 * left) / FW).toFixed(3)}cqw;top:${((100 * top) / FH).toFixed(3)}cqh;width:${((100 * wPx) / FW).toFixed(3)}cqw;height:${((100 * hPx) / FH).toFixed(3)}cqh`;
    const stepsPos = `left:${box.l}cqw;width:${box.w}cqw;top:calc(${((100 * (top + hPx)) / FH).toFixed(3)}cqh - 3.4cqmin)`;
    const pans = (f.steps || []).map((st) => {
      if (!bleed) return 0;
      const pinX = left + ((st.x - cx) / cw) * wPx, centre = (box.l / 100) * FW + boxW / 2;
      return +((100 * Math.min(0, Math.max(centre - pinX, (box.l / 100) * FW + boxW - (left + wPx)))) / FW).toFixed(3);
    });
    PANS.push(pans);
    const img = `width:${(100 / cw).toFixed(3)}%;height:${(100 / ch).toFixed(3)}%;left:${((-100 * cx) / cw).toFixed(3)}%;top:${((-100 * cy) / ch).toFixed(3)}%`;
    const steps = f.steps || [];
    const pins = steps.map((s, k) => {
      const px = (100 * (s.x - cx)) / cw, py = (100 * (s.y - cy)) / ch;
      return `<div class="ring" id="rg-${i}-${k}" style="left:${px.toFixed(2)}%;top:${py.toFixed(2)}%"></div><div class="pin" id="pn-${i}-${k}" style="left:${px.toFixed(2)}%;top:${py.toFixed(2)}%">${k + 1}</div>`;
    }).join("");
    const chips = steps.map((s, k) => `<div class="step" id="st-${i}-${k}"><i>${k + 1}</i>${esc(s.label)}</div>`).join("");
    return `<section id="fix${i}" class="clip scene" ${sc(`fix${i}`)} data-track-index="1" style="z-index:2"><div class="inner fix-in" id="fx-${i}">
        <div class="fx-head" id="fh-${i}"><div class="fx-kick">${icon("bolt", "")}${esc(f.kicker || "Inside Systeme.io")}</div><div class="fx-title">${esc(f.title)}</div></div>
        <div class="fx-card-pos" id="fp-${i}" style="${pos}"><div class="fx-card" id="fc-${i}" data-layout-allow-overlap><div class="fx-crop"><img id="fi-${i}" src="${esc(src)}" alt="${esc(f.title)} screen" style="${img}"/></div>${pins}</div></div>
        <div class="steps" style="${stepsPos}">${chips}</div>
      </div></section>`;
  }).join("\n      ");

  const body = `
      <section id="hook" class="clip scene" ${sc("hook")} data-track-index="1" style="z-index:2"><div class="inner" id="hook-in">
        ${c.hookTime ? `<div id="h-time">${icon("clock", "")}${esc(c.hookTime)}</div>` : ""}
        <div id="h-line" style="font-size:${hookFont}cqmin">${(c.hookLines || [brief.hook]).map((l) => `<div class="hl">${words(l, c.hookAccent)}</div>`).join("")}</div>
        <div id="pings">${pings}</div>
      </div></section>
      <section id="chaos" class="clip scene" ${sc("chaos")} data-track-index="1" style="z-index:2"><div class="inner board" id="chaos-in">
        <div class="b-title" id="c-title" style="font-size:${chaosFont}cqmin">${chaosTitleHtml}</div>
        ${clock}
        <div id="c-notes" data-layout-allow-overlap>${noteEls("cn", false)}</div>
      </div></section>
      <section id="flip" class="clip scene" ${sc("flip")} data-track-index="1" style="z-index:2"><div class="inner" id="flip-in">
        <div id="f-burst" data-layout-ignore></div>
        <div id="f-line">${words(c.flipLine || "What if it ran itself?", c.flipAccent)}</div>
        <div id="switch"><span id="sw-off">Manual</span><div id="sw-track"><div id="sw-fill"></div><div id="sw-knob"></div></div><span id="sw-on">Automatic</span></div>
      </div></section>
      ${fixEls}
      <section id="pay" class="clip scene" ${sc("pay")} data-track-index="1" style="z-index:2"><div class="inner board" id="pay-in">
        <div class="b-title" id="p-title" style="font-size:${payFont}cqmin">${esc(c.payoffTitle || "Meanwhile…")}</div>
        <div id="p-notes" data-layout-allow-overlap>${noteEls("py", true)}</div>
      </div></section>
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:8"><div class="inner" id="cta-in">
        ${ctx.logo ? `<img id="cta-logo" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" style="height:9cqmin"/>` : `<div id="cta-name">${esc(brief.brand.name)}</div>`}
        <div id="cta-line">${words(c.benefitLine || brief.hook, c.benefitAccent)}</div>
        <div id="cta-btn"><span data-var-text="ctaText">${esc(brief.cta.text)}</span>${icon("arrow", "")}</div>
        ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
        ${noteHtml(brief, "Fictional demo product and data")}
      </div></section>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, total)}`;

  const S = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.start]));
  const E = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.end]));
  const fixMeta = fixes.map((f) => (f.steps || []).length);
  const rots = chores.map((_, i) => slots[i % slots.length][2]);
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, NF = ${JSON.stringify(fixMeta)}, ROT = ${JSON.stringify(rots)}, PANS = ${JSON.stringify(PANS)};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      const NP = document.querySelectorAll(".ping").length, NN = ROT.length;
      // HOOK: headline words pop, notifications drop in one after another and keep piling
      tl.fromTo("#h-line .w", { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.32, stagger: 0.07, ease: "back.out(2)" }, S.hook + 0.05);
      if (document.querySelector("#h-time")) tl.fromTo("#h-time", { opacity: 0, x: -4 * M }, { opacity: 1, x: 0, duration: 0.4, ease: "expo.out" }, S.hook);
      const ps = Math.max(0.28, (E.hook - S.hook - 0.9) / Math.max(1, NP));
      for (let i = 0; i < NP; i++) {
        tl.fromTo("#pg-" + i, { opacity: 0, y: -8 * M, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.42, ease: "back.out(1.8)" }, S.hook + 0.5 + i * ps);
      }
      tl.fromTo("#pings", { rotation: 0 }, { rotation: -1.5, duration: E.hook - S.hook - 0.5, ease: "sine.inOut" }, S.hook + 0.5);
      // CHAOS: notes slap on, the clock races, the board starts to shake
      tl.fromTo("#c-title", { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.45, ease: "expo.out" }, S.chaos + 0.05);
      const cd = E.chaos - S.chaos, ns = Math.min(0.6, (cd - 1.6) / NN);
      for (let i = 0; i < NN; i++) {
        tl.fromTo("#cn-" + i, { opacity: 0, scale: 1.6, rotation: ROT[i] + (i % 2 ? 14 : -14) }, { opacity: 1, scale: 1, rotation: ROT[i], duration: 0.3, ease: "power4.out" }, S.chaos + 0.35 + i * ns);
      }
      tl.fromTo("#clock", { scale: 0, rotation: -40 }, { scale: 1, rotation: 0, duration: 0.5, ease: "back.out(2)" }, S.chaos + 0.2);
      tl.fromTo("#hand-m", { rotation: 0 }, { rotation: 360 * 6, svgOrigin: "50 50", duration: cd - 0.3, ease: "power2.in" }, S.chaos + 0.3);
      tl.fromTo("#hand-h", { rotation: 0 }, { rotation: 180, svgOrigin: "50 50", duration: cd - 0.3, ease: "power2.in" }, S.chaos + 0.3);
      tl.to("#c-notes", { keyframes: [{ x: -1.2 * M }, { x: 1.2 * M }, { x: -1 * M }, { x: 1 * M }, { x: -0.6 * M }, { x: 0 }], duration: 0.6, ease: "none" }, E.chaos - 0.75);
      // FLIP: question, then the switch snaps to Automatic with a burst
      const fd = E.flip - S.flip;
      tl.fromTo("#f-line .w", { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.3, stagger: 0.05, ease: "back.out(2)" }, S.flip + 0.05);
      tl.fromTo("#switch", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(2)" }, S.flip + 0.2);
      const flipAt = S.flip + Math.min(1.0, fd * 0.5);
      tl.fromTo("#sw-knob", { x: 0 }, { x: 10 * M, duration: 0.28, ease: "back.out(2.5)" }, flipAt);
      tl.fromTo("#sw-fill", { opacity: 0 }, { opacity: 1, duration: 0.2 }, flipAt);
      tl.fromTo("#sw-off", { opacity: 1 }, { opacity: 0.45, duration: 0.2 }, flipAt);
      tl.fromTo("#sw-on", { opacity: 0.45 }, { opacity: 1, duration: 0.2 }, flipAt);
      tl.fromTo("#f-burst", { opacity: 0.9, scale: 1 }, { opacity: 0, scale: 14, duration: 0.6, ease: "expo.out" }, flipAt + 0.05);
      // FIX: card lifts in, then each step: pin pops, ring pulses, its label swaps in
      for (let i = 0; i < NF.length; i++) {
        const s = S["fix" + i], e = E["fix" + i], d = e - s, n = NF[i];
        tl.fromTo("#fh-" + i, { opacity: 0, x: -4 * M }, { opacity: 1, x: 0, duration: 0.45, ease: "expo.out" }, s + 0.05);
        tl.fromTo("#fc-" + i, { opacity: 0, y: 8 * M, rotation: 2 }, { opacity: 1, y: 0, rotation: 0, duration: 0.6, ease: "expo.out" }, s + 0.1);
        tl.fromTo("#fi-" + i, { scale: 1.06 }, { scale: 1, duration: d, ease: "power1.out" }, s);
        const t0 = s + 0.75, span = (d - 1.1) / Math.max(1, n);
        const pan = PANS[i] || [];
        if (pan.some((v) => v !== 0)) {
          tl.fromTo("#fp-" + i, { x: pan[0] * W }, { x: pan[0] * W, duration: 0.01 }, s);
          for (let k = 1; k < n; k++) tl.fromTo("#fp-" + i, { x: pan[k - 1] * W }, { x: pan[k] * W, duration: 0.55, ease: "power2.inOut", immediateRender: false }, t0 + k * span - 0.35);
        }
        for (let k = 0; k < n; k++) {
          const at = t0 + k * span;
          tl.fromTo("#pn-" + i + "-" + k, { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(3)" }, at);
          tl.fromTo("#rg-" + i + "-" + k, { scale: 1, opacity: 0.9 }, { scale: 2.6, opacity: 0, duration: 0.8, ease: "power2.out", immediateRender: false }, at + 0.05);
          tl.fromTo("#st-" + i + "-" + k, { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.3, ease: "back.out(2)" }, at);
          if (k < n - 1) tl.to("#st-" + i + "-" + k, { opacity: 0, duration: 0.15 }, at + span - 0.05);
        }
      }
      // PAYOFF: the same notes, each crossed off and stamped AUTOMATED
      const pd = E.pay - S.pay;
      tl.fromTo("#p-title", { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.45, ease: "expo.out" }, S.pay + 0.05);
      tl.fromTo("#p-notes .note", { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.3, stagger: 0.05, ease: "expo.out" }, S.pay + 0.1);
      for (let i = 0; i < NN; i++) tl.fromTo("#py-" + i, { rotation: ROT[i] }, { rotation: ROT[i], duration: 0.01 }, S.pay);
      const ss = Math.min(0.35, (pd - 1.2) / NN);
      for (let i = 0; i < NN; i++) {
        const at = S.pay + 0.55 + i * ss;
        tl.fromTo("#pys-" + i, { scaleX: 0 }, { scaleX: 1, transformOrigin: "0 50%", duration: 0.22, ease: "power2.out" }, at);
        tl.fromTo("#pyt-" + i, { opacity: 0, scale: 2.2, rotation: -18 }, { opacity: 1, scale: 1, rotation: -8, duration: 0.25, ease: "power4.out" }, at + 0.08);
      }
      // CTA
      tl.fromTo("#cta-in > :first-child", { scale: 1.5, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: "power4.out" }, S.cta + 0.05);
      tl.fromTo("#cta-line .w", { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.35, stagger: 0.05, ease: "expo.out" }, S.cta + 0.3);
      tl.fromTo("#cta-btn", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(2)" }, S.cta + 0.75);
      tl.fromTo("#cta-btn", { scale: 1 }, { scale: 1.06, duration: 0.5, repeat: 3, yoyo: true, ease: "sine.inOut", immediateRender: false }, S.cta + 1.35);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 0.85, duration: 0.35 }, S.cta + 0.9);
      if (document.querySelector("#cta .demo-note")) tl.fromTo("#cta .demo-note", { opacity: 0 }, { opacity: 0.85, duration: 0.35 }, S.cta + 0.2);`;

  const variables = [
    { id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text },
    ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : []),
  ];
  return { html: documentHtml({ title: `${brief.brand.name} — story ad`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: dark }), timeline: T };
}
