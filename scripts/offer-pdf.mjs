#!/usr/bin/env node
// Turn an offer page (assets/offers/<name>/checklist.html) into its PDF and the picture the ads show. All on this computer.
//   node scripts/offer-pdf.mjs assets/offers/first-course-checklist
import path from "node:path";
import { chromium } from "playwright-core";
import { browserPath } from "../adapters/media/capture.mjs";
const dir = path.resolve(process.argv[2] || "assets/offers/first-course-checklist"), b = await chromium.launch({ executablePath: browserPath() }), p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2.5 });
await p.goto(`file://${dir}/checklist.html`); await p.evaluate(() => document.fonts.ready);
const over = await p.evaluate(() => document.documentElement.scrollHeight - 1123); if (over > 1) console.warn(`the page is ${over} px too long`);
await p.pdf({ path: path.join(dir, "first-course-checklist.pdf"), preferCSSPageSize: true, printBackground: true });
// the ads' screen window on a 9:16 film is 1.452 times as wide as high: a picture of exactly that shape is seen whole
const H = await p.evaluate(() => Math.round(document.querySelectorAll("section h2")[2].getBoundingClientRect().bottom + 5)), W = Math.min(794, Math.round(H * 1.452)), X = Math.round((794 - W) / 2);
await p.screenshot({ path: path.join(dir, "preview.png"), clip: { x: X, y: 0, width: W, height: H } });
console.log(W, H, JSON.stringify(await p.evaluate(([X, W, H]) => [...document.querySelectorAll(".n,section")].slice(0, 2).map((e) => { const r = e.getBoundingClientRect(); return [(r.x - X) / W, r.y / H, r.width / W, r.height / H].map((v) => +v.toFixed(3)); }), [X, W, H])));
await b.close();
