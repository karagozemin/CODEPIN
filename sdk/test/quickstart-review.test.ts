import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import fleet from "../../docs/review/fleet.json" with { type: "json" };
import guard from "../../deployments/testnet-v2-attested.json" with { type: "json" };

test("offline npm example uses the reviewed direct guard and exact public Fleet inputs", () => {
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
  const sample = read("../quickstart.mjs");
  const readme = read("../README.md");
  assert.equal(sample, readme.match(/```js\n([\s\S]*?)```/)![1]);
  assert.equal(guard.guard, fleet.terms.guard);
  assert.equal(guard.proof.wasm, fleet.wasm.guard);
  assert(readme.includes(guard.proof.wasm));
  for (const value of [
    ...Object.values(fleet.terms),
    fleet.wasm.router,
    fleet.wasm.pool,
    fleet.wasm.replacement,
    fleet.stale.approval.nonce,
    fleet.profile.network,
  ])
    assert(sample.includes(JSON.stringify(value)), value);
  assert(sample.includes("expiry: " + fleet.stale.approval.expiry));
  assert(sample.includes("ledger: " + fleet.stale.receipt.ledger));
});
