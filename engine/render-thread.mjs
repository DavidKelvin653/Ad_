// Runs produce() on its own thread. Rendering uses blocking tools (checks, FFmpeg, voice), which would otherwise
// freeze the studio server: no progress, no cancel, dropped connections. Same options and result as produce().
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

export function produceInThread(brief, { signal, onProgress = () => {}, ...opts } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(Object.assign(new Error("render cancelled"), { cancelled: true }));
    const w = new Worker(new URL(import.meta.url), { workerData: { acsRender: true, brief, opts } });
    const abort = () => w.postMessage("abort");
    signal?.addEventListener("abort", abort, { once: true });
    let settled = false;
    const end = (fn, v) => { if (settled) return; settled = true; signal?.removeEventListener("abort", abort); fn(v); };
    w.on("message", (m) => {
      if (m.progress) return onProgress(m.progress);
      if (m.result) end(resolve, m.result);
      else end(reject, Object.assign(new Error(m.error.message), m.error));
    });
    w.on("error", (e) => end(reject, e));
    w.on("exit", (code) => end(reject, new Error(`the render thread stopped unexpectedly (${code})`)));
  });
}

if (!isMainThread && workerData?.acsRender) {
  const ac = new AbortController();
  parentPort.on("message", () => ac.abort());
  try {
    const { produce } = await import("./index.mjs");
    parentPort.postMessage({ result: await produce(workerData.brief, { ...workerData.opts, signal: ac.signal, onProgress: (progress) => parentPort.postMessage({ progress }) }) });
  } catch (e) { parentPort.postMessage({ error: { message: e.message, problems: e.problems, cancelled: !!e.cancelled } }); }
  parentPort.close();
}
