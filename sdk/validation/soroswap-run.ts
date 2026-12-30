// Uses fresh Testnet-only keys. The default path is read-only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Keypair, Networks, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  Net,
  contractFn,
  ed25519Signer,
  executableOf,
  friendbot,
  i128,
  invokeOp,
  randomNonce,
  relayDecision,
  reviewSoroswap,
  signOzAuthEntry,
  signerScVal,
  soroswapOrder,
  type SoroswapOrder,
} from "../src/index.js";
import { Ops } from "../src/ops.js";
import { addr, hashes, probe, quoteDeadline } from "./soroswap-market.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const release = JSON.parse(readFileSync(root + "deployments/testnet-v2-attested.json", "utf8"));
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const digest = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const guard: string = release.guard;
const checkGuard = async () => assert.equal(await executableOf(net, guard), "wasm:" + release.proof.wasm);

async function preflight() {
  assert.equal((await net.server.getNetwork()).passphrase, Networks.TESTNET);
  assert.equal(release.network, Networks.TESTNET);
  assert.equal(release.wasm.guard, release.proof.wasm);
  await checkGuard();
  const sha = release.proof.wasm;
  assert.equal(digest(await net.server.getContractWasmByHash(Buffer.from(sha, "hex"))), sha);
  return probe(net);
}

// Check an independent indexer after submission. Never resubmit on a read failure.
async function checkHorizon(hash: string, ledger: number, fee: string) {
  for (let n = 0; n < 10; n++) {
    const r = await fetch("https://horizon-testnet.stellar.org/transactions/" + hash, {
      signal: AbortSignal.timeout(15000),
    });
    if (r.ok) {
      const record = (await r.json()) as {
        hash: string;
        successful: boolean;
        ledger: number;
        fee_charged: string;
      };
      assert.equal(record.hash, hash);
      assert.equal(record.successful, true);
      assert.equal(record.ledger, ledger);
      assert.equal(record.fee_charged, fee);
      return;
    }
    if (r.status !== 404 && r.status !== 429 && r.status < 500) throw Error("Horizon HTTP " + r.status);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw Error("Horizon did not confirm " + hash);
}

async function run(runId: string) {
  assert(/^\d+$/.test(runId));
  const programs = JSON.parse(
    execFileSync("python3", ["scripts/verify-soroswap-build.py", runId], { cwd: root, encoding: "utf8" }),
  );
  const wasm = (role: string) => Buffer.from(programs[role], "base64");
  assert.equal(digest(wasm("guard")), release.proof.wasm);
  const adapterHash = digest(wasm("adapter"));
  const verifierHash = digest(wasm("verifier"));
  const accountHash = digest(wasm("account"));
  const { router, factory, pair: pool, input, output } = await preflight();
  const payer = Keypair.random(),
    key = Keypair.random();
  const ops = new Ops(net, payer);
  const log = (data: object) =>
    console.log(JSON.stringify(data, (_, x) => (typeof x === "bigint" ? String(x) : x)));
  log({ runId, adapterHash, accountHash, verifierHash, guard, payer: payer.publicKey() });
  await friendbot(payer.publicKey());
  try {
    for (const role of ["adapter", "verifier", "account"]) {
      const bytes = wasm(role);
      const expected = digest(bytes);
      assert.equal(await ops.uploadIfMissing(bytes), expected);
      assert(ops.txLog.every((t) => t.status === "SUCCESS"));
      assert.equal(digest(await net.server.getContractWasmByHash(Buffer.from(expected, "hex"))), expected);
    }
    const adapter = await ops.deploy(adapterHash, [addr(router), addr(factory)], "Soroswap adapter");
    const verifier = await ops.deploy(verifierHash);
    const signer = ed25519Signer(verifier, key);
    const owner = await ops.deploy(accountHash, [
      xdr.ScVal.scvString("soroswap"),
      xdr.ScVal.scvVec([signerScVal(signer)]),
      xdr.ScVal.scvMap([]),
    ]);
    const profile = {
      owner,
      guard,
      network: net.passphrase,
      verifier,
      rule: 0,
      key: Buffer.from(key.rawPublicKey()).toString("hex"),
    };
    log({ adapter, profile });
    for (const [id, hash] of [
      [adapter, adapterHash],
      [verifier, verifierHash],
      [owner, accountHash],
    ])
      assert.equal(await executableOf(net, id), "wasm:" + hash);
    const amount = 10_000_000n;
    const fund = await ops.sourceCall(input, "transfer", [
      addr(payer.publicKey()),
      addr(owner),
      i128(2n * amount),
    ]);
    assert(fund.ok && fund.hash, fund.message);
    const funding = await net.server.getTransaction(fund.hash);
    assert(funding.status === "SUCCESS");
    const deadline = quoteDeadline(funding.createdAt);
    const balances = async () => {
      const read = async (token: string) =>
        BigInt(scValToNative(await net.read(payer, token, "balance", [addr(owner)])));
      const [xlm, usdc] = await Promise.all([read(input), read(output)]);
      return { xlm, usdc };
    };
    const sign = async (call: { invocation: xdr.SorobanAuthorizedInvocation; contexts: number }) =>
      signOzAuthEntry({
        account: owner,
        networkPassphrase: net.passphrase,
        nonce: randomNonce(),
        expirationLedger: (await net.latestLedger()) + 30,
        invocation: call.invocation,
        ruleIds: Array<number>(call.contexts).fill(0),
        signers: [signer],
      });
    const order = async (): Promise<SoroswapOrder> => {
      const live = await probe(net);
      const floor = String((BigInt(live.quoteXLM_USDC[1]) * 995n) / 1000n);
      return {
        owner,
        guard,
        adapter,
        router,
        factory,
        pool,
        input,
        output,
        amount: String(amount),
        hashes: { adapter: adapterHash, factory: hashes.factory, router: hashes.router, pool: hashes.pair },
        maxDebit: String(amount),
        minCredit: floor,
        floor,
        deadline,
      };
    };
    async function checked(t: SoroswapOrder, phase: "stage" | "protectedSwap") {
      await checkGuard();
      assert.equal(await executableOf(net, adapter), "wasm:" + adapterHash);
      const call = soroswapOrder(t)[phase];
      const entry = await sign(call);
      reviewSoroswap(
        entry.toXDR("base64"),
        profile,
        t,
        phase,
        await net.latestLedger(),
        Math.floor(Date.now() / 1000),
      );
      return { call, entry };
    }
    async function submit(
      label: string,
      call: { contract: string; fn: string; args: xdr.ScVal[] },
      entry: xdr.SorobanAuthorizationEntry,
      t: SoroswapOrder,
    ) {
      const before = await balances();
      const result = await ops.attempt(call.contract, call.fn, call.args, [entry], "enforce", label);
      log({ label, result });
      assert(result.ok && result.hash, result.message);
      const receipt = await net.server.getTransaction(result.hash);
      assert(receipt.status === "SUCCESS" && receipt.ledger === result.ledger);
      const after = await balances();
      log({ label, before, after, feeStroops: String(receipt.resultXdr.feeCharged) });
      if (label === "stage") assert.deepEqual(after, before);
      else {
        assert.equal(before.xlm - after.xlm, amount);
        assert(after.usdc - before.usdc >= BigInt(t.floor));
        assert.deepEqual(result.returnValue, [t.amount, String(after.usdc - before.usdc)]);
      }
    }
    const direct = await order();
    // Reject invalid terms before any swap, including the unguarded control.
    soroswapOrder(direct);
    const now = Math.floor(Date.now() / 1000);
    assert(deadline > now && deadline - now <= 3600);
    const fn = "swap_exact_tokens_for_tokens";
    const args = [
      i128(amount),
      i128(BigInt(direct.floor)),
      xdr.ScVal.scvVec([addr(input), addr(output)]),
      addr(owner),
      nativeToScVal(BigInt(deadline), { type: "u64" }),
    ];
    const transfer = contractFn(input, "transfer", [addr(owner), addr(pool), i128(amount)]);
    const entry = await sign({ invocation: contractFn(router, fn, args, [transfer]), contexts: 2 });
    await submit("direct", { contract: router, fn, args }, entry, direct);

    const t = await order();
    log({ order: t });
    const stage = await checked(t, "stage");
    await submit("stage", stage.call, stage.entry, t);

    // Run the adverse case only in enforcing simulation. Never submit it.
    const before = await balances();
    const bad = await checked({ ...t, maxDebit: String(amount - 1n) }, "protectedSwap");
    const sim = await net.simulate(
      await net.build(payer, invokeOp(guard, bad.call.fn, bad.call.args, [bad.entry])),
    );
    assert(rpc.Api.isSimulationError(sim));
    const decision = relayDecision(
      "simulation",
      sim.events.map((e) => e.toXDR("base64")),
      "",
      undefined,
      guard,
    );
    log({ simulated: sim.latestLedger, decision });
    assert(decision.code === 4206 && decision.emitter === guard && decision.reason === "terms");
    assert.deepEqual(await balances(), before);
    const good = await checked(t, "protectedSwap");
    await submit("protected", good.call, good.entry, t);
    await checkGuard();
    for (const tx of ops.txLog) {
      const r = await net.server.getTransaction(tx.hash);
      assert(r.status === "SUCCESS");
      const fee = String(r.resultXdr.feeCharged);
      await checkHorizon(tx.hash, r.ledger, fee);
      log({ checked: tx.hash, ledger: r.ledger, feeStroops: fee });
    }
  } finally {
    log({ transactions: ops.txLog });
  }
}

const [mode, id, ...rest] = process.argv.slice(2);
if (!mode) await preflight();
else if (mode === "--disposable-testnet" && id && !rest.length) await run(id);
else throw Error("Expected no arguments or --disposable-testnet <verified Actions run ID>");
