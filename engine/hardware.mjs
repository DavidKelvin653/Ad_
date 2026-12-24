// What this computer can carry, and the render settings that follow. Memory is read as the process sees it: inside a
// container or under a limit, the limit counts, not the machine's total. Figures come from measurements under enforced
// memory limits (docs/HARDWARE.md); the 32 GB profile is an extrapolation and is labelled so.
import os from "node:os";
import { spawnSync } from "node:child_process";

const GB = 1024 ** 3;
export const PROFILES = {
  4: { workers: 1, lowMemory: true, fx: "lite", chunkSeconds: 6, label: "4 GB: one worker, light effects, short pieces" },
  8: { workers: 2, lowMemory: false, fx: "standard", chunkSeconds: 10, label: "8 GB: two workers, all effects" },
  16: { workers: 3, lowMemory: false, fx: "standard", chunkSeconds: 15, label: "16 GB: three workers, all effects" },
  32: { workers: 6, lowMemory: false, fx: "full", chunkSeconds: 30, label: "32 GB: up to six workers, densest scenes", measured: false },
};
// GB: what the renderer itself needs, and each worker on top (measured peaks, rounded up)
const NEED = { page: { base: 0.4, worker: 0.6 }, film: { base: 0.5, worker: 0.9 }, uhd: { base: 0.5, worker: 1.5 } };

export function memory() {
  const limit = process.constrainedMemory?.() || 0, total = limit > 0 && limit < os.totalmem() ? limit : os.totalmem();
  return { totalGB: total / GB, availableGB: Math.min(process.availableMemory?.() ?? os.freemem(), total) / GB };
}
/** 4, 8, 16 or 32. A "4 GB" computer reports a little less than 4, so the limits sit between sizes. ACS_MEMORY_PROFILE overrides. */
export function tierOf(totalGB = memory().totalGB) {
  const forced = Number(process.env.ACS_MEMORY_PROFILE); if (PROFILES[forced]) return forced;
  return totalGB < 6 ? 4 : totalGB < 12 ? 8 : totalGB < 24 ? 16 : 32;
}
/** Settings for one render, from the profile and from what is free right now. kind: page | film | uhd */
export function renderPlan({ kind = "page", mem = memory(), cores = os.availableParallelism(), tier = tierOf(mem.totalGB) } = {}) {
  const p = PROFILES[tier], n = NEED[kind], keep = Math.min(1, mem.totalGB * 0.08); // left for everything else
  const fit = Math.floor((mem.availableGB - keep - n.base) / n.worker), most = kind === "page" ? p.workers : Math.min(p.workers, tier === 32 ? 4 : 2); // 3D drawn by the processor already uses every core
  const workers = Math.max(1, Math.min(most, Math.max(1, cores - 1), fit));
  return { tier, workers, lowMemory: p.lowMemory || fit < 1, fx: p.fx, chunkSeconds: p.chunkSeconds, needGB: +(n.base + n.worker).toFixed(1), enough: mem.availableGB >= n.base + n.worker * 0.5 };
}
/** Can this machine render 4K now? One worker at 4K peaked at 1.3 GB, so memory that is free matters, not the size of the computer. */
export const uhdMemoryProblem = (mem = memory()) => { const p = renderPlan({ kind: "uhd", mem }); return mem.availableGB < p.needGB ? `4K needs about ${p.needGB} GB of free memory; ${mem.availableGB.toFixed(1)} GB is free` : null; };
export const planArgs = (p) => ["--workers", String(p.workers), p.lowMemory ? "--low-memory-mode" : "--no-low-memory-mode"];

/** Calls `onLow` once when free memory stays under the safety line. Returns a function that stops the watch. */
export function watchMemory(onLow, { read = memory, everyMs = 500 } = {}) {
  let low = 0;
  const t = setInterval(() => { const m = read(), line = Math.min(0.5, Math.max(0.2, m.totalGB * 0.05)); low = m.availableGB < line ? low + 1 : 0; if (low === 3) { clearInterval(t); onLow(m); } }, everyMs);
  t.unref?.();
  return () => clearInterval(t);
}
/**
 * Run a render with a safety net: when memory runs out or the renderer crashes, the piece is rendered again with fewer
 * workers instead of failing the film. `attempt(plan, signal)` resolves to {code, cancelled}.
 */
export async function withMemoryGuard(plan, attempt, { signal, watch = watchMemory, onRetry = () => {} } = {}) {
  for (let p = plan; ;) {
    const least = p.workers === 1 && p.lowMemory, ac = new AbortController(); let short = false;
    const stop = least ? () => {} : watch(() => { short = true; ac.abort(); }); // at the least there is nothing smaller to fall back to
    let r; try { r = await attempt(p, signal ? AbortSignal.any([signal, ac.signal]) : ac.signal); } finally { stop(); }
    if (signal?.aborted || (r.code === 0 && !short) || least) return { ...r, plan: p, short };
    const next = p.workers > 1 ? { ...p, workers: Math.floor(p.workers / 2) } : { ...p, lowMemory: true };
    onRetry({ from: p, to: next, reason: short ? "memory ran low" : `the renderer stopped (exit ${r.code})` }); p = next;
  }
}

const ENCODERS = { h264_nvenc: ["-preset", "p5"], h264_qsv: [], h264_videotoolbox: [], h264_amf: [], h264_vaapi: null };
let found;
/** The first hardware encoder that really encodes here, or null. Being listed by FFmpeg proves nothing, so each is tried. */
export function hardwareEncoder({ run = (args) => spawnSync("ffmpeg", args, { encoding: "utf8", timeout: 8000 }), again = false } = {}) {
  if (found !== undefined && !again) return found;
  const listed = run(["-hide_banner", "-encoders"]).stdout || ""; found = null;
  for (const [name, args] of Object.entries(ENCODERS)) if (args && listed.includes(name)) { const r = run(["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=0.5", "-pix_fmt", "yuv420p", "-c:v", name, ...args, "-b:v", "4M", "-f", "null", "-"]); if (r.status === 0) { found = { name, args }; break; } }
  return found;
}
/** Hardware encoding is chosen by the owner (it is faster, but larger or softer at the same bit rate). */
export const wantsHardware = (brief) => brief?.render?.gpu === true || process.env.ACS_HARDWARE_ENCODING === "1";
