// Derive a compact browser read model. Offline verification rebuilds it from the archives.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Address, Networks, TransactionBuilder, scValToNative, type Transaction } from "@stellar/stellar-sdk";
import { relayDecision } from "../src/decision.js";
import { viewTx, compareSameAuth, viewDiagnostics } from "./tx-evidence.js";
import { SAME_AUTH } from "./verify-onchain.js";

function load(file: string) {
  return JSON.parse(readFileSync(new URL("../../" + file, import.meta.url), "utf8"));
}
type RecordTx = { envelope_xdr: string; ledger: number; successful: boolean; diagnostic_events_xdr: string[] };
function transaction(records: Record<string, RecordTx>, ledger: number, success: boolean) {
  const entries = Object.entries(records).filter(([, v]) => v.ledger === ledger);
  assert.equal(entries.length, 1);
  const [hash, t] = entries[0];
  const tx = TransactionBuilder.fromXDR(t.envelope_xdr, Networks.TESTNET) as Transaction;
  assert.equal(Buffer.from(tx.hash()).toString("hex"), hash);
  assert.equal(t.successful, success);
  assert.equal(tx.operations.length, 1);
  const op = tx.operations[0];
  assert(op.type === "invokeHostFunction");
  assert("invokeContract" in op.func);
  const call = op.func.invokeContract;
  const auth = op.auth?.[0];
  if (auth) {
    assert("contractFn" in auth.rootInvocation.function);
    assert.deepEqual(auth.rootInvocation.function.contractFn.toXDR(), call.toXDR());
  }
  return {
    hash,
    ledger,
    success,
    call,
    auth,
    args: call.args.map((v) => scValToNative(v)),
    view: viewTx(t.envelope_xdr),
    diagnostics: t.diagnostic_events_xdr,
  };
}
type RecordView = ReturnType<typeof transaction>;
const link = ({ hash, ledger, success }: RecordView) => ({ hash, ledger, success });
export function replayEvidence() {
  const { guard, pin } = load("deployments/testnet.json");
  const stock = load("docs/evidence/tx-xdr.json").txs;
  const a = transaction(stock, 6264066, false);
  const b = transaction(stock, 6264067, true);
  assert.equal(a.hash, SAME_AUTH.failed);
  assert.equal(b.hash, SAME_AUTH.succeeded);
  assert.deepEqual(compareSameAuth(a.view, b.view, SAME_AUTH), []);
  const bytes = (t: RecordView) => Buffer.from(t.view.auth[0], "base64");
  assert(bytes(a).equals(bytes(b)));
  assert.equal(relayDecision("failed", a.diagnostics, guard.id).reason, "footprint");

  const kit = load("docs/evidence/testnet-2026-12-28-xdr.json").txs;
  const good = transaction(kit, 6476687, true);
  const change = transaction(kit, 6476691, true);
  const bad = transaction(kit, 6476692, false);
  assert.equal(good.view.fn, "execute");
  assert.deepEqual(good.call.toXDR(), bad.call.toXDR());
  assert.equal(change.view.fn, "upgrade");
  assert.equal(change.view.contract, good.args[0]);
  const refusal = relayDecision("failed", bad.diagnostics, guard.id, pin.id);
  assert.equal(refusal.code, 4106);
  assert.equal(refusal.reason, "version");
  assert(!viewDiagnostics(bad.diagnostics).calls.includes(good.args[0] + ".swap"));

  const invoices = load("docs/review/invoice.json");
  const held = transaction(invoices, 6478208, false);
  const fresh = transaction(invoices, 6478210, true);
  const mismatch = relayDecision("failed", held.diagnostics, guard.id);
  assert.equal(mismatch.reason, "version");
  assert(!viewDiagnostics(held.diagnostics).calls.includes(held.args[1] + ".pay"));
  const invoice = (t: RecordView) => {
    const [owner, target, [kind, code], fn, [payer, id, token, receiver, amount]] = t.args;
    assert.equal(t.view.contract, guard.id);
    assert.equal(t.view.fn, "call");
    assert.equal(kind, "Wasm");
    assert.equal(fn, "pay");
    assert.equal(owner, payer);
    assert.equal(id, 102);
    assert(t.auth && "address" in t.auth.credentials);
    const c = t.auth!.credentials.address;
    assert.equal(Address.fromScAddress(c.address).toString(), owner);
    const child = t.auth!.rootInvocation.subInvocations[0];
    assert("contractFn" in child.function && "contractFn" in child.subInvocations[0].function);
    assert.equal(Address.fromScAddress(child.function.contractFn.contractAddress).toString(), target);
    const pull = child.subInvocations[0].function.contractFn;
    assert.equal(String(pull.functionName), "transfer");
    assert.equal(Address.fromScAddress(pull.contractAddress).toString(), token);
    assert.deepEqual(
      pull.args.map((v) => scValToNative(v)),
      [owner, receiver, amount],
    );
    return {
      ...link(t),
      owner,
      target,
      fn,
      id,
      token,
      receiver,
      amount: String(amount),
      wasm: Buffer.from(code).toString("hex"),
      expiry: c.signatureExpirationLedger,
    };
  };
  const previous = invoice(held),
    replacement = invoice(fresh);
  assert.notEqual(previous.wasm, replacement.wasm);
  assert.notEqual(held.view.auth[0], fresh.view.auth[0]);
  return {
    stock: {
      transactions: [a, b].map((t) => ({ ...link(t), bytes: bytes(t).length, sha256: t.view.authSha256[0] })),
      identical: bytes(a).equals(bytes(b)),
    },
    session: {
      transactions: [good, change, bad].map(link),
      account: good.view.contract,
      router: good.args[0],
      replacement: Buffer.from(change.args[0]).toString("hex"),
      refusal,
    },
    invoice: { previous, replacement, mismatch },
  };
}
