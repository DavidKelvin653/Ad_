// Phase A: capability detection, local-only default, deterministic director, explainer validation.
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectCapabilities, localOnly } from "../engine/capabilities.mjs";
import { direct } from "../engine/director.mjs";
import { validateBrief, BriefError } from "../scripts/lib/brief.mjs";

test("capability detection reports machine, tools, models and a safe preset without network", async () => {
  const c = await detectCapabilities();
  assert.ok(c.machine.cores >= 1 && c.machine.ramGB > 0);
  assert.equal(c.preset.heavyJobConcurrency, 1, "one heavy job at a time");
  assert.ok(c.preset.renderWorkers >= 1);
  assert.equal(c.preset.allow4k, false, "4K stays off until benchmarked");
  assert.ok(["ollama", "deterministic"].includes(c.preset.director));
  assert.equal(typeof c.localOnly, "boolean");
});

test("local-only mode is the default", () => {
  const prev = process.env.ACS_LOCAL_ONLY;
  delete process.env.ACS_LOCAL_ONLY;
  assert.equal(localOnly(), true);
  process.env.ACS_LOCAL_ONLY = "0";
  assert.equal(localOnly(), false);
  if (prev === undefined) delete process.env.ACS_LOCAL_ONLY; else process.env.ACS_LOCAL_ONLY = prev;
});

test("director: product image → product commercial; no media → motion graphics; recording → screencast", () => {
  const a = direct({ kind: "commercial", name: "Aurora", media: ["assets/demo/aurora-can.png"], points: [{ title: "No added sugar" }, { title: "Steeped for 18 hours" }], aspects: ["16:9"] });
  assert.equal(a.plan.template, "product-commercial");
  assert.throws(() => direct({ kind: "commercial", name: "Halcyon", points: [{ title: "Strategy first" }] }), /2-4 points/);
  const b = direct({ kind: "commercial", name: "Halcyon", points: [{ title: "Strategy first" }, { title: "One clear identity" }], aspects: ["1:1"] });
  assert.equal(b.plan.template, "motion-graphics");
  const c = direct({ kind: "software", name: "Ledgerly", media: ["assets/demo/ledgerly-dashboard.png", "assets/demo/ledgerly-invoice.png"], aspects: ["9:16"] });
  assert.equal(c.plan.template, "screencast");
  for (const r of [a, b, c]) for (const br of r.briefs) validateBrief(structuredClone(br));
  assert.equal(a.plan.director, "deterministic");
});

test("director is deterministic: same request, same briefs", () => {
  const req = { kind: "educational", name: "X", steps: [{ title: "One" }, { title: "Two" }], aspects: ["16:9"] };
  assert.deepEqual(direct(req).briefs, direct(req).briefs);
});

test("explainer: steps and facts must be verified claims", () => {
  const { briefs } = direct({ kind: "educational", name: "X", steps: [{ title: "Measure" }, { title: "Cut" }], facts: [{ value: "4", label: "formats" }], aspects: ["16:9"] });
  const b = structuredClone(briefs[0]);
  validateBrief(structuredClone(b));
  b.verifiedClaims = ["Measure", "Cut"];
  assert.throws(() => validateBrief(b), (e) => e instanceof BriefError && e.problems.some((p) => p.includes("4 formats")));
});

test("educational narration: each step's line starts with its own step; software palette comes from the recording", () => {
  const e = direct({ kind: "educational", name: "X", voice: "af_heart", steps: [{ title: "One" }, { title: "Two" }, { title: "Three" }], aspects: ["16:9"] }).briefs[0];
  const lines = e.voice.script.filter((l) => l.scene === "steps");
  assert.deepEqual(lines.map((l) => l.text), ["One.", "Two.", "Three."]);
  assert.ok(lines[1].offset - lines[0].offset > 1.5 && lines[2].offset - lines[1].offset > 1.5);
  const s = direct({ kind: "software", name: "Ledgerly", media: ["assets/demo/ledgerly-dashboard.png"], aspects: ["16:9"] });
  assert.equal(s.plan.colors[2], "#4F46E5");
});
