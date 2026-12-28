import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Address, Keypair, Networks, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import {
  Net,
  friendbot,
  invokeOp,
  ed25519Signer,
  signOzAuthEntry,
  randomNonce,
  signerScVal,
  i128,
  swapRoute,
  swapV2,
  guardedCall,
  loadDeployments,
  decodeSwap,
  reviewPoolReplacement,
} from "../src/index.js";
import { Ops } from "../src/ops.js";
import { bytes, createRoute, control, inspect, snapshot, type Experiment } from "./route.js";
import { capture } from "./record.js";

const [config, out, flag] = process.argv.slice(2);
assert(out && flag === "--disposable-testnet");
const d: Experiment = JSON.parse(readFileSync(config, "utf8"));
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
const payer = Keypair.random(),
  relayer = Keypair.random(),
  key = Keypair.random();
const ops = new Ops(net, payer);
const rows: Record<string, unknown> = {};
const log = {
  network: net.passphrase,
  started: new Date().toISOString(),
  payer: payer.publicKey(),
  relayer: relayer.publicKey(),
  key: Buffer.from(key.rawPublicKey()).toString("hex"),
  setup: ops.txLog,
  rows,
};
const save = () => writeFileSync(out, JSON.stringify(log, null, 2) + "\n");
save();
for (const k of [payer, relayer]) await friendbot(k.publicKey());
const verifier = await ops.deploy(d.wasm.verifier);
const signer = ed25519Signer(verifier, key);
const owner = await ops.deploy(d.wasm.account, [
  xdr.ScVal.scvString("review"),
  xdr.ScVal.scvVec([signerScVal(signer)]),
  xdr.ScVal.scvMap([]),
]);
const v1 = loadDeployments().guard;
const baseline = await ops.deploy(v1.wasm, [], "fresh V1 control");
const t = await createRoute(ops, d, owner);
Object.assign(log, { verifier, terms: t, baseline, baselineWasm: v1.wasm, experiment: d });
save();
console.error("ready", t);
const reviewed = await inspect(ops, d, t);
const old = reviewed.call;
const direct = swapRoute(t);
const controlV1 = guardedCall({
  guard: baseline,
  account: owner,
  target: t.router,
  expectedWasm: d.wasm.router,
  fn: direct.fn,
  args: direct.args,
  transfers: [{ token: t.input, to: t.pool, amount: 100 }],
});
const profile = { owner, guard: d.guard, network: net.passphrase, verifier, key: log.key, rule: 0 };

async function run(name: string, call: typeof controlV1, code: number, change?: () => Promise<unknown>) {
  const started = performance.now();
  const nonce = randomNonce(),
    expirationLedger = (await net.latestLedger()) + 500;
  const sign = (invocation: xdr.SorobanAuthorizedInvocation) =>
    signOzAuthEntry({
      account: owner,
      networkPassphrase: net.passphrase,
      nonce,
      expirationLedger,
      invocation,
      signers: [signer],
      ruleIds: [0, 0, 0],
    });
  const entry = await sign(call.invocation);
  const approval = call.contract === baseline ? undefined : decodeSwap(entry.toXDR("base64"), profile);
  const op = invokeOp(call.contract, call.fn, call.args, [entry]);
  // Over-cap cannot simulate successfully. Obtain only the footprint from an unsent
  // same-nonce control (identical route, cap 100). Only the cap-99 entry is sent.
  const prepared = await net.prepare(
    relayer,
    code === 4206 ? invokeOp(old.contract, old.fn, old.args, [await sign(old.invocation)]) : op,
  );
  const preparationMs = Math.round(performance.now() - started);
  if (change) await change();
  const before = await snapshot(ops, t);
  let tx = prepared.tx;
  if (code) {
    const sd = prepared.sim.transactionData;
    if (code === 4205) {
      // Self-update also writes the instance and reads the replacement's code.
      const isPool = (k: xdr.LedgerKey) =>
        k.type === "contractData" &&
        k.contractData.key.type === "scvLedgerKeyContractInstance" &&
        Address.fromScAddress(k.contractData.contract).toString() === t.pool;
      const ro = sd.getReadOnly(),
        rw = sd.getReadWrite();
      const both = [...ro, ...rw].filter(isPool);
      assert.equal(both.length, 1);
      sd.setReadWrite([...rw.filter((k) => !isPool(k)), ...both]);
      sd.setReadOnly([
        ...ro.filter((k) => !isPool(k)),
        xdr.LedgerKey.contractCode(
          new xdr.LedgerKeyContractCode({ hash: Buffer.from(d.wasm.replacement, "hex") }),
        ),
      ]);
    }
    const r = sd.build().resources;
    sd.setResources(r.instructions + 5000000, r.diskReadBytes + 8192, r.writeBytes + 4096).setResourceFee(
      2000000n,
    );
    tx = new TransactionBuilder(await net.server.getAccount(relayer.publicKey()), {
      fee: "3000000",
      networkPassphrase: net.passphrase,
    })
      .addOperation(op)
      .setTimeout(300)
      .setSorobanData(sd.build())
      .build();
    tx.sign(relayer);
  }
  const sent = await net.send(tx);
  console.error(name, sent.status, sent.hash, sent.resultCode);
  rows[name] = {
    before,
    approval,
    preparationMs,
    sent: { hash: sent.hash, status: sent.status, resultCode: sent.resultCode },
  };
  save();
  const receipt = await capture(net, sent.hash);
  const after = await snapshot(ops, t);
  rows[name] = { before, after, approval, preparationMs, receipt };
  save();
  console.error(receipt.firstContractError, receipt.firstErrorText, receipt.metrics, receipt.feeStroops);
  assert.equal(receipt.status, code ? "FAILED" : "SUCCESS");
  assert.deepEqual(receipt.firstContractError, code ? { code, contract: d.guard } : null);
  if (code) assert.deepEqual(after, before);
  else {
    assert.equal(BigInt(before.input) - BigInt(after.input), 100n);
    assert.equal(BigInt(after.output) - BigInt(before.output), BigInt(before.quote));
  }
}
const set = (quote: number, post = false) =>
  control(ops, t.pool, "set", [i128(quote), post ? bytes(d.wasm.replacement) : xdr.ScVal.scvVoid()]);
// Warm both balances before the comparison so neither side pays for initial creation.
await run("warm", old, 0);
await run("v1", controlV1, 0);
await run("exact", old, 0);
await run("over", swapV2({ ...t, maxDebit: "99" }, old.selected), 4206);
await run("short", old, 4207, () => set(199));
await set(200);
await run("post", old, 4205, () => set(200, true));
await set(200);
await run("before", old, 4204, () => control(ops, t.pool, "upgrade", [bytes(d.wasm.replacement)]));
const next = await inspect(ops, d, t, true);
reviewPoolReplacement(old, next.call, t, d.wasm.replacement);
const state = await snapshot(ops, t);
console.error({ network: net.passphrase, terms: t, old: old.selected, next: next.call.selected, state });
const rl = createInterface({ input: process.stdin, output: process.stderr });
const confirmed = await rl.question("Review these terms and type the new pool hash to sign again: ");
rl.close();
assert.equal(confirmed, d.wasm.replacement);
assert.equal(state.quote, "201");
assert.deepEqual((await inspect(ops, d, t, true)).call.selected, next.call.selected);
Object.assign(log, { reviewLedgers: [reviewed.ledger, next.ledger], confirmed });
await run("fresh", next.call, 0);
