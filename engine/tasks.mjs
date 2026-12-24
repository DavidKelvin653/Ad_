// Heavy work runs in its own process, never in the server's: rendering, exports, media analysis, quality checks.
// A crash, a memory spike or a tool that blocks cannot take the server down, and cancelling is certain:
//   1. ask politely (the task stops its renderer and removes its temporary files)
//   2. after `graceMs`, kill the process and everything it started
// If the server itself disappears, the task notices the closed channel and stops too.
import { fork, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isCredential } from "../scripts/lib/hf.mjs";

const CHILD = fileURLToPath(new URL("./task-child.mjs", import.meta.url));
const cancelled = () => Object.assign(new Error("cancelled"), { cancelled: true });

/** Kill a process and every descendant, including process groups its tools created. */
export function killTree(pid) {
  return new Promise((done) => {
    if (process.platform === "win32") return execFile("taskkill", ["/PID", String(pid), "/T", "/F"], () => done());
    execFile("ps", ["-eo", "pid=,ppid="], { maxBuffer: 32e6 }, (err, out) => {
      const rows = String(out || "").trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
      const all = new Set([pid]);
      for (let n = 0; n !== all.size;) { n = all.size; for (const [p, pp] of rows) if (all.has(pp)) all.add(p); }
      for (const p of [...all].reverse()) for (const target of [-p, p]) try { process.kill(target, "SIGKILL"); } catch { /* already gone, or not a group */ }
      done();
    });
  });
}

/** Run a named task (see task-child.mjs). Resolves with its result; rejects with its error (`cancelled` when stopped). */
export function runTask(name, args, { signal, onProgress = () => {}, graceMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(cancelled());
    // tasks never need a payment key or an API token
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !isCredential(k)));
    const child = fork(CHILD, [], { env, execArgv: ["--no-warnings"], stdio: ["ignore", "inherit", "inherit", "ipc"], windowsHide: true });
    let outcome = null, hard = null;
    const abort = () => {
      try { child.send({ abort: true }); } catch { /* exiting */ }
      hard = setTimeout(() => killTree(child.pid), graceMs);
    };
    signal?.addEventListener("abort", abort, { once: true });
    child.on("message", (m) => { if (m.progress) onProgress(m.progress); else outcome = m; });
    child.on("error", (e) => { outcome ??= { error: { message: e.message } }; });
    child.on("close", (code, sig) => {
      signal?.removeEventListener("abort", abort);
      clearTimeout(hard);
      if (outcome && "result" in outcome) return resolve(outcome.result);
      if (signal?.aborted) return reject(cancelled());
      if (outcome?.error) return reject(Object.assign(new Error(outcome.error.message), outcome.error));
      reject(Object.assign(new Error(`the ${name} process stopped unexpectedly (${sig || `exit ${code}`})`), { crashed: true }));
    });
    child.send({ name, args });
  });
}

/** Brief → checked video, in its own process. Same options and result as produce(). */
export const produceInTask = (brief, { signal, onProgress, ...opts } = {}) => runTask("produce", { brief, opts }, { signal, onProgress });
