// Run the project-pinned HyperFrames CLI without a shell (works the same on Windows).
import path from "node:path";
import fs from "node:fs";
import { spawnSync, spawn } from "node:child_process";
import { ROOT, PKG_ROOT } from "./brief.mjs";

export const HF_BIN = path.join(PKG_ROOT, "node_modules", "hyperframes", "bin", "hyperframes.mjs");

// Optional isolated Python for Kokoro narration (created by: python -m venv .venv-voice).
export const VOICE_PYTHON = [path.join(PKG_ROOT, ".venv-voice", "bin", "python"), path.join(PKG_ROOT, ".venv-voice", "Scripts", "python.exe")].find((p) => fs.existsSync(p));

// The renderer, its browser and the voice tool never need a credential, so they never receive one.
export const isCredential = (name) => /(KEY|TOKEN|SECRET|PASSWORD|CREDENTIALS)/i.test(name);
export const HF_ENV = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !isCredential(k))),
  HYPERFRAMES_NO_TELEMETRY: "1",
  DO_NOT_TRACK: "1",
  HYPERFRAMES_SKIP_SKILLS: "1",
  ...(VOICE_PYTHON && !process.env.HYPERFRAMES_PYTHON ? { HYPERFRAMES_PYTHON: VOICE_PYTHON } : {}),
};

export function hyperframesCli(args, opts = {}) {
  if (!fs.existsSync(HF_BIN)) throw new Error("HyperFrames is not installed. Run: npm ci");
  const r = spawnSync(process.execPath, [HF_BIN, ...args], { encoding: "utf8", env: HF_ENV, maxBuffer: 256 * 1024 * 1024, ...opts });
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`hyperframes ${args[0]} failed (exit ${r.status}):\n${(r.stderr || "").slice(-3000)}\n${(r.stdout || "").slice(-3000)}`);
  }
  return r;
}

/** Streaming variant for long renders: shows progress lines, returns {code, output}. */
export function hyperframesStream(args, { cwd, logFile, signal, onProgress } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve({ code: null, output: "", cancelled: true });
    // own process group, so cancelling also stops the Chrome workers it launched
    const child = spawn(process.execPath, [HF_BIN, ...args], { cwd, env: HF_ENV, detached: process.platform !== "win32" });
    let cancelled = false;
    const kill = () => {
      cancelled = true;
      const k = (sig) => { try { process.platform === "win32" ? child.kill(sig) : process.kill(-child.pid, sig); } catch {} };
      k("SIGTERM");
      setTimeout(() => k("SIGKILL"), 3000).unref();
    };
    signal?.addEventListener("abort", kill, { once: true });
    let output = "", stdout = "", tail = "";
    const log = logFile ? fs.createWriteStream(logFile) : null;
    const onData = (d) => {
      const s = d.toString();
      output += s;
      // the renderer reports machine-readable progress lines: @hf-progress {"code":"capture","pct":42}
      if (onProgress) { const lines = (tail + s).split(/\r?\n/); tail = lines.pop(); for (const l of lines) { const m = /@hf-progress .*"pct":(\d+(?:\.\d+)?)/.exec(l); if (m) onProgress(Number(m[1])); } }
      log?.write(s);
      for (const line of s.split(/\r?\n/)) {
        if (/Render complete|rendered in|error|Error|warn/i.test(line) && !line.startsWith("@hf-")) process.stdout.write("  " + line.trim() + "\n");
      }
    };
    child.stdout.on("data", (d) => { stdout += d; onData(d); });
    child.stderr.on("data", onData);
    child.on("close", (code) => {
      signal?.removeEventListener("abort", kill);
      log?.end();
      resolve({ code: cancelled ? null : code, output, stdout, cancelled });
    });
  });
}
