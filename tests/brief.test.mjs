// Unit tests: brief validation, timing, synthesis, and generation for every category/aspect.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateBrief, BriefError, ROOT } from "../scripts/lib/brief.mjs";
import { timeline, ASPECTS } from "../templates/shared/base.mjs";
import { synthesize } from "../adapters/audio/synth.mjs";
import { createAd } from "../scripts/create-ad.mjs";

const load = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, "briefs", `${n}.example.json`), "utf8"));
const problems = (b) => {
  try {
    validateBrief(b);
    return [];
  } catch (e) {
    assert.ok(e instanceof BriefError, e.message);
    return e.problems;
  }
};

test("example briefs are valid", () => {
  for (const n of ["motion", "product", "software"]) assert.deepEqual(problems(load(n)), [], n);
});

test("invalid duration is rejected with a clear message", () => {
  for (const d of [0, 3, 61, "30", null]) {
    const b = load("motion");
    b.durationSeconds = d;
    assert.ok(problems(b).some((p) => p.includes("durationSeconds")), `duration ${d}`);
  }
});

test("missing media is a clear error, not a silent fallback", () => {
  const b = load("product");
  b.assets[0].path = "assets/demo/does-not-exist.png";
  const p = problems(b);
  assert.ok(p.some((x) => x.includes("file not found")));
  assert.ok(p.some((x) => x.includes('role "product"')));
});

test("paths outside allowed media folders and remote URLs are refused", () => {
  const b = load("product");
  b.assets[0].path = "../../etc/passwd";
  assert.ok(problems(b).some((x) => x.includes("outside the allowed media folders")));
  b.assets[0].path = "https://example.com/can.png";
  assert.ok(problems(b).some((x) => x.includes("remote URLs are not fetched")));
});

test("unverified claims are blocked", () => {
  const b = load("motion");
  b.content.benefits[0].title = "Doubles your revenue";
  assert.ok(problems(b).some((x) => x.includes("not listed in verifiedClaims")));
});

test("paid services cannot be enabled; bad category/aspect rejected", () => {
  const b = load("software");
  b.render.allowPaidServices = true;
  b.category = "avatar";
  b.aspectRatio = "4:3";
  const p = problems(b);
  assert.ok(p.some((x) => x.includes("allowPaidServices")));
  assert.ok(p.some((x) => x.includes("category")));
  assert.ok(p.some((x) => x.includes("aspectRatio")));
});

test("timeline scales to the requested length on whole frames", () => {
  const T = timeline([{ id: "a", dur: 3 }, { id: "b", dur: 7 }], 15, 30);
  assert.equal(T.a.start, 0);
  assert.equal(T.b.end, 15);
  assert.equal(Math.round(T.b.start * 30), T.b.start * 30);
  assert.equal(T.a.end, T.b.start);
});

test("music synthesis is deterministic and peak-normalised", () => {
  const a = synthesize({ duration: 2, cuts: [1], impact: 1.5, seed: 5 });
  const b = synthesize({ duration: 2, cuts: [1], impact: 1.5, seed: 5 });
  assert.equal(a.L.length, 96000);
  assert.deepEqual(a.L.slice(40000, 40100), b.L.slice(40000, 40100));
  let peak = 0;
  for (let i = 0; i < a.L.length; i++) peak = Math.max(peak, Math.abs(a.L[i]), Math.abs(a.R[i]));
  assert.ok(peak <= 0.9 && peak > 0.8, `peak ${peak}`);
  const quiet = synthesize({ duration: 2, seed: 5 }), rung = synthesize({ duration: 2, seed: 5, dings: [1] }), change = (from, to) => { let d = 0; for (let i = from; i < to; i++) d = Math.max(d, Math.abs(rung.L[i] - quiet.L[i])); return d; };
  assert.ok(change(48000, 60000) > 3 * change(0, 40000), "a message sound is heard where it is asked for");
});

test("every category generates for every aspect ratio, brand text flows through", async () => {
  for (const n of ["motion", "product", "software"]) {
    for (const aspect of Object.keys(ASPECTS)) {
      const id = `test-${n}-${aspect.replace(":", "x")}`;
      const tmp = path.join(ROOT, "briefs", `.tmp-${id}.json`);
      const b = load(n);
      b.brand.name = "Changed Brand Name";
      b.cta.text = "Changed CTA";
      b.audio = { music: "none" };
      fs.writeFileSync(tmp, JSON.stringify(b));
      try {
        const { dir } = await createAd({ briefPath: tmp, aspect, id, force: true, quiet: true });
        const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
        const A = ASPECTS[aspect];
        assert.ok(html.includes(`data-width="${A.w}" data-height="${A.h}"`), `${id} canvas`);
        assert.ok(html.includes("Changed CTA"), `${id} cta`);
        assert.ok(!html.includes("cdn.jsdelivr"), `${id} must not load from a CDN`);
        assert.ok(fs.existsSync(path.join(dir, "assets/vendor/gsap.min.js")));
        fs.rmSync(dir, { recursive: true, force: true });
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    }
  }
});

test("existing project is not overwritten without --force", async () => {
  const id = "test-noforce";
  await createAd({ briefPath: path.join(ROOT, "briefs/motion.example.json"), id, force: true, quiet: true });
  await assert.rejects(createAd({ briefPath: path.join(ROOT, "briefs/motion.example.json"), id, quiet: true }), /already exists/);
  fs.rmSync(path.join(ROOT, "projects", id), { recursive: true, force: true });
});
