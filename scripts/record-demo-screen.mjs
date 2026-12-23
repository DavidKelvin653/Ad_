#!/usr/bin/env node
// Record a genuine screen recording of the fictional Ledgerly demo app (assets/demo/src/ledgerly-app.html)
// with Playwright: real navigation, a visible cursor, clicks and typing, plus idle pauses — the kind of
// raw capture people export from Loom/OBS. Output: assets/demo/ledgerly-screen.webm (clearly a demo).
//   npm run assets:screen
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ROOT } from "./lib/brief.mjs";
import { ffmpeg } from "../adapters/media/ffmpeg.mjs";

const W = 1600, H = 1000;
const outDir = path.join(ROOT, "assets/demo");
const tmp = fs.mkdtempSync(path.join(outDir, ".rec-"));
const exe = ["/opt/pw-browsers/chromium", process.env.CHROME_PATH].find((p) => p && fs.existsSync(p));
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: tmp, size: { width: W, height: H } } });
const page = await ctx.newPage();
const url = "file://" + path.join(ROOT, "assets/demo/src/ledgerly-app.html");

// a visible cursor (headless recordings have none) that follows real mouse events
const CURSOR = `
(() => {
  if (document.getElementById("__cur")) return;
  const c = document.createElement("div"); c.id = "__cur";
  c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-7.5L20 11z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: "fixed", left: "0", top: "0", zIndex: 99999, pointerEvents: "none", transform: "translate(800px,500px)" });
  document.documentElement.appendChild(c);
  addEventListener("mousemove", (e) => (c.style.transform = "translate(" + e.clientX + "px," + e.clientY + "px)"), true);
  addEventListener("mousedown", () => { c.style.filter = "drop-shadow(0 0 6px #4F46E5)"; }, true);
  addEventListener("mouseup", () => { c.style.filter = ""; }, true);
})();`;
// a real text field for the typing beat
const FIELD = `
(() => {
  const s = document.querySelector(".search"); if (!s || s.querySelector("input")) return;
  s.innerHTML = '<input id="q" placeholder="Search invoices, clients…" style="border:0;outline:0;background:transparent;font:inherit;width:100%">';
})();`;
let loaded = false;
async function go(hash) {
  if (!loaded) { await page.goto(url + "#" + hash); loaded = true; }
  // in-app navigation, as a click on the sidebar would do it
  await page.evaluate((s) => {
    document.body.dataset.s = s;
    document.querySelectorAll(".nav").forEach((n) => n.classList.toggle("on", n.dataset.n === s));
  }, hash);
  await page.evaluate(CURSOR);
  await page.evaluate(FIELD);
}
async function glide(x, y, steps = 28) { await page.mouse.move(x, y, { steps }); }
const pause = (ms) => page.waitForTimeout(ms);

await go("dashboard");
await page.mouse.move(800, 500);
await pause(1800); // idle at the start, like a real recording
await glide(1030, 52);
await page.mouse.click(1030, 52);
await page.keyboard.type("Acme Studio", { delay: 110 });
await pause(900);
await glide(140, 168);
await page.mouse.down(); await page.mouse.up();
await go("invoice");
await page.mouse.move(140, 168);
await pause(700);
await glide(700, 420, 36);
await pause(600);
await glide(1430, 52, 30); // "Send invoice"
await page.mouse.down(); await pause(120); await page.mouse.up();
await pause(2600); // long idle: should be sped up by the editor
await glide(150, 262);
await page.mouse.down(); await page.mouse.up();
await go("reminders");
await page.mouse.move(150, 262);
await pause(800);
await glide(1180, 330, 34);
await page.mouse.down(); await pause(120); await page.mouse.up();
await pause(1500);
await ctx.close();
await browser.close();

const raw = fs.readdirSync(tmp).find((f) => f.endsWith(".webm"));
const out = path.join(outDir, "ledgerly-screen.mp4");
// normalise to constant 30 fps H.264 so every tool (and HyperFrames) seeks it frame-accurately
ffmpeg(["-i", path.join(tmp, raw), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-movflags", "+faststart", "-an", out]);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`  ${path.relative(ROOT, out)}  ${(fs.statSync(out).size / 1e6).toFixed(2)} MB`);
