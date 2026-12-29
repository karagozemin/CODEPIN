// A separate disposable Testnet run. Never overwrites the published replay.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { Keypair, Networks, hash, xdr, scValToNative } from "@stellar/stellar-sdk";
import {
  Net,
  friendbot,
  executableOf,
  observeCodes,
  ed25519Signer,
  signerScVal,
  signOzAuthEntry,
  randomNonce,
  invokeOp,
  i128,
  decodeSwap,
  reviewPoolReplacement,
  type SwapTerms,
} from "../src/index.js";
import { Ops } from "../src/ops.js";
import { inspect, snapshot, addr, bytes, control } from "./route.js";
import { capture } from "./record.js";
import { changes } from "./fleet-meta.js";
import release from "../../deployments/testnet-v2-attested.json" with { type: "json" };

async function main() {
  assert.equal(process.argv[2], "--disposable-testnet");
  const source = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
  assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
  assert.equal(release.network, Networks.TESTNET);
  assert.equal(await executableOf(net, release.guard), "wasm:" + release.wasm.guard);
  const payer = Keypair.random(),
    relay = Keypair.random(),
    key = Keypair.random();
  const ops = new Ops(net, payer);
  for (const k of [payer, relay]) await friendbot(k.publicKey());
  async function upload(name: string) {
    const data = readFileSync("../target/wasm32v1-none/release/fx_fleet_" + name + ".wasm");
    const id = await ops.uploadIfMissing(data);
    assert.equal(id, Buffer.from(hash(data)).toString("hex"));
    assert(ops.txLog.every((t) => t.status === "SUCCESS"));
    return id;
  }
  const publisher = await upload("publisher"),
    pool = await upload("pool"),
    replacement = await upload("plus");
  const d = { ...release, wasm: { ...release.wasm, pool, replacement, publisher } };
  const verifier = await ops.deploy(d.wasm.verifier);
  const signer = ed25519Signer(verifier, key);
  const owner = await ops.deploy(d.wasm.account, [
    xdr.ScVal.scvString("fleet"),
    xdr.ScVal.scvVec([signerScVal(signer)]),
    xdr.ScVal.scvMap([]),
  ]);
  const profile = {
    owner,
    guard: d.guard,
    network: d.network,
    verifier,
    rule: 0,
    key: Buffer.from(key.rawPublicKey()).toString("hex"),
  };
  const router = await ops.deploy(d.wasm.router);
  const setup = async () => {
    const tx = ops.txLog.at(-1)!;
    assert.equal(tx.status, "SUCCESS");
    return { ...tx, ...(await changes(net, tx.hash)) };
  };
  const routerTx = await setup();
  const reference = await ops.deploy(publisher, [addr(payer.publicKey()), bytes(pool)]);
  const initial = await setup();
  const ctor = [addr(router), addr(owner)];
  const members = [];
  for (let i = 1; i <= 5; i++) {
    const r = await control(ops, reference, "member", [bytes(i.toString().padStart(64, "0")), ...ctor]);
    members.push({ id: String(r.returnValue), tx: await setup() });
    console.log("Member", i, r.returnValue);
  }
  const direct = await ops.deploy(pool, ctor);
  const directTx = await setup();
  const ids = [...members.map((m) => m.id), direct];
  const input = await ops.sac("FLEETIN"),
    output = await ops.sac("FLEETOUT");
  const terms: SwapTerms = {
    owner,
    receiver: owner,
    guard: d.guard,
    router,
    input,
    output,
    pool: ids[0],
    amount: "100",
    maxDebit: "100",
    minCredit: "200",
  };
  const comparison = { ...terms, pool: direct };
  await control(ops, input, "mint", [addr(owner), i128(1000)]);
  for (const id of [ids[0], direct]) await control(ops, output, "mint", [addr(id), i128(10000)]);

  async function observe(updated: boolean) {
    const { codes, ledger } = await observeCodes(net.server, [...ids, router]);
    const route = codes.pop();
    assert.deepEqual(route, { kind: "direct", hash: d.wasm.router });
    codes.forEach((code, i) =>
      assert.deepEqual(
        code,
        i === 5
          ? { kind: "direct", hash: pool }
          : { kind: "shared", owner: reference, tag: "fleet", hash: updated ? replacement : pool },
      ),
    );
    const pools = await Promise.all(
      ids.map(async (id, i) => {
        const quote = String(scValToNative(await net.read(payer, id, "quote")));
        assert.equal(quote, updated && i !== 5 ? "201" : "200");
        return { id, ...codes[i], quote };
      }),
    );
    const end = await observeCodes(net.server, [...ids, router]);
    assert.deepEqual(end.codes, [...codes, route]);
    return { ledger, through: end.ledger, pools, router: route };
  }

  let expires = 0;
  async function prepare(t: SwapTerms, updated = false, held = false) {
    const { call, ledger } = await inspect(ops, d, t, updated);
    const expirationLedger = (await net.latestLedger()) + (held ? 32 : 24);
    expires = Math.max(expires, expirationLedger);
    const entry = await signOzAuthEntry({
      account: owner,
      networkPassphrase: d.network,
      nonce: randomNonce(),
      expirationLedger,
      invocation: call.invocation,
      signers: [signer],
      ruleIds: [0, 0, 0],
    });
    const approval = decodeSwap(entry.toXDR("base64"), profile);
    const { tx, sim } = await net.prepare(relay, invokeOp(d.guard, call.fn, call.args, [entry]));
    console.log("Enforced", sim.latestLedger, "expires", expirationLedger);
    return { call, tx, approval, ledger, simulated: sim.latestLedger };
  }
  async function settle(t: SwapTerms, prepared: Awaited<ReturnType<typeof prepare>>, stale = false) {
    const { tx, approval, ledger, simulated } = prepared;
    const before = await snapshot(ops, t);
    const sent = await net.send(tx);
    console.log(sent.status, sent.hash);
    assert.equal(sent.status, stale ? "FAILED" : "SUCCESS");
    const receipt = await capture(net, sent.hash);
    console.log(receipt.firstContractError, receipt.firstErrorText?.slice(0, 120));
    assert.deepEqual(receipt.firstContractError, stale ? { contract: d.guard, code: 4204 } : null);
    assert.equal(receipt.calls.includes(router + ".swap"), !stale);
    const after = await snapshot(ops, t);
    if (stale) assert.deepEqual(after, before);
    else {
      assert.equal(BigInt(before.input) - BigInt(after.input), 100n);
      assert.equal(BigInt(after.output) - BigInt(before.output), BigInt(before.quote));
    }
    return { ledger, simulated, approval, before, after, receipt, meta: await changes(net, sent.hash) };
  }
  const before = await observe(false);
  const baseline = await settle(terms, await prepare(terms));
  const held = await prepare(terms, false, true);
  await control(ops, reference, "publish", [bytes(replacement)]);
  const update = await setup();
  const after = await observe(true);
  const stale = await settle(terms, held, true);
  const unchanged = await settle(comparison, await prepare(comparison));
  async function expire() {
    while ((await net.latestLedger()) <= expires) await wait(4000);
  }
  // A failed transaction does not revoke its entry. Wait before scripted consent.
  await expire();
  const reviewed = await inspect(ops, d, terms, true);
  reviewPoolReplacement(held.call, reviewed.call, terms, replacement);
  const state = await snapshot(ops, terms);
  assert.equal(state.pool, "wasm:" + replacement);
  assert.equal(state.quote, "201");
  const renewed = await prepare(terms, true);
  reviewPoolReplacement(held.call, renewed.call, terms, replacement);
  const fresh = await settle(terms, renewed);
  await expire();
  const record = {
    version: 1,
    source,
    consent: "scripted disposable Testnet fixture",
    profile,
    terms,
    wasm: d.wasm,
    reference,
    tag: "fleet",
    initial,
    members,
    direct,
    directTx,
    routerTx,
    before,
    update,
    after,
    baseline,
    stale,
    unchanged,
    fresh,
    setup: ops.txLog,
    archivedLedger: await net.latestLedger(),
  };
  const path = "../target/fleet-" + reference + ".json";
  writeFileSync(path, JSON.stringify(record, null, 2) + "\n", { flag: "wx" });
  console.log(path);
}
main().catch((e) => {
  console.error(
    "Stopped without retrying a submission.",
    e.name,
    String(e.message)
      .replace(/[A-Za-z0-9+/=]{64,}/g, "[omitted]")
      .slice(0, 260),
    e.stack?.split("\n").find((l: string) => l.includes("fleet-run.ts")),
  );
  process.exitCode = 1;
});
