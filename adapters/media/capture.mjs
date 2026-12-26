// Screenshot capture of a local HTML file or an explicitly authorised URL, using
// playwright-core with an already-installed Chrome/Chromium (no browser download).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "../../scripts/lib/brief.mjs";
import { hyperframesCli } from "../../scripts/lib/hf.mjs";

export function browserPath() {
  if (process.env.ACS_CHROME_PATH) return process.env.ACS_CHROME_PATH;
  try {
    const r = hyperframesCli(["browser", "path"], { allowFail: true });
    const p = (r.stdout || "").trim().split(/\r?\n/).pop();
    if (p && fs.existsSync(p)) return p;
  } catch {}
  return undefined; // let Playwright use its own installed browser if any
}

/**
 * @param {object} o
 * @param {string} [o.file] local HTML file (must be inside the repository)
 * @param {string} [o.url] remote URL (requires authorized: true)
 * @param {string} [o.hash] fragment appended to the file URL
 * @param {Array<{out, hash?, selector?, width?, height?}>} o.shots
 */
export async function capture({ file, url, authorized = false, width = 1600, height = 1000, scale = 2, transparent = false, shots }) {
  let target;
  if (file) {
    const abs = path.resolve(ROOT, file);
    if (!abs.startsWith(ROOT + path.sep)) throw new Error(`capture: ${file} is outside the project`);
    target = pathToFileURL(abs).href;
  } else if (url) {
    if (!authorized) throw new Error("capture: remote URLs need --authorized (only capture pages you are allowed to show, never logged-in or customer data)");
    target = url;
  } else throw new Error("capture: give file or url");

  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: browserPath() });
  try {
    const results = [];
    for (const s of shots) {
      const page = await browser.newPage({ viewport: { width: s.width || width, height: s.height || height }, deviceScaleFactor: scale });
      await page.goto(target + (s.hash ? `#${s.hash}` : ""), { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(150);
      fs.mkdirSync(path.dirname(s.out), { recursive: true });
      const opts = { path: s.out, omitBackground: transparent };
      if (s.selector) await page.locator(s.selector).screenshot(opts);
      else await page.screenshot(opts);
      results.push(s.out);
      await page.close();
    }
    return results;
  } finally {
    await browser.close();
  }
}
