// Offline verifier for one historical trial. The application's local plan is
// supplied independently of the transaction and is never inferred from a swap.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  Address,
  Keypair,
  Networks,
  TransactionBuilder,
  scValToNative,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { guardedCall, i128 } from "../src/calls.js";
import { createInvoiceAdapter } from "../src/invoice.js";
import { verifyReviewSignature } from "../src/reviewSignature.js";
import v1 from "../../deployments/testnet.json" with { type: "json" };
import v2 from "../../deployments/testnet-v2-attested.json" with { type: "json" };
import plan from "../../examples/invoice-allocation/order.json" with { type: "json" };
import type external from "../../examples/invoice-allocation/inv-202.json";
import type saved from "../../examples/invoice-allocation/fund.json";

const directory = new URL("../../examples/invoice-allocation/", import.meta.url);
const hashes = {
  "inv-202": "8596a93c7e30a35247571dab852ade3ac034d45860b0993232530754b370e2ea",
  fund: "891aae91221b2da9f471923d82b01091e320f213ad34888e0370391b2dc74aa1",
  pay: "5a59869059dca97cb69eb8f4b0a6581872659897de5a8affaed4fc804241d6ab",
};
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export function archive(name: "inv-202", base?: URL): typeof external;
export function archive(name: "fund" | "pay", base?: URL): typeof saved;
export function archive(name: keyof typeof hashes, base?: URL): typeof external | typeof saved;
export function archive(name: keyof typeof hashes, base = directory) {
  const raw = readFileSync(new URL(name + ".json", base));
  assert.equal(digest(raw), hashes[name], "Unexpected archive " + name);
  return JSON.parse(raw.toString("utf8"));
}
export const order = Object.freeze(plan);
type Order = typeof order;
type RecordXdr = typeof saved;
const adapter = createInvoiceAdapter("attested");
const address = (id: string) => Address.fromString(id).toScVal();

function verify(step: "fund" | "pay", o: Order, record: RecordXdr) {
  assert.deepEqual(o, order);
  const { network, trial: t, receipt }: typeof external = archive("inv-202");
  assert.equal(network, "Stellar Testnet");
  assert.equal(o.network, Networks.TESTNET);
  assert.deepEqual(
    [t.owner, t.invoice, t.orderId, t.bill, t.vendor, t.swapGuard, t.guardV1],
    [o.treasury, o.contract, "INV-" + o.invoice, o.token, o.vendor, o.guard, v1.guard.id],
  );
  const attempts = t.attempts.filter((a) => a.step === step);
  assert.equal(attempts.length, 1);
  const a = attempts[0];
  assert(a.ledger && a.expiry && a.ledger <= a.expiry && a.status === "SUCCESS");
  assert.deepEqual([record.status, record.txHash, record.ledger], ["SUCCESS", a.hash, a.ledger]);
  const tx = TransactionBuilder.fromXDR(record.envelopeXdr, o.network) as Transaction;
  assert.equal(Buffer.from(tx.hash()).toString("hex"), a.hash);
  assert.equal(tx.source, t.relayer);
  assert(
    tx.signatures.length === 1 &&
      Keypair.fromPublicKey(tx.source).verify(tx.hash(), tx.signatures[0].signature),
  );
  const [op] = tx.operations;
  assert(
    tx.operations.length === 1 &&
      op.type === "invokeHostFunction" &&
      "invokeContract" in op.func &&
      op.auth?.length === 1,
  );
  const entry = op.auth[0];
  const root = entry.rootInvocation.function;
  assert("contractFn" in root && root.contractFn.toXDR("base64") === op.func.invokeContract.toXDR("base64"));
  assert.equal(digest(entry.toXDR()), a.entryDigest);
  // Pinned disposable account key from the archived trial. Never supplied by a claimant.
  const profile = {
    owner: o.treasury,
    network: o.network,
    guard: o.guard,
    rule: 0,
    verifier: t.verifier,
    key: "1e156f0c9eb1bfdf547feef22bae7001e95f600207268f5f71f40de912a86ad9",
  };
  const result = xdr.TransactionResult.fromXDR(record.resultXdr, "base64");
  assert.equal(String(result.feeCharged), a.feeStroops);
  assert(result.result.type === "txSuccess" && result.result.results.length === 1);
  const outcome = result.result.results[0];
  assert(outcome.type === "opInner" && outcome.tr.type === "invokeHostFunction");
  const success = outcome.tr.invokeHostFunctionResult;
  assert(success.type === "invokeHostFunctionSuccess");
  const effects = xdr.InvokeHostFunctionSuccessPreImage.fromXDR(record.effects, "base64");
  assert.equal(digest(effects.toXDR()), Buffer.from(success.success.value).toString("hex"));
  const transfers = effects.events.map((e) => {
    assert(e.contractId && e.type.name === "contract");
    const body = e.body.v0;
    return [
      Address.contract(e.contractId.value).toString(),
      ...body.topics.map((v) => scValToNative(v)),
      scValToNative(body.data),
    ];
  });
  if (step === "fund") {
    assert.equal(a.hash, o.funding);
    assert.equal(a.entryDigest, o.approval);
    const terms = {
      guard: o.guard,
      owner: o.treasury,
      receiver: o.treasury,
      router: t.router,
      pool: t.pool,
      input: t.input,
      output: o.token,
      amount: "100",
      maxDebit: "100",
      minCredit: "200",
    };
    const checked = adapter.checkOrder(
      entry.toXDR("base64"),
      profile,
      terms,
      [
        { address: t.router, code: v2.wasm.router },
        { address: t.pool, code: v2.wasm.replacement },
        { address: t.input, code: "sac" },
        { address: o.token, code: "sac" },
      ],
      a.ledger,
    );
    assert.equal(checked.expiry, a.expiry);
    assert.equal(scValToNative(effects.returnValue), BigInt(o.credit));
    assert.deepEqual(transfers, [
      [t.input, "transfer", o.treasury, t.pool, "IN:" + t.admin, BigInt(terms.amount)],
      [o.token, "transfer", t.pool, o.treasury, "BILL:" + t.admin, BigInt(o.credit)],
    ]);
  } else {
    const call = guardedCall({
      account: o.treasury,
      guard: v1.guard.id,
      target: o.contract,
      expectedWasm: t.invoiceHash,
      fn: "pay",
      args: [
        address(o.treasury),
        xdr.ScVal.scvU32(o.invoice),
        address(o.token),
        address(o.vendor),
        i128(BigInt(o.payment)),
      ],
      transfers: [{ token: o.token, to: o.vendor, amount: BigInt(o.payment) }],
    });
    assert.equal(entry.rootInvocation.toXDR("base64"), call.invocation.toXDR("base64"));
    assert.equal(verifyReviewSignature(entry, profile, call.contexts).expiry, a.expiry);
    assert.deepEqual(transfers, [
      [o.token, "transfer", o.treasury, o.vendor, "BILL:" + t.admin, BigInt(o.payment)],
    ]);
    assert.deepEqual(
      [receipt.transaction, receipt.ledger, receipt.contract, receipt.payer, receipt.invoiceId],
      [a.hash, a.ledger, o.contract, o.treasury, o.invoice],
    );
    assert.deepEqual(scValToNative(xdr.ScVal.fromXDR(receipt.keyXdr, "base64")), [o.treasury, o.invoice]);
    assert.equal(scValToNative(xdr.ScVal.fromXDR(receipt.valueXdr, "base64")), receipt.version);
    assert.equal(scValToNative(effects.returnValue), receipt.version);
    assert(o.funding !== a.hash && a.ledger > t.attempts.find((x) => x.step === "fund")!.ledger!);
  }
  // Bind to the actual captured result as well as checking its internal consistency.
  assert.deepEqual(record, archive(step));
  return record.txHash;
}

export function verifyFunding(o: Order, record: RecordXdr) {
  return verify("fund", o, record);
}
export function verifyPayment(o: Order, record: RecordXdr) {
  return verify("pay", o, record);
}
