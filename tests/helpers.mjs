// Shared by server tests: a real studio server on a random port with its own workspace.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PKG_ROOT } from "../scripts/lib/brief.mjs";
import { Studio } from "../sdk/client.mjs";

export const MASTER = "master-token-for-tests";
const kids = new Set(), dirs = [];
export const PNG = fs.readFileSync(path.join(PKG_ROOT, "assets/demo/ledgerly-dashboard.png"));
export function workspace() { const d = fs.mkdtempSync(path.join(os.tmpdir(), "acs-t-")); dirs.push(d); return d; }
export async function studio(env = {}, ws = workspace()) {
  const port = 20000 + Math.floor(Math.random() * 20000), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["--no-warnings", path.join(PKG_ROOT, "server/index.mjs")], { env: { ...process.env, ACS_API_TOKEN: MASTER, ACS_PORT: String(port), ACS_WORKSPACE: ws, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  kids.add(child); child.on("exit", () => kids.delete(child));
  let log = "";
  await new Promise((res, rej) => { for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { log += d; if (log.includes("Studio")) res(); }); child.on("exit", (c) => rej(new Error(`exit ${c}: ${log}`))); });
  const file = (n) => path.join(ws, "studio-data", `${n}.json`), read = (n) => (fs.existsSync(file(n)) ? JSON.parse(fs.readFileSync(file(n), "utf8")) : []);
  const s = {
    base, ws, child, read, admin: new Studio({ baseUrl: base, apiKey: MASTER }),
    edit: (n, fn) => fs.writeFileSync(file(n), JSON.stringify(fn(read(n)))),
    as: async (name, scopes) => new Studio({ baseUrl: base, apiKey: (await s.admin.req("POST", "/api/keys", { name, scopes })).secret }),
    stop: (sig = "SIGTERM") => new Promise((r) => { if (child.exitCode !== null || child.signalCode) return r(); child.on("exit", r); child.kill(sig); }),
  };
  return s;
}
export async function cleanUp() {
  await Promise.all([...kids].map((k) => new Promise((r) => { k.on("exit", r); k.kill(); })));
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
}
export const refused = (status, re = /./) => (e) => e.status === status && re.test(e.message);
export const until = async (fn, ms = 20000, what = "condition") => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) { const v = await fn(); if (v) return v; } throw new Error(`timed out: ${what}`); };
