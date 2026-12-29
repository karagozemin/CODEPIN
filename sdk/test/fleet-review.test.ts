import { test } from "node:test";
import assert from "node:assert/strict";
import { fleetView, movement } from "../review/fleet-view.js";
import { verifyFleet } from "../validation/fleet.js";
import record from "../../docs/review/fleet.json" with { type: "json" };

test("signed fleet, tag change and control agree", () => {
  assert.equal(verifyFleet(record).members.length, 5);
});
const mutations: Record<string, (r: typeof record) => void> = {
  address: (r) => {
    r.members[1].id = r.members[0].id;
  },
  owner: (r) => {
    r.reference = r.terms.owner;
  },
  tag: (r) => {
    r.tag = "Fleet";
  },
  quote: (r) => {
    r.after.pools[3].quote = "200";
  },
  control: (r) => {
    r.after.pools[5].hash = r.wasm.replacement;
  },
  approval: (r) => {
    r.fresh.approval.receiver = r.direct;
  },
  terms: (r) => {
    r.terms.minCredit = "199";
  },
  signature: (r) => {
    r.stale.receipt.envelope = r.fresh.receipt.envelope;
  },
  diagnostics: (r) => {
    r.stale.receipt.diagnostics = [];
  },
  balances: (r) => {
    r.fresh.meta.changes = [];
  },
  delta: (r) => {
    r.stale.after.input = "0";
  },
  expiry: (r) => {
    r.fresh.ledger = r.stale.approval.expiry;
  },
  publication: (r) => {
    r.update.changes = [];
  },
  guard: (r) => {
    r.terms.guard = r.direct;
  },
};
for (const [name, mutate] of Object.entries(mutations)) {
  test("fleet rejects altered " + name, () => {
    const r = structuredClone(record);
    mutate(r);
    assert.throws(() => verifyFleet(r));
  });
}

test("matching per-swap deltas cannot conceal a discontinuity between receipts", () => {
  const r = structuredClone(record);
  r.stale.before.input = r.stale.after.input = "901";
  assert.throws(() => verifyFleet(r));
});

test("the direct control bridges two pool 1 receipts for the same wallet", () => {
  const view = fleetView(record);
  assert(view);
  const [, held, control, fresh] = view.rows;
  assert.deepEqual(
    view.rows.map((r) => r.receipt.ledger),
    [6504720, 6504724, 6504726, 6504756],
  );
  assert.equal(held.receipt.feeStroops, "17820");
  assert.deepEqual(held.before, held.after);
  assert.equal(control.approval.pool, record.direct);
  assert.notEqual(control.approval.pool, fresh.approval.pool);
  assert.equal(movement(control), "900 IN / 200 OUT → 800 IN / 400 OUT");
  assert.equal(movement(fresh), "800 IN / 400 OUT → 700 IN / 601 OUT");
  assert.equal(view.settlement, "100 IN → 201 OUT");
  assert.equal(view.refusal, "Refused · #4204");
});

test("the replay withholds an incomplete or mismatched receipt sequence", () => {
  for (const mutate of [
    (r: typeof record) => Reflect.deleteProperty(r, "unchanged"),
    (r: typeof record) => Reflect.deleteProperty(r.stale.receipt, "diagnostics"),
    (r: typeof record) => (r.unchanged.receipt.hash = r.fresh.receipt.hash),
    (r: typeof record) => (r.unchanged.receipt.ledger = r.stale.receipt.ledger),
    (r: typeof record) => (r.unchanged.before.input = "899"),
    (r: typeof record) => (r.stale.receipt.feeStroops = "1"),
    (r: typeof record) => (r.fresh.after.output = "801"),
  ]) {
    const r = structuredClone(record);
    mutate(r);
    assert.equal(fleetView(r), null);
  }
  for (const key of ["owner", "receiver", "network", "input", "output", "pool"] as const) {
    const r = structuredClone(record);
    r.unchanged.approval[key] = r.terms.router;
    assert.equal(fleetView(r), null, key);
  }
});
