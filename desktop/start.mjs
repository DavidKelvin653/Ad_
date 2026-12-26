// What the start file of the downloaded app runs: the person's own folder, a free port, the browser. No terminal knowledge needed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), FOLDER = "AI Commercial Studio";
process.env.ACS_EDITION ||= "desktop";
process.env.ACS_WORKSPACE ||= path.join(os.homedir(), FOLDER); // projects and videos live here, so replacing the app never touches them
const mine = process.env.ACS_WORKSPACE, say = (m) => console.log(`  ${m}`);

function open(url) {
  if (process.env.ACS_NO_BROWSER) return;
  const [cmd, args] = process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  const c = spawn(cmd, args, { stdio: "ignore", detached: true }); c.on("error", () => {}); c.unref();
}
/** Is a studio with the same folder already open there? */
async function already(url) { try { const r = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1500) }), j = await r.json(); return j.app === "ai-commercial-studio" ? j : null; } catch { return null; } }

console.log(`\n  ${FOLDER}\n`);
try {
  fs.mkdirSync(mine, { recursive: true });
  const demo = path.join(mine, "assets", "demo"); if (!fs.existsSync(demo)) fs.cpSync(path.join(HERE, "assets", "demo"), demo, { recursive: true });
  fs.mkdirSync(path.join(mine, "assets", "user"), { recursive: true });
  const first = Number(process.env.ACS_PORT || 4317), ports = Array.from({ length: 20 }, (_, i) => first + i);
  const lock = path.join(mine, "studio-data", "open.json"), { url: last, from } = (() => { try { return JSON.parse(fs.readFileSync(lock, "utf8")); } catch { return {}; } })();
  if (last && /^http:\/\/127\.0\.0\.1:\d+$/.test(last) && (await already(last))) { if (from !== HERE) throw new Error(`another copy of the app is open${from ? ` (from ${from})` : ""}. Close its window first, then start this one`); say(`It is already open: ${last}`); open(last); process.exit(0); }
  const { start } = await import("../server/index.mjs"); let url;
  for (const port of ports) try { url = await start({ port, host: "127.0.0.1" }); break; } catch (e) { if (e.code !== "EADDRINUSE" && e.code !== "EACCES") throw e; }
  if (!url) throw new Error(`ports ${ports[0]} to ${ports.at(-1)} are all in use by other programs`);
  fs.mkdirSync(path.dirname(lock), { recursive: true }); fs.writeFileSync(lock, JSON.stringify({ url, from: HERE })); process.on("exit", () => fs.rmSync(lock, { force: true }));
  say(`Open in your browser: ${url}`); say(`Your videos are kept in: ${mine}`); say("Keep this window open while you work. Close it, or press Quit in the app, to stop.\n"); open(url);
} catch (e) { console.error(`\n  The app could not start: ${e.message}\n`); process.exitCode = 1; }
