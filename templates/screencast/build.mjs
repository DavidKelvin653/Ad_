// "Screencast" ad: turns a raw screen recording (or a set of screenshots) into a polished product
// video — the edit a motion designer would do by hand in Screen Studio / After Effects:
//   intro – headline over an animated mesh, the device frame rises in tilted, showing the first frame
//   demo  – the recording, auto-edited: idle stretches fast-forwarded (with a "2×" chip), smart zoom
//           and pan toward each action, numbered callouts, captions
//   cta   – end card
// Inputs come from adapters/media/analyze.mjs via the brief (content.demo):
//   video:  { kind: "video", screen: <role>, w, h, edl: [{src0,src1,rate,out0,out1,kind}], camera: [{t, box}] }
//   images: { kind: "images", slides: [{ screen: <role>, dur, focus: [[x,y,w,h], ...] }] }
import { esc, icon, words, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf, ASPECTS } from "../shared/base.mjs";

export const meta = { category: "screencast" };

const INTRO = 2.6, CTA = 3.8;
export function plan(demoDur) {
  return [
    { id: "intro", dur: INTRO, label: "Intro" },
    { id: "demo", dur: demoDur, label: "Screen demo" },
    { id: "cta", dur: CTA, label: "CTA" },
  ];
}
/** Seconds of demo a brief of `total` seconds leaves room for. */
export const demoRoom = (total) => Math.max(3, total - INTRO - CTA);

export function build(brief, ctx) {
  const c = brief.content;
  const d = c.demo;
  const fps = brief.render.fps;
  const total = brief.durationSeconds;
  const T = timeline(plan(demoRoom(total)), total, fps);
  const [dark, light, accent, accent2 = light] = brief.brand.colors;
  const cls = layoutOf(brief.aspectRatio);
  const { w: FW, h: FH } = ASPECTS[brief.aspectRatio];

  // ── geometry (px at full resolution; converted to % so previews scale) ──
  const sizeOf = (role) => ctx.sizes[role] || (d.w ? { w: d.w, h: d.h } : { w: 16, h: 10 });
  const srcSize = d.kind === "video" ? { w: d.w, h: d.h } : sizeOf(d.slides[0].screen);
  const aspect = srcSize.w / srcSize.h;
  const frame = c.frame || (aspect < 0.8 ? "phone" : "browser");
  const barH = frame === "browser" ? 0.042 : frame === "window" ? 0.03 : 0; // of stage width
  const bezel = frame === "phone" ? 0.045 : 0;
  const maxW = { "ar-wide": 0.8, "ar-tall": 0.9, "ar-square": 0.86 }[cls] * FW;
  const maxH = { "ar-wide": 0.8, "ar-tall": 0.44, "ar-square": 0.64 }[cls] * FH;
  let stageW = maxW;
  const stageHOf = (sw) => sw * (1 - 2 * bezel) / aspect + sw * (barH + 2 * bezel);
  if (stageHOf(stageW) > maxH) stageW = maxW * (maxH / stageHOf(stageW));
  const stageH = stageHOf(stageW);
  const centreY = { "ar-wide": 0.5, "ar-tall": 0.42, "ar-square": 0.52 }[cls] * FH;
  const sx = (FW - stageW) / 2, sy = centreY - stageH / 2;
  const vx = sx + stageW * bezel, vy = sy + stageW * (barH + bezel), vw = stageW * (1 - 2 * bezel), vh = vw / aspect;
  const maxZoom = { "ar-wide": 2.2, "ar-tall": 2.8, "ar-square": 2.4 }[cls];
  const view = { w: FW * (cls === "ar-tall" ? 0.92 : 0.86), h: FH * (cls === "ar-tall" ? 0.5 : 0.74), cy: centreY };
  // camera: scale + translate on #cam (origin top-left of the frame) that brings `box` to the focus point
  const cam = (box) => {
    if (!box) return { x: 0, y: 0, s: 1 };
    const [bx, by, bw, bh] = box;
    const rw = Math.max(bw, 0.08) * vw, rh = Math.max(bh, 0.08) * vh;
    const s = Math.max(1, Math.min(maxZoom, view.w / (rw * 1.25), view.h / (rh * 1.25)));
    const cx = vx + (bx + bw / 2) * vw, cy = vy + (by + bh / 2) * vh;
    let x = FW / 2 - s * cx, y = view.cy - s * cy;
    // never pull the frame's edge into view once it is wider/taller than the canvas
    if (s * stageW >= FW) x = Math.min(-s * sx, Math.max(FW - s * (sx + stageW), x));
    else x = Math.min(FW - s * (sx + stageW) - FW * 0.02, Math.max(-s * sx + FW * 0.02, x));
    if (s * stageH >= FH) y = Math.min(-s * sy, Math.max(FH - s * (sy + stageH), y));
    return { x: +(100 * x / FW).toFixed(3), y: +(100 * y / FH).toFixed(3), s: +s.toFixed(3) };
  };
  const pct = (v, of) => +(100 * v / of).toFixed(3);

  // ── demo media ──
  const S0 = T.demo.start, demoEnd = T.demo.end;
  let screenEls = "", camKeys = [], speedSegs = [], slideTimes = [];
  if (d.kind === "video") {
    const src = ctx.media[d.screen];
    let outEnd = 0;
    d.edl.forEach((g, i) => {
      const start = S0 + g.out0, dur = Math.min(g.out1, demoEnd - S0) - g.out0;
      if (dur <= 0.04) return;
      outEnd = g.out0 + dur;
      screenEls += `<video id="v-${i}" class="clip scr" src="${esc(src)}" data-start="${start.toFixed(3)}" data-duration="${dur.toFixed(3)}" data-media-start="${g.src0.toFixed(3)}" data-playback-rate="${g.rate}" data-track-index="3" muted playsinline></video>`;
      if (g.rate >= 1.4) speedSegs.push({ t0: g.out0, t1: g.out0 + dur, rate: g.rate });
    });
    // a recording shorter than its slot holds on its last frame instead of going blank
    if (ctx.media.endFrame && outEnd < demoEnd - S0 - 0.05) screenEls += `<img class="clip scr" id="v-hold" src="${esc(ctx.media.endFrame)}" alt="" data-start="${(S0 + outEnd).toFixed(3)}" data-duration="${(demoEnd - S0 - outEnd).toFixed(3)}" data-track-index="3"/>`;
    camKeys = (d.camera || []).filter((k) => k.t < demoEnd - S0 - 0.6).map((k) => ({ t: k.t, ...cam(k.box) }));
  } else {
    // screenshots: each slide gets a slow push toward its busiest regions, cross-dissolving to the next
    let t = 0;
    const room = demoEnd - S0, weights = d.slides.map((sl) => sl.dur || 1), sum = weights.reduce((a, b) => a + b, 0);
    d.slides.forEach((sl, i) => {
      const dur = (room * weights[i]) / sum;
      slideTimes.push({ t0: t, t1: t + dur });
      screenEls += `<img class="scr" id="sl-${i}" src="${esc(ctx.media[sl.screen])}" alt="${esc(sl.alt || "screen " + (i + 1))}" style="opacity:${i ? 0 : 1}"/>`;
      camKeys.push({ t: t + (i ? 0.1 : 0), ...cam(null) });
      (sl.focus || []).slice(0, 2).forEach((b, k, arr) => camKeys.push({ t: t + (dur * (k + 1)) / (arr.length + 1.4), ...cam(b) }));
      t += dur;
    });
  }
  if (!camKeys.length || camKeys[0].t > 0) camKeys.unshift({ t: 0, x: 0, y: 0, s: 1 });
  const poster = ctx.media.poster || (d.kind === "images" ? ctx.media[d.slides[0].screen] : null);

  const callouts = (c.callouts || []).filter((k) => k.at < demoEnd - S0 - 0.5);
  // click ripples inside the screen (they scale with the zoom), at moments that survive the edit
  const ripples = (c.ripples || []).filter((r) => r.t < demoEnd - S0 - 0.6);
  const rippleEls = ripples.map((r, i) => `<div class="ripple" id="rp-${i}" style="left:${(100 * r.x).toFixed(2)}%;top:${(100 * r.y).toFixed(2)}%"></div>`).join("");
  // privacy: blurred patches over source regions (emails, customer names); they live inside the screen,
  // so they move and scale with every zoom
  const redact = (c.redact || []).map((b, i) => `<div class="redact" id="rd-${i}" style="left:${(100 * b[0]).toFixed(2)}%;top:${(100 * b[1]).toFixed(2)}%;width:${(100 * b[2]).toFixed(2)}%;height:${(100 * b[3]).toFixed(2)}%"></div>`).join("");
  const bg = c.background || "mesh";

  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};--accent2:${accent2};}
#root{background:var(--dark);font-family:"ACS Inter";color:#fff;overflow:hidden;}
.w{display:inline-block;}
.w.accent{color:var(--accent2);}
/* background (untimed, whole film) */
#bg{position:absolute;inset:0;background:${bg === "light" ? "var(--light)" : "var(--dark)"};overflow:hidden;}
.blob{position:absolute;width:70cqmax;height:70cqmax;border-radius:50%;filter:blur(9cqmax);opacity:${bg === "light" ? 0.35 : 0.55};}
#b1{left:-20cqmax;top:-25cqmax;background:var(--accent);}
#b2{right:-25cqmax;bottom:-30cqmax;background:var(--accent2);}
#b3{left:30cqw;top:40cqh;width:45cqmax;height:45cqmax;background:color-mix(in srgb,var(--accent) 50%,#fff);opacity:${bg === "light" ? 0.2 : 0.22};}
#grain{position:absolute;inset:0;opacity:.06;background-image:radial-gradient(rgba(255,255,255,.9) .12cqmin,transparent .14cqmin);background-size:1.1cqmin 1.1cqmin;}
/* stage: #lift (intro rise + tilt) > #cam (smart zoom) > #stage (device frame) */
#persp{position:absolute;inset:0;perspective:180cqmin;}
#lift,#cam{position:absolute;inset:0;transform-origin:50% 50%;}
#cam{transform-origin:0 0;}
#stage{position:absolute;left:${pct(sx, FW)}cqw;top:${pct(sy, FH)}cqh;width:${pct(stageW, FW)}cqw;height:${pct(stageH, FH)}cqh;border-radius:${frame === "phone" ? 7 : 1.6}cqmin;background:${frame === "phone" ? "#0B0C10" : "#fff"};box-shadow:0 0 0 .25cqmin rgba(255,255,255,.12),0 4cqmin 10cqmin rgba(0,0,0,.45),0 1cqmin 3cqmin rgba(0,0,0,.3);overflow:hidden;}
#bar{position:absolute;left:0;right:0;top:0;height:${pct(stageW * barH, FH)}cqh;background:#F3F4F6;border-bottom:1px solid #E5E7EB;display:flex;align-items:center;gap:1cqmin;padding:0 1.6cqmin;}
#bar i{width:1.2cqmin;height:1.2cqmin;border-radius:50%;background:#FF5F57;}
#bar i:nth-child(2){background:#FEBC2E;}#bar i:nth-child(3){background:#28C840;}
#url{margin-left:2cqmin;flex:1;max-width:50%;height:58%;border-radius:1cqmin;background:#fff;border:1px solid #E5E7EB;color:#6B7280;font:500 1.5cqmin "ACS Inter";display:flex;align-items:center;padding:0 1.4cqmin;}
#screen{position:absolute;left:${pct(vx - sx, stageW)}%;top:${pct(vy - sy, stageH)}%;width:${pct(vw, stageW)}%;height:${pct(vh, stageH)}%;overflow:hidden;background:#fff;border-radius:${frame === "phone" ? 5 : 0}cqmin;}
.scr,#poster{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;}
.ripple{position:absolute;z-index:6;width:4cqmin;height:4cqmin;margin:-2cqmin 0 0 -2cqmin;border-radius:50%;border:.5cqmin solid var(--accent);background:color-mix(in srgb,var(--accent) 22%,transparent);opacity:0;}
.redact{position:absolute;z-index:5;backdrop-filter:blur(3cqmin) saturate(.4);-webkit-backdrop-filter:blur(3cqmin);background:rgba(203,213,225,.72);border-radius:.8cqmin;box-shadow:0 0 0 .2cqmin rgba(255,255,255,.6) inset;}
/* intro headline */
#head{position:absolute;text-align:center;font:900 8cqmin/1.04 "ACS Inter";letter-spacing:-.045em;}
.ar-wide #head{left:8cqw;right:8cqw;top:12cqh;font-size:7.4cqmin;}
.ar-tall #head{left:12cqw;right:18.5cqw;top:13cqh;font-size:8.6cqmin;}
.ar-square #head{left:7cqw;right:7cqw;top:7cqh;font-size:6.6cqmin;}
#kick{display:inline-flex;align-items:center;gap:1cqmin;font:800 2.6cqmin "ACS Grotesk";letter-spacing:.14em;text-transform:uppercase;color:var(--accent2);margin-bottom:2cqmin;}
#kick svg{width:3cqmin;height:3cqmin;}
/* callouts + speed chip */
.call{position:absolute;display:inline-flex;align-items:center;gap:1.6cqmin;background:rgba(10,12,18,.82);backdrop-filter:blur(1cqmin);color:#fff;font:700 3.2cqmin "ACS Inter";padding:1.6cqmin 2.8cqmin 1.6cqmin 1.6cqmin;border-radius:10cqmin;box-shadow:0 1.6cqmin 4cqmin rgba(0,0,0,.35);border:.2cqmin solid rgba(255,255,255,.14);white-space:nowrap;}
.call i{font-style:normal;display:inline-flex;align-items:center;justify-content:center;width:5cqmin;height:5cqmin;border-radius:50%;background:var(--accent);font:900 2.8cqmin "ACS Inter";}
.ar-wide .call{left:4cqw;top:6cqh;}
.ar-tall .call{left:12cqw;top:13cqh;font-size:3.6cqmin;}
.ar-square .call{left:5cqw;top:5cqh;}
#speed{position:absolute;display:inline-flex;align-items:center;gap:1cqmin;background:var(--accent);color:#fff;font:900 2.8cqmin "ACS Grotesk";letter-spacing:.06em;padding:1.1cqmin 2cqmin;border-radius:10cqmin;opacity:0;}
#speed svg{width:3cqmin;height:3cqmin;}
.ar-wide #speed{right:4cqw;top:6cqh;}
.ar-tall #speed{right:18.5cqw;top:22cqh;}
.ar-square #speed{right:5cqw;top:5cqh;}
/* CTA */
#cta-in{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3.2cqmin;text-align:center;padding:0 8cqw;background:color-mix(in srgb,var(--dark) 82%,transparent);}
#cta-name{font:900 8cqmin "ACS Inter";letter-spacing:-.05em;}
#cta-line{font:900 6.4cqmin/1.06 "ACS Inter";letter-spacing:-.04em;max-width:84cqw;}
.ar-tall #cta-line{max-width:70cqw;}
#cta-btn{display:inline-flex;align-items:center;gap:1.6cqmin;background:var(--accent);color:#fff;font:900 4cqmin "ACS Inter";padding:2.6cqmin 5.4cqmin;border-radius:10cqmin;}
#cta-btn svg{width:3.6cqmin;height:3.6cqmin;}
#cta-url{font:700 3.2cqmin "ACS Inter";opacity:.85;}
#cta .demo-note{color:#fff;}
${CAPTION_CSS}
.ar-wide .caption{bottom:var(--cap-bottom,4cqh);}
.ar-square .caption{bottom:var(--cap-bottom,4cqh);}`;

  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;
  const head = (c.hookLines || [brief.hook]).map((l) => `<div>${words(l, c.hookAccent)}</div>`).join("");
  const body = `
      <div id="bg" data-layout-ignore><div class="blob" id="b1"></div><div class="blob" id="b2"></div><div class="blob" id="b3"></div><div id="grain"></div></div>
      <div id="persp" data-layout-allow-overlap><div id="lift"><div id="cam"><div id="stage">
        ${frame === "browser" ? `<div id="bar"><i></i><i></i><i></i><div id="url">${esc(c.domain || brief.cta.url || "")}</div></div>` : frame === "window" ? `<div id="bar"><i></i><i></i><i></i></div>` : ""}
        <div id="screen">${poster ? `<img id="poster" src="${esc(poster)}" alt="${esc(brief.brand.name)} screen"/>` : ""}${screenEls}${redact}${rippleEls}</div>
      </div></div></div></div>
      <section id="intro" class="clip scene" ${sc("intro")} data-track-index="1" style="z-index:4"><div class="inner" id="intro-in">
        <div id="head">${c.kicker ? `<div id="kick">${icon("bolt", "")}${esc(c.kicker)}</div>` : ""}${head}</div>
      </div></section>
      ${callouts.map((k, i) => `<div class="clip call" id="co-${i}" data-start="${(S0 + k.at).toFixed(3)}" data-duration="${Math.min(k.hold || 2.6, (callouts[i + 1]?.at ?? demoEnd - S0) - k.at - 0.05).toFixed(3)}" data-track-index="5"><i>${i + 1}</i>${esc(k.text)}</div>`).join("\n      ")}
      <div id="speed" data-layout-ignore>${icon("bolt", "")}<span id="speed-x">FAST-FORWARD</span></div>
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:8"><div class="inner" id="cta-in" data-layout-allow-occlusion>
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
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, CAM = ${JSON.stringify(camKeys)}, SPEED = ${JSON.stringify(speedSegs)}, SLIDES = ${JSON.stringify(slideTimes)}, RIP = ${JSON.stringify(ripples.map((r) => r.t))};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      const total = E.cta;
      // background drifts for the whole film
      tl.fromTo("#b1", { x: 0, y: 0 }, { x: 14 * M, y: 10 * M, duration: total, ease: "sine.inOut" }, 0);
      tl.fromTo("#b2", { x: 0, y: 0 }, { x: -12 * M, y: -8 * M, duration: total, ease: "sine.inOut" }, 0);
      tl.fromTo("#b3", { x: 0, scale: 1 }, { x: -10 * M, scale: 1.3, duration: total, ease: "sine.inOut" }, 0);
      // INTRO: headline pops word by word; the frame rises in tilted, then settles as the demo starts
      tl.fromTo("#head .w", { opacity: 0, y: 3 * M }, { opacity: 1, y: 0, duration: 0.35, stagger: 0.06, ease: "back.out(2)" }, S.intro + 0.1);
      if (document.querySelector("#kick")) tl.fromTo("#kick", { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.4, ease: "expo.out" }, S.intro);
      tl.fromTo("#lift", { y: 46 * H, rotationX: 28, scale: 0.92 }, { y: 30 * H, rotationX: 22, scale: 0.92, duration: E.intro - S.intro - 0.4, ease: "expo.out" }, S.intro + 0.15);
      tl.fromTo("#lift", { y: 30 * H, rotationX: 22, scale: 0.92 }, { y: 0, rotationX: 0, scale: 1, duration: 0.9, ease: "power3.inOut", immediateRender: false }, E.intro - 0.45);
      tl.fromTo("#head", { opacity: 1, y: 0 }, { opacity: 0, y: -4 * M, duration: 0.4, ease: "power2.in" }, E.intro - 0.4);
      // DEMO: smart zoom between camera keys (explicit fromTo chain)
      for (let i = 1; i < CAM.length; i++) {
        const a = CAM[i - 1], b = CAM[i], gap = b.t - a.t;
        tl.fromTo("#cam", { x: a.x * W, y: a.y * H, scale: a.s }, { x: b.x * W, y: b.y * H, scale: b.s, duration: Math.max(0.35, Math.min(0.95, gap - 0.05)), ease: "power3.inOut", immediateRender: false }, S.demo + b.t);
      }
      // slides cross-dissolve
      for (let i = 1; i < SLIDES.length; i++) {
        tl.fromTo("#sl-" + i, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "power1.inOut" }, S.demo + SLIDES[i].t0 - 0.25);
      }
      // click ripples
      RIP.forEach((t, i) => tl.fromTo("#rp-" + i, { opacity: 0.95, scale: 0.4 }, { opacity: 0, scale: 2.6, duration: 0.7, ease: "power2.out", immediateRender: false }, S.demo + t));
      // fast-forward chip while idle time is sped up
      for (const g of SPEED) {
        tl.fromTo("#speed", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.2, ease: "back.out(2)" }, S.demo + g.t0);
        tl.to("#speed", { opacity: 0, duration: 0.2 }, S.demo + g.t1 - 0.2);
      }
      // callouts slide in
      document.querySelectorAll(".call").forEach((el) => {
        const at = parseFloat(el.dataset.start);
        tl.fromTo(el.querySelector("i"), { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(3)" }, at + 0.05);
      });
      // CTA: the frame pulls back and the end card fades over it
      tl.fromTo("#cam", { x: CAM.at(-1).x * W, y: CAM.at(-1).y * H, scale: CAM.at(-1).s }, { x: 0, y: 0, scale: 1, duration: 0.7, ease: "power3.inOut", immediateRender: false }, S.cta - 0.5);
      tl.fromTo("#cta-in", { opacity: 0 }, { opacity: 1, duration: 0.45 }, S.cta);
      tl.fromTo("#cta-in > :first-child", { scale: 1.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.35, ease: "power4.out" }, S.cta + 0.1);
      tl.fromTo("#cta-line .w", { opacity: 0, y: 2 * M }, { opacity: 1, y: 0, duration: 0.35, stagger: 0.05, ease: "expo.out" }, S.cta + 0.35);
      tl.fromTo("#cta-btn", { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(2)" }, S.cta + 0.75);
      tl.fromTo("#cta-btn", { scale: 1 }, { scale: 1.06, duration: 0.5, repeat: 3, yoyo: true, ease: "sine.inOut", immediateRender: false }, S.cta + 1.35);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 0.85, duration: 0.35 }, S.cta + 0.9);
      if (document.querySelector("#cta .demo-note")) tl.fromTo("#cta .demo-note", { opacity: 0 }, { opacity: 0.85, duration: 0.35 }, S.cta + 0.2);`;

  const variables = [
    { id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text },
    ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : []),
  ];
  return { html: documentHtml({ title: `${brief.brand.name} — screencast`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: dark }), timeline: T };
}
