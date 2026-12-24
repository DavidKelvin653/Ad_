// Spend ledger and hard budget controls (SQLite, single machine; safe across processes via IMMEDIATE
// transactions). All money is integer micro-USD (1 USD = 1_000_000) so GPU-second prices stay exact.
//
//   quote → approve (max authorised) → reserve → run → commit actual (≤ authorised) / release → reconcile invoice
//
// Two separate purses:
//   owner    – the operator's own spend, capped at $100/month in total plus per-category and per-provider
//              caps; every new reservation is checked against committed + in-flight holds, never just spend.
//   customer – prepaid wallets per tenant; a job may only hold what the wallet has, and never bills more than
//              the customer approved. Overruns are recorded as a discrepancy for the operator, not the customer.
// Default deployment: no provider is approved, so no paid job can be reserved.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { ROOT } from "../scripts/lib/brief.mjs";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
export const USD = 1_000_000;
export const usd = (micros) => micros / USD;
const id = (p) => `${p}_${crypto.randomBytes(8).toString("hex")}`;
const period = (d = new Date()) => d.toISOString().slice(0, 7);

/** Default owner-funded monthly caps (micro-USD): the $100 pilot plan. Raise or lower with setCap(). */
export const DEFAULT_CAPS = { total: 100 * USD, hosting: 10 * USD, database: 5 * USD, storage: 10 * USD, render: 40 * USD, inference: 15 * USD, monitoring: 5 * USD, contingency: 15 * USD };
export const ALERT_LEVELS = [0.5, 0.8, 0.95];

export class LedgerError extends Error {
  constructor(code, message, data = {}) { super(message); this.code = code; Object.assign(this, data); }
}

export class Ledger {
  constructor(file = path.join(ROOT, "studio-data", "ledger.sqlite")) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS caps(category TEXT PRIMARY KEY, micros INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS providers(id TEXT PRIMARY KEY, category TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0, approved_by TEXT, approved_at TEXT, monthly_cap INTEGER);
      CREATE TABLE IF NOT EXISTS wallets(tenant TEXT PRIMARY KEY, balance INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS topups(ref TEXT PRIMARY KEY, tenant TEXT NOT NULL, micros INTEGER NOT NULL, at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS quotes(id TEXT PRIMARY KEY, tenant TEXT, provider TEXT, category TEXT, estimate INTEGER, breakdown TEXT, spec_hash TEXT, created_at TEXT, expires_at TEXT);
      CREATE TABLE IF NOT EXISTS reservations(id TEXT PRIMARY KEY, idem_key TEXT UNIQUE NOT NULL, quote_id TEXT, tenant TEXT NOT NULL, provider TEXT NOT NULL, category TEXT NOT NULL, funding TEXT NOT NULL, period TEXT NOT NULL, authorised INTEGER NOT NULL, status TEXT NOT NULL, committed INTEGER, job_id TEXT, reason TEXT, created_at TEXT NOT NULL, settled_at TEXT);
      CREATE INDEX IF NOT EXISTS res_period ON reservations(period, funding, status);
      CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, period TEXT NOT NULL, tenant TEXT, provider TEXT, category TEXT, funding TEXT, kind TEXT NOT NULL, micros INTEGER NOT NULL, reservation_id TEXT, note TEXT);
      CREATE TABLE IF NOT EXISTS alerts(period TEXT NOT NULL, scope TEXT NOT NULL, level REAL NOT NULL, at TEXT NOT NULL, PRIMARY KEY(period, scope, level));`);
    const has = this.db.prepare("SELECT COUNT(*) n FROM caps").get().n;
    if (!has) for (const [k, v] of Object.entries(DEFAULT_CAPS)) this.db.prepare("INSERT INTO caps(category, micros) VALUES(?, ?)").run(k, v);
  }

  close() { this.db.close(); }

  tx(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try { const r = fn(); this.db.exec("COMMIT"); return r; } catch (e) { this.db.exec("ROLLBACK"); throw e; }
  }

  // ── administration ──
  setCap(category, micros) {
    if (!(category in DEFAULT_CAPS)) throw new LedgerError("bad_category", `unknown category ${category}`);
    if (!Number.isInteger(micros) || micros < 0) throw new LedgerError("bad_amount", "cap must be a non-negative integer of micro-USD");
    this.db.prepare("INSERT INTO caps(category, micros) VALUES(?, ?) ON CONFLICT(category) DO UPDATE SET micros=excluded.micros").run(category, micros);
  }
  registerProvider({ id, category }) {
    this.db.prepare("INSERT OR IGNORE INTO providers(id, category, approved) VALUES(?, ?, 0)").run(id, category);
  }
  /** Explicit administrator approval, required before any provider can take a reservation. */
  approveProvider(id, { approvedBy, monthlyCap }) {
    if (!approvedBy) throw new LedgerError("approval_required", "approvedBy (the administrator) is required");
    if (!Number.isInteger(monthlyCap) || monthlyCap <= 0) throw new LedgerError("bad_amount", "monthlyCap must be a positive integer of micro-USD");
    const r = this.db.prepare("UPDATE providers SET approved=1, approved_by=?, approved_at=?, monthly_cap=? WHERE id=?").run(approvedBy, new Date().toISOString(), monthlyCap, id);
    if (!r.changes) throw new LedgerError("unknown_provider", `provider ${id} is not registered`);
  }
  revokeProvider(id) { this.db.prepare("UPDATE providers SET approved=0 WHERE id=?").run(id); }

  /** Credit a customer wallet. Only call after verifying the payment server-side; `ref` (the payment id) is idempotent. */
  topUp(tenant, micros, { ref, verified }) {
    if (!verified) throw new LedgerError("unverified_payment", "wallets are credited only for payments verified server-side");
    if (!ref || !Number.isInteger(micros) || micros <= 0) throw new LedgerError("bad_amount", "a payment ref and a positive amount are required");
    return this.tx(() => {
      const ins = this.db.prepare("INSERT OR IGNORE INTO topups(ref, tenant, micros, at) VALUES(?, ?, ?, ?)").run(ref, tenant, micros, new Date().toISOString());
      if (ins.changes) {
        this.db.prepare("INSERT INTO wallets(tenant, balance) VALUES(?, ?) ON CONFLICT(tenant) DO UPDATE SET balance=balance+excluded.balance").run(tenant, micros);
        this.entry({ tenant, funding: "customer", kind: "topup", micros, note: ref });
      }
      return this.wallet(tenant);
    });
  }
  /** Refunds: remove credits up to `total` for this ref (repeat calls only take the difference). A wallet can go below zero, which blocks new jobs. */
  takeBack(tenant, total, { ref }) {
    return this.tx(() => {
      const done = -this.db.prepare("SELECT COALESCE(SUM(micros),0) s FROM topups WHERE tenant=? AND ref LIKE ? || ':%'").get(tenant, ref).s;
      const diff = total - done;
      if (diff > 0) {
        this.db.prepare("INSERT INTO topups(ref, tenant, micros, at) VALUES(?, ?, ?, ?)").run(`${ref}:${total}`, tenant, -diff, new Date().toISOString());
        this.db.prepare("UPDATE wallets SET balance=balance-? WHERE tenant=?").run(diff, tenant);
        this.entry({ tenant, funding: "customer", kind: "refund", micros: diff, note: ref });
      }
      return this.wallet(tenant);
    });
  }
  wallet(tenant) {
    const bal = this.db.prepare("SELECT balance FROM wallets WHERE tenant=?").get(tenant)?.balance || 0;
    const held = this.db.prepare("SELECT COALESCE(SUM(authorised),0) s FROM reservations WHERE tenant=? AND funding='customer' AND status='held'").get(tenant).s;
    return { balance: bal, held, available: bal - held };
  }

  // ── quote → reserve → commit/release ──
  /** Record a quote. The customer sees `estimate`; they approve a maximum when reserving. */
  quote({ tenant = "default", provider, category, estimate, breakdown = {}, specHash = null, ttlMinutes = 30 }) {
    if (!Number.isInteger(estimate) || estimate < 0) throw new LedgerError("bad_amount", "estimate must be a non-negative integer of micro-USD");
    const q = { id: id("qt"), tenant, provider, category, estimate, breakdown, specHash, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + ttlMinutes * 60000).toISOString() };
    this.db.prepare("INSERT INTO quotes VALUES(?,?,?,?,?,?,?,?,?)").run(q.id, tenant, provider, category, estimate, JSON.stringify(breakdown), specHash, q.createdAt, q.expiresAt);
    return q;
  }

  /**
   * Atomically hold up to `maxAuthorised` for a job. Rejects (with a code) when the provider is not
   * approved, the quote expired or changed, or any cap / wallet would be exceeded, counting money already
   * held by other in-flight jobs. The same idemKey always returns the same reservation.
   */
  reserve({ quoteId, maxAuthorised, idemKey, jobId = null, funding = "customer", now = new Date() }) {
    if (!idemKey) throw new LedgerError("idempotency_required", "an idempotency key is required");
    if (!["owner", "customer"].includes(funding)) throw new LedgerError("bad_funding", "funding must be owner or customer");
    return this.tx(() => {
      const prior = this.db.prepare("SELECT * FROM reservations WHERE idem_key=?").get(idemKey);
      if (prior) return { ...this.shape(prior), duplicate: true };
      const q = this.db.prepare("SELECT * FROM quotes WHERE id=?").get(quoteId);
      if (!q) throw new LedgerError("unknown_quote", "quote not found");
      if (new Date(q.expires_at) < now) throw new LedgerError("quote_expired", "the quote expired; request a new one");
      if (!Number.isInteger(maxAuthorised) || maxAuthorised < q.estimate) throw new LedgerError("under_authorised", `the approved maximum (${usd(maxAuthorised)} USD) is below the estimate (${usd(q.estimate)} USD)`);
      const prov = this.db.prepare("SELECT * FROM providers WHERE id=?").get(q.provider);
      if (!prov?.approved) throw new LedgerError("provider_not_approved", `provider ${q.provider} is not approved by an administrator`);
      const per = period(now);
      const over = this.exceeds({ amount: maxAuthorised, category: q.category, provider: q.provider, period: per, funding, tenant: q.tenant });
      if (over) throw new LedgerError(over.code, over.message, over);
      const rid = id("rsv");
      this.db.prepare("INSERT INTO reservations(id, idem_key, quote_id, tenant, provider, category, funding, period, authorised, status, job_id, created_at) VALUES(?,?,?,?,?,?,?,?,?,'held',?,?)")
        .run(rid, idemKey, quoteId, q.tenant, q.provider, q.category, funding, per, maxAuthorised, jobId, now.toISOString());
      this.entry({ tenant: q.tenant, provider: q.provider, category: q.category, funding, kind: "reserve", micros: maxAuthorised, reservationId: rid, period: per });
      if (funding === "owner") this.alert(per);
      return { ...this.shape(this.db.prepare("SELECT * FROM reservations WHERE id=?").get(rid)), duplicate: false };
    });
  }

  /** Settle a held reservation with the actual cost. The customer never pays more than they authorised. */
  commit(reservationId, actual, { note = "" } = {}) {
    if (!Number.isInteger(actual) || actual < 0) throw new LedgerError("bad_amount", "actual must be a non-negative integer of micro-USD");
    return this.tx(() => {
      const r = this.db.prepare("SELECT * FROM reservations WHERE id=?").get(reservationId);
      if (!r) throw new LedgerError("unknown_reservation", "reservation not found");
      if (r.status === "committed") return this.shape(r); // idempotent
      if (r.status !== "held") throw new LedgerError("not_held", `reservation is ${r.status}`);
      const charged = Math.min(actual, r.authorised);
      this.db.prepare("UPDATE reservations SET status='committed', committed=?, settled_at=? WHERE id=?").run(charged, new Date().toISOString(), reservationId);
      if (r.funding === "customer") this.db.prepare("UPDATE wallets SET balance=balance-? WHERE tenant=?").run(charged, r.tenant);
      this.entry({ tenant: r.tenant, provider: r.provider, category: r.category, funding: r.funding, kind: "commit", micros: charged, reservationId, period: r.period, note });
      if (r.authorised > charged) this.entry({ tenant: r.tenant, provider: r.provider, category: r.category, funding: r.funding, kind: "release", micros: r.authorised - charged, reservationId, period: r.period, note: "unused reservation" });
      if (actual > r.authorised) this.entry({ tenant: r.tenant, provider: r.provider, category: r.category, funding: "owner", kind: "overrun", micros: actual - r.authorised, reservationId, period: r.period, note: "provider cost above the authorised maximum (owner discrepancy; customer not charged)" });
      if (r.funding === "owner" || actual > r.authorised) this.alert(r.period);
      return this.shape(this.db.prepare("SELECT * FROM reservations WHERE id=?").get(reservationId));
    });
  }

  /**
   * Release a hold for a job that did not deliver. Failed jobs are free to the customer; what the provider
   * still charged for the attempt (`providerCost`) is recorded as owner spend so it counts toward the caps.
   */
  release(reservationId, { reason = "failed", providerCost = 0 } = {}) {
    return this.tx(() => {
      const r = this.db.prepare("SELECT * FROM reservations WHERE id=?").get(reservationId);
      if (!r) throw new LedgerError("unknown_reservation", "reservation not found");
      if (r.status === "released") return this.shape(r);
      if (r.status !== "held") throw new LedgerError("not_held", `reservation is ${r.status}`);
      this.db.prepare("UPDATE reservations SET status='released', reason=?, settled_at=? WHERE id=?").run(reason, new Date().toISOString(), reservationId);
      this.entry({ tenant: r.tenant, provider: r.provider, category: r.category, funding: r.funding, kind: "release", micros: r.authorised, reservationId, period: r.period, note: reason });
      if (providerCost > 0) { this.entry({ tenant: r.tenant, provider: r.provider, category: r.category, funding: "owner", kind: "failed_job_cost", micros: providerCost, reservationId, period: r.period, note: "charged by the provider for a failed attempt" }); this.alert(r.period); }
      return this.shape(this.db.prepare("SELECT * FROM reservations WHERE id=?").get(reservationId));
    });
  }

  /**
   * Give back holds whose job is gone (a crash or restart): one job's by its key, or any older than a job can live.
   * The customer pays nothing for them. What a provider may still bill shows up in reconcile().
   */
  releaseStale({ tenants, idemKey, olderThanMs = 0, now = Date.now() }) {
    const rows = this.db.prepare("SELECT id, tenant, idem_key, created_at FROM reservations WHERE status='held'").all()
      .filter((r) => tenants.includes(r.tenant) && (idemKey ? r.idem_key === idemKey : now - Date.parse(r.created_at) >= olderThanMs));
    return rows.map((r) => this.release(r.id, { reason: "interrupted" }));
  }

  /** Customer view: every movement in a wallet, newest first, in words, with the balance after it. */
  statement({ tenant, before = Infinity, limit = 50 }) {
    const rows = this.db.prepare("SELECT e.id, e.at, e.kind, e.micros, e.note, e.provider, e.reservation_id AS reservation, r.job_id AS video FROM entries e LEFT JOIN reservations r ON r.id=e.reservation_id WHERE e.tenant=? AND e.funding='customer' AND e.kind IN ('topup','refund','reserve','commit','release') ORDER BY e.id").all(tenant);
    const why = { failed: "the job failed", cancelled: "the job was cancelled", interrupted: "the job was interrupted" };
    let balance = 0;
    const items = rows.map((e) => {
      const change = { topup: e.micros, refund: -e.micros, commit: -e.micros }[e.kind] || 0;
      balance += change;
      const text = { topup: "Credits added", refund: "Payment refunded, credits taken back", reserve: `Held for ${e.video}`, commit: `Charged for ${e.video}${e.note.startsWith("SIMULATED") ? " (simulated)" : ""}`, release: e.note === "unused reservation" ? "Unused part of the hold returned" : `Hold returned: ${why[e.note] || e.note}` }[e.kind];
      return { id: e.id, at: e.at, kind: e.kind, text, change, amount: e.micros, balance, provider: e.provider, reservation: e.reservation };
    }).filter((e) => e.id < before).reverse();
    return { wallet: this.wallet(tenant), items: items.slice(0, limit), next: items.length > limit ? items[limit - 1].id : null, currency: "micro-USD" };
  }

  /** Record a billed-but-failed attempt of a job that later succeeded: the operator's cost, never the customer's. */
  recordFailedCost(reservationId, micros) {
    return this.tx(() => {
      const r = this.db.prepare("SELECT * FROM reservations WHERE id=?").get(reservationId);
      if (!r) throw new LedgerError("unknown_reservation", "reservation not found");
      this.entry({ tenant: r.tenant, provider: r.provider, category: r.category, funding: "owner", kind: "failed_job_cost", micros, reservationId, period: r.period, note: "failed attempt before a successful retry" });
      this.alert(r.period);
    });
  }

  /** Compare a provider invoice with what the ledger recorded for the period; record any difference. */
  reconcile({ provider, period: per, invoiced }) {
    return this.tx(() => {
      const recorded = this.db.prepare("SELECT COALESCE(SUM(CASE WHEN kind IN ('commit','overrun','failed_job_cost') THEN micros ELSE 0 END),0) s FROM entries WHERE provider=? AND period=?").get(provider, per).s;
      const diff = invoiced - recorded;
      if (diff !== 0) { this.entry({ provider, category: this.db.prepare("SELECT category FROM providers WHERE id=?").get(provider)?.category || null, funding: "owner", kind: "reconcile_diff", micros: diff, period: per, note: `invoice ${usd(invoiced)} USD vs recorded ${usd(recorded)} USD` }); if (diff > 0) this.alert(per); }
      return { provider, period: per, recorded, invoiced, difference: diff, ok: diff === 0 };
    });
  }

  // ── reads ──
  /** Owner money counted against caps for a period: committed + overruns + failed costs + reconcile diffs + open holds. */
  ownerSpend(per = period(), { category, provider } = {}) {
    const where = ["period=?", "funding='owner'"], args = [per];
    if (category) { where.push("category=?"); args.push(category); }
    if (provider) { where.push("provider=?"); args.push(provider); }
    const committed = this.db.prepare(`SELECT COALESCE(SUM(micros),0) s FROM entries WHERE ${where.join(" AND ")} AND kind IN ('commit','overrun','failed_job_cost','reconcile_diff')`).get(...args).s;
    const held = this.db.prepare(`SELECT COALESCE(SUM(authorised),0) s FROM reservations WHERE ${where.join(" AND ")} AND status='held'`).get(...args).s;
    return { committed, held, projected: committed + held };
  }
  caps() { return Object.fromEntries(this.db.prepare("SELECT category, micros FROM caps").all().map((r) => [r.category, r.micros])); }
  status(per = period()) {
    const caps = this.caps();
    const total = this.ownerSpend(per);
    const byCategory = Object.fromEntries(Object.keys(caps).filter((c) => c !== "total").map((c) => [c, { cap: caps[c], ...this.ownerSpend(per, { category: c }) }]));
    const providers = this.db.prepare("SELECT id, category, approved, approved_by AS approvedBy, monthly_cap AS monthlyCap FROM providers").all().map((p) => ({ ...p, approved: !!p.approved, ...this.ownerSpend(per, { provider: p.id }) }));
    const alerts = this.db.prepare("SELECT scope, level, at FROM alerts WHERE period=? ORDER BY at").all(per);
    return { period: per, cap: caps.total, ...total, remaining: caps.total - total.projected, byCategory, providers, alerts, currency: "micro-USD" };
  }
  entriesFor({ tenant, period: per = period(), limit = 200 } = {}) {
    return tenant ? this.db.prepare("SELECT * FROM entries WHERE tenant=? AND period=? ORDER BY id DESC LIMIT ?").all(tenant, per, limit) : this.db.prepare("SELECT * FROM entries WHERE period=? ORDER BY id DESC LIMIT ?").all(per, limit);
  }

  // ── internals ──
  exceeds({ amount, category, provider, period: per, funding, tenant }) {
    if (funding === "customer") {
      const w = this.wallet(tenant);
      if (amount > w.available) return { code: "insufficient_credits", message: `wallet has ${usd(w.available)} USD available; this job may cost up to ${usd(amount)} USD. Top up, or render locally for free.`, available: w.available };
      // a billed failure would land on the operator, so no paid job starts once the owner cap is used up
      const owner = this.ownerSpend(per).projected, cap = this.caps().total;
      if (owner >= cap) return { code: "budget_exceeded", message: `the operator's monthly budget (${usd(cap)} USD) is used up; provider jobs are paused`, scope: "total", cap, used: owner };
      // provider caps still protect the operator from a runaway provider, even with customer money
      const prov = this.db.prepare("SELECT monthly_cap FROM providers WHERE id=?").get(provider);
      const used = this.db.prepare("SELECT COALESCE(SUM(CASE WHEN status='held' THEN authorised WHEN status='committed' THEN committed ELSE 0 END),0) s FROM reservations WHERE provider=? AND period=?").get(provider, per).s;
      if (prov?.monthly_cap != null && used + amount > prov.monthly_cap) return { code: "provider_cap", message: `provider ${provider} is at its monthly cap of ${usd(prov.monthly_cap)} USD` };
      return null;
    }
    const caps = this.caps();
    const checks = [["total", caps.total, this.ownerSpend(per).projected], [category, caps[category] ?? 0, this.ownerSpend(per, { category }).projected]];
    const prov = this.db.prepare("SELECT monthly_cap FROM providers WHERE id=?").get(provider);
    if (prov?.monthly_cap != null) checks.push([`provider ${provider}`, prov.monthly_cap, this.ownerSpend(per, { provider }).projected]);
    for (const [scope, cap, used] of checks) {
      if (used + amount > cap) return { code: "budget_exceeded", message: `owner-funded budget (${scope}) would be exceeded: ${usd(used)} USD used or held of ${usd(cap)} USD, and this job may cost up to ${usd(amount)} USD`, scope, cap, used };
    }
    return null;
  }
  alert(per) {
    const caps = this.caps(), spend = this.ownerSpend(per).projected;
    for (const level of ALERT_LEVELS) if (caps.total > 0 && spend >= level * caps.total) this.db.prepare("INSERT OR IGNORE INTO alerts(period, scope, level, at) VALUES(?, 'owner total', ?, ?)").run(per, level, new Date().toISOString());
  }
  entry({ tenant = null, provider = null, category = null, funding = null, kind, micros, reservationId = null, note = "", period: per = period() }) {
    this.db.prepare("INSERT INTO entries(at, period, tenant, provider, category, funding, kind, micros, reservation_id, note) VALUES(?,?,?,?,?,?,?,?,?,?)").run(new Date().toISOString(), per, tenant, provider, category, funding, kind, micros, reservationId, note);
  }
  shape(r) { return { id: r.id, status: r.status, tenant: r.tenant, provider: r.provider, category: r.category, funding: r.funding, period: r.period, authorised: r.authorised, committed: r.committed, jobId: r.job_id, reason: r.reason }; }
}
