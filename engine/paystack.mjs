// Minimal Paystack client: start a checkout and ask what happened to it. The secret key stays in this process, is
// sent only to Paystack, and never appears in errors. Another address is accepted only on this machine (for tests).
import { localOnly } from "./capabilities.mjs";
import { LedgerError } from "./ledger.mjs";

export const PAYSTACK = "https://api.paystack.co";
const loopback = (u) => ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);

export class Paystack {
  constructor({ key, url = process.env.ACS_PAYSTACK_URL || PAYSTACK }) {
    const u = new URL(url);
    if (u.origin !== PAYSTACK && !loopback(u)) throw new Error("ACS_PAYSTACK_URL may only point at this machine");
    Object.assign(this, { key, base: u.origin, real: u.origin === PAYSTACK });
  }
  problem() { return this.real && localOnly() ? "local-only mode is on (ACS_LOCAL_ONLY=0 lets the studio reach Paystack)" : null; }
  async call(method, path, body) {
    const off = this.problem();
    if (off) throw new LedgerError("payments_off", off);
    let r, j;
    try {
      r = await fetch(this.base + path, { method, redirect: "error", signal: AbortSignal.timeout(15000), headers: { authorization: `Bearer ${this.key}`, "content-type": "application/json" }, body: body && JSON.stringify(body) });
      j = await r.json();
    } catch { throw new LedgerError("provider_error", "Paystack could not be reached; nothing was charged by this step. Try again."); }
    if (!r.ok || j?.status !== true || !j.data) throw new LedgerError("provider_error", `Paystack answered: ${String(j?.message || `HTTP ${r.status}`).slice(0, 200)}`, { httpStatus: r.status });
    return j.data;
  }
  async initialize({ email, amount, currency, reference, callbackUrl }) {
    const d = await this.call("POST", "/transaction/initialize", { email, amount, currency, reference, callback_url: callbackUrl });
    let u; try { u = new URL(d.authorization_url); } catch { u = null; }
    // the buyer is sent to this page, so it must be Paystack's
    const ok = u && (this.real ? u.protocol === "https:" && (u.hostname === "paystack.com" || u.hostname.endsWith(".paystack.com")) : loopback(u));
    if (!ok || d.reference !== reference) throw new LedgerError("provider_error", "Paystack returned an unexpected checkout page");
    return u.href;
  }
  verify(reference) { return this.call("GET", `/transaction/verify/${encodeURIComponent(reference)}`); }
}
