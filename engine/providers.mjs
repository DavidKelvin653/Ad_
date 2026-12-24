// Compute provider adapters. A provider is optional acceleration: same brief, same composition, same QC.
// Interface:
//   { id, category, remote, simulated, available() -> {ok, reason?},
//     price(job) -> {estimate, breakdown}                     // integer micro-USD, no side effects
//     run(job, {signal, idemKey}) -> {file, actual, units} }  // rejects with err.providerCost when a failed
//                                                             // attempt was still billed
// Nothing here is active by default: a provider must be configured, allowed by the local-only switch, and
// approved by an administrator in the ledger before a job can reserve money on it.
import fs from "node:fs";
import path from "node:path";
import { localOnly } from "./capabilities.mjs";
import { USD } from "./ledger.mjs";
import { resolveMedia } from "../scripts/lib/brief.mjs";

const micros = (usd) => Math.ceil(usd * USD);

/** Remove credentials from anything that may be logged, stored or shown. */
export function redact(text) {
  let s = String(text ?? "");
  for (const [k, v] of Object.entries(process.env)) if (v && v.length >= 6 && /(KEY|TOKEN|SECRET|PASSWORD)/i.test(k)) s = s.split(v).join("[redacted]");
  return s
    .replace(/(authorization\s*[:=]\s*)(bearer\s+)?[^\s"',}]+/gi, "$1[redacted]")
    .replace(/\bbearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, "Bearer [redacted]")
    .replace(/([?&](?:api[_-]?key|token|secret|signature)=)[^&\s"']+/gi, "$1[redacted]");
}

/** The brief's own media, inlined for a worker that has its own workspace. Nothing else is sent. */
export function mediaFor(brief) {
  const refs = [...(brief.assets || []).map((a) => a.path), brief.brand?.logo, brief.audio?.musicPath, brief.voice?.path].filter(Boolean);
  const problems = [];
  const files = [...new Set(refs)].map((p) => ({ path: p, abs: resolveMedia(p, problems, "provider job") }));
  if (problems.length) throw new Error(problems.join("; "));
  return files.map((f) => ({ path: f.path, data: fs.readFileSync(f.abs).toString("base64") }));
}

/** Cost = billed compute time + start-up + storage/delivery + allowance for one retry in ten. */
export function computePrice({ seconds, usdPerSecond, startupSeconds = 0, minimumSeconds = 0, outputMB = 10, usdPerGB = 0, inference = 0, retryAllowance = 0.1 }) {
  const compute = micros(Math.max(minimumSeconds, seconds + startupSeconds) * usdPerSecond);
  const delivery = micros((outputMB / 1024) * usdPerGB);
  const model = micros(inference);
  const retry = Math.ceil((compute + model) * retryAllowance);
  return { estimate: compute + delivery + model + retry, breakdown: { compute, delivery, inference: model, retry } };
}

/**
 * Simulated provider for development and tests. It spends nothing and calls nothing; its prices are made up.
 * `script` controls outcomes: "ok", "fail", "fail-billed" (provider charges for the failure), "overrun", "hang".
 */
export function mockProvider({ id = "mock-gpu", category = "render", usdPerSecond = 0.001, script = ["ok"], render } = {}) {
  let n = 0;
  return {
    id, category, remote: false, simulated: true, calls: [],
    available: () => (process.env.ACS_MOCK_PROVIDERS === "1" ? { ok: true } : { ok: false, reason: "mock providers are for tests only (ACS_MOCK_PROVIDERS=1)" }),
    price: (job) => computePrice({ seconds: job.durationSeconds * 2, usdPerSecond, startupSeconds: 10 }),
    async run(job, { signal, idemKey } = {}) {
      const outcome = script[Math.min(n++, script.length - 1)];
      this.calls.push({ idemKey, outcome });
      const { estimate } = this.price(job);
      if (outcome === "hang") await new Promise((_, rej) => signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { providerCost: Math.round(estimate / 4) })), { once: true }));
      if (outcome === "fail") throw new Error("simulated worker failure");
      if (outcome === "fail-billed") throw Object.assign(new Error("simulated failure after billing started"), { providerCost: Math.round(estimate / 2) });
      const file = render ? await render(job, { signal }) : null;
      return { file, actual: outcome === "overrun" ? estimate * 5 : Math.round(estimate * 0.8), units: { simulated: true } };
    },
  };
}

/**
 * On-demand HTTP render worker that the operator runs or rents (scale-to-zero). Configured by
 * ACS_WORKER_URL, ACS_WORKER_TOKEN and ACS_WORKER_USD_PER_SECOND. The worker contract is in docs/COST_ARCHITECTURE.md.
 */
export function httpWorker({ id = "http-worker", url = process.env.ACS_WORKER_URL, token = process.env.ACS_WORKER_TOKEN, usdPerSecond = Number(process.env.ACS_WORKER_USD_PER_SECOND), speedFactor = 1, startupSeconds = 30, outDir } = {}) {
  const loopback = (() => { try { return ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname); } catch { return false; } })();
  return {
    id, category: "render", remote: !loopback, simulated: false,
    available() {
      if (!url || !token) return { ok: false, reason: "set ACS_WORKER_URL and ACS_WORKER_TOKEN" };
      if (!(usdPerSecond > 0)) return { ok: false, reason: "set ACS_WORKER_USD_PER_SECOND to the worker's real price" };
      if (!loopback && !/^https:/.test(url)) return { ok: false, reason: "a remote worker must use https" };
      if (!loopback && localOnly()) return { ok: false, reason: "local-only mode is on (ACS_LOCAL_ONLY=0 lifts it)" };
      return { ok: true };
    },
    price: (job) => computePrice({ seconds: job.durationSeconds * 5 * speedFactor, usdPerSecond, startupSeconds }),
    async run(job, { signal, idemKey }) {
      const r = await fetch(new URL("/render", url), { method: "POST", signal, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "idempotency-key": idemKey }, body: JSON.stringify({ brief: job.brief, quality: job.quality, maxSeconds: job.maxSeconds, assets: mediaFor(job.brief) }) });
      const billed = Number(r.headers.get("x-billed-seconds"));
      const cost = Number.isFinite(billed) && billed >= 0 && r.headers.has("x-billed-seconds") ? micros(billed * usdPerSecond) : null;
      if (!r.ok) throw Object.assign(new Error(redact(`worker answered ${r.status}: ${(await r.text()).slice(0, 200)}`)), { providerCost: cost || 0 });
      // an unreported cost is settled at the full estimate rather than guessed low
      const actual = cost ?? this.price(job).estimate;
      const dir = outDir || job.outDir;
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, `${job.id}.worker.mp4`);
      try { fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); } catch (e) { throw Object.assign(e, { providerCost: actual }); }
      return { file, actual, units: { billedSeconds: cost == null ? null : billed } };
    },
  };
}
