// Buying credits: order → Paystack checkout → proof of payment → wallet. The browser is never believed. Credits are
// added only after Paystack itself confirms the payment, by a signed webhook or by answering our own question
// (verify), for the exact amount and currency of an order this server created. Both may arrive, in any order and any
// number of times: an order is credited once.
//   ACS_PAYMENT_SECRET   your Paystack secret key. sk_test_… = test mode. Without it, payments are off.
//   ACS_PAYMENT_LIVE=1   allow an sk_live_… key, and only after every step of LIFECYCLE was seen to work in test mode
//   ACS_PAYMENT_SCHEME   paystack (default) | timestamped-hmac (another provider's webhooks; no checkout)
//   ACS_PAYMENT_TEST=1   with another provider: treat its events as test mode
// Test money buys test credits, kept in a wallet of their own. They pay only for simulated jobs, never real ones.
import crypto from "node:crypto";
import { createPayments, verifySignature, verifyPaystackSignature, BadSignature } from "./payments/lib/payments.mjs";
import { LedgerError } from "./ledger.mjs";
import { Paystack } from "./paystack.mjs";

/** What must be seen working against Paystack's own test mode before a live key is accepted. */
export const LIFECYCLE = { checkout: "Checkout page opened", verified: "Payment confirmed by asking Paystack", webhook: "Payment confirmed by a signed webhook", duplicate: "A repeated confirmation added nothing", refund: "A refund took credits back" };
const DAY = 86400000;
const iso = (t) => new Date(t).toISOString();

export class Credits {
  constructor({ ledger, tenant = "default", secret = process.env.ACS_PAYMENT_SECRET, scheme = process.env.ACS_PAYMENT_SCHEME || "paystack", allowTest = process.env.ACS_PAYMENT_TEST === "1", allowLive = process.env.ACS_PAYMENT_LIVE === "1", url, onCredited = () => {} }) {
    const kind = scheme === "paystack" && /^sk_(test|live)_/.exec(secret || "")?.[1];
    Object.assign(this, { ledger, tenant, testTenant: `${tenant}#test`, secret, scheme, allowLive, onCredited, liveKey: kind === "live", mode: kind || (allowTest ? "test" : "live") });
    this.paystack = kind ? new Paystack({ key: secret, url }) : null;
    this.db = ledger.db;
    this.payments = createPayments(this.db);
    this.db.exec(`CREATE TABLE IF NOT EXISTS credit_packs(id TEXT PRIMARY KEY, amount INTEGER NOT NULL, currency TEXT NOT NULL, micros INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS payment_checks(name TEXT PRIMARY KEY, at TEXT NOT NULL);`);
    this.settle(); // finish anything a crash interrupted between "paid" and "credited"
  }

  // ── set-up ──
  checks() { const seen = Object.fromEntries(this.db.prepare("SELECT name, at FROM payment_checks").all().map((r) => [r.name, r.at])); return Object.entries(LIFECYCLE).map(([name, label]) => ({ name, label, at: seen[name] || null })); }
  /** Remember that a step worked, but only for test-mode orders that went through Paystack itself. */
  saw(name, order) { const m = order && JSON.parse(order.metadata); if (m?.mode === "test" && m.real) this.db.prepare("INSERT OR IGNORE INTO payment_checks VALUES(?,?)").run(name, new Date().toISOString()); }
  /** Why payments cannot be used right now, or null. */
  problem() {
    if (!this.secret) return ["payments_off", "payments are not set up on this server"];
    if (this.liveKey) {
      const todo = this.checks().filter((c) => !c.at).map((c) => c.label.toLowerCase());
      if (todo.length) return ["payments_locked", `live payments stay off until test mode has shown: ${todo.join("; ")}`];
      if (!this.allowLive) return ["payments_locked", "live payments are off (ACS_PAYMENT_LIVE=1 turns them on)"];
    }
    return null;
  }
  ready() { const p = this.problem(); if (p) throw new LedgerError(...p); }
  status() {
    const p = this.problem()?.[1] || (this.paystack ? this.paystack.problem() : "this payment provider has no checkout here");
    return { mode: this.secret ? this.mode : null, checkout: !p, problem: p || null, checks: this.checks() };
  }

  packs() { return this.db.prepare("SELECT * FROM credit_packs ORDER BY amount").all().map((p) => ({ ...p })); }
  /** Administrator: what is on sale. `amount` in the currency's minor units (cents, kobo); `micros` = credits granted. */
  setPack({ id, amount, currency, micros }) {
    if (!/^[a-z0-9-]{1,40}$/.test(id || "") || !/^[A-Z]{3}$/.test(currency || "") || ![amount, micros].every((n) => Number.isSafeInteger(n) && n > 0)) throw new LedgerError("bad_pack", "a pack needs id, amount (minor units), currency (e.g. NGN) and micros");
    this.db.prepare("INSERT INTO credit_packs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET amount=excluded.amount, currency=excluded.currency, micros=excluded.micros").run(id, amount, currency, micros);
    return this.packs();
  }
  removePack(id) { this.db.prepare("DELETE FROM credit_packs WHERE id=?").run(id); return this.packs(); }

  // ── orders ──
  /** Create an order at the server's price. Pass `reference`, `amount` and `currency` to the payment provider. */
  order(packId) {
    const p = this.db.prepare("SELECT * FROM credit_packs WHERE id=?").get(packId ?? null);
    if (!p) throw new LedgerError("unknown_pack", "no such credit pack");
    const reference = `acs-${crypto.randomBytes(12).toString("hex")}`;
    this.payments.createPayment(p.amount, p.currency, reference, { tenant: this.mode === "test" ? this.testTenant : this.tenant, micros: p.micros, pack: p.id, mode: this.mode, real: !!this.paystack?.real });
    return { reference, amount: p.amount, currency: p.currency, credits: p.micros, test: this.mode === "test" };
  }
  find(reference) { return this.db.prepare("SELECT * FROM payments WHERE idempotency_key=?").get(reference ?? null); }
  /** Start a payment. The email address goes to Paystack for its receipt and is not stored here. */
  async checkout({ packId, email, callbackUrl }) {
    this.ready();
    if (!this.paystack) throw new LedgerError("payments_off", "this payment provider has no checkout here");
    const mail = String(email || "").trim();
    if (mail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new LedgerError("bad_email", "enter the email address for the receipt");
    const o = this.order(packId);
    const url = await this.paystack.initialize({ ...o, email: mail, callbackUrl });
    this.saw("checkout", this.find(o.reference));
    return { ...o, url };
  }
  shape(o) {
    const m = JSON.parse(o.metadata), status = { captured: "credited", refunded: "refunded" }[o.status] || (Date.now() - o.created_at > DAY ? "not paid" : "waiting");
    return { reference: o.idempotency_key, pack: m.pack, amount: o.amount, currency: o.currency, credits: m.micros, refunded: o.refunded, status, test: m.mode === "test", at: iso(o.created_at) };
  }
  orders(limit = 50) { return this.db.prepare("SELECT * FROM payments ORDER BY id DESC LIMIT ?").all(limit).map((o) => this.shape(o)); }

  // ── proof of payment ──
  /** One gate for both kinds of proof. A payment must match its order exactly; it is captured once. */
  capture(order, { amount, currency, providerRef }) {
    if (amount !== order.amount || String(currency).toUpperCase() !== order.currency) throw new LedgerError("amount_mismatch", "the amount paid does not match the order; no credits were added");
    if (order.status !== "created" && order.status !== "authorized") { this.saw("duplicate", order); return false; }
    this.payments.capture(Number(order.id), providerRef);
    return true;
  }
  /** Ask Paystack what happened to an order, and credit it if it was paid. Safe to repeat. */
  async verify(reference) {
    this.ready();
    let o = this.find(reference);
    if (!o) throw new LedgerError("unknown_order", "no such order");
    if (!this.paystack) throw new LedgerError("payments_off", "this provider confirms payments by webhook only");
    if (JSON.parse(o.metadata).mode !== this.mode) throw new LedgerError("wrong_mode", "this order was made in another payment mode");
    const d = await this.paystack.verify(reference);
    if (d.reference !== reference || (d.domain && d.domain !== this.mode)) throw new LedgerError("provider_error", "Paystack's answer is about another payment");
    o = this.find(reference); // a webhook may have arrived while we were asking
    if (d.status === "success") { this.capture(o, { amount: d.amount, currency: d.currency, providerRef: d.id != null ? String(d.id) : null }); this.saw("verified", o); }
    else if (d.status === "reversed" && ["captured", "refunded"].includes(o.status) && o.refunded < o.amount) this.payments.refund(Number(o.id), o.amount - o.refunded);
    this.settle();
    const out = this.shape(this.find(reference));
    return { ...out, provider: String(d.status), message: out.status === "credited" ? "Payment confirmed. Your credits were added." : out.status === "refunded" ? "This payment was refunded." : d.status === "failed" ? "The payment did not go through. No credits were added." : "Not paid yet. If you have just paid, this can take a minute." };
  }
  /** Orders whose webhook never came (a computer at home has no public address). */
  async checkPending() {
    if (this.problem() || !this.paystack || this.paystack.problem()) return;
    for (const o of this.db.prepare("SELECT * FROM payments WHERE status='created' AND created_at > ? ORDER BY id DESC LIMIT 20").all(Date.now() - 2 * DAY)) {
      if (JSON.parse(o.metadata).mode === this.mode) await this.verify(o.idempotency_key).catch(() => {}); // asked again next time
    }
  }

  /** Handle the provider's raw request body. Throws BadSignature, or LedgerError for a mismatch. */
  webhook(raw, header) {
    this.ready();
    if (this.scheme === "paystack") verifyPaystackSignature(raw, header, this.secret);
    else verifySignature(raw, header, this.secret, Math.floor(Date.now() / 1000));
    let e; try { e = JSON.parse(raw.toString("utf8")); } catch { throw new LedgerError("bad_event", "not a valid event"); }
    const d = e?.data || {}, type = e?.event || e?.type, mode = ["test", "live"].includes(d.domain) ? d.domain : this.mode;
    if (mode !== this.mode) return `ignored-${mode}-mode`;
    const reference = d.reference ?? d.idempotencyKey ?? d.transaction_reference ?? d.transaction?.reference, o = this.find(reference);
    if (!o) return "ignored";
    if ((JSON.parse(o.metadata).mode || "live") !== mode) return "ignored-other-mode";
    let result = "ignored"; // a failed attempt changes nothing: the buyer can still pay on the same page
    if (["charge.success", "payment.captured"].includes(type)) {
      result = this.capture(o, { amount: d.amount, currency: d.currency, providerRef: d.id != null ? String(d.id) : d.providerRef }) ? "applied" : "duplicate";
      this.saw("webhook", o);
    } else if (["refund.processed", "payment.refunded"].includes(type)) result = this.refund(o, d, e, raw);
    this.settle();
    return result;
  }
  refund(o, d, e, raw) {
    // each refund counts once: by its own reference, or by its exact bytes when it has none
    const key = `refund:${d.refund_reference ?? d.id ?? e.id ?? crypto.createHash("sha256").update(raw).digest("hex")}`, amount = Number(d.amount);
    if (!this.db.prepare("INSERT OR IGNORE INTO webhook_events (event_id, type, received_at) VALUES (?, 'refund', ?)").run(key, Date.now()).changes) return "duplicate";
    if (o.status === "refunded" && o.refunded === o.amount) return "duplicate";
    try { this.payments.refund(Number(o.id), amount); } catch (err) { this.db.prepare("DELETE FROM webhook_events WHERE event_id=?").run(key); throw err; } // Paystack will send it again
    this.saw("refund", o);
    return "applied";
  }

  /** Bring wallets in line with captured and refunded payments. Safe to repeat: every step has its own reference. */
  settle() {
    for (const p of this.db.prepare("SELECT * FROM payments WHERE status IN ('captured','refunded')").all()) {
      const m = JSON.parse(p.metadata);
      if (!m.micros || !m.tenant) continue;
      const ref = `payment:${p.id}`, fresh = !this.db.prepare("SELECT 1 FROM topups WHERE ref=?").get(ref);
      this.ledger.topUp(m.tenant, m.micros, { ref, verified: true });
      if (fresh) this.onCredited({ reference: p.idempotency_key, micros: m.micros, test: m.mode === "test" });
      if (p.refunded) this.ledger.takeBack(m.tenant, Math.round((m.micros * p.refunded) / p.amount), { ref: `refund:${p.id}` });
    }
  }
}
export { BadSignature };
