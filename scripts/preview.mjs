#!/usr/bin/env node
// Open a project in the local HyperFrames preview/editor (no account needed for local preview).
//   npm run preview -- --project demo-motion-01
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { parseArgs } from "node:util";
import { ROOT } from "./lib/brief.mjs";
import { HF_BIN, HF_ENV } from "./lib/hf.mjs";

const { values } = parseArgs({ options: { project: { type: "string" } } });
const dir = values.project && path.join(ROOT, "projects", values.project);
if (!dir || !fs.existsSync(path.join(dir, "index.html"))) {
  console.error("Usage: npm run preview -- --project <id>  (project must exist under projects/)");
  process.exit(2);
}
spawn(process.execPath, [HF_BIN, "preview"], { cwd: dir, env: HF_ENV, stdio: "inherit" }).on("exit", (c) => process.exit(c ?? 0));
