import assert from "node:assert/strict";
import { test } from "node:test";
import fleet from "../../docs/review/fleet.json" with { type: "json" };
import { treasury } from "../review/treasury.js";

const model = treasury(fleet)!;
const { orders, decide } = model;
const now = fleet.after.through;
test("one pool per synthetic order, stable control and separate fresh authorization", () => {
  assert.equal(new Set(orders.map((o) => o.pool)).size, 6);
  assert(model.rows(false).every((r) => r.decision === "pins-match"));
  for (const r of model.rows(true))
    assert.equal(r.decision, r.pool === fleet.direct ? "pins-match" : "owner-review");
  assert.equal(decide(fleet.fresh.approval, "after", fleet.fresh.ledger), "pins-match");
  assert.equal(decide(fleet.stale.approval, "after", fleet.fresh.ledger), "hold");
});
test("refuse incomplete or inconsistent evidence", () => {
  const shuffled = structuredClone(fleet);
  shuffled.after.pools.reverse();
  assert.deepEqual(treasury(shuffled)?.rows(true), model.rows(true));
  const bad = structuredClone(fleet);
  bad.after.pools[1].id = bad.after.pools[2].id;
  assert.equal(treasury(bad), null);
  const o = orders[0];
  for (const patch of [
    { network: "other" },
    { guard: fleet.direct },
    { expiry: now - 1 },
    { pins: o.pins.slice(1) },
    { pins: [...o.pins.slice(1), o.pins[1]] },
    { receiver: fleet.direct },
    { pool: fleet.direct },
    { amount: "99" },
  ])
    assert.equal(decide({ ...o, ...patch }, "after", now), "hold");
  assert.equal(decide(o, "after", NaN), "hold");
});
test("look up unresolved submissions first and use the receipt ledger for resolved swaps", () => {
  for (const row of [fleet.stale, fleet.unchanged, fleet.fresh]) {
    const { approval, receipt } = row;
    const { hash } = receipt;
    assert.equal(decide(approval, "after", fleet.archivedLedger, { hash }), "lookup-receipt");
    assert.equal(
      decide(approval, "after", fleet.archivedLedger, { hash, receipt }),
      row === fleet.stale ? "owner-review" : "settled",
    );
    assert.equal(decide(approval, "before", now, { hash: "different", receipt }), "hold");
    assert.equal(decide({ ...approval, nonce: "0" }, "after", now, { hash, receipt }), "hold");
  }
  const { approval, receipt } = fleet.stale;
  for (const patch of [
    { diagnostics: [] },
    { firstContractError: { contract: fleet.direct, code: 4204 } },
    { status: "SUCCESS" },
  ])
    assert.equal(
      decide(approval, "after", now, { hash: receipt.hash, receipt: { ...receipt, ...patch } }),
      "hold",
    );
});
