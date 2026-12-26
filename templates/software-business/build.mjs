// Software / business ad from real (supplied) UI screenshots.
// Hook -> pain -> product reveal in a laptop frame -> one camera move per real
// feature (zoom to its region, highlight, cursor, caption) -> benefit + CTA.
import { esc, words, icon, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS, noteHtml, layoutOf } from "../shared/base.mjs";

export const meta = { category: "software-business" };

export function plan(n) {
  return [
    { id: "hook", dur: 3.5, label: "Hook" },
    { id: "pain", dur: 4.5, label: "Pain point" },
    { id: "reveal", dur: 5, label: "Software reveal" },
    ...Array.from({ length: n }, (_, i) => ({ id: `f${i}`, dur: 6, label: `Feature ${i + 1}` })),
    { id: "cta", dur: 5, label: "Benefit and CTA" },
  ];
}

export function build(brief, ctx) {
  const c = brief.content;
  const fps = brief.render.fps;
  const total = brief.durationSeconds;
  const feats = c.features.slice(0, total < 20 ? 1 : 3); // short cuts: one feature, shown properly
  const T = timeline(plan(feats.length), total, fps);
  const [dark, light, accent] = brief.brand.colors;
  const k = total / (18 + 6 * feats.length);
  const cls = layoutOf(brief.aspectRatio);
  const hs = ctx.sizes.hero || { w: 16, h: 10 };
  const ratio = hs.w / hs.h;
  const screens = [{ role: "hero" }, ...feats.map((f) => ({ role: f.screen }))];
  const uniqueRoles = [...new Set(screens.map((s) => s.role))];

  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};}
#root{background:var(--light);font-family:"ACS Inter";color:var(--dark);}
#bg-in{background:radial-gradient(90cqmin 70cqmin at 85% 10%,color-mix(in srgb,var(--accent) 16%,transparent),transparent 70%),radial-gradient(80cqmin 60cqmin at 0% 100%,color-mix(in srgb,var(--accent) 10%,transparent),transparent 70%),var(--light);}
#bg-dots{background-image:radial-gradient(color-mix(in srgb,var(--dark) 14%,transparent) .14cqmin,transparent .2cqmin);background-size:3.2cqmin 3.2cqmin;opacity:.6;}
.accent{color:var(--accent);}
/* hook */
#hook-in{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 7cqw;}
#hk{font:900 11cqmin/1.02 "ACS Inter";letter-spacing:-.045em;}
#hk .accent{font:500 italic 1em "ACS Serif";letter-spacing:-.02em;}
/* pain */
#pain-in{display:flex;align-items:center;justify-content:center;gap:6cqmin;padding:0 7cqw;}
.ar-tall #pain-in,.ar-square #pain-in{flex-direction:column;gap:4cqmin;}
#pain-title{font:800 6.6cqmin/1.05 "ACS Inter";letter-spacing:-.035em;max-width:46cqw;}
.ar-tall #pain-title,.ar-square #pain-title{max-width:none;text-align:center;}
#notes{position:relative;width:62cqmin;height:50cqmin;}
.note{position:absolute;left:0;right:0;top:0;padding:3cqmin;border-radius:2cqmin;background:#fff;box-shadow:0 1.5cqmin 4cqmin rgba(15,23,42,.14);font:600 3.4cqmin/1.25 "ACS Inter";}
.note small{display:block;font:700 2.6cqmin "ACS Grotesk";letter-spacing:.12em;color:#DC2626;margin-bottom:1cqmin;}
/* device */
#cam{position:absolute;left:0;top:0;width:100%;height:100%;transform-origin:0 0;}
#laptop{position:absolute;left:50%;top:50%;}
.ar-wide #laptop{width:74cqw;}
.ar-tall #laptop{width:94cqw;}
.ar-square #laptop{width:88cqw;}
.ar-feed #laptop{width:96cqw;}
#bezel{background:#0b0d12;border-radius:1.6cqmin 1.6cqmin 0 0;padding:1.4cqmin 1.4cqmin 1.8cqmin;box-shadow:0 4cqmin 9cqmin rgba(15,23,42,.28);}
#screen{position:relative;width:100%;aspect-ratio:${ratio.toFixed(5)};overflow:hidden;border-radius:.4cqmin;background:#fff;}
.shot{position:absolute;inset:0;width:100%;height:100%;display:block;}
#base{height:2.2cqmin;margin:0 -6%;background:linear-gradient(180deg,#d6d9e0,#9aa0ab);border-radius:0 0 2cqmin 2cqmin;}
#base::after{content:"";display:block;width:16%;height:40%;margin:0 auto;background:#80868f;border-radius:0 0 1cqmin 1cqmin;}
.hl-step{position:absolute;border:.35cqmin solid var(--accent);border-radius:.8cqmin;background:color-mix(in srgb,var(--accent) 10%,transparent);}
.hl{position:absolute;border:.45cqmin solid var(--accent);border-radius:1cqmin;box-shadow:0 0 0 200cqmax rgba(15,23,42,.38);}
#cursor{position:absolute;width:3cqmin;height:3cqmin;left:0;top:0;color:#0b0d12;filter:drop-shadow(0 .3cqmin .4cqmin rgba(0,0,0,.35));}
/* reveal + feature captions */
#rv-blk{position:absolute;left:0;right:0;top:5cqh;display:flex;align-items:center;justify-content:center;gap:2.4cqmin;}
.ar-tall #rv-blk{top:15cqh;left:10cqw;right:17cqw;flex-direction:column;text-align:center;}
#rv-blk img{height:7cqmin;}
#rv-line{font:800 4.4cqmin "ACS Inter";letter-spacing:-.03em;}
#rv-word{font:800 5.4cqmin "ACS Manrope";letter-spacing:-.035em;color:var(--accent);}
.cap{position:absolute;background:rgba(255,255,255,.94);border-radius:2.4cqmin;padding:3.6cqmin;box-shadow:0 3cqmin 7cqmin rgba(15,23,42,.18);}
.ar-wide .cap{left:5cqw;width:32cqw;top:50%;transform:translateY(-50%);}
.ar-square .cap{left:6cqw;right:6cqw;bottom:6cqh;}
.ar-tall .cap{left:9cqw;right:17cqw;top:14cqh;}
.cap-n{font:700 2.6cqmin "ACS Grotesk";letter-spacing:.14em;color:var(--accent);}
.cap-t{font:800 5.2cqmin/1.05 "ACS Inter";letter-spacing:-.03em;margin-top:1.2cqmin;}
.cap-d{font:400 3cqmin/1.4 "ACS Inter";color:color-mix(in srgb,var(--dark) 72%,transparent);margin-top:1.4cqmin;}
/* cta */
#cta-in{background:var(--dark);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3.6cqmin;text-align:center;padding:0 8cqw;}
#cta-line{font:900 8cqmin/1.04 "ACS Inter";letter-spacing:-.045em;max-width:86cqw;}
#cta-line .accent{font:500 italic 1em "ACS Serif";letter-spacing:-.02em;}
.logo-img{height:8cqmin;}
#cta-logo-wrap{background:#fff;border-radius:2cqmin;padding:1.6cqmin 2.6cqmin;}
.wordmark{font:800 6cqmin "ACS Manrope";letter-spacing:-.035em;color:var(--dark);}
#cta-btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;gap:1.6cqmin;background:var(--accent);color:#fff;font:800 3.6cqmin "ACS Inter";padding:2.3cqmin 4.6cqmin;border-radius:10cqmin;}
#cta-btn svg{width:3.4cqmin;height:3.4cqmin;}
#cta-shine{position:absolute;top:-20%;bottom:-20%;width:30%;left:0;background:linear-gradient(100deg,transparent,rgba(255,255,255,.5),transparent);}
#cta-url{font:500 2.8cqmin "ACS Grotesk";opacity:.8;}
#cta .demo-note{color:#fff;}
.ar-square .caption{top:var(--cap-top-sw,7cqh);bottom:auto;}
.ar-feed .caption{top:6cqh;}
.caps-on.ar-square #rv-blk{top:auto;bottom:6cqh;}
${CAPTION_CSS}`;

  const sc = (id) => `data-start="${T[id].start}" data-duration="${T[id].dur}"`;
  const notes = (c.pain.points || []).slice(0, 4)
    .map((p, i) => `<div class="note" id="note-${i}">${c.pain.stamp ? `<small>${esc(c.pain.stamp)}</small>` : ""}${esc(p)}</div>`).join("");
  const shots = uniqueRoles.map((r) => `<img class="shot" id="shot-${r}" src="${esc(ctx.media[r])}" alt="${esc(r)} screen" />`).join("");
  const box = (cls, id, [x, y, w, h]) => `<div class="${cls}" id="${id}" style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%"></div>`;
  const hls = feats.map((f, i) => box("hl", `hl-${i}`, f.focus) + (f.steps || []).map((st, j) => box("hl-step", `hs-${i}-${j}`, st)).join("")).join("");
  const caps = feats.map((f, i) => `<section id="cap${i}" class="clip scene" ${sc(`f${i}`)} data-track-index="3" style="z-index:6"><div class="cap" id="cap-${i}"><div class="cap-n">FEATURE 0${i + 1}</div><div class="cap-t">${esc(f.title)}</div>${f.text ? `<div class="cap-d">${esc(f.text)}</div>` : ""}</div></section>`).join("\n      ");

  const body = `
      <div id="bg" class="clip layer" data-start="0" data-duration="${total}" data-track-index="0" data-layout-ignore><div class="layer" id="bg-in"></div><div class="layer" id="bg-dots"></div></div>
      <section id="hook" class="clip scene" ${sc("hook")} data-track-index="1" style="z-index:2"><div class="inner" id="hook-in"><div id="hk">${(c.hookLines || [brief.hook]).map((l) => `<div>${words(l, c.hookAccent)}</div>`).join("")}</div></div></section>
      <section id="pain" class="clip scene" ${sc("pain")} data-track-index="1" style="z-index:2"><div class="inner" id="pain-in"><div id="pain-title">${words(c.pain.title, c.pain.accent)}</div><div id="notes">${notes}</div></div></section>
      <div id="device" class="clip layer" data-start="${T.reveal.start}" data-duration="${(total - T.reveal.start - T.cta.dur + 0.6).toFixed(3)}" data-track-index="2" style="z-index:4" data-layout-ignore>
        <div id="cam"><div id="laptop"><div id="bezel"><div id="screen">${shots}${hls}
          <svg id="cursor" viewBox="0 0 24 24"><path d="M4 2l16 10-7 1.5L10 21z" fill="#fff" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg></div></div><div id="base"></div></div></div>
      </div>
      <section id="rv" class="clip scene" ${sc("reveal")} data-track-index="3" style="z-index:6"><div id="rv-blk">${ctx.logo ? `<img src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" />` : ""}${ctx.logo ? "" : `<div id="rv-word">${esc(brief.brand.name)}</div>`}<div id="rv-line">${esc(c.revealLine || brief.brand.name)}</div></div></section>
      ${caps}
      <section id="cta" class="clip scene" ${sc("cta")} data-track-index="1" style="z-index:8"><div class="inner" id="cta-in">
        <div id="cta-line">${words(c.benefitLine || brief.hook, c.benefitAccent)}</div>
        ${ctx.logo ? `<div id="cta-logo-wrap"><img class="logo-img" src="${esc(ctx.logo)}" alt="${esc(brief.brand.name)} logo" /></div>` : `<div id="cta-logo-wrap" class="wordmark">${esc(brief.brand.name)}</div>`}
        <div id="cta-btn"><span data-var-text="ctaText">${esc(brief.cta.text)}</span>${icon("arrow", "")}<i id="cta-shine" data-layout-ignore></i></div>
        ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
        ${noteHtml(brief, "Fictional demo app and sample data")}
      </div></section>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, total)}`;

  const S = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.start]));
  const E = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.end]));
  const F = feats.map((f) => ({ role: f.screen, focus: f.focus, click: f.click || null, steps: f.steps || [] }));
  const revealClick = c.revealClick || null;
  // where the zoomed feature should sit on the canvas (leave room for the caption card)
  const capOn = !!(ctx.captions && ctx.captions.length);
  const target = { "ar-wide": [0.66, 0.5], "ar-tall": [0.46, 0.5], "ar-square": [0.5, capOn ? 0.4 : 0.36] }[cls];
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, K = ${k.toFixed(4)}, TOTAL = ${total};
      const F = ${JSON.stringify(F)}, TG = ${JSON.stringify(target)}, RC = ${JSON.stringify(revealClick)};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      const lap = document.getElementById("laptop"), lw = lap.offsetWidth, lh = lap.offsetHeight;
      const lx = 50 * W - lw / 2, ly = ${cls === "ar-tall" ? "44 * H" : cls === "ar-square" ? "52 * H" : "54 * H"} - lh / 2;
      Motion.set(lap, { x: lx - 50 * W, y: ly - 50 * H });
      const scr = document.getElementById("screen");
      const sx = lx + scr.offsetLeft, sy = ly + scr.offsetTop, sw = scr.offsetWidth, shh = scr.offsetHeight;
      const camFor = (f) => {
        const [fx, fy, fw, fh] = f.focus;
        const z = Math.min(${cls === "ar-wide" ? 2.4 : 2.1}, Math.max(1.25, (${cls === "ar-wide" ? 0.52 : 0.86} * 100 * W) / (fw * sw)));
        const cx = sx + (fx + fw / 2) * sw, cy = sy + (fy + fh / 2) * shh;
        return { x: TG[0] * 100 * W - cx * z, y: TG[1] * 100 * H - cy * z, scale: z };
      };
      Motion.set(".hl", { opacity: 0 });
      Motion.set(".hl-step", { opacity: 0 });
      // cursor as an explicit chain of fromTo moves (robust under out-of-order seeking)
      let cur = { x: 0.7 * sw, y: 0.8 * shh, opacity: 0, scale: 1 };
      const curTo = (to, at, dur, ease = "power2.inOut") => { const n = { ...cur, ...to }; tl.fromTo("#cursor", { ...cur }, { ...n, duration: dur, ease, immediateRender: false }, at); cur = n; };
      const click = (at) => { curTo({ scale: 0.8 }, at, 0.08, "power2.in"); curTo({ scale: 1 }, at + 0.08, 0.12, "power2.out"); };
      tl.fromTo("#bg-dots", { y: 0 }, { y: 12 * M, duration: TOTAL, ease: "none" }, 0);
      // HOOK: first line on screen at frame 0; the rest by word; exit by blur
      tl.fromTo("#hk div:not(:first-child) .w", { opacity: 0, filter: "blur(12px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.16, stagger: 0.08 }, 0.45);
      tl.to("#hk .w", { opacity: 0, filter: "blur(10px)", duration: 0.2, stagger: 0.03, ease: "power2.in" }, E.hook - 0.4);
      // PAIN: notes pile up, each one lands slightly rotated
      tl.fromTo("#pain-title .w", { opacity: 0, filter: "blur(10px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.16, stagger: 0.07 }, S.pain + 0.1);
      document.querySelectorAll(".note").forEach((n, i) => {
        const rot = [-4, 3, -2, 4][i % 4], dy = i * 14 * M;
        tl.fromTo(n, { opacity: 0, y: dy - 30 * H, rotation: rot * 3 }, { opacity: 1, y: dy, rotation: rot, duration: 0.6, ease: "expo.out" }, S.pain + 0.5 + i * 0.55 * K);
      });
      tl.to("#pain-in", { opacity: 0, scale: 0.94, filter: "blur(8px)", duration: 0.35, ease: "power3.in" }, E.pain - 0.35);
      // REVEAL: laptop rises into place, hero screen
      tl.fromTo("#cam", { x: 0, y: 40 * H, scale: 0.9 }, { x: 0, y: 0, scale: 1, duration: 1.0, ease: "expo.out" }, S.reveal);
      { const zr = 1.06, pcx = sx + sw * 0.5, pcy = sy + shh * 0.5; tl.fromTo("#cam", { x: 0, y: 0, scale: 1 }, { x: pcx * (1 - zr), y: pcy * (1 - zr), scale: zr, duration: Math.max(0.5, E.reveal - S.reveal - 1.3), ease: "sine.inOut", immediateRender: false }, S.reveal + 1.0); }
      tl.fromTo("#rv-blk", { opacity: 0, y: -2 * H }, { opacity: 1, y: 0, duration: 0.7, ease: "expo.out" }, S.reveal + 0.6);
      tl.to("#rv-blk", { opacity: 0, duration: 0.25 }, E.reveal - 0.3);
      if (RC) {
        // the cursor travels to the next screen's nav item and clicks: motivates the cut
        curTo({ opacity: 1, x: 0.75 * sw, y: 0.75 * shh }, S.reveal + 1.4, 0.3, "power1.out");
        curTo({ x: RC[0] * sw, y: RC[1] * shh }, S.reveal + 1.8, Math.max(1.2, E.reveal - S.reveal - 2.6), "power2.inOut");
        click(E.reveal - 0.55);
        curTo({ opacity: 0 }, E.reveal + 0.2, 0.2);
      }
      // FEATURES: swap to the feature screen, dolly to its region, highlight, cursor, caption
      const roles = [...new Set(["hero", ...F.map((f) => f.role)])];
      roles.forEach((r) => Motion.set("#shot-" + r, { opacity: r === "hero" ? 1 : 0 }));
      let prevRole = "hero", cam = { x: (sx + sw * 0.5) * (1 - 1.06), y: (sy + shh * 0.5) * (1 - 1.06), scale: 1.06 };
      const camTo = (to, at, dur, ease) => { tl.fromTo("#cam", { ...cam }, { ...to, duration: dur, ease, immediateRender: false }, at); cam = to; };
      F.forEach((f, i) => {
        const s = S["f" + i], e = E["f" + i];
        if (f.role !== prevRole) {
          camTo({ x: 0, y: 0, scale: 1 }, s - 0.3, 0.6, "power2.inOut");
          tl.fromTo("#shot-" + f.role, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: "power1.inOut", immediateRender: false }, s + 0.15);
          tl.to("#shot-" + prevRole, { opacity: 0, duration: 0.01 }, s + 0.5);
          prevRole = f.role;
        }
        camTo(camFor(f), s + 0.7, 1.1, "power3.inOut");
        tl.fromTo("#hl-" + i, { opacity: 0, scale: 1.08 }, { opacity: 1, scale: 1, duration: 0.45, ease: "power3.out", immediateRender: false }, s + 1.7);
        const [fx, fy, fw, fh] = f.focus;
        const [cxp, cyp] = f.click || [fx + fw * 0.6, fy + fh * 0.6];
        cur = { ...cur, x: (cxp + 0.1) * sw, y: (cyp + 0.1) * shh, opacity: 0 };
        curTo({ opacity: 1, x: cxp * sw, y: cyp * shh }, s + 2.0, 0.7);
        click(s + 2.75);
        // walk through the feature's sub-steps: each gets the box and the cursor in turn
        const st = f.steps, t0 = s + 3.1, span = st.length ? (e - 0.7 - t0) / st.length : 0;
        st.forEach((r, j) => {
          const at = t0 + j * span;
          tl.fromTo("#hs-" + i + "-" + j, { opacity: 0, scale: 1.04 }, { opacity: 1, scale: 1, duration: 0.3, ease: "power2.out", immediateRender: false }, at);
          if (j < st.length - 1) tl.fromTo("#hs-" + i + "-" + j, { opacity: 1 }, { opacity: 0, duration: 0.2, immediateRender: false }, at + span - 0.1);
          else tl.fromTo("#hs-" + i + "-" + j, { opacity: 1 }, { opacity: 0, duration: 0.25, immediateRender: false }, e - 0.35);
          curTo({ x: (r[0] + r[2] * 0.85) * sw, y: (r[1] + r[3] * 0.55) * shh }, at, Math.min(0.6, span * 0.5));
        });
        tl.fromTo("#cap-" + i, { opacity: 0, y: 3 * H }, { opacity: 1, y: 0, duration: 0.7, ease: "expo.out" }, s + 1.2);
        tl.to("#cap-" + i, { opacity: 0, duration: 0.25 }, e - 0.3);
        tl.to("#hl-" + i, { opacity: 0, duration: 0.25 }, e - 0.35);
        curTo({ opacity: 0 }, e - 0.35, 0.25);
      });
      // CTA: dark panel wipes up over the device
      tl.fromTo("#cta-in", { clipPath: "inset(100% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.6, ease: "power3.inOut" }, S.cta);
      tl.fromTo("#cta-line .w", { opacity: 0, filter: "blur(10px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.16, stagger: 0.07 }, S.cta + 0.5);
      if (document.querySelector("#cta-logo-wrap")) tl.fromTo("#cta-logo-wrap", { opacity: 0, y: 2 * H }, { opacity: 1, y: 0, duration: 0.6, ease: "expo.out" }, S.cta + 1.1);
      tl.fromTo("#cta-btn", { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.6, ease: "back.out(1.5)" }, S.cta + 1.4);
      tl.fromTo("#cta-shine", { xPercent: -120 }, { xPercent: 420, duration: 0.9, ease: "power2.inOut" }, S.cta + 2.1);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 0.8, duration: 0.4 }, S.cta + 1.7);
      if (document.querySelector("#cta .demo-note")) tl.fromTo("#cta .demo-note", { opacity: 0 }, { opacity: 0.85, duration: 0.4 }, S.cta + 0.2);
${ctx.captionScript || ""}`;

  const variables = [
    { id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text },
    ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : []),
  ];
  return { html: documentHtml({ title: `${brief.brand.name} — software ad`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: light }), timeline: T };
}
