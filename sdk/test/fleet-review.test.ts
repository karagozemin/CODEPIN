import { test } from "node:test";
import assert from "node:assert/strict";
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
