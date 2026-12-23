// Unit tests: screen-media analysis, edit planning, smart-zoom direction and screen briefs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { planEdit, srcToOut, directCamera, brandPalette, analyzeVideo, analyzeImage } from "../adapters/media/analyze.mjs";
import { screenBriefs } from "../engine/screen.mjs";
import { validateBrief, ROOT } from "../scripts/lib/brief.mjs";

const fake = { w: 1600, h: 1000, duration: 12, fps: 10, cuts: [], idle: [[0, 2], [5, 9]], samples: [] };

test("planEdit trims dead air at the start and fits the target duration", () => {
  const edl = planEdit(fake, { target: 9 });
  assert.ok(edl[0].src0 >= 1.5, "leading idle trimmed");
  const out = edl.at(-1).out1;
  assert.ok(Math.abs(out - 9) < 0.05, `edit lasts ${out}s`);
  assert.ok(edl.some((s) => s.kind === "idle" && s.rate > 1), "idle stretch sped up");
  assert.ok(edl.filter((s) => s.kind === "active").every((s) => s.rate === 1), "action plays at 1x when it fits");
});

test("planEdit speeds action up (max 1.6x) only when idle compression is not enough", () => {
  const busy = { ...fake, idle: [] };
  const edl = planEdit(busy, { target: 8, maxActiveRate: 1.6 });
  assert.ok(edl.every((s) => s.rate <= 1.6 && s.rate >= 1));
});

test("srcToOut maps through speed changes and returns null for cut time", () => {
  const edl = planEdit(fake, { target: 6 });
  assert.equal(srcToOut(edl, 0.5), null);
  const t = srcToOut(edl, 3);
  assert.ok(t > 0 && t < 6);
});

test("directCamera zooms toward local action and pulls back on wide changes", () => {
  const samples = [];
  for (let i = 1; i <= 40; i++) {
    const t = i / 10;
    if (t < 1.5) samples.push({ t, activity: 0.002, box: [0.7, 0.05, 0.08, 0.05] }); // click top-right
    else if (t > 2.5 && t < 2.8) samples.push({ t, activity: 0.5, box: [0, 0, 1, 1] }); // page change
    else samples.push({ t, activity: 0, box: null });
  }
  const a = { w: 1600, h: 1000, duration: 4, fps: 10, cuts: [2.6], idle: [], samples };
  const keys = directCamera(a, planEdit(a, { trimStart: false }));
  assert.ok(keys.some((k) => k.box && k.box[0] > 0.6), "zooms toward the click");
  assert.ok(keys.some((k, i) => i > 0 && k.box === null), "pulls back to full frame");
});

test("brandPalette returns dark, light and accent hex colours", () => {
  const p = brandPalette([[{ hex: "#4F46E5", share: 0.1, h: 243, s: 0.75, l: 0.58 }, { hex: "#FFFFFF", share: 0.8, h: 0, s: 0, l: 1 }]]);
  assert.equal(p.length, 4);
  assert.ok(p.every((c) => /^#[0-9A-F]{6}$/.test(c)));
  assert.equal(p[2], "#4F46E5");
});

const rec = path.join(ROOT, "assets/demo/ledgerly-screen.mp4");
test("real recording: analysis finds idle time and the edit is shorter than the source", { skip: !fs.existsSync(rec) && "run npm run assets:screen first" }, () => {
  const a = analyzeVideo(rec);
  assert.ok(a.idle.length >= 2);
  const edl = planEdit(a, { target: 8 });
  assert.ok(edl.at(-1).out1 <= a.duration);
});

test("screenshot analysis finds a content box, busy regions and a palette", () => {
  const img = path.join(ROOT, "assets/demo/ledgerly-dashboard.png");
  const an = analyzeImage(img);
  assert.equal(an.content.length, 4);
  assert.ok(an.busy.length >= 1);
  assert.ok(an.palette.length > 3);
});

test("screenBriefs builds a valid brief per aspect from screenshots, callouts become claims", () => {
  const { briefs } = screenBriefs({ input: "assets/demo/ledgerly-dashboard.png,assets/demo/ledgerly-invoice.png", name: "Ledgerly", id: "t-shots", aspects: ["16:9", "9:16"], callouts: [{ at: 2, text: "Send invoices in one click" }] });
  assert.equal(briefs.length, 2);
  for (const b of briefs) {
    const v = validateBrief(structuredClone(b));
    assert.equal(v.category, "screencast");
    assert.ok(b.verifiedClaims.includes("Send invoices in one click"));
  }
});

test("click points: the last change of a small local action becomes a ripple point near the pointer tip", () => {
  const samples = [];
  for (let i = 1; i <= 30; i++) {
    const t = i / 10;
    samples.push(t < 1.5 ? { t, activity: 0.0004, box: [0.2 + t * 0.4, 0.5 - t * 0.3, 0.03, 0.05] } : { t, activity: 0, box: null });
  }
  const a = { w: 1600, h: 1000, duration: 3, fps: 10, cuts: [], idle: [], samples };
  const keys = directCamera(a, planEdit(a, { trimStart: false }));
  const pts = keys.flatMap((k) => [k.point, ...(k.points || [])].filter(Boolean));
  assert.ok(pts.length >= 1);
  const [x, y] = pts.at(-1);
  assert.ok(Math.abs(x - (0.2 + 1.4 * 0.4 + 0.03 * 0.35)) < 0.02 && Math.abs(y - (0.5 - 1.4 * 0.3 + 0.05 * 0.3)) < 0.02, `point ${x},${y}`);
});

test("narrate builds a fixed-timing voice script from the hook, the step labels and the CTA", () => {
  const { briefs } = screenBriefs({ input: "assets/demo/ledgerly-dashboard.png", name: "Ledgerly", id: "t-vo", url: "ledgerly.app", aspects: ["16:9"], headline: ["Invoices that", "chase themselves."], callouts: [{ at: 1, text: "See what is outstanding" }], narrate: { voiceId: "am_michael" } });
  const v = briefs[0].voice;
  assert.equal(v.mode, "kokoro");
  assert.equal(v.timing, "fixed");
  assert.deepEqual(v.script.map((l) => l.scene), ["intro", "demo", "cta"]);
  assert.match(v.script.at(-1).text, /ledgerly dot app/);
  assert.match(v.script.at(-1).caption, /ledgerly\.app/);
});
