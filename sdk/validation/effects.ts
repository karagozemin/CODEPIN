// Compare the recorded part of RPC TransactionMetaV4 with the live ledger.
// Fee processing is separate from operation changes.
import assert from "node:assert/strict";
import { Address, Networks, scValToNative, TransactionBuilder, xdr, type Transaction } from "@stellar/stellar-sdk";
import type { Net } from "../src/net.js";
import type { SwapTerms } from "../src/swap.js";
import { archive } from "./archive.js";

type Meta = { ledger: number; value: string | null; changes: string[]; envelope?: string; result?: string };
const records: Record<string, Meta> = archive("effects");
const hex = (v: Uint8Array) => Buffer.from(v).toString("hex");
function data(c: xdr.LedgerEntryChange) {
  const entry = "state" in c ? c.state : "created" in c ? c.created : "updated" in c ? c.updated : null;
  return entry?.data.type === "contractData" ? entry.data.contractData : null;
}
export async function effects(hash: string, net?: Net) {
  const row = records[hash];
  assert(row, hash);
  if (net) {
    const r = await net.server.getTransaction(hash);
    assert(r.status === "SUCCESS" || r.status === "FAILED");
    assert.equal(r.ledger, row.ledger);
    assert.equal(r.status === "SUCCESS" ? r.returnValue?.toXDR("base64") ?? null : null, row.value);
    if (row.envelope) {
      assert.equal(r.status, "SUCCESS");
      assert.equal(r.envelopeXdr.toXDR("base64"), row.envelope);
      assert.equal(r.resultXdr.toXDR("base64"), row.result);
    }
    const meta = r.resultMetaXdr;
    assert("v4" in meta);
    if (r.status === "FAILED") assert.equal(meta.v4.operations.length, 0);
    const changes = meta.v4.operations.flatMap((o) => o.changes).filter((c) => {
      const d = data(c);
      return d && (d.key.type === "scvLedgerKeyContractInstance" ||
        (d.key.type === "scvVec" && scValToNative(d.key)[0] === "Balance"));
    });
    // RPC nodes can order independent keys differently. Compare every typed XDR, including duplicates.
    if (!row.envelope || row.changes.length)
      assert.deepEqual(changes.map(c => c.toXDR("base64")).sort(), [...row.changes].sort());
  }
  return {
    ledger: row.ledger,
    value: row.value ? scValToNative(xdr.ScVal.fromXDR(row.value, "base64")) : null,
    changes: row.changes.map(raw => xdr.LedgerEntryChange.fromXDR(raw, "base64")),
  };
}
type Effects = Awaited<ReturnType<typeof effects>>;
export function balances(m: Effects, t: SwapTerms, out: string | null) {
  if (!out) {
    assert.equal(m.value, null);
    assert.deepEqual(m.changes, []);
    return;
  }
  assert.equal(m.value, BigInt(out));
  const before = new Map<string, bigint>(), delta = new Map<string, bigint>();
  for (const c of m.changes) {
    const d = data(c);
    assert(d && d.key.type === "scvVec");
    const [kind, holder] = scValToNative(d.key);
    assert.equal(kind, "Balance");
    const key = Address.fromScAddress(d.contract).toString() + holder;
    const amount = scValToNative(d.val).amount;
    if ("state" in c) {
      assert(!before.has(key));
      before.set(key, amount);
    } else {
      assert(!delta.has(key));
      assert("created" in c ? !before.has(key) : before.has(key));
      delta.set(key, amount - (before.get(key) ?? 0n));
      before.delete(key);
    }
  }
  assert.equal(before.size, 0);
  assert.deepEqual(delta, new Map([
    [t.input + t.owner, -100n], [t.input + t.pool, 100n],
    [t.output + t.pool, -BigInt(out)], [t.output + t.receiver, BigInt(out)],
  ]));
}
export function instances(m: Effects, address: string, hashes: string[]) {
  assert.deepEqual(m.changes.map(c => {
    const d = data(c);
    assert(d && "instance" in d.val && "wasmHash" in d.val.instance.executable);
    assert.equal(Address.fromScAddress(d.contract).toString(), address);
    return [c.type, hex(d.val.instance.executable.wasmHash.value)];
  }), hashes.map((h,i) => [hashes.length === 1 ? "ledgerEntryCreated" : i ? "ledgerEntryUpdated" : "ledgerEntryState", h]));
}
function operation(hash: string) {
  const { envelope, result } = records[hash];
  assert(envelope && result);
  assert.equal(xdr.TransactionResult.fromXDR(result, "base64").result.type, "txSuccess");
  const tx = TransactionBuilder.fromXDR(envelope, Networks.TESTNET) as Transaction;
  assert.equal(hex(tx.hash()), hash);
  assert.equal(tx.operations.length, 1);
  const op = tx.operations[0];
  assert(op.type === "invokeHostFunction");
  return op.func;
}
export async function setup(run: any, wallets: any, net?: Net) {
  const d = run.experiment;
  const deploy = d.transactions.at(-1).hash;
  const guard = await effects(deploy, net);
  assert.equal(guard.ledger, 6489923);
  assert.equal(guard.value, d.guard);
  operation(deploy);
  instances(guard, d.guard, [d.wasm.guard]);
  const upgrade = run.setup.at(-1).hash;
  const change = await effects(upgrade, net);
  const f = operation(upgrade);
  assert("invokeContract" in f);
  assert.equal(Address.fromScAddress(f.invokeContract.contractAddress).toString(), run.terms.pool);
  assert.equal(String(f.invokeContract.functionName), "upgrade");
  assert.equal(hex(scValToNative(f.invokeContract.args[0])), d.wasm.replacement);
  instances(change, run.terms.pool, [d.wasm.pool, d.wasm.replacement]);
  assert(run.rows.post.receipt.ledger < change.ledger && change.ledger < run.rows.before.receipt.ledger);
  const account = wallets.transactions[2].hash;
  const created = await effects(account, net);
  assert.equal(created.value, wallets.terms.owner);
  assert(created.ledger < wallets.quorum.receipt.ledger);
  instances(created, wallets.terms.owner, [d.wasm.account]);
  const ctor = operation(account);
  assert("createContractV2" in ctor);
  const [, members, policy] = ctor.createContractV2.constructorArgs.map(v => scValToNative(v));
  assert.equal(members.length, 3);
  assert.equal(new Set(members.map((s: any) => hex(s[2]))).size, 3);
  for (const member of members) assert.deepEqual(member.slice(0, 2), ["External", wallets.verifier]);
  assert.deepEqual(policy, { [wallets.threshold]: { threshold: 2 } });
  const rules = wallets.transactions.filter((t: {label:string}) => t.label === "add_context_rule");
  assert.equal(rules.length, 3);
  let last = wallets.quorum.receipt.ledger;
  let signer;
  for (const [i, {hash}] of rules.entries()) {
    const { ledger, value } = await effects(hash, net);
    assert(last < ledger && ledger < wallets.session.receipt.ledger);
    last = ledger;
    const fn = operation(hash);
    assert("invokeContract" in fn);
    assert.equal(String(fn.invokeContract.functionName), "add_context_rule");
    assert.equal(Address.fromScAddress(fn.invokeContract.contractAddress).toString(), wallets.terms.owner);
    const [scope,, until, keys, policies] = fn.invokeContract.args.map(v => scValToNative(v));
    assert.deepEqual(scope, ["CallContract", [d.guard, wallets.terms.router, wallets.terms.input][i]]);
    assert.equal(until, wallets.until);
    assert.equal(keys.length, 1);
    signer ??= keys[0];
    assert.deepEqual(keys[0], signer);
    assert.deepEqual([value.id,value.valid_until,value.context_type,value.signers], [wallets.rules[i],until,scope,keys]);
    assert.deepEqual(policies, i !== 2 ? {} : {
      [wallets.recipient]: { recipients: [wallets.terms.pool] },
      [wallets.limit]: { period_ledgers: 300, spending_limit: 100n },
    });
  }
  return { deploy, upgrade, account, rules: rules.map((t: {hash:string}) => t.hash) };
}
