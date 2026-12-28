import { test } from "node:test";
import assert from "node:assert/strict";
import { archive } from "../validation/archive.js";
import { checkOrder, replacement, nextAction } from "../review/invoice.js";
import { viewTx } from "../scripts/tx-evidence.js";

const run = archive("swaps");
const { before, fresh } = run.rows;
const profile = {
  network: run.network,
  owner: run.terms.owner,
  guard: run.terms.guard,
  verifier: run.verifier,
  key: run.key,
  rule: 0,
};

test("invoice adapter binds the owner's swap leg and rejects changed invoice terms or expiry", () => {
  const entry = viewTx(fresh.receipt.envelope).auth[0];
  const check = (receiver: string, at = fresh.receipt.ledger) =>
    checkOrder(entry, profile, { ...run.terms, receiver }, fresh.approval.pins, at);
  assert.equal(check(run.terms.receiver).nonce, fresh.approval.nonce);
  assert.throws(() => check(run.terms.pool), /terms changed/);
  assert.throws(() => check(run.terms.receiver, fresh.approval.expiry + 1), /Expired/);
  assert.equal(
    replacement(run.terms, before.approval.pins, fresh.approval.pins, run.confirmed).address,
    run.terms.pool,
  );
});
test("invoice retry distinguishes stale approval, unknown status and absent evidence", () => {
  assert.deepEqual(nextAction("failed", before.receipt.diagnostics), { kind: "owner-review", code: 4204 });
  assert.equal(nextAction("unknown", before.receipt.diagnostics).kind, "lookup-receipt");
  assert.equal(nextAction("failed", []).kind, "hold");
});
