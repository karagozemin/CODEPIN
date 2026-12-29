import { test } from "node:test";
import assert from "node:assert/strict";
import { Networks, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import fleet from "../../docs/review/fleet.json" with { type: "json" };
import attested from "../../deployments/testnet-v2-attested.json" with { type: "json" };
import { archive } from "../validation/archive.js";
import { createInvoiceAdapter, checkOrder, replacement, nextAction } from "../review/invoice.js";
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

const adapter = createInvoiceAdapter("attested");

test("invoice routing requires the configured emitter and a known outcome", () => {
  const events = fleet.stale.receipt.diagnostics;
  assert.equal(fleet.terms.guard, attested.guard);
  assert.deepEqual(adapter.nextAction("failed", events), { kind: "owner-review", code: 4204 });
  assert.equal(nextAction("failed", events).kind, "hold");
  assert.equal(adapter.nextAction("failed", before.receipt.diagnostics).kind, "hold");
  assert.equal(adapter.nextAction("failed", []).kind, "hold");
  assert.equal(adapter.nextAction("unknown", events).kind, "lookup-receipt");
  assert.throws(() => createInvoiceAdapter("other" as never), /Unknown invoice deployment/);
});

test("invoice adapters hold unknown or malformed errors even before a recognized error", () => {
  for (const [deployment, events] of [
    ["experimental", before.receipt.diagnostics as string[]],
    ["attested", fleet.stale.receipt.diagnostics],
  ] as const) {
    const { nextAction } = createInvoiceAdapter(deployment);
    const error = events
      .map((raw) => xdr.DiagnosticEvent.fromXDR(raw, "base64"))
      .find((ev) => scValToNative(ev.event.body.v0.topics[0]) === "error");
    assert.ok(error);
    const known = error.toXDR("base64");
    assert.deepEqual(nextAction("failed", [known]), { kind: "owner-review", code: 4204 });

    // Keep the configured emitter and change only the first diagnostic's error code.
    error.event.body.v0.topics[1] = xdr.ScVal.scvError(xdr.ScError.sceContract(4999));
    for (const first of [error.toXDR("base64"), "bad"]) {
      assert.deepEqual(nextAction("failed", [first, known]), { kind: "hold" });
      assert.deepEqual(nextAction("simulation", [first, known]), { kind: "hold" });
      assert.deepEqual(nextAction("unknown", [first, known]), { kind: "lookup-receipt" });
    }
  }
});

test("invoice orders and replacements stay with the selected deployment", () => {
  const { terms, profile, stale, fresh } = fleet;
  const entry = viewTx(fresh.receipt.envelope).auth[0];
  const { pins, nonce } = fresh.approval;
  const at = fresh.receipt.ledger;
  assert.equal(adapter.checkOrder(entry, profile, terms, pins, at).nonce, nonce);
  assert.throws(() => checkOrder(entry, profile, terms, pins, at), /configuration/);
  assert.throws(() => adapter.checkOrder(entry, profile, run.terms, pins, at), /configuration/);
  assert.throws(() => adapter.checkOrder(entry, { ...profile, guard: run.terms.guard }, terms, pins, at), /configuration/);
  const approved = pins.find(p => p.address === terms.pool)!.code;
  assert.equal(adapter.replacement(terms, stale.approval.pins, pins, approved).address, terms.pool);
  assert.throws(() => replacement(terms, stale.approval.pins, pins, approved), /configuration/);
});

test("invoice quotes require the selected guard, Testnet and the manifest Wasm before discovery", async (t) => {
  // Stop as soon as propose() starts building a transaction. No real RPC calls.
  const reached = new Error("discovery reached");
  const source = { publicKey(): string { throw reached; } };
  let network: string = Networks.PUBLIC;
  let hash = "00".repeat(32);
  const networkRead = t.mock.method(rpc.Server.prototype, "getNetwork", async () => ({ passphrase: network }));
  t.mock.method(rpc.Server.prototype, "getLedgerEntries", async (key: unknown) => {
    const instance = { executable: { wasmHash: Buffer.from(hash, "hex") } };
    return { entries: [{ key, val: { contractData: { val: { instance } } } }] };
  });
  await assert.rejects(adapter.invoiceQuote(source, run.terms), /Unexpected network or guard/);
  assert.equal(networkRead.mock.callCount(), 0);
  await assert.rejects(adapter.invoiceQuote(source, fleet.terms), /Unexpected network or guard/);
  network = Networks.TESTNET;
  await assert.rejects(adapter.invoiceQuote(source, fleet.terms), /Unexpected network or guard/);
  hash = attested.wasm.guard;
  await assert.rejects(adapter.invoiceQuote(source, fleet.terms), (error) => error === reached);
});
