// Compute policy: where a job runs and who pays. Local rendering is always free and always available;
// a provider job goes quote → approval → reservation → bounded attempts → settle.
import crypto from "node:crypto";
import { LedgerError } from "./ledger.mjs";
import { redact } from "./providers.mjs";

export const LIMITS = { maxAttempts: 2, maxSeconds: 900, maxDurationSeconds: 60, concurrency: 2 };

export class Compute {
  constructor({ ledger, providers = [], limits = {} }) {
    this.ledger = ledger;
    this.limits = { ...LIMITS, ...limits };
    this.providers = new Map(providers.map((p) => [p.id, p]));
    for (const p of providers) ledger.registerProvider({ id: p.id, category: p.category });
    this.active = new Map(); // idemKey -> promise, so a repeated request joins the running job
  }

  list() {
    const st = new Map(this.ledger.status().providers.map((p) => [p.id, p]));
    return [...this.providers.values()].map((p) => ({ id: p.id, category: p.category, simulated: p.simulated, remote: p.remote, configured: p.available(), approved: !!st.get(p.id)?.approved, monthlyCap: st.get(p.id)?.monthlyCap ?? null }));
  }

  static specHash(brief, quality) { return crypto.createHash("sha256").update(JSON.stringify([brief, quality])).digest("hex"); }
  job(brief, quality) { return { id: brief.projectId, brief, quality, durationSeconds: brief.durationSeconds, maxSeconds: this.limits.maxSeconds }; }

  quote({ brief, quality = "final", provider, tenant = "default" }) {
    const p = this.providers.get(provider);
    if (!p) throw new LedgerError("unknown_provider", `no provider ${provider}`);
    const av = p.available();
    if (!av.ok) throw new LedgerError("provider_unavailable", av.reason);
    if (brief.durationSeconds > this.limits.maxDurationSeconds) throw new LedgerError("too_long", `provider jobs are limited to ${this.limits.maxDurationSeconds} s`);
    const { estimate, breakdown } = p.price(this.job(brief, quality));
    return { ...this.ledger.quote({ tenant, provider, category: p.category, estimate, breakdown, specHash: Compute.specHash(brief, quality) }), simulated: p.simulated };
  }

  /** Run an approved quote. Never starts unless the full approved maximum is held in the ledger first. */
  run(req) {
    if (!req.idemKey) return Promise.reject(new LedgerError("idempotency_required", "an idempotency key is required"));
    if (this.active.has(req.idemKey)) return this.active.get(req.idemKey);
    const p = this._run(req).finally(() => this.active.delete(req.idemKey));
    this.active.set(req.idemKey, p);
    return p;
  }

  async _run({ quote, brief, quality = "final", maxAuthorised, idemKey, funding = "customer", signal, outDir, accept }) {
    // the ledger's own copy of the quote is authoritative: its provider runs, for its wallet, and nothing the request says changes that
    const saved = this.ledger.db.prepare("SELECT spec_hash, provider, tenant FROM quotes WHERE id=?").get(quote.id);
    if (!saved) throw new LedgerError("unknown_quote", "quote not found");
    if (quote.provider && quote.provider !== saved.provider) throw new LedgerError("quote_mismatch", `this quote is for ${saved.provider}; request a quote for ${quote.provider}`);
    const provider = this.providers.get(saved.provider);
    const av = provider?.available() || { ok: false, reason: `no provider ${saved.provider}` };
    if (!av.ok) throw new LedgerError("provider_unavailable", av.reason);
    if (saved.tenant.endsWith("#test") && !provider.simulated) throw new LedgerError("quote_mismatch", "test credits only pay for simulated jobs");
    if (saved.spec_hash !== Compute.specHash(brief, quality)) throw new LedgerError("quote_mismatch", "the project changed after it was quoted; request a new quote");
    if (this.active.size >= this.limits.concurrency) throw new LedgerError("too_many_jobs", `at most ${this.limits.concurrency} provider jobs run at once`);
    const hold = this.ledger.reserve({ quoteId: quote.id, maxAuthorised, idemKey, jobId: brief.projectId, funding });
    if (hold.duplicate) return { status: hold.status, reservation: hold, duplicate: true };

    const job = { ...this.job(brief, quality), outDir };
    let spentOnFailures = 0, lastError;
    for (let attempt = 1; attempt <= this.limits.maxAttempts; attempt++) {
      const sig = AbortSignal.any([AbortSignal.timeout(this.limits.maxSeconds * 1000), ...(signal ? [signal] : [])]);
      try {
        const out = await provider.run(job, { signal: sig, idemKey: `${idemKey}:${attempt}` });
        // quality checks come before the charge: a video that fails them counts as a failed attempt
        if (accept) try { await accept(out.file); } catch (e) { throw Object.assign(e, { providerCost: out.actual }); }
        const reservation = this.ledger.commit(hold.id, out.actual, { note: provider.simulated ? "SIMULATED cost" : "" });
        // attempts that failed but were billed are the operator's cost, not the customer's
        if (spentOnFailures) this.ledger.recordFailedCost(hold.id, spentOnFailures);
        return { status: "committed", file: out.file, reservation, attempts: attempt, simulated: provider.simulated };
      } catch (e) {
        lastError = e;
        spentOnFailures += e.providerCost || 0;
        if (sig.aborted) break; // cancelled or timed out: do not retry
        if (spentOnFailures >= maxAuthorised) break; // never burn more than was authorised on retries
      }
    }
    const cancelled = !!signal?.aborted;
    const reservation = this.ledger.release(hold.id, { reason: cancelled ? "cancelled" : "failed", providerCost: spentOnFailures });
    return { status: cancelled ? "cancelled" : "failed", error: redact(lastError?.message), reservation, fallback: "render locally (free)" };
  }
}
