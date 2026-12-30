// Archived evidence by default. Live mode only reads public Horizon records.
import assert from "node:assert/strict";
import { Address, Networks, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { checkSubmission, readDemo, route } from "../review/demo.js";
import { checkHorizon, horizon, readSoroswap } from "../review/soroswap-view.js";
import { verifyFleet } from "./fleet.js";
import { createInvoiceAdapter } from "../src/invoice.js";
import fleet from "../../docs/review/fleet.json" with { type: "json" };
import v1 from "../../deployments/testnet.json" with { type: "json" };

const live = process.argv.includes("--live");
const cases = readDemo();
console.log("Saved Testnet evidence • no wallet or submission");
for (const row of cases)
  console.log("SwapGuard", row.id, row.receipt.status, row.code ? "#" + row.code : "", row.receipt.hash);

const group = verifyFleet(fleet);
assert.equal(group.members.length, 5);
console.log("Fleet • five members, separate control, stale refusal and fresh swap verified");
const swaps = readSoroswap();
assert(swaps, "Invalid Soroswap archive");
console.log("Soroswap • signatures and pool/wallet deltas verified", swaps.guarded.hash);

const events = fleet.stale.receipt.diagnostics;
const adapter = createInvoiceAdapter("attested");
assert.equal(adapter.explainAction("failed", events).kind, "owner-review");
assert.equal(createInvoiceAdapter("experimental").explainAction("failed", events).kind, "hold");
assert.equal(adapter.explainAction("failed", []).kind, "hold");
console.log(
  "Invoice adapter • guard selection checked with Fleet diagnostics, not an external invoice receipt",
);

async function included(id: string, ledger: number, successful: boolean) {
  const res = await fetch(horizon(id), { signal: AbortSignal.timeout(15000) });
  assert(res.ok, "Horizon unavailable for " + id);
  const tx = await res.json();
  assert.equal(tx.hash, id);
  assert.equal(tx.ledger, ledger);
  assert.equal(tx.successful, successful);
  const envelope = TransactionBuilder.fromXDR(tx.envelope_xdr, Networks.TESTNET) as Transaction;
  assert.equal(Buffer.from(envelope.hash()).toString("hex"), id);
  return envelope;
}
if (live) {
  for (const { id } of cases) assert.equal(await checkSubmission(id), "matched", id);
  console.log("Horizon • six SwapGuard envelopes, results, ledgers, fees and signed trees matched");
  for (const r of [fleet.update, ...group.receipts]) await included(r.hash, r.ledger, r.status === "SUCCESS");
  console.log("Horizon • Fleet update and swaps matched");
  assert.equal(await checkHorizon(), "matched", "Soroswap receipts");
  console.log("Horizon • direct swap, stage and protected Soroswap trade matched");
  const invoice = [
    ["4f7f7b1820e8edd2109893791a513204bdb4709f887e241a5c3c617ad17ba2fd", 6512442, route.guard, "swap_v2"],
    ["711953bc77b4ceda04b0ba7bcf37bccea6d8ee1fb15fba8945393359f2be4218", 6512496, v1.guard.id, "call"],
  ] as const;
  for (const [id, ledger, contract, fn] of invoice) {
    const tx = await included(id, ledger, true);
    const op = tx.operations[0];
    assert(tx.operations.length === 1 && op.type === "invokeHostFunction" && "invokeContract" in op.func);
    assert.equal(Address.fromScAddress(op.func.invokeContract.contractAddress).toString(), contract);
    assert.equal(String(op.func.invokeContract.functionName), fn);
  }
  console.log("Horizon • INV-202 funding and payment hashes, status, ledgers and guard calls matched");
} else console.log("Offline only. For public ledger checks run make verify-demo LIVE=1.");
console.log(
  "Guard codes come from archived RPC diagnostics. Simulation-only refusals have no submission hash.",
);
