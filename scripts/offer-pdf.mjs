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
const H = await p.evaluate(() => Math.round(document.querySelectorAll("section")[1].getBoundingClientRect().bottom + 9)); // the title and the first two steps
await p.screenshot({ path: path.join(dir, "preview.png"), clip: { x: 0, y: 0, width: 794, height: H } });
console.log(JSON.stringify(await p.evaluate((H) => [...document.querySelectorAll("header,.n,section")].map((e) => { const r = e.getBoundingClientRect(); return [e.className || e.tagName, +(r.x / 794).toFixed(3), +(r.y / H).toFixed(3), +(r.width / 794).toFixed(3), +(r.height / H).toFixed(3)]; }), H)));
await b.close();
