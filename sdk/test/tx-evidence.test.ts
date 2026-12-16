import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareSameAuth, viewTx } from "../scripts/tx-evidence.js";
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
