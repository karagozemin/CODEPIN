// Read-only. Offline checks validate the supplied archive, not ledger inclusion.
import { effects, balances, instances, setup } from "./effects.js";
import { redactFailure } from "./redact.js";
import { archive } from "./archive.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  Address,
  Asset,
  scValToNative,
  xdr,
  Networks,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import {
  Net,
  decodeSwap,
  reviewPoolReplacement,
  swapV2,
  swapRoute,
  guardedCall,
  executableOf,
  loadDeployments,
  type SwapTerms,
  type SwapApproval,
} from "../src/index.js";
import { viewTx, movesFromHorizon } from "../scripts/tx-evidence.js";
import { describe, capture } from "./record.js";
import type { snapshot } from "./route.js";
import type { TxRecord } from "../src/ops.js";

type Receipt = Awaited<ReturnType<typeof capture>> & { projectionHash?: string };
type State = Awaited<ReturnType<typeof snapshot>>;
type Row = { receipt: Receipt; before: State; after: State; approval?: SwapApproval; preparationMs?: number };
const file = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const argv = process.argv.slice(2);
const online = argv.includes("--live");
const load = (key: Parameters<typeof archive>[0]) => {
  const path = argv.find((a) => a.startsWith("--" + key + "="));
  if (path) return JSON.parse(readFileSync(path.slice(key.length + 3), "utf8"));
  return archive(key);
};
const d = JSON.parse(file("../../deployments/testnet-experiment.json"));
const run = load("swaps"),
  wallets = load("wallets");
assert.deepEqual(run.experiment, d);
assert.equal(d.network, Networks.TESTNET);
assert.equal(run.network, d.network);
assert.equal(wallets.network, d.network);
assert.equal(run.baselineWasm, loadDeployments().guard.wasm);
assert.notEqual(run.payer, run.relayer);
assert.equal(run.confirmed, d.wasm.replacement);
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
async function horizon(hash: string, suffix = "") {
  assert.match(hash, /^[0-9a-f]{64}$/);
  const r = await fetch("https://horizon-testnet.stellar.org/transactions/" + hash + suffix);
  assert(r.ok, "Horizon " + r.status + " " + hash);
  return (await r.json()) as any;
}
if (online) {
  assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
  for (const [id, code] of [
    [d.guard, d.wasm.guard],
    [run.baseline, run.baselineWasm],
    [run.terms.owner, d.wasm.account],
    [run.verifier, d.wasm.verifier],
    [run.terms.router, d.wasm.router],
    [run.terms.pool, d.wasm.replacement],
    [run.terms.input, null],
    [run.terms.output, null],
    [wallets.threshold, d.wasm.threshold],
    [wallets.limit, d.wasm.limit],
    [wallets.recipient, d.wasm.recipient],
  ]) {
    assert.equal(await executableOf(net, id), code ? "wasm:" + code : "stellar_asset", id);
  }
  for (const t of [...d.transactions, ...run.setup, ...wallets.transactions] as TxRecord[]) {
    const h = await horizon(t.hash);
    assert.equal(h.hash, t.hash);
    assert.equal(h.successful, true);
  }
}
const standard = !argv.some(a => /^--(swaps|wallets)=/.test(a));
const extra = standard ? await setup(run, wallets, online ? net : undefined) : undefined;
const receipts: Record<string, object> = {};
const seen = new Set<string>();
async function checkReceipt(name: string, r: Receipt, t: SwapTerms, out: string | null, browser = false) {
  assert(!seen.has(r.hash));
  seen.add(r.hash);
  if (standard || browser) {
    const meta = await effects(r.hash, online ? net : undefined);
    assert.equal(meta.ledger, r.ledger);
    if (r.fn === "upgrade") instances(meta, t.pool, [d.wasm.pool, d.wasm.replacement]);
    else balances(meta, t, out);
  }
  const { envelope, result, diagnostics, ledger, status, projectionHash, ...values } = r;
  assert.equal(!!projectionHash, browser && status === "FAILED");
  if (projectionHash) {
    assert.deepEqual(redactFailure(r), r);
    values.hash = projectionHash;
  }
  const env = xdr.TransactionEnvelope.fromXDR(envelope, "base64");
  assert("v1" in env);
  receipts[name] = {
    hash: r.hash, ledger, status, feeStroops: r.feeStroops, guardError: r.firstContractError?.code ?? null,
    ...(r.fn === "upgrade" ? {} : {
      wallet: { IN: out ? -100 : 0, OUT: Number(out) }, pool: { IN: out ? 100 : 0, OUT: out ? -Number(out) : 0 },
      returnValue: out,
    }),
    ...(["v1", "exact"].includes(name) ? {
      cpuInstructions: Number(r.metrics.cpu_insn),
      xdrBytes: { authorizationEntry: r.authBytes[0], transaction: env.v1.tx.toXDR().length, envelope: env.toXDR().length },
    } : {}),
  };
  assert(Number.isSafeInteger(ledger) && ledger > 0);
  assert.deepEqual(describe(envelope, diagnostics, result), values);
  assert.equal(
    xdr.TransactionResult.fromXDR(result, "base64").result.type,
    status === "SUCCESS" ? "txSuccess" : "txFailed",
  );
}
function checkTree(envelope: string, expected: xdr.SorobanAuthorizedInvocation) {
  const op = (TransactionBuilder.fromXDR(envelope, Networks.TESTNET) as Transaction).operations[0];
  assert(
    op.type === "invokeHostFunction" && "invokeContract" in op.func && "contractFn" in expected.function,
  );
  assert.equal(op.func.invokeContract.toXDR("base64"), expected.function.contractFn.toXDR("base64"));
  assert(op.auth?.length === 1);
  assert.equal(op.auth[0].rootInvocation.toXDR("base64"), expected.toXDR("base64"));
  return op.auth[0].credentials;
}
const nonces = new Set<string>();
async function check(name: string, row: Row, t: SwapTerms, code: number, wallet = false) {
  const { receipt: r, before: b, after: a } = row;
  const { envelope, ledger, status } = r;
  await checkReceipt(name, r, t, code ? null : b.quote);
  assert.equal(t.guard, d.guard);
  assert.equal(t.owner, t.receiver);
  assert.equal(t.amount, "100");
  assert.equal(t.maxDebit, "100");
  assert.equal(t.minCredit, "200");
  assert.equal(status, code ? "FAILED" : "SUCCESS");
  assert.equal(r.source, wallet ? wallets.payer : run.relayer);
  assert.equal(r.contract, name === "v1" ? run.baseline : d.guard);
  assert.equal(r.fn, name === "v1" ? "call" : "swap_v2");
  assert.deepEqual(r.firstContractError, code ? { code, contract: d.guard } : null);
  assert.equal(r.calls.includes(t.router + ".swap"), code !== 4204);
  assert.equal(r.calls.includes(t.owner + ".__check_auth"), true);
  assert(Number(r.metrics.cpu_insn) > 0 && Number(r.metrics.mem_byte) > 0 && Number(r.feeStroops) > 0);
  const tx = viewTx(envelope);
  assert.equal(tx.auth.length, 1);
  const route = swapRoute(t);
  const expected =
    name === "v1"
      ? undefined
      : swapV2({ ...t, maxDebit: name === "over" ? "99" : "100" }, [
          { address: t.input, code: "sac" },
          { address: t.output, code: "sac" },
          { address: t.router, code: d.wasm.router },
          { address: t.pool, code: name === "fresh" ? d.wasm.replacement : d.wasm.pool },
        ]);

  const tree =
    expected?.invocation ??
    guardedCall({
      guard: run.baseline,
      account: t.owner,
      target: t.router,
      expectedWasm: d.wasm.router,
      fn: route.fn,
      args: route.args,
      transfers: [{ token: t.input, to: t.pool, amount: 100 }],
    }).invocation;
  const credentials = checkTree(envelope, tree);
  assert("address" in credentials);
  const c = credentials.address;
  assert.equal(Address.fromScAddress(c.address).toString(), t.owner);
  assert(ledger <= c.signatureExpirationLedger);
  assert("map" in c.signature && c.signature.map);
  const [ids, signers] = c.signature.map;
  assert.deepEqual(scValToNative(ids.val), name === "session" ? wallets.rules : [0, 0, 0]);
  assert("map" in signers.val);
  assert.equal(signers.val.map?.length, name === "quorum" ? 2 : 1);
  if (name === "session") {
    assert(ledger <= wallets.until);
    for (const id of [wallets.limit, wallets.recipient]) assert(r.calls.includes(id + ".enforce"));
  }
  if (name === "quorum") assert.equal(r.calls.filter((v) => v === wallets.threshold + ".enforce").length, 3);
  if (!wallet && expected) {
    const auth = decodeSwap(tx.auth[0], {
      network: d.network,
      owner: t.owner,
      guard: d.guard,
      key: run.key,
      verifier: run.verifier,
      rule: 0,
    });
    assert.deepEqual(auth, row.approval);
    assert(!nonces.has(auth.nonce));
    nonces.add(auth.nonce);
    assert(ledger <= auth.expiry);
    assert.deepEqual(auth.pins, expected.selected);
  }
  assert.equal(b.router, "wasm:" + d.wasm.router);
  assert.equal(b.pool, "wasm:" + (["before", "fresh"].includes(name) ? d.wasm.replacement : d.wasm.pool));
  assert.equal(b.quote, name === "short" ? "199" : ["before", "fresh"].includes(name) ? "201" : "200");
  const debit = code ? 0n : 100n,
    credit = code ? 0n : BigInt(b.quote);
  assert.deepEqual(a, {
    ...b,
    input: String(BigInt(b.input) - debit),
    output: String(BigInt(b.output) + credit),
    poolInput: String(BigInt(b.poolInput) + debit),
    poolOutput: String(BigInt(b.poolOutput) - credit),
  });
  if (online) await chain(r, t, code ? null : b.quote);
  console.error(name, r.hash, online ? "Horizon + RPC" : "archive only");
}
async function chain(r: Receipt, t: SwapTerms, credit: string | null) {
  const { ledger, result, status } = r;
  const h = await horizon(r.hash);
  const live = await capture(net, r.hash);
  assert.deepEqual(r.projectionHash ? redactFailure(live) : live, r);
  assert.deepEqual(
    [h.hash, h.ledger, h.envelope_xdr, h.result_xdr, String(h.fee_charged), h.successful],
    [r.hash, ledger, live.envelope, result, r.feeStroops, status === "SUCCESS"],
  );
  const ops = (await horizon(r.hash, "/operations"))._embedded.records;
  assert.equal(ops.length, 1);
  const changes = ops[0].asset_balance_changes ?? [];
  const moves = movesFromHorizon(changes).map((m, i) => [
    new Asset(m.asset, changes[i].asset_issuer).contractId(d.network),
    m.from,
    m.to,
    m.amount,
  ]);
  assert.deepEqual(
    moves,
    credit === null
      ? []
      : [
          [t.input, t.owner, t.pool, "100"],
          [t.output, t.pool, t.receiver, credit],
        ],
  );

}
const cases = { warm: 0, v1: 0, exact: 0, over: 4206, short: 4207, post: 4205, before: 4204, fresh: 0 };
let previous = 0;
for (const [name, code] of Object.entries(cases)) {
  const row = run.rows[name];
  assert(row.receipt.ledger > previous);
  previous = row.receipt.ledger;
  await check(name, row, run.terms, code);
}
reviewPoolReplacement(
  swapV2(run.terms, run.rows.before.approval.pins),
  swapV2(run.terms, run.rows.fresh.approval.pins),
  run.terms,
  d.wasm.replacement,
);
for (const name of ["quorum", "session"]) await check(name, wallets[name], wallets.terms, 0, true);
for (const [key, code] of [
  ["one", 3202],
  ["repeat", 3221],
] as const) {
  assert.equal(wallets[key].stage, "simulation");
  assert(wallets[key].errorCodes.includes(code));
}
const firstBrowser = load("passkey"),
  browser = load("browser");
for (const [key, passkey] of Object.entries({ firstBrowser, browser })) {
  const lines = passkey.terms.split("\n");
  const id = (label: string) => {
    assert(lines.includes(label));
    return lines[lines.indexOf(label) + 1];
  };
  const owner = id("Owner and receiver");
  const t = {
    owner,
    receiver: owner,
    router: id("Router"),
    guard: id("Guard"),
    pool: id("Pool"),
    input: id("IN"),
    output: id("OUT"),
    amount: "100",
    maxDebit: "100",
    minCredit: "200",
  };
  assert.equal(t.guard, d.guard);
  assert(passkey.registered < passkey.held && passkey.held < passkey.fresh);
  assert.equal(passkey.receipts.length, 3);
  for (const [i, r] of (passkey.receipts as Receipt[]).entries()) {
    const { ledger, status } = r;
    assert.equal(r.hash, passkey.hashes[i]);
    await checkReceipt(key + i, r, t, i === 2 ? "201" : null, true);
    assert.equal(status, i === 1 ? "FAILED" : "SUCCESS");
    assert.deepEqual(r.firstContractError, i === 1 ? { code: 4204, contract: t.guard } : null);
    if (i === 0) {
      assert.equal(r.contract, t.pool);
      assert.equal(r.fn, "upgrade");
    } else {
      assert(ledger > passkey.receipts[i - 1].ledger);
      assert(r.calls.includes(owner + ".__check_auth"));
      assert(r.calls.includes("CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F.verify"));
      assert.equal(r.contract, t.guard);
      const expected = swapV2(t, [
        { address: t.input, code: "sac" },
        { address: t.output, code: "sac" },
        { address: t.router, code: d.wasm.router },
        { address: t.pool, code: i === 1 ? d.wasm.pool : d.wasm.replacement },
      ]);
      checkTree(r.envelope, expected.invocation);
    }
    if (online) await chain(r, t, i === 2 ? "201" : null);
    console.error("passkey", r.hash, online ? "Horizon + RPC" : "archive only");
  }
}
assert.equal(seen.size, 16);
const summary = {
  network: d.network, guard: d.guard, router: run.terms.router, routerHash: d.wasm.router,
  pool: run.terms.pool, originalHash: d.wasm.pool, replacementHash: d.wasm.replacement,
  units: "IN and OUT base units. Operation deltas exclude XLM fees.",
  sources: "Horizon status and fees, RPC operation changes, return values and first guard diagnostic. See docs/test-log.md.",
  setup: extra, receipts,
};
if (standard && !argv.includes("--print-summary"))
  assert.deepEqual(summary, JSON.parse(file("../../docs/review/v2.json")));
console.log(JSON.stringify(summary, null, 2));
