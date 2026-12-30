import assert from "node:assert/strict";
import { test } from "node:test";
import { checkHorizon, horizon, readSoroswap } from "../../sdk/review/soroswap-view";
import archive from "../../docs/review/soroswap-xdr.json" with { type: "json" };

test("signed Soroswap receipts reproduce both swaps and the quote fee", () => {
  const view = readSoroswap();
  assert(view);
  assert.deepEqual(view.direct.xlm, { start: 20000000n, end: 10000000n });
  assert.deepEqual(view.guarded.usdc, { start: 3683394n, end: 7366785n });
  assert.equal(view.guarded.received, 3683391n);
  assert.equal(view.guarded.xlm.end, 0n);
  assert.equal(view.stage.fee + view.guarded.fee, 37733n);
  assert.equal(view.guarded.bytes, 2172);
});

test("Soroswap replay cannot present a changed or incomplete archive", () => {
  for (const key of ["direct", "stage", "protected"] as const) {
    for (const field of ["envelope", "meta", "result", "hash"] as const) {
      const data = structuredClone(archive);
      data[key][field] = data[key][field].slice(1);
      assert.equal(readSoroswap(data), null);
    }
  }
  assert.equal(readSoroswap({ ...archive, order: { ...archive.order, minCredit: "1" } }), null);
});

test("Horizon checks only three public receipts and separates drift from unavailability", async () => {
  const rows = [archive.direct, archive.stage, archive.protected];
  const calls: string[] = [];
  const mock =
    (drift = false): typeof fetch =>
    async (url, init) => {
      assert.equal(init?.method ?? "GET", "GET");
      const r = rows.find((item) => horizon(item.hash) === url);
      assert(r);
      calls.push(r.hash);
      return Response.json({
        ...r,
        successful: true,
        created_at: new Date(r.createdAt * 1000).toISOString(),
        envelope_xdr: r.envelope,
        result_xdr: drift && r === archive.stage ? "" : r.result,
      });
    };
  assert.equal(await checkHorizon(mock()), "matched");
  assert.deepEqual(
    calls,
    rows.map((r) => r.hash),
  );
  assert.equal(await checkHorizon(mock(true)), "mismatch");
  assert.equal(await checkHorizon(async () => new Response(null, { status: 404 })), "unavailable");
  assert.equal(
    await checkHorizon(async () => {
      throw Error("offline");
    }),
    "unavailable",
  );
});
