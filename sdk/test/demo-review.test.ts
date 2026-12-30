import assert from "node:assert/strict";
import { test } from "node:test";
import archive from "../../docs/review/attested.json" with { type: "json" };
import { checkSubmission, readDemo } from "../review/demo.js";

test("six submitted swaps distinguish code changes from net amount violations", () => {
  assert.deepEqual(
    readDemo().map((r) => [r.id, r.code, r.cap, r.amount, r.floor, r.quote, r.signed, r.observed]),
    [
      ["before", 4204, 100, 100, 200, 201, "H1", "H2"],
      ["exact", 0, 100, 100, 200, 200, "H1", "H1"],
      ["post", 4205, 100, 100, 200, 200, "H1", "H1 → H2"],
      ["over", 4206, 99, 100, 200, 200, "H1", "H1"],
      ["short", 4207, 100, 100, 200, 199, "H1", "H1"],
      ["fresh", 0, 100, 100, 200, 201, "H2", "H2"],
    ],
  );
});

test("reject a changed emitter, ledger, outcome or projected balance", () => {
  for (const mutate of [
    (a: typeof archive) => (a.receipts.post.firstContractError.contract = a.routes.swap.pool),
    (a: typeof archive) => a.receipts.before.ledger++,
    (a: typeof archive) => (a.receipts.short.status = "SUCCESS"),
    (a: typeof archive) => a.receipts.fresh.changes.pop(),
  ]) {
    const data = structuredClone(archive);
    mutate(data);
    assert.throws(() => readDemo(data), /archive mismatch/);
  }
});

test("a missing record and a conflicting result never count as live matches", async () => {
  assert.equal(
    await checkSubmission("before", async () => new Response(null, { status: 404 })),
    "unavailable",
  );
  const row = archive.receipts.before;
  assert.equal(
    await checkSubmission("before", async () =>
      Response.json({
        hash: row.hash,
        ledger: row.ledger,
        fee_charged: row.feeStroops,
        successful: true,
        result_xdr: row.result,
      }),
    ),
    "mismatch",
  );
});
