#!/usr/bin/env node
// One command: brief -> project -> MP4 -> QC.
//   npm run ad:all -- --brief briefs/motion.example.json [--quality final] [--aspect 9:16] [--id x] [--force]
import { parseArgs } from "node:util";
import { createAd } from "./create-ad.mjs";
import { renderAd } from "./render-ad.mjs";
import { verifyAd } from "./verify-ad.mjs";

const { values } = parseArgs({
  options: {
    brief: { type: "string" }, quality: { type: "string", default: "final" }, aspect: { type: "string" }, duration: { type: "string" },
    id: { type: "string" }, force: { type: "boolean", default: false }, workers: { type: "string" }, "skip-check": { type: "boolean", default: false },
    cache: { type: "boolean", default: false }, timeout: { type: "string" },
  },
});
if (!values.brief) {
  console.error("Usage: npm run ad:all -- --brief <file.json> [--quality preview|final] [--aspect 16:9|9:16|1:1] [--duration N] [--id <projectId>] [--force]");
  process.exit(2);
}
try {
  const { brief } = await createAd({ briefPath: values.brief, aspect: values.aspect, id: values.id, duration: values.duration, force: values.force });
  await renderAd({ project: brief.projectId, quality: values.quality, workers: values.workers, skipCheck: values["skip-check"], cache: values.cache, timeoutMs: values.timeout ? Number(values.timeout) * 1000 : undefined });
  const qc = await verifyAd({ project: brief.projectId, quality: values.quality });
  process.exit(qc.pass ? 0 : 1);
} catch (e) {
  console.error(e.problems ? e.message : `Error: ${e.message}`);
  process.exit(1);
}
