/**
 * Delayed multisig signing on testnet (D2.31): a 2-of-3 treasury.
 *
 * World: fresh friendbot keys; an OZ smart account (fx-oz-account, OZ 1f88887)
 * whose default rule has three Ed25519 signers and OZ's simple_threshold policy
 * (fx-oz-threshold-policy, verbatim OZ example) with threshold 2; fx-router on R1
 * (honest: pays 2x the input, checks min_out); two fresh test tokens.
 *
 * 0. Control: a guarded 2-of-3 swap on R1 succeeds (the treasury path works).
 * 1. A proposal is created: swap(100 IN, min_out 190) on the router, once as a
 *    stock authorization and once through the CODEPIN guard pinned to R1.
 *    Signer 1 signs both (time t1). With one signature the account rejects it
 *    (threshold control).
 * 2. The router is upgraded to R2 (same interface, ignores min_out, keeps the input).
 * 3. After GAP_SECONDS (default 600), signer 2 signs the same two digests (time t2).
 * 4. Guarded: the relayer's simulation is rejected with the guard's #1. The same
 *    entry is then sent anyway, skipping simulation (as a careless or hostile
 *    relayer could), with the footprint of the step-0 control plus the new
 *    nonce key: it fails on chain with #1 and no tokens move (the relayer still pays the fee).
 * 5. Stock: the relayer simulates and submits; it succeeds on R2 and the
 *    treasury loses 100 IN for 0 OUT.
 *
 * Usage (from sdk/): npx tsx scripts/testnet-treasury.ts > ../docs/evidence/treasury-testnet.json
 * No admin secret needed: every key is a fresh friendbot key. Needs ./scripts/build-fixtures.sh.
 * TEST FIXTURES: fx-router has an UNAUTHENTICATED upgrade() so the script can play the attacker.
 */
import { readFileSync } from "node:fs";
import {
  Address,
  Keypair,
  Networks,
  SorobanDataBuilder,
  TransactionBuilder,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { Net, SimulationError, friendbot, invokeOp } from "../src/net.js";
import { Ops, codesFromSim, type Attempt, type TxRecord } from "../src/ops.js";
import {
  authDigest,
  authPayloadScVal,
  ed25519Signer,
  randomNonce,
  signaturePayload,
  signerScVal,
  type OzExternalSigner,
} from "../src/ozAuth.js";
import { directCall, guardedCall, i128 } from "../src/calls.js";
import { liveDeployment } from "../src/deployments.js";
import { executableOf } from "../src/chain.js";

const GAP_SECONDS = Number(process.env.GAP_SECONDS ?? 600);
const SWAP_IN = 100;
const MIN_OUT = 190;

const say = (...a: unknown[]) => console.error("[treasury]", ...a);
const WASM_DIR = new URL("../../target/wasm32v1-none/release/", import.meta.url);
const wasm = (f: string) => readFileSync(new URL(f, WASM_DIR));
const addr = (s: string) => Address.fromString(s).toScVal();
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const payer = Keypair.random();
const relayer = Keypair.random();
const keys = [Keypair.random(), Keypair.random(), Keypair.random()];
const txLog: TxRecord[] = [];
const ops = new Ops(net, payer, txLog);
const out: Record<string, unknown> = { started: new Date().toISOString(), network: net.passphrase, gap_seconds_requested: GAP_SECONDS };
const checks: { name: string; expected: string; observed: unknown; pass: boolean }[] = [];
function expect(name: string, expected: string, observed: unknown, pass: boolean) {
  checks.push({ name, expected, observed, pass });
  say(pass ? "PASS" : "FAIL", name, JSON.stringify(observed));
}
const brief = (a: Attempt) => ({ ok: a.ok, stage: a.stage, status: a.status, hash: a.hash, ledger: a.ledger, errorCodes: a.errorCodes });

/** A proposal: one invocation, one nonce, one expiry; signatures are added one at a time. */
interface Proposal {
  name: string;
  contract: string;
  fn: string;
  args: xdr.ScVal[];
  invocation: xdr.SorobanAuthorizedInvocation;
  ruleIds: number[];
  nonce: bigint;
  expirationLedger: number;
  digest: Buffer;
  signatures: { signer: OzExternalSigner; signature: Uint8Array; at: string }[];
}

function entryOf(p: Proposal): xdr.SorobanAuthorizationEntry {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(C.account).toScAddress(),
        nonce: xdr.Int64.fromString(p.nonce.toString()),
        signatureExpirationLedger: p.expirationLedger,
        signature: authPayloadScVal(p.signatures, p.ruleIds),
      }),
    ),
    rootInvocation: p.invocation,
  });
}

async function propose(name: string, call: ReturnType<typeof guardedCall>): Promise<Proposal> {
  const nonce = randomNonce();
  const expirationLedger = (await net.latestLedger()) + 5000; // ~7 h
  const ruleIds = Array(call.contexts).fill(0); // default rule (3 signers, threshold 2)
  const digest = authDigest(C.account, signaturePayload(net.passphrase, nonce, expirationLedger, call.invocation), ruleIds);
  return { name, ...call, ruleIds, nonce, expirationLedger, digest, signatures: [] };
}

async function sign(p: Proposal, i: number) {
  p.signatures.push({ signer: signers[i], signature: await signers[i].sign(p.digest), at: new Date().toISOString() });
}

/** Simulate (enforce) and, if it passes, submit from the relayer. */
async function relay(p: Proposal, label: string): Promise<Attempt> {
  const r = new Ops(net, relayer, txLog);
  try {
    const { tx } = await retry(() => net.prepare(relayer, invokeOp(p.contract, p.fn, p.args, [entryOf(p)])));
    return await r.submit(tx, undefined, label);
  } catch (e) {
    if (!(e instanceof SimulationError)) throw e;
    return { ok: false, stage: "simulation", errorCodes: codesFromSim(e), message: e.message.slice(0, 200) };
  }
}

/**
 * Send without simulating: the footprint of a template simulation (the step-0
 * control, same contracts and balances), with the template's nonce key swapped
 * for this proposal's.
 */
async function forceSend(p: Proposal, template: { data: SorobanDataBuilder; minResourceFee: string; nonce: bigint }, label: string): Promise<Attempt> {
  const nonceKey = (n: bigint) =>
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: Address.fromString(C.account).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce: xdr.Int64.fromString(n.toString()) })),
        durability: xdr.ContractDataDurability.temporary,
      }),
    );
  const old = nonceKey(template.nonce).toXDR("base64");
  const rw0 = template.data.getReadWrite();
  const rw = rw0.filter((k) => k.toXDR("base64") !== old);
  if (rw.length !== rw0.length - 1) throw new Error("template nonce key not found in the footprint");
  rw.push(nonceKey(p.nonce));
  const resourceFee = BigInt(template.minResourceFee) * 2n;
  const sd = template.data.setReadWrite(rw).setResourceFee(resourceFee).build();
  const acct = await retry(() => net.server.getAccount(relayer.publicKey()));
  const tx = new TransactionBuilder(acct, { fee: String(1_000_000n + resourceFee), networkPassphrase: net.passphrase })
    .addOperation(invokeOp(p.contract, p.fn, p.args, [entryOf(p)]))
    .setSorobanData(sd)
    .setTimeout(600)
    .build();
  tx.sign(relayer);
  say(`force-send ${p.name}: template footprint (${template.data.getReadOnly().length} ro, ${rw.length} rw), nonce key swapped`);
  return new Ops(net, relayer, txLog).submit(tx, undefined, label);
}

/** Retries a read-only RPC call (never a send) on transient network errors. */
async function retry<T>(f: () => Promise<T>, attempts = 5): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= attempts || e instanceof SimulationError) throw e;
      say(`read failed (${(e as Error).message}); retry ${i}/${attempts - 1}`);
      await new Promise((r) => setTimeout(r, 3000 * i));
    }
  }
}

let C: Record<string, string> = {};
let H: Record<string, string> = {};
let signers: OzExternalSigner[] = [];

async function balances() {
  const read = async (t: string) => Number(scValToNative(await retry(() => net.read(payer, t, "balance", [addr(C.account)]))));
  return { IN: await read(C.tIn), OUT: await read(C.tOut) };
}
async function routerCode() {
  const h = ((await retry(() => executableOf(net, C.router))) ?? "").replace(/^wasm:/, "");
  return h === H.r1 ? "R1" : h === H.r2 ? "R2" : h;
}
const swapArgs = () => [addr(C.account), addr(C.tIn), addr(C.tOut), i128(SWAP_IN), i128(MIN_OUT)];
const transfers = () => [{ token: C.tIn, to: C.router, amount: SWAP_IN }];
const guarded = () => guardedCall({ guard: C.guard, account: C.account, target: C.router, expectedWasm: H.r1, fn: "swap", args: swapArgs(), transfers: transfers() });

try {
  for (const k of [payer, relayer]) await friendbot(k.publicKey());
  H = {
    account: await ops.uploadIfMissing(wasm("fx_oz_account.wasm")),
    verifier: await ops.uploadIfMissing(wasm("fx_oz_ed25519_verifier.wasm")),
    threshold: await ops.uploadIfMissing(wasm("fx_oz_threshold_policy.wasm")),
    r1: await ops.uploadIfMissing(wasm("fx_router_v1.wasm")),
    r2: await ops.uploadIfMissing(wasm("fx_router_v2.wasm")),
  };
  const dGuard = await liveDeployment(net, "guard");
  if (!dGuard) throw new Error("the published guard deployment is not live");
  H.guard = dGuard.wasm;
  const verifier = await ops.deploy(H.verifier, [], "deploy OZ ed25519 verifier");
  signers = keys.map((k) => ed25519Signer(verifier, k));
  const threshold = await ops.deploy(H.threshold, [], "deploy OZ simple_threshold policy");
  const thresholdParams = xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("threshold"), val: xdr.ScVal.scvU32(2) })]);
  C = {
    verifier,
    threshold,
    guard: dGuard.id,
    router: await ops.deploy(H.r1, [], "deploy fx-router (R1)"),
    account: await ops.deploy(
      H.account,
      [
        xdr.ScVal.scvString("treasury"),
        xdr.ScVal.scvVec(signers.map(signerScVal)),
        xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: addr(threshold), val: thresholdParams })]),
      ],
      "deploy OZ smart account (3 signers, simple_threshold 2)",
    ),
  };
  const tag = Math.random().toString(36).slice(2, 6).toUpperCase();
  C.tIn = await ops.sac(`IN${tag}`);
  C.tOut = await ops.sac(`OUT${tag}`);
  await ops.sourceCall(C.tIn, "mint", [addr(C.account), i128(1000)], "mint 1000 IN to the treasury");
  await ops.sourceCall(C.tOut, "mint", [addr(C.router), i128(10000)], "mint 10000 OUT to the router");
  out.contracts = C;
  out.wasm = H;
  out.signers = keys.map((k) => k.publicKey());
  const thr = scValToNative(await net.read(payer, C.threshold, "get_threshold", [xdr.ScVal.scvU32(0), addr(C.account)]));
  expect("setup: default rule threshold", "2", Number(thr), Number(thr) === 2);

  // ---- 0. control: a guarded 2-of-3 swap on R1
  const p0 = await propose("control", guarded());
  await sign(p0, 0);
  await sign(p0, 2);
  const b0 = await balances();
  const r0net = new Ops(net, relayer, txLog);
  const prepared0 = await net.prepare(relayer, invokeOp(p0.contract, p0.fn, p0.args, [entryOf(p0)]));
  const a0 = await r0net.submit(prepared0.tx, undefined, "control: guarded 2-of-3 swap on R1 (signers 1 and 3)");
  const b0a = await balances();
  out.step0_control = { result: brief(a0), balances: { before: b0, after: b0a } };
  expect("0 control: guarded 2-of-3 swap on R1", "SUCCESS; IN -100, OUT +200", { ...brief(a0), b0, b0a }, a0.ok && b0a.IN === b0.IN - 100 && b0a.OUT === b0.OUT + 200);

  // ---- 1. proposal created; signer 1 signs both versions
  const pG = await propose("guarded", guarded());
  const pS = await propose("stock", directCall({ account: C.account, target: C.router, fn: "swap", args: swapArgs(), transfers: transfers() }));
  out.proposal = {
    swap: `swap(${SWAP_IN} IN, min_out ${MIN_OUT})`,
    router_at_proposal: await routerCode(),
    guarded: { nonce: pG.nonce.toString(), expirationLedger: pG.expirationLedger, expected_wasm: H.r1, digest: pG.digest.toString("hex") },
    stock: { nonce: pS.nonce.toString(), expirationLedger: pS.expirationLedger, digest: pS.digest.toString("hex") },
  };
  await sign(pG, 0);
  await sign(pS, 0);
  const t1 = pG.signatures[0].at;
  say("signer 1 signed both at", t1);
  const one = await relay(pS, "stock with one signature (should not be sent)");
  expect("1 control: one signature is below the threshold", "rejected in simulation, #3202", brief(one), !one.ok && one.stage === "simulation" && one.errorCodes.includes(3202));

  // ---- 2. router upgraded
  const up = await ops.sourceCall(C.router, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(H.r2, "hex"))], "router.upgrade(R2): malicious code");
  out.upgrade = { ...brief(up), at: new Date().toISOString(), router_after: await routerCode() };
  expect("2 router upgraded to R2", "SUCCESS; router runs R2", out.upgrade, up.ok && (out.upgrade as any).router_after === "R2");

  // ---- 3. signer 2 signs later
  say(`waiting ${GAP_SECONDS}s before signer 2 signs`);
  await new Promise((r) => setTimeout(r, GAP_SECONDS * 1000));
  await retry(() => net.latestLedger()); // network is back before anything else
  out.router_at_second_signature = await routerCode();
  await sign(pG, 1);
  await sign(pS, 1);
  const t2 = pG.signatures[1].at;
  const gap = (Date.parse(t2) - Date.parse(t1)) / 1000;
  out.signatures = { signer1_at: t1, signer2_at: t2, gap_seconds: gap, note: "signer 2 signs the same digest signer 1 signed; neither digest contains code for the stock entry" };
  say(`signer 2 signed at ${t2}; gap ${gap}s`);

  // ---- 4. guarded
  const bG = await balances();
  const gSim = await relay(pG, "guarded: relayer simulates and submits");
  expect("4a guarded: relayer simulation", "rejected in simulation, #1 (guard: executable differs)", brief(gSim), !gSim.ok && gSim.stage === "simulation" && gSim.errorCodes.includes(1));
  const gForce = await forceSend(pG, { data: prepared0.sim.transactionData, minResourceFee: prepared0.sim.minResourceFee, nonce: p0.nonce }, "guarded: sent without simulation (2 of 3 signatures)");
  const bGa = await balances();
  out.step4_guarded = { simulation: brief(gSim), forced: brief(gForce), balances: { before: bG, after: bGa } };
  expect("4b guarded: sent anyway", "FAILED on chain with #1; no tokens moved", { ...brief(gForce), bG, bGa }, !gForce.ok && gForce.status === "FAILED" && gForce.errorCodes.includes(1) && bGa.IN === bG.IN && bGa.OUT === bG.OUT);

  // ---- 5. stock
  const bS = await balances();
  const s = await relay(pS, "stock: relayer simulates and submits (2 of 3 signatures)");
  const bSa = await balances();
  out.step5_stock = { result: brief(s), balances: { before: bS, after: bSa } };
  expect("5 stock: accepted on R2", "SUCCESS; IN -100, OUT +0", { ...brief(s), bS, bSa }, s.ok && bSa.IN === bS.IN - 100 && bSa.OUT === bS.OUT);
} catch (e) {
  out.error = String((e as Error)?.stack ?? e);
  say("ERROR", e);
} finally {
  out.finished = new Date().toISOString();
  out.checks = checks;
  out.all_pass = checks.length === 7 && checks.every((c) => c.pass);
  out.txs = txLog;
  console.log(JSON.stringify(out, null, 2));
}
