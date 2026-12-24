#!/usr/bin/env node
// npm run cleanup -- --days 30 [--apply]   (lists what would go; --apply removes it)
import { parseArgs } from "node:util";
import { cleanup } from "../engine/cleanup.mjs";
const { values: v } = parseArgs({ options: { days: { type: "string", default: "30" }, apply: { type: "boolean", default: false } } });
const r = cleanup({ days: Number(v.days), dryRun: !v.apply });
for (const f of r.removed.slice(0, 50)) console.log(`  ${f.path}`);
console.log(`${r.dryRun ? "would remove" : "removed"} ${r.files} item(s), ${(r.bytes / 1e6).toFixed(1)} MB (previews and caches only)`);
