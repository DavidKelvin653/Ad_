// The studio's own timeline: what is shown at a moment depends only on that moment.
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { browserPath } from "../adapters/media/capture.mjs";
import { MOTION_FILE } from "../templates/shared/base.mjs";

test("Motion: easing, order of changes, CSS positions, any order of moments", async () => {
  const b = await chromium.launch({ executablePath: browserPath() }); try {
    const p = await b.newPage(); await p.setContent(`<style>.c{position:absolute;top:100px;width:80px;height:40px;transform:translateY(-50%)}</style><p id="a">a</p><p class="s">1</p><p class="s">2</p><p class="s">3</p><div class="c">c</div><p id="n">0</p><p id="k">k</p>`);
    await p.addScriptTag({ path: MOTION_FILE });
    const r = await p.evaluate(async () => {
      const tl = Motion.timeline(), o = { v: 0 }, el = (s) => document.querySelector(s), op = (s) => Number(getComputedStyle(typeof s === "string" ? el(s) : s).opacity), at = (t) => tl.time(t);
      tl.fromTo("#a", { opacity: 0, x: 100 }, { opacity: 1, x: 0, duration: 1, ease: "none" }, 1); tl.to("#a", { opacity: 0.5, duration: 1, ease: "none" }, 3); tl.to("#a", { scale: 2, duration: 1, repeat: 1, yoyo: true, ease: "none" }, 5);
      tl.fromTo(".s", { opacity: 0 }, { opacity: 1, duration: 0.2, stagger: 0.5, ease: "none" }, 1); tl.fromTo(".c", { y: 30 }, { y: 0, duration: 1 }, 0); tl.fromTo(o, { v: 0 }, { v: 10, duration: 1, ease: "none", onUpdate: () => { el("#n").textContent = o.v.toFixed(0); } }, 2);
      tl.fromTo("#k", { filter: "blur(8px)", color: "#000000" }, { filter: "blur(0px)", color: "#ffffff", duration: 1, ease: "none" }, 0);
      const look = (t) => { at(t); return JSON.stringify([...document.querySelectorAll("p,div")].map((e) => [e.style.cssText, e.textContent])); };
      const times = Array.from({ length: 40 }, (_, i) => i * 0.19), forward = times.map(look), back = [...times].reverse().map(look).reverse();
      const out = { same: forward.every((x, i) => x === back[i]), end: tl.duration() };
      at(0.5); out.waiting = op("#a"); at(1.5); out.half = op("#a"); at(2.5); out.held = op("#a"); out.count = el("#n").textContent; at(3.5); out.to = op("#a"); at(6); out.big = el("#a").style.transform; at(7); out.back = el("#a").style.transform;
      at(1.55); out.stagger = [...document.querySelectorAll(".s")].map((e) => +op(e).toFixed(2)); at(1); out.centred = new DOMMatrix(getComputedStyle(el(".c")).transform).f; at(0.5); out.blur = el("#k").style.filter; out.colour = getComputedStyle(el("#k")).color;
      out.eases = ["expo.out", "power2.inOut", "back.out(2)", "sine.inOut", "none"].map((n) => { const f = Motion.ease(n); return [f(0), f(1)].map((x) => +x.toFixed(6)); }); out.over = Math.max(...Array.from({ length: 50 }, (_, i) => Motion.ease("back.out(2)")(i / 50))) > 1.05;
      try { Motion.ease("wobble.out"); } catch (e) { out.unknown = e.message; } return out;
    });
    assert.equal(r.same, true); assert.equal(r.end, 7); assert.equal(r.waiting, 0); assert.equal(r.half, 0.5); assert.equal(r.held, 1); assert.equal(r.count, "5"); assert.equal(r.to, 0.75); assert.match(r.big, /scale\(2, 2\)/); assert.doesNotMatch(r.back, /scale/);
    assert.deepEqual(r.stagger, [1, 0.25, 0]); assert.equal(r.centred, -20); assert.equal(r.blur, "blur(4px)"); assert.match(r.colour, /^rgb\(12[78]/); assert.ok(r.eases.every(([a, z]) => a === 0 && z === 1)); assert.ok(r.over); assert.match(r.unknown, /unknown ease/);
  } finally { await b.close(); }
});
