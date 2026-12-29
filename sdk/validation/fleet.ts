import assert from "node:assert/strict";
import {
  Address,
  Keypair,
  Networks,
  TransactionBuilder,
  scValToNative,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { decodeSwap, reviewPoolReplacement, swapV2, type SwapTerms } from "../src/swap.js";
import { observeCodes } from "../src/executable.js";
import { Net } from "../src/net.js";
import { balances } from "./effects.js";
import { describe, capture } from "./record.js";
import { changes } from "./fleet-meta.js";
import d from "../../deployments/testnet-v2-attested.json" with { type: "json" };
import type sample from "../../docs/review/fleet.json";

type Fleet = typeof sample;
type Meta = Awaited<ReturnType<typeof changes>>;
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
function decode(meta: Meta) {
  assert(Number.isSafeInteger(meta.ledger) && meta.ledger > 0);
  return {
    ledger: meta.ledger,
    value: meta.value ? scValToNative(xdr.ScVal.fromXDR(meta.value, "base64")) : null,
    changes: meta.changes.map((raw) => xdr.LedgerEntryChange.fromXDR(raw, "base64")),
  };
}

function identity(meta: Meta, contract: string) {
  const decoded = decode(meta);
  const rows = decoded.changes.map((c) => {
    const e = "state" in c ? c.state : "created" in c ? c.created : "updated" in c ? c.updated : null;
    assert(e && e.data.type === "contractData");
    const data = e.data.contractData;
    assert.equal(Address.fromScAddress(data.contract).toString(), contract);
    return { action: c.type, key: data.key, val: data.val };
  });
  const instances = rows.filter((r) => r.key.type === "scvLedgerKeyContractInstance");
  const tags = rows
    .filter((r) => r.key.type === "scvExecutableTag")
    .map((r) => {
      assert(r.key.type === "scvExecutableTag" && r.val.type === "scvBytes");
      return [r.action, String(r.key.executableTag), hex(r.val.bytes.value)];
    });
  return { instances, tags, value: decoded.value };
}

function created(meta: Meta, id: string, code: string | { owner: string; tag: string }) {
  const { instances, value, tags } = identity(meta, id);
  assert.equal(value, id);
  assert.equal(instances.length, 1);
  assert.equal(instances[0].action, "ledgerEntryCreated");
  const val = instances[0].val;
  assert(val.type === "scvContractInstance");
  const ex = val.instance.executable;
  if (typeof code === "string") {
    assert(ex.type === "contractExecutableWasm");
    assert.equal(hex(ex.wasmHash.value), code);
  } else {
    assert(ex.type === "contractExecutableExternalRef");
    assert.equal(Address.fromScAddress(ex.externalRef.executableOwner).toString(), code.owner);
    assert.equal(String(ex.externalRef.tag), code.tag);
  }
  return tags;
}

const rows = ["baseline", "stale", "unchanged", "fresh"] as const;
export function verifyFleet(f: Fleet) {
  const { terms: t, wasm: w, reference, tag, direct, profile, before, after, update } = f;
  assert.equal(f.version, 1);
  assert(Number.isSafeInteger(f.archivedLedger));
  assert.equal(d.proof.wasm, d.wasm.guard);
  assert.equal(d.proof.workflow, ".github/workflows/ci.yml");
  assert.equal(d.repository, "karagozemin/CODEPIN");
  assert.equal(new Set(f.setup.map((tx) => tx.hash)).size, f.setup.length);
  for (const tx of f.setup) {
    assert.match(tx.hash, /^[a-f0-9]{64}$/);
    assert.equal(tx.status, "SUCCESS");
  }
  assert.match(f.source, /^[a-f0-9]{40}$/);
  assert.equal(profile.network, Networks.TESTNET);
  assert.equal(d.network, profile.network);
  assert.equal(profile.guard, d.guard);
  assert.equal(t.guard, d.guard);
  assert.equal(w.guard, d.proof.wasm);
  assert.equal(w.router, d.wasm.router);
  assert.equal(w.account, d.wasm.account);
  assert.equal(w.verifier, d.wasm.verifier);
  assert.equal(t.owner, profile.owner);
  assert.equal(t.receiver, t.owner);
  assert.equal(profile.rule, 0);
  assert.equal(tag, "fleet");
  assert.equal(f.consent, "scripted disposable Testnet fixture");
  assert.deepEqual([t.amount, t.maxDebit, t.minCredit], ["100", "100", "200"]);
  assert.notEqual(w.pool, w.replacement);
  const ids = [...f.members.map((m) => m.id), direct];
  assert.equal(ids.length, 6);
  assert.equal(t.pool, ids[0]);
  assert.equal(new Set([...ids, t.router, t.guard, t.owner, t.input, t.output, reference]).size, 12);
  const setup = [f.initial, f.routerTx, ...f.members.map((m) => m.tx), f.directTx, update];
  for (const tx of setup) {
    assert.match(tx.hash, /^[a-f0-9]{64}$/);
    assert.equal(tx.status, "SUCCESS");
    assert.equal(
      f.setup.filter((r) => r.hash === tx.hash && r.status === tx.status && r.label === tx.label).length,
      1,
    );
    if (tx !== update) assert(tx.ledger <= before.ledger);
  }
  assert.equal(f.setup.filter((r) => r.label === "publish").length, 1);
  assert.deepEqual(created(f.initial, reference, w.publisher), [["ledgerEntryCreated", tag, w.pool]]);
  created(f.routerTx, t.router, w.router);
  created(f.directTx, direct, w.pool);
  for (const m of f.members) created(m.tx, m.id, { owner: reference, tag });
  assert.deepEqual(identity(update, reference).tags.sort(), [
    ["ledgerEntryState", tag, w.pool],
    ["ledgerEntryUpdated", tag, w.replacement],
  ]);
  for (const obs of [before, after]) {
    assert(obs.ledger <= obs.through);
    assert.deepEqual(obs.router, { kind: "direct", hash: w.router });
    assert.deepEqual(
      obs.pools,
      ids.map((id, i): object =>
        i === 5
          ? { id, kind: "direct", hash: w.pool, quote: "200" }
          : {
              id,
              kind: "shared",
              owner: reference,
              tag,
              hash: obs === before ? w.pool : w.replacement,
              quote: obs === before ? "200" : "201",
            },
      ),
    );
  }
  assert(
    before.through <= f.baseline.ledger &&
      f.stale.simulated < update.ledger &&
      update.ledger <= after.ledger &&
      after.through <= f.stale.receipt.ledger,
  );
  assert(f.stale.approval.expiry < f.fresh.ledger);
  const nonces = new Set<string>();
  let previous = 0;
  for (const name of rows) {
    const row = f[name],
      a = row.approval;
    const { ledger, status, envelope, diagnostics, result, ...record } = row.receipt;
    const refused = name === "stale",
      control = name === "unchanged",
      renewed = name === "fresh";
    assert(previous <= row.ledger && row.ledger <= row.simulated && row.simulated < ledger);
    previous = ledger;
    assert(ledger <= a.expiry && a.expiry < f.archivedLedger);
    assert(!nonces.has(a.nonce));
    nonces.add(a.nonce);
    assert.equal(status, refused ? "FAILED" : "SUCCESS");
    assert.equal(
      xdr.TransactionResult.fromXDR(result, "base64").result.type,
      refused ? "txFailed" : "txSuccess",
    );
    assert.deepEqual(describe(envelope, diagnostics, result), record);
    assert(Number(record.feeStroops) > 0);
    assert.deepEqual(record.firstContractError, refused ? { contract: t.guard, code: 4204 } : null);
    assert(record.calls.includes(t.owner + ".__check_auth"));
    assert.equal(record.calls.includes(t.router + ".swap"), !refused);
    const tx = TransactionBuilder.fromXDR(envelope, Networks.TESTNET) as Transaction;
    assert.equal(tx.operations.length, 1);
    assert.equal(tx.signatures.length, 1);
    assert(Keypair.fromPublicKey(tx.source).verify(tx.hash(), Buffer.from(tx.signatures[0].signature.value)));
    const op = tx.operations[0];
    assert(op.type === "invokeHostFunction" && "invokeContract" in op.func && op.auth?.length === 1);
    const route: SwapTerms = control ? { ...t, pool: direct } : t;
    const expected = swapV2(route, [
      { address: route.pool, code: renewed ? w.replacement : w.pool },
      { address: t.router, code: w.router },
      { address: t.input, code: "sac" },
      { address: t.output, code: "sac" },
    ]);
    assert("contractFn" in expected.invocation.function);
    assert.equal(
      expected.invocation.function.contractFn.toXDR("base64"),
      op.func.invokeContract.toXDR("base64"),
    );
    assert.deepEqual(decodeSwap(op.auth[0].toXDR("base64"), profile), a);
    assert.equal(op.auth[0].rootInvocation.toXDR("base64"), expected.invocation.toXDR("base64"));
    const meta = decode(row.meta);
    assert.equal(meta.ledger, ledger);
    balances(meta, route, refused ? null : renewed ? "201" : "200");
    const b = row.before,
      e = row.after;
    assert.equal(b.router, "wasm:" + w.router);
    assert.equal(b.pool, "wasm:" + (renewed || refused ? w.replacement : w.pool));
    assert.equal(b.quote, renewed || refused ? "201" : "200");
    const debit = refused ? 0n : 100n,
      credit = refused ? 0n : BigInt(b.quote);
    assert.deepEqual(e, {
      ...b,
      input: String(BigInt(b.input) - debit),
      output: String(BigInt(b.output) + credit),
      poolInput: String(BigInt(b.poolInput) + debit),
      poolOutput: String(BigInt(b.poolOutput) - credit),
    });
  }
  const sequence = [f.baseline, f.stale, f.unchanged, f.fresh];
  for (const [index, current] of sequence.entries()) {
    if (!index) continue;
    const previous = sequence[index - 1].after;
    assert.equal(current.before.input, previous.input);
    assert.equal(current.before.output, previous.output);
  }
  for (const field of ["poolInput", "poolOutput"] as const) {
    assert.equal(f.baseline.after[field], f.stale.before[field]);
    assert.equal(f.stale.after[field], f.fresh.before[field]);
  }
  reviewPoolReplacement(swapV2(t, f.stale.approval.pins), swapV2(t, f.fresh.approval.pins), t, w.replacement);
  return {
    source: f.source,
    reference,
    tag,
    members: ids.slice(0, 5),
    direct,
    guard: t.guard,
    terms: t,
    publication: update.hash,
    receipts: rows.map((name) => ({
      name,
      hash: f[name].receipt.hash,
      ledger: f[name].receipt.ledger,
      status: f[name].receipt.status,
      error: f[name].receipt.firstContractError,
    })),
  };
}

export async function verifyLive(f: Fleet) {
  const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
  assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
  const { terms: t, wasm: w } = f;
  const extra = [t.guard, t.router, f.reference, t.owner, f.profile.verifier];
  const { ledger, codes } = await observeCodes(net.server, [...f.after.pools.map((p) => p.id), ...extra]);
  const direct = [w.guard, w.router, w.publisher, w.account, w.verifier].map((hash) => ({
    kind: "direct",
    hash,
  }));
  assert.deepEqual(codes, [...f.after.pools.map(({ id, quote, ...code }) => code), ...direct]);
  const compare = async (hash: string, m: Meta) => {
    const live = await changes(net, hash);
    assert.equal(live.ledger, m.ledger);
    assert.equal(live.value, m.value);
    assert.deepEqual(live.changes.sort(), [...m.changes].sort());
  };
  for (const tx of [f.initial, f.routerTx, ...f.members.map((m) => m.tx), f.directTx, f.update])
    await compare(tx.hash, tx);
  for (const key of rows) {
    const row = f[key];
    assert.deepEqual(await capture(net, row.receipt.hash), row.receipt);
    await compare(row.receipt.hash, row.meta);
  }
  return ledger;
}
