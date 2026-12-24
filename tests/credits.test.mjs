// Buying credits: only a signed webhook for the exact order amount adds money, exactly once.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Ledger, USD } from "../engine/ledger.mjs";
import { Credits, BadSignature } from "../engine/credits.mjs";

const secret = "webhook-secret-for-tests";
function setup(o = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "acs-cr-")), "l.sqlite");
  const ledger = new Ledger(file), c = new Credits({ ledger, tenant: "t", secret, scheme: "paystack", allowTest: false, ...o });
  c.setPack({ id: "starter", amount: 500000, currency: "NGN", micros: 3 * USD });
  return { ledger, c, file };
}
let n = 1;
const event = (type, data) => { const raw = Buffer.from(JSON.stringify({ event: type, data: { id: n++, domain: "live", ...data } })); return [raw, crypto.createHmac("sha512", secret).update(raw).digest("hex")]; };

test("a signed payment for the exact amount credits the wallet once, however often it is delivered", () => {
  const { ledger, c } = setup(), o = c.order("starter");
  assert.deepEqual([o.amount, o.currency, o.credits], [500000, "NGN", 3 * USD]);
  assert.equal(ledger.wallet("t").balance, 0, "an order alone adds nothing");
  const ev = event("charge.success", { reference: o.reference, amount: 500000, currency: "NGN" });
  assert.equal(c.webhook(...ev), "applied");
  assert.equal(c.webhook(...ev), "duplicate");
  assert.equal(ledger.wallet("t").balance, 3 * USD);
});
test("underpayment, wrong currency, forged signatures, unknown orders and test money add nothing", () => {
  const { ledger, c } = setup(), o = c.order("starter"), ref = { reference: o.reference };
  assert.throws(() => c.webhook(...event("charge.success", { ...ref, amount: 100, currency: "NGN" })), (e) => e.code === "amount_mismatch");
  assert.throws(() => c.webhook(...event("charge.success", { ...ref, amount: 500000, currency: "GHS" })), (e) => e.code === "amount_mismatch");
  assert.throws(() => c.webhook(...event("charge.success", ref)), (e) => e.code === "amount_mismatch", "a missing amount is not a match");
  assert.throws(() => c.webhook(event("charge.success", { ...ref, amount: 500000, currency: "NGN" })[0], "00"), BadSignature);
  assert.equal(c.webhook(...event("charge.success", { reference: "someone-else", amount: 500000, currency: "NGN" })), "ignored");
  assert.equal(c.webhook(...event("charge.success", { ...ref, domain: "test", amount: 500000, currency: "NGN" })), "ignored-test-mode");
  assert.equal(ledger.wallet("t").balance, 0);
  assert.throws(() => setup({ secret: null }).c.webhook(Buffer.from("{}"), "x"), (e) => e.code === "payments_off");
});
test("a refund takes credits back in proportion; spent credits leave the wallet below zero, which blocks jobs", () => {
  const { ledger, c } = setup(), o = c.order("starter");
  c.webhook(...event("charge.success", { reference: o.reference, amount: 500000, currency: "NGN" }));
  c.webhook(...event("refund.processed", { transaction_reference: o.reference, amount: 250000 }));
  assert.equal(ledger.wallet("t").balance, 1.5 * USD);
  ledger.db.prepare("UPDATE wallets SET balance=balance-?").run(USD); // spent meanwhile
  c.webhook(...event("refund.processed", { transaction_reference: o.reference, amount: 250000 }));
  assert.equal(ledger.wallet("t").balance, -USD);
  c.settle();
  assert.equal(ledger.wallet("t").balance, -USD, "settling again changes nothing");
});
test("a crash between 'paid' and 'credited' is repaired at the next start", () => {
  const { ledger, c, file } = setup(), o = c.order("starter");
  const id = ledger.db.prepare("SELECT id FROM payments WHERE idempotency_key=?").get(o.reference).id;
  c.payments.capture(Number(id));
  assert.equal(ledger.wallet("t").balance, 0);
  ledger.close();
  const again = new Ledger(file); new Credits({ ledger: again, tenant: "t", secret });
  assert.equal(again.wallet("t").balance, 3 * USD);
});
