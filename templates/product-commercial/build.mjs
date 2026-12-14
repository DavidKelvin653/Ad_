// Product commercial from a real product photo (transparent PNG preferred).
// The photo is shown as-is: no invented sides, no fake 3D. Premium feel comes from
// light: a dark-to-lit reveal, light sweeps masked to the product's own silhouette,
// a contact shadow and floor reflection, parallax back-type and a simulated dolly.
import { esc, words, timeline, documentHtml, audioHtml, captionsHtml, CAPTION_CSS } from "../shared/base.mjs";

export const meta = {
  category: "product-commercial",
  plan: [
    { id: "hook", dur: 3, label: "Visual hook" },
    { id: "reveal", dur: 5, label: "Hero product reveal" },
    { id: "benefits", dur: 4, label: "Verified benefits" },
    { id: "cta", dur: 3, label: "CTA" },
  ],
};

// Product stage per aspect: base height (% of canvas height) and per-scene centre/scale.
const STAGE = {
  "ar-tall": { h: 54, pos: { hook: [50, 60, 1], reveal: [50, 59, 1], benefits: [31, 56, 0.86], cta: [50, 47, 0.7] } },
  "ar-wide": { h: 76, pos: { hook: [67, 53, 1], reveal: [67, 53, 1], benefits: [29, 53, 0.94], cta: [28, 53, 0.9] } },
  "ar-square": { h: 70, pos: { hook: [70, 54, 0.96], reveal: [70, 54, 1], benefits: [28, 54, 0.9], cta: [28, 54, 0.88] } },
};

export function build(brief, ctx) {
  const c = brief.content;
  const fps = brief.render.fps;
  const total = brief.durationSeconds;
  const T = timeline(meta.plan, total, fps);
  const [dark, light, accent] = brief.brand.colors;
  const accent2 = brief.brand.colors[3] || accent;
  const k = total / 15;
  const { cls } = { cls: { "16:9": "ar-wide", "9:16": "ar-tall", "1:1": "ar-square" }[brief.aspectRatio] };
  const cfg = STAGE[cls];
  const prod = ctx.media.product;
  const ps = ctx.sizes.product || { w: 1, h: 2 };
  const ratio = ps.w / ps.h;
  const benefits = c.benefits.slice(0, 3);
  const logo = ctx.logo;
  const masked = `-webkit-mask-image:url("${prod}");mask-image:url("${prod}");-webkit-mask-size:100% 100%;mask-size:100% 100%;`;

  const css = `
:root{--dark:${dark};--light:${light};--accent:${accent};--accent2:${accent2};}
#root{background:var(--dark);font-family:"ACS Inter";color:var(--light);}
#bg-in{background:radial-gradient(120cqmin 90cqmin at 50% -10%,color-mix(in srgb,var(--accent2) 26%,var(--dark)) 0%,var(--dark) 62%);}
#bg-glow{position:absolute;width:110cqmin;height:110cqmin;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--accent) 40%,transparent) 0%,transparent 60%);}
#floor{position:absolute;left:-10%;right:-10%;bottom:0;height:34cqh;background:linear-gradient(180deg,transparent,rgba(0,0,0,.45));}
#backtype{position:absolute;left:0;top:50%;white-space:nowrap;font:900 34cqmin/1 "ACS Inter";letter-spacing:-.04em;color:transparent;-webkit-text-stroke:.16cqmin color-mix(in srgb,var(--light) 16%,transparent);}
.ar-tall #backtype{top:44%;font-size:40cqmin;}
/* product stage */
#stage{position:absolute;left:0;top:0;height:${cfg.h}cqh;aspect-ratio:${ratio.toFixed(5)};}
#stage .p{position:absolute;inset:0;}
#p-img{width:100%;height:100%;display:block;}
#p-shade{background:#05070c;${masked}}
#p-rim{background:linear-gradient(90deg,transparent 62%,color-mix(in srgb,var(--accent) 80%,#fff) 100%);mix-blend-mode:screen;${masked}}
#p-sweep{background:linear-gradient(100deg,transparent 0%,transparent 42%,rgba(255,255,255,.75) 50%,transparent 58%,transparent 100%);background-size:300% 100%;background-position:100% 0;mix-blend-mode:screen;${masked}}
#p-refl{position:absolute;left:0;right:0;top:98%;height:30%;overflow:hidden;opacity:.13;-webkit-mask-image:linear-gradient(180deg,rgba(0,0,0,.9),transparent 80%);mask-image:linear-gradient(180deg,rgba(0,0,0,.9),transparent 80%);}
#p-refl img{display:block;width:100%;height:auto;transform:scaleY(-1);transform-origin:50% 50%;}
#p-shadow{position:absolute;left:-22%;right:-22%;top:96.5%;height:9%;border-radius:50%;background:radial-gradient(ellipse at 50% 50%,rgba(0,0,0,.75) 0%,rgba(0,0,0,.35) 40%,transparent 70%);}
/* type */
.blk{position:absolute;}
.ar-tall .blk.top{left:7cqw;right:7cqw;top:6.5cqh;text-align:center;}
.ar-wide .blk.top,.ar-square .blk.top{left:7cqw;width:48cqw;top:50%;transform:translateY(-50%);}
.ar-square .blk.top{width:50cqw;}
#h-line{font:900 10cqmin/1.02 "ACS Inter";letter-spacing:-.045em;}
.ar-wide #h-line{font-size:9.6cqmin;}
.accent{color:var(--accent);}
#h-line .accent{font:500 italic 1em "ACS Serif";letter-spacing:-.02em;}
#n-kicker{font:600 2.8cqmin "ACS Inter";letter-spacing:.32em;text-transform:uppercase;color:var(--accent);}
#n-name{font:900 9.4cqmin/1 "ACS Inter";letter-spacing:-.04em;margin-top:1.6cqmin;}
#n-desc{font:400 3.4cqmin/1.3 "ACS Inter";color:color-mix(in srgb,var(--light) 78%,transparent);margin-top:2cqmin;max-width:46cqmin;}
.ar-tall #n-desc{margin-left:auto;margin-right:auto;max-width:70cqw;}
/* callouts */
#callouts{position:absolute;display:flex;flex-direction:column;gap:4.5cqmin;}
.ar-tall #callouts{left:55cqw;right:6cqw;top:34cqh;}
.ar-wide #callouts{left:50cqw;right:7cqw;top:50%;transform:translateY(-50%);}
.ar-square #callouts{left:52cqw;right:6cqw;top:50%;transform:translateY(-50%);}
.co{position:relative;padding-left:3.4cqmin;}
.co-line{position:absolute;left:0;top:.6cqmin;bottom:.6cqmin;width:.6cqmin;border-radius:1cqmin;background:var(--accent);transform-origin:50% 0;}
.co-k{font:700 2.6cqmin "ACS Grotesk";letter-spacing:.14em;color:var(--accent);text-transform:uppercase;}
.co-t{font:800 5.4cqmin/1.05 "ACS Inter";letter-spacing:-.03em;margin-top:.8cqmin;}
.co-d{font:400 2.9cqmin/1.35 "ACS Inter";color:color-mix(in srgb,var(--light) 75%,transparent);margin-top:1cqmin;}
.ar-tall .co-t{font-size:5cqmin;}
/* cta */
#cta-blk{position:absolute;display:flex;flex-direction:column;align-items:center;gap:3cqmin;text-align:center;}
.ar-tall #cta-blk{left:6cqw;right:6cqw;bottom:7cqh;}
.ar-wide #cta-blk,.ar-square #cta-blk{left:50cqw;right:6cqw;top:50%;transform:translateY(-50%);}
.logo-img{height:9cqmin;width:auto;display:block;}
.logo-word{font:800 7cqmin "ACS Grotesk";}
#cta-line{font:800 5.4cqmin/1.1 "ACS Inter";letter-spacing:-.03em;}
#cta-line .accent{font:500 italic 1em "ACS Serif";}
#cta-btn{position:relative;overflow:hidden;background:var(--accent);color:var(--dark);font:800 3.6cqmin "ACS Inter";padding:2.2cqmin 4.6cqmin;border-radius:10cqmin;}
#cta-shine{position:absolute;top:-20%;bottom:-20%;width:30%;left:0;background:linear-gradient(100deg,transparent,rgba(255,255,255,.6),transparent);}
#cta-url{font:500 2.8cqmin "ACS Grotesk";opacity:.85;}
.ar-tall .demo-note{bottom:2.2cqh;}
${CAPTION_CSS}`;

  const callouts = benefits
    .map((b, i) => `<div class="co" id="co-${i}"><i class="co-line"></i>${b.kicker ? `<div class="co-k">${esc(b.kicker)}</div>` : ""}<div class="co-t">${esc(b.title)}</div>${b.text ? `<div class="co-d">${esc(b.text)}</div>` : ""}</div>`)
    .join("");

  const body = `
      <div id="bg" class="clip layer" data-start="0" data-duration="${total}" data-track-index="0" data-layout-ignore>
        <div class="layer" id="bg-in"></div><div id="bg-glow"></div><div id="backtype">${esc(c.backType || c.productName)}</div><div id="floor"></div>
      </div>
      <div id="product" class="clip layer" data-start="0" data-duration="${total}" data-track-index="1" style="z-index:3" data-layout-ignore>
        <div id="stage">
          <div id="p-shadow"></div>
          <div id="p-refl"><img src="${esc(prod)}" alt="" /></div>
          <img id="p-img" class="p" src="${esc(prod)}" alt="${esc(c.productName)}" />
          <div id="p-rim" class="p"></div>
          <div id="p-shade" class="p"></div>
          <div id="p-sweep" class="p"></div>
        </div>
      </div>
      <section id="hook" class="clip scene" data-start="0" data-duration="${(T.hook.dur + 0.4).toFixed(3)}" data-track-index="2" style="z-index:4">
        <div class="blk top" id="h-blk"><div id="h-line">${(c.hookLines || [brief.hook]).map((l) => `<div>${words(l, c.hookAccent)}</div>`).join("")}</div></div>
      </section>
      <section id="reveal" class="clip scene" data-start="${T.reveal.start}" data-duration="${T.reveal.dur}" data-track-index="2" style="z-index:4">
        <div class="blk top" id="n-blk">
          ${c.kicker ? `<div id="n-kicker">${esc(c.kicker)}</div>` : ""}
          <div id="n-name">${words(c.productName)}</div>
          ${c.descriptor ? `<div id="n-desc">${esc(c.descriptor)}</div>` : ""}
        </div>
      </section>
      <section id="benefits" class="clip scene" data-start="${T.benefits.start}" data-duration="${T.benefits.dur}" data-track-index="2" style="z-index:4">
        <div id="callouts">${callouts}</div>
      </section>
      <section id="cta" class="clip scene" data-start="${T.cta.start}" data-duration="${T.cta.dur}" data-track-index="2" style="z-index:4">
        <div id="cta-blk">
          ${logo ? `<img id="cta-logo" class="logo-img" src="${esc(logo)}" alt="${esc(brief.brand.name)} logo" />` : `<div id="cta-logo" class="logo-word">${esc(brief.brand.name)}</div>`}
          ${c.closing ? `<div id="cta-line">${words(c.closing, c.closingAccent)}</div>` : ""}
          ${c.offer ? `<div id="cta-offer" class="co-d" data-var-text="offer">${esc(c.offer)}</div>` : ""}
          <div id="cta-btn"><span data-var-text="ctaText">${esc(brief.cta.text)}</span><i id="cta-shine" data-layout-ignore></i></div>
          ${brief.cta.url ? `<div id="cta-url" data-var-text="ctaUrl">${esc(brief.cta.url)}</div>` : ""}
        </div>
        ${brief.demo ? `<div class="demo-note">Demo product render · fictional brand</div>` : ""}
      </section>
${captionsHtml(ctx.captions)}
${audioHtml(ctx.audio, total)}`;

  const S = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.start]));
  const E = Object.fromEntries(Object.entries(T).map(([key, v]) => [key, v.end]));
  const script = `
      const S = ${JSON.stringify(S)}, E = ${JSON.stringify(E)}, K = ${k.toFixed(4)}, TOTAL = ${total};
      const R = document.getElementById("root"), W = R.clientWidth / 100, H = R.clientHeight / 100, M = Math.min(W, H);
      const st = document.getElementById("stage"), sw = st.offsetWidth, sh = st.offsetHeight;
      const P = ${JSON.stringify(cfg.pos)};
      const at = (k) => ({ x: P[k][0] * W - sw / 2, y: P[k][1] * H - sh / 2, scale: P[k][2] });
      // World: glow drifts, back-type parallax (slower than the product), constant
      tl.fromTo("#bg-glow", { x: 10 * W, y: 20 * H }, { x: 45 * W, y: 5 * H, duration: TOTAL, ease: "sine.inOut" }, 0);
      tl.fromTo("#backtype", { x: 4 * W, yPercent: -50 }, { x: -30 * W, yPercent: -50, duration: TOTAL, ease: "none" }, 0);
      // Product camera: dolly in through the reveal, glide aside for benefits, settle for the CTA
      tl.fromTo("#stage", { ...at("hook"), scale: P.hook[2] * 1.06 }, { ...at("reveal"), scale: P.reveal[2] * 1.12, duration: S.reveal + 0.6, ease: "power1.inOut" }, 0);
      const dolly = { ...at("reveal"), scale: P.reveal[2] * 1.12 };
      tl.fromTo("#stage", dolly, { ...at("reveal"), duration: E.reveal - S.reveal - 0.6, ease: "power2.out", immediateRender: false }, S.reveal + 0.6);
      tl.fromTo("#stage", at("reveal"), { ...at("benefits"), duration: 0.9, ease: "power3.inOut", immediateRender: false }, S.benefits - 0.35);
      tl.fromTo("#stage", at("benefits"), { ...at("cta"), duration: 0.9, ease: "power3.inOut", immediateRender: false }, S.cta - 0.35);
      // Light: product starts as a rim-lit silhouette, a sweep teases it, then it is lit
      tl.fromTo("#p-shade", { opacity: 0.9 }, { opacity: 0.72, duration: 0.6, ease: "power1.out" }, 0);
      tl.fromTo("#p-rim", { opacity: 0.85 }, { opacity: 0.85, duration: 0.01 }, 0);
      tl.fromTo("#p-sweep", { backgroundPosition: "100% 0" }, { backgroundPosition: "0% 0", duration: 1.1, ease: "power2.inOut" }, S.hook + 1.2 * K);
      tl.to("#p-shade", { opacity: 0, duration: 0.9, ease: "power2.inOut" }, S.reveal - 0.2);
      tl.to("#p-rim", { opacity: 0.18, duration: 0.9, ease: "power2.inOut" }, S.reveal - 0.2);
      tl.fromTo("#p-sweep", { backgroundPosition: "100% 0" }, { backgroundPosition: "0% 0", duration: 1.2, ease: "power2.inOut", immediateRender: false }, S.reveal + 2.3 * K);
      tl.fromTo("#p-sweep", { backgroundPosition: "100% 0" }, { backgroundPosition: "0% 0", duration: 1.0, ease: "power2.inOut", immediateRender: false }, S.cta + 0.7);
      tl.fromTo("#p-shadow", { opacity: 0.4 }, { opacity: 1, duration: 1, ease: "power1.out" }, S.reveal - 0.2);
      // HOOK copy: first line on screen at frame 0 (thumbnail), the rest by word
      tl.fromTo("#h-line div:not(:first-child) .w", { opacity: 0, filter: "blur(12px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.16, stagger: 0.08, ease: "power2.out" }, 0.5);
      tl.to("#h-line .w", { opacity: 0, filter: "blur(10px)", duration: 0.2, stagger: 0.025, ease: "power2.in" }, E.hook - 0.35);
      // REVEAL copy
      if (document.querySelector("#n-kicker")) tl.fromTo("#n-kicker", { opacity: 0, y: -1.5 * H, filter: "blur(6px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.7, ease: "expo.out" }, S.reveal + 0.5);
      tl.fromTo("#n-name .w", { opacity: 0, filter: "blur(12px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.2, stagger: 0.09 }, S.reveal + 0.8);
      if (document.querySelector("#n-desc")) tl.fromTo("#n-desc", { opacity: 0, y: 2 * H }, { opacity: 1, y: 0, duration: 0.7, ease: "expo.out" }, S.reveal + 1.4);
      tl.to("#n-blk", { opacity: 0, filter: "blur(8px)", duration: 0.25, ease: "power2.in" }, E.reveal - 0.3);
      // BENEFITS: accent rule draws, title lands, detail follows; staggered by benefit
      tl.fromTo(".co-line", { scaleY: 0 }, { scaleY: 1, duration: 0.5, stagger: 0.7 * K, ease: "power3.out" }, S.benefits + 0.4);
      tl.fromTo(".co > div", { opacity: 0, x: 3 * W }, { opacity: 1, x: 0, duration: 0.7, stagger: 0.12, ease: "expo.out" }, S.benefits + 0.5);
      tl.to("#callouts", { opacity: 0, duration: 0.25, ease: "power2.in" }, E.benefits - 0.3);
      // CTA
      tl.fromTo("#cta-logo", { opacity: 0, y: 2 * H }, { opacity: 1, y: 0, duration: 0.6, ease: "expo.out" }, S.cta + 0.15);
      if (document.querySelector("#cta-line")) tl.fromTo("#cta-line .w", { opacity: 0, filter: "blur(8px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.15, stagger: 0.06 }, S.cta + 0.35);
      if (document.querySelector("#cta-offer")) tl.fromTo("#cta-offer", { opacity: 0 }, { opacity: 1, duration: 0.4 }, S.cta + 0.6);
      tl.fromTo("#cta-btn", { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.6, ease: "back.out(1.5)" }, S.cta + 0.6);
      tl.fromTo("#cta-shine", { xPercent: -120 }, { xPercent: 420, duration: 0.8, ease: "power2.inOut" }, S.cta + 1.3);
      if (document.querySelector("#cta-url")) tl.fromTo("#cta-url", { opacity: 0 }, { opacity: 0.85, duration: 0.4 }, S.cta + 0.9);
      if (document.querySelector(".demo-note")) tl.fromTo(".demo-note", { opacity: 0 }, { opacity: 0.55, duration: 0.4 }, S.cta + 1.0);
${ctx.captionScript || ""}`;

  const variables = [
    { id: "ctaText", type: "string", label: "CTA text", default: brief.cta.text },
    ...(brief.cta.url ? [{ id: "ctaUrl", type: "string", label: "CTA URL", default: brief.cta.url }] : []),
    ...(c.offer ? [{ id: "offer", type: "string", label: "Offer / price (verify before publishing)", default: c.offer }] : []),
  ];
  return {
    html: documentHtml({ title: `${c.productName} — product ad`, brief, aspect: brief.aspectRatio, total, fps, variables, css, body, script, bg: dark }),
    timeline: T,
  };
}
