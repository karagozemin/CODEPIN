import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EFFECTS } from "../scripts/tx-effects.js";
import { checkEffects, compareSameAuth, movesFromHorizon, viewDiagnostics, viewTx } from "../scripts/tx-evidence.js";
import { SAME_AUTH } from "../scripts/verify-onchain.js";

const saved = JSON.parse(readFileSync(new URL("../../docs/evidence/tx-xdr.json", import.meta.url), "utf8")).txs;

test("the failed and the successful stock swap carry the same signed entry, byte for byte", () => {
  const a = viewTx(saved[SAME_AUTH.failed].envelope_xdr);
  const b = viewTx(saved[SAME_AUTH.succeeded].envelope_xdr);
  assert.deepEqual(compareSameAuth(a, b, SAME_AUTH), []);
  assert.equal(a.auth[0], b.auth[0]);
  assert.equal(saved[SAME_AUTH.failed].successful, false);
  assert.equal(saved[SAME_AUTH.succeeded].successful, true);
});

test("the comparison catches a different entry and a swapped pair", () => {
  const a = viewTx(saved[SAME_AUTH.failed].envelope_xdr);
  const b = viewTx(saved[SAME_AUTH.succeeded].envelope_xdr);
  const guarded = viewTx(saved["8954f0670618a019163601ee349fd415f06fd8505a6259af9d83ba3d0138a28f"].envelope_xdr);
  assert.ok(compareSameAuth(a, guarded, SAME_AUTH).includes("authorization entries differ"));
  assert.equal(compareSameAuth(b, a, SAME_AUTH).length, 2);
});

test("saved diagnostics: each key transaction raised the expected error from the expected contract, and its target did or didn't start", () => {
  for (const [hash, expected] of Object.entries(EFFECTS)) {
    const d = viewDiagnostics(saved[hash].diagnostic_events_xdr);
    // Token movements come from Horizon (verify-onchain.ts); offline, only errors and calls are checked.
    assert.deepEqual(checkEffects(expected, d, expected.moves), [], hash);
    assert.equal(saved[hash].successful, !expected.error, hash);
  }
});

test("the effects check catches a wrong raiser, a wrong code, a started target and a missing movement", () => {
  const hash = "84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b";
  const x = EFFECTS[hash];
  const d = viewDiagnostics(saved[hash].diagnostic_events_xdr);
  const src = x.error as { contract: string; code: number };
  assert.match(checkEffects({ ...x, error: { ...src, code: 3 } }, d, []).join(), /error source differs/);
  assert.match(checkEffects({ ...x, error: { ...src, contract: "C" } }, d, []).join(), /error source differs/);
  assert.match(checkEffects({ ...x, notCalled: d.calls[0] }, d, []).join(), /started/);
  const move = { asset: "IN", from: "a", to: "b", amount: "100" };
  assert.match(checkEffects({ ...x, moves: [move] }, d, []).join(), /token movements differ/);
  assert.deepEqual(movesFromHorizon([{ asset_code: "IN", from: "a", to: "b", amount: "0.0000100" }]), [move]);
});
