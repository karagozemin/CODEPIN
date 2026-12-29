// Small public projections only. Recreate them from RPC without publishing auth or WebAuthn.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { Networks, xdr, scValToNative, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { Net, swapV2, type SwapTerms } from "../src/index.js";
import { capture } from "./record.js";
import { changes } from "./fleet-meta.js";
import { balances, instances } from "./effects.js";
import d from "../../deployments/testnet-v2-attested.json" with { type: "json" };

const path = "../docs/review/attested.json";
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const load = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const [dir] = process.argv.slice(2);
const checks: Record<string, number> = {
  exact: 0,
  over: 4206,
  short: 4207,
  post: 4205,
  before: 4204,
  fresh: 0,
  quorum: 0,
  session: 0,
  upgrade: 0,
  heldPasskey: 4204,
  freshPasskey: 0,
};
assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
function collect(folder: string) {
  const s = load(folder + "/swaps.json"),
    w = load(folder + "/wallets.json"),
    b = load(folder + "/run.json");
  assert.deepEqual(s.experiment, d);
  const lines = b.terms.split("\n");
  const id = (label: string) => lines[lines.indexOf(label) + 1];
  const owner = id("Owner and receiver");
  const browser = {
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
  assert(b.registered < b.held && b.held < b.fresh);
  assert(w.one.stage === "simulation" && w.repeat.stage === "simulation");
  return {
    network: d.network,
    simulations: { oneSigner: w.one.errorCodes, repeat: w.repeat.errorCodes },
    counters: [b.registered, b.held, b.fresh],
    routes: { swap: s.terms, wallet: w.terms, browser },
    receipts: Object.fromEntries(
      Object.keys(checks).map((name) => [
        name,
        {
          hash:
            (s.rows[name] ?? w[name])?.receipt.hash ??
            b.hashes[["upgrade", "heldPasskey", "freshPasskey"].indexOf(name)],
        },
      ]),
    ),
  };
}
const data = dir ? collect(dir) : load(path);
assert.equal(data.network, d.network);
assert(data.simulations.oneSigner.includes(3202) && data.simulations.repeat.includes(3221));
assert.equal(new Set(Object.values(data.receipts).map((v: any) => v.hash)).size, 11);
for (const [name, code] of Object.entries(checks)) {
  const t: SwapTerms =
    data.routes[
      name === "quorum" || name === "session"
        ? "wallet"
        : name === "upgrade" || name.endsWith("Passkey")
          ? "browser"
          : "swap"
    ];
  assert.equal(t.guard, d.guard);
  assert.equal(t.owner, t.receiver);
  assert.deepEqual([t.amount, t.maxDebit, t.minCredit], ["100", "100", "200"]);
  const hash = data.receipts[name].hash;
  const r = await capture(net, hash);
  const m = await changes(net, hash);
  assert.equal(r.ledger, m.ledger);
  assert.equal(r.status, code ? "FAILED" : "SUCCESS");
  assert.deepEqual(r.firstContractError, code ? { contract: d.guard, code } : null);
  const meta = {
    ledger: m.ledger,
    value: m.value && xdr.ScVal.fromXDR(m.value, "base64"),
    changes: m.changes.map((raw) => xdr.LedgerEntryChange.fromXDR(raw, "base64")),
  };
  const effects = { ...meta, value: meta.value ? scValToNative(meta.value) : null };
  const fresh = name === "fresh" || name === "freshPasskey";
  if (name === "upgrade") {
    assert.equal(r.contract, t.pool);
    instances(effects, t.pool, [d.wasm.pool, d.wasm.replacement]);
  } else {
    assert.equal(r.contract, d.guard);
    assert(r.calls.includes(t.owner + ".__check_auth"));
    if (code === 4204) assert(!r.calls.includes(t.router + ".swap"));
    const expected = swapV2({ ...t, maxDebit: name === "over" ? "99" : "100" }, [
      { address: t.input, code: "sac" },
      { address: t.output, code: "sac" },
      { address: t.router, code: d.wasm.router },
      { address: t.pool, code: fresh ? d.wasm.replacement : d.wasm.pool },
    ]);
    const op = (TransactionBuilder.fromXDR(r.envelope, Networks.TESTNET) as Transaction).operations[0];
    assert(op.type === "invokeHostFunction" && op.auth?.length === 1);
    assert.equal(op.auth[0].rootInvocation.toXDR("base64"), expected.invocation.toXDR("base64"));
    if (name.endsWith("Passkey"))
      assert(r.calls.includes("CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F.verify"));
    balances(effects, t, code ? null : fresh ? "201" : "200");
  }
  const projection = {
    hash,
    ledger: r.ledger,
    status: r.status,
    feeStroops: r.feeStroops,
    firstContractError: r.firstContractError,
    result: r.result,
    changes: m.changes.sort(),
    value: m.value,
  };
  if (dir) data.receipts[name] = projection;
  else assert.deepEqual(data.receipts[name], projection);
  console.log(name, hash, r.status);
}
if (dir) writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx" });
