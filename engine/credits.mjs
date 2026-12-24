// Buying credits: order → payment provider → signed webhook → wallet. The browser is never believed: only a webhook
// signed with the provider's secret, for the exact amount and currency of an order this server created, adds credits.
// The payment ledger in engine/payments/ was added with TorchForge (node-payments, its 11 tests included); this file
// adds what it does not do: check the amount paid, credit the wallet once, and take credits back on refunds.
//   ACS_PAYMENT_SECRET   the provider's webhook secret (Paystack: your secret key). Without it, webhooks are refused.
//   ACS_PAYMENT_SCHEME   paystack (default) | timestamped-hmac
//   ACS_PAYMENT_TEST=1   also accept the provider's test-mode events (they are not real money)
import crypto from "node:crypto";
import { createPayments, verifySignature, verifyPaystackSignature, BadSignature } from "./payments/lib/payments.mjs";
import { LedgerError } from "./ledger.mjs";

export class Credits {
  constructor({ ledger, tenant = "default", secret = process.env.ACS_PAYMENT_SECRET, scheme = process.env.ACS_PAYMENT_SCHEME || "paystack", allowTest = process.env.ACS_PAYMENT_TEST === "1" }) {
    Object.assign(this, { ledger, tenant, secret, scheme, allowTest });
    this.db = ledger.db;
    this.payments = createPayments(this.db);
    this.db.exec("CREATE TABLE IF NOT EXISTS credit_packs(id TEXT PRIMARY KEY, amount INTEGER NOT NULL, currency TEXT NOT NULL, micros INTEGER NOT NULL)");
    this.settle(); // finish anything a crash interrupted between "paid" and "credited"
  }
  packs() { return this.db.prepare("SELECT * FROM credit_packs ORDER BY amount").all().map((p) => ({ ...p })); }
  /** Administrator: what is on sale. `amount` in the currency's minor units (cents, kobo); `micros` = credits granted. */
  setPack({ id, amount, currency, micros }) {
    if (!/^[a-z0-9-]{1,40}$/.test(id || "") || !/^[A-Z]{3}$/.test(currency || "") || ![amount, micros].every((n) => Number.isSafeInteger(n) && n > 0)) throw new LedgerError("bad_pack", "a pack needs id, amount (minor units), currency (e.g. NGN) and micros");
    this.db.prepare("INSERT INTO credit_packs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET amount=excluded.amount, currency=excluded.currency, micros=excluded.micros").run(id, amount, currency, micros);
    return this.packs();
  }
  removePack(id) { this.db.prepare("DELETE FROM credit_packs WHERE id=?").run(id); return this.packs(); }

  /** Create an order at the server's price. Pass `reference`, `amount` and `currency` to the payment provider. */
  order(packId) {
    const p = this.db.prepare("SELECT * FROM credit_packs WHERE id=?").get(packId ?? null);
    if (!p) throw new LedgerError("unknown_pack", "no such credit pack");
    const reference = `acs-${crypto.randomBytes(12).toString("hex")}`;
    this.payments.createPayment(p.amount, p.currency, reference, { tenant: this.tenant, micros: p.micros, pack: p.id });
    return { reference, amount: p.amount, currency: p.currency, credits: p.micros };
  }

  /** Handle the provider's raw request body. Throws BadSignature, or LedgerError for a mismatch. */
  webhook(raw, header) {
    if (!this.secret) throw new LedgerError("payments_off", "payments are not set up on this server");
    if (this.scheme === "paystack") verifyPaystackSignature(raw, header, this.secret);
    else verifySignature(raw, header, this.secret, Math.floor(Date.now() / 1000));
    let e; try { e = JSON.parse(raw.toString("utf8")); } catch { throw new LedgerError("bad_event", "not a valid event"); }
    const d = e?.data || {};
    if (d.domain === "test" && !this.allowTest) return "ignored-test-mode";
    // a payment must match its order: a correctly signed event for less money, or other money, buys nothing
    if (["charge.success", "payment.captured"].includes(e.event || e.type)) {
      const o = this.db.prepare("SELECT * FROM payments WHERE idempotency_key=?").get(d.reference ?? d.idempotencyKey ?? null);
      if (o && (d.amount !== o.amount || String(d.currency).toUpperCase() !== o.currency)) throw new LedgerError("amount_mismatch", "the amount paid does not match the order; no credits were added");
    }
    const r = this.payments.handleWebhook(raw, header, this.secret, 300, { scheme: this.scheme });
    this.settle();
    return r;
  }

  /** Bring wallets in line with captured and refunded payments. Safe to repeat: every step has its own reference. */
  settle() {
    for (const p of this.db.prepare("SELECT * FROM payments WHERE status IN ('captured','refunded')").all()) {
      const m = JSON.parse(p.metadata);
      if (!m.micros || !m.tenant) continue;
      this.ledger.topUp(m.tenant, m.micros, { ref: `payment:${p.id}`, verified: true });
      if (p.refunded) this.ledger.takeBack(m.tenant, Math.round((m.micros * p.refunded) / p.amount), { ref: `refund:${p.id}` });
    }
  }
}
export { BadSignature };
