#!/usr/bin/env node
// Regenerate the clearly-labelled DEMO assets in assets/demo/ from their HTML sources.
// These stand in for real brand assets; replace them with your own files for a live ad.
import path from "node:path";
import fs from "node:fs";
import { capture } from "../adapters/media/capture.mjs";
import { ROOT } from "./lib/brief.mjs";

const out = (f) => path.join(ROOT, "assets/demo", f);

await capture({
  file: "assets/demo/src/brand-kit.html",
  scale: 1,
  transparent: true,
  width: 1400,
  height: 1800,
  shots: [
    { hash: "halcyon", selector: "#halcyon", out: out("halcyon-logo.png") },
    { hash: "aurora-logo", selector: "#aurora-logo", out: out("aurora-logo.png") },
    { hash: "aurora-can", selector: "#aurora-can", out: out("aurora-can.png") },
    { hash: "ledgerly-logo", selector: "#ledgerly-logo", out: out("ledgerly-logo.png") },
  ],
});
await capture({
  file: "assets/demo/src/ledgerly-app.html",
  width: 1600,
  height: 1000,
  scale: 2,
  shots: [
    { hash: "dashboard", out: out("ledgerly-dashboard.png") },
    { hash: "invoice", out: out("ledgerly-invoice.png") },
    { hash: "reminders", out: out("ledgerly-reminders.png") },
  ],
});
for (const f of fs.readdirSync(path.join(ROOT, "assets/demo")).filter((f) => f.endsWith(".png"))) {
  console.log(`  assets/demo/${f}  ${(fs.statSync(out(f)).size / 1024).toFixed(0)} KB`);
}
