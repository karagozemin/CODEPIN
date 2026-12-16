/**
 * Architecture D testnet evidence run (P30): D4 and the session-key flow with
 * recipient_guard, using the SDK installer (planSessionInstall), checker
 * (checkSession over fetchAccountSnapshot) and call builders (sessionExecute).
 *
 * Contracts: OZ multisig example account, ed25519 verifier, recipient-guard and
 * spending-limit policy examples (all verbatim @1f88887), codepin-pin,
 * fx-router v1/v2, fx-target-v1, fx-masquerade. Tokens: two Stellar Asset
 * Contracts issued by the admin key.
 *
 * Roles: admin (CODEPIN_ADMIN_SECRET): uploads, token issuer, router/target
 * "upgrader". relayer: fresh friendbot key, pays and submits. owner: Ed25519
 * key on the account's Default rule (id 0). k1, k2: session keys.
 *
 * Usage: CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-d.ts > ../docs/evidence/d-testnet.json
 */
import { readFileSync } from "node:fs";
import { Address, Asset, Keypair, Networks, Operation, scValToNative, xdr } from "@stellar/stellar-sdk";
import { contractFn, ed25519Signer, randomNonce, signOzAuthEntry, signerScVal, type OzExternalSigner } from "../src/ozAuth.js";
import { Net, SimulationError, field, friendbot, invokeOp, simResources, type SendResult } from "../src/net.js";
import { checkSession, installSession, type PlannedCall, type SessionPlan } from "../src/session.js";
import { fetchAccountSnapshot, executableOf } from "../src/chain.js";
import { liveDeployment } from "../src/deployments.js";
import { i128, sessionExecute } from "../src/calls.js";

const W = new URL("../../target/wasm32v1-none/release/", import.meta.url);
const PASS = Networks.TESTNET;
const net = new Net("https://soroban-testnet.stellar.org", PASS);
const log: Record<string, unknown> = { started: new Date().toISOString(), network: PASS };
const say = (...a: unknown[]) => console.error("[D]", ...a);

const admin = Keypair.fromSecret(process.env.CODEPIN_ADMIN_SECRET ?? "");
const relayer = Keypair.random();
const ownerKp = Keypair.random();
const k1Kp = Keypair.random();
const k2Kp = Keypair.random();

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const addr = (a: string) => Address.fromString(a).toScVal();
const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const bytes = (h: string) => xdr.ScVal.scvBytes(Buffer.from(h, "hex"));
const native = (v?: xdr.ScVal) => (v ? scValToNative(v) : undefined);
const json = (o: unknown) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));

async function upload(file: string): Promise<string> {
  const wasm = readFileSync(new URL(file, W));
  const { tx, sim } = await net.prepare(admin, Operation.uploadContractWasm({ wasm }), "record");
  const res = await net.send(tx);
  const h = hex(scValToNative(sim.result!.retval));
  say("upload", file, h.slice(0, 8), res.status);
  return h;
}

async function deploy(wasmHash: string, ctor: xdr.ScVal[] = []): Promise<string> {
  const op = Operation.createCustomContract({
    address: Address.fromString(admin.publicKey()),
    wasmHash: Buffer.from(wasmHash, "hex"),
    constructorArgs: ctor,
    salt: Buffer.from(crypto.getRandomValues(new Uint8Array(32))),
  });
  const { tx } = await net.prepare(admin, op, "record");
  const res = await net.send(tx);
  const id = Address.fromScVal(res.returnValue!).toString();
  say("deploy", wasmHash.slice(0, 8), id, res.status);
  return id;
}

/** Admin-authorized call (source-account auth recorded by simulation). */
async function adminCall(contract: string, fn: string, args: xdr.ScVal[]): Promise<SendResult> {
  const { tx } = await net.prepare(admin, invokeOp(contract, fn, args), "record");
  const res = await net.send(tx);
  say("admin", fn, contract.slice(0, 6), res.status, res.hash);
  return res;
}

async function sac(code: string): Promise<string> {
  const asset = new Asset(code, admin.publicKey());
  const id = asset.contractId(PASS);
  try {
    const { tx } = await net.prepare(admin, Operation.createStellarAssetContract({ asset }), "record");
    await net.send(tx);
  } catch (e) {
    if (!(e instanceof SimulationError)) throw e; // already deployed
  }
  return id;
}

/** Contract error codes found in diagnostic events (on-chain) or a simulation error text. */
function codesFromDiagnostics(diags: string[]): number[] {
  const out = new Set<number>();
  for (const b64 of diags) {
    try {
      const ev = xdr.DiagnosticEvent.fromXDR(b64, "base64");
      const body = field(field(field(ev, "event"), "body"), "v0");
      for (const t of field(body, "topics") as xdr.ScVal[]) {
        const err = field(t, "error");
        const code = err ? field(err, "contractCode") : undefined;
        if (code !== undefined) out.add(Number(code));
      }
    } catch {
      /* not an event we can read */
    }
  }
  return [...out];
}
const codesFromText = (s: string) => [...new Set([...s.matchAll(/Error\(Contract, #(\d+)\)/g)].map((m) => Number(m[1])))];
/** Codes from a failed simulation: its text plus the diagnostic events the RPC returned with it. */
function codesFromSim(e: SimulationError): number[] {
  const evs: any[] = (e.sim as any).events ?? [];
  const b64 = evs.map((ev) => (typeof ev === "string" ? ev : ev.toXDR("base64")));
  return [...new Set([...codesFromText(e.message), ...codesFromDiagnostics(b64)])];
}

async function main() {
  await friendbot(relayer.publicKey());
  log.keys = {
    admin: admin.publicKey(),
    relayer: relayer.publicKey(),
    owner_ed25519_pubkey_hex: hex(ownerKp.rawPublicKey()),
    k1_ed25519_pubkey_hex: hex(k1Kp.rawPublicKey()),
    k2_ed25519_pubkey_hex: hex(k2Kp.rawPublicKey()),
  };

  // ------------------------------------------------------------ setup
  const dPin = await liveDeployment(net, "pin");
  log.pin_source = dPin ? { published: dPin } : "local build";
  const H = {
    account: await upload("fx_oz_account.wasm"),
    verifier: await upload("fx_oz_ed25519_verifier.wasm"),
    // The published CI-built, attested pin if it is live; else this checkout's build.
    pin: dPin?.wasm ?? (await upload("codepin_pin.wasm")),
    rg: await upload("fx_oz_recipient_guard_policy.wasm"),
    sl: await upload("fx_oz_spending_limit_policy.wasm"),
    r1: await upload("fx_router_v1.wasm"),
    r2: await upload("fx_router_v2.wasm"),
    t1: await upload("fx_target_v1.wasm"),
    vm: await upload("fx_masquerade.wasm"),
  };
  const verifier = await deploy(H.verifier);
  const pin = dPin?.id ?? (await deploy(H.pin));
  const rg = await deploy(H.rg);
  const sl = await deploy(H.sl);
  const router = await deploy(H.r1);
  const owner: OzExternalSigner = ed25519Signer(verifier, ownerKp);
  const k1: OzExternalSigner = ed25519Signer(verifier, k1Kp);
  const k2: OzExternalSigner = ed25519Signer(verifier, k2Kp);
  const account = await deploy(H.account, [xdr.ScVal.scvString("owner"), xdr.ScVal.scvVec([signerScVal(owner)]), xdr.ScVal.scvMap([])]);
  const tag = Math.random().toString(36).slice(2, 6).toUpperCase();
  const tIn = await sac(`IN${tag}`);
  const tOut = await sac(`OUT${tag}`);
  await adminCall(tIn, "mint", [addr(account), i128(1000)]);
  await adminCall(tOut, "mint", [addr(router), i128(10000)]);
  log.setup = { wasm: H, verifier, pin, recipient_guard_policy: rg, spending_limit_policy: sl, router, account, t_in: tIn, t_out: tOut };

  const bal = async (token: string, who: string) => Number(native(await net.read(relayer, token, "balance", [addr(who)])));
  const balances = async () => ({ t_in: await bal(tIn, account), t_out: await bal(tOut, account) });

  const sign = async (signer: OzExternalSigner, inv: xdr.SorobanAuthorizedInvocation, ruleIds: number[]) =>
    signOzAuthEntry({ account, invocation: inv, nonce: randomNonce(), expirationLedger: (await net.latestLedger()) + 5000, networkPassphrase: PASS, ruleIds, signers: [signer] });

  /** Submit or capture the simulation rejection (enforce mode runs the real __check_auth). */
  async function attempt(label: string, contract: string, fn: string, args: xdr.ScVal[], entry: xdr.SorobanAuthorizationEntry) {
    try {
      const { tx, sim } = await net.prepare(relayer, invokeOp(contract, fn, args, [entry]));
      const r = await net.send(tx);
      const out = { status: r.status, hash: r.hash, ledger: r.ledger, fee_charged: r.feeCharged, sim_resources: simResources(sim), returnValue: json(native(r.returnValue)), error_codes: codesFromDiagnostics(r.diagnostics) };
      say(label, r.status, r.hash);
      return out;
    } catch (e) {
      if (!(e instanceof SimulationError)) throw e;
      const out = { rejected_in_simulation: true, error_codes: codesFromSim(e), simulation_error: e.message.slice(0, 1500) };
      say(label, "REJECTED (simulation)", out.error_codes);
      return out;
    }
  }

  const ownerCall = async (label: string, fn: string, args: xdr.ScVal[]) =>
    attempt(label, account, fn, args, await sign(owner, contractFn(account, fn, args), [0]));

  // ------------------------------------------------------------ install (SDK installer)
  const plan: SessionPlan = {
    account,
    pin,
    session: k1,
    targets: [{ contract: router, wasmHashes: [H.r1], fns: ["swap"] }],
    tokenRules: [{ token: tIn, recipientGuard: rg, spendingLimit: { policy: sl, limit: 300n, periodLedgers: 17280 } }],
  };
  // Owner-signed submit for the SDK installer: throws unless the tx succeeded.
  const submit = async (c: PlannedCall) => {
    const r: any = await ownerCall(`install ${c.label}`, c.fn, c.args);
    if (r.status !== "SUCCESS") throw new Error(`${c.label}: ${JSON.stringify(r.error_codes)} ${r.simulation_error ?? r.status}`);
    return { ruleId: Number(r.returnValue?.id), detail: r };
  };
  const inst1 = await installSession(plan, submit);
  const T = inst1.tokenRules[0];
  const S = inst1.sessionRule;
  log.install = { plan: json({ ...plan, session: { verifier: k1.verifier, keyData: hex(k1.keyData) } }), steps: json(inst1.steps), token_rule: T, session_rule: S };

  const check = async (label: string) => {
    // The checker trusts policies by Wasm hash: give it the builds this run uses.
    const snap = await fetchAccountSnapshot(net, relayer, account, [H.pin], [H.rg], [H.sl]);
    const res = checkSession(snap, { pinWasm: [H.pin], recipientGuardWasm: [H.rg], spendingLimitWasm: [H.sl] });
    say("check", label, res.verdict, res.findings.map((f) => f.code));
    return json({ ...res, rules: snap.rules });
  };
  log.check_after_install = await check("after install");

  // Checker negative control: owner gives k1 a direct rule for the router.
  const bad = await ownerCall("owner adds k1 router rule", "add_context_rule", [
    xdr.ScVal.scvVec([sym("CallContract"), addr(router)]), xdr.ScVal.scvString("bad"), xdr.ScVal.scvVoid(), xdr.ScVal.scvVec([signerScVal(k1)]), xdr.ScVal.scvMap([]),
  ]);
  const badId = Number((bad as any).returnValue?.id);
  log.check_negative = { add_bad_rule: bad, check: await check("with k1 router rule") };
  log.check_negative_removed = { remove: await ownerCall("owner removes bad rule", "remove_context_rule", [xdr.ScVal.scvU32(badId)]), check: await check("bad rule removed") };

  // ------------------------------------------------------------ session-key flow
  const swapArgs = (n: number) => [addr(account), addr(tIn), addr(tOut), i128(n), i128(2 * n)];
  const kSwap = async (label: string, n: number) => {
    const c = sessionExecute({ account, target: router, fn: "swap", args: swapArgs(n), transfers: [{ token: tIn, to: router, amount: n }] });
    const entry = await sign(k1, c.invocation, [S, T]);
    return { ...(await attempt(label, c.contract, c.fn, c.args, entry)), balances_after: await balances() };
  };
  const flow: Record<string, unknown> = { balances_start: await balances() };
  flow.f2_swap_100_a = await kSwap("k1 swap 100", 100);
  flow.f2_swap_100_b = await kSwap("k1 swap 100", 100);
  flow.f3_swap_150_over_limit = await kSwap("k1 swap 150 (350 > 300)", 150);
  {
    const args = [xdr.ScVal.scvU32(0), signerScVal(k1)];
    flow.f5_k1_add_signer = await attempt("k1 add_signer", account, "add_signer", args, await sign(k1, contractFn(account, "add_signer", args), [S]));
  }
  {
    const args = [addr(account), addr(admin.publicKey()), i128(50)];
    flow.f5b_k1_direct_transfer_to_non_router = {
      ...(await attempt("k1 direct transfer", tIn, "transfer", args, await sign(k1, contractFn(tIn, "transfer", args), [T]))),
      balances_after: await balances(),
    };
  }

  // ------------------------------------------------------------ D4a: router replaced after the tx was prepared
  {
    const c = sessionExecute({ account, target: router, fn: "swap", args: swapArgs(50), transfers: [{ token: tIn, to: router, amount: 50 }] });
    const entry = await sign(k1, c.invocation, [S, T]);
    const pre = await net.prepare(relayer, invokeOp(c.contract, c.fn, c.args, [entry])); // valid on R1
    const before = await balances();
    const up = await adminCall(router, "upgrade", [bytes(H.r2)]);
    const r = await net.send(pre.tx);
    const after = await balances();
    let resim: unknown;
    try {
      await net.prepare(relayer, invokeOp(c.contract, c.fn, c.args, [entry]));
      resim = "UNEXPECTED: simulation succeeded";
    } catch (e) {
      resim = e instanceof SimulationError ? { error_codes: codesFromSim(e), simulation_error: e.message.slice(0, 800) } : String(e);
    }
    log.D4a = json({
      prepared_on_R1_sim_resources: simResources(pre.sim),
      upgrade_router_to_R2: up,
      router_executable_at_submit: await executableOf(net, router),
      submitted_after_upgrade: { status: r.status, hash: r.hash, ledger: r.ledger, result: r.resultCode, error_codes: codesFromDiagnostics(r.diagnostics), diagnostics: r.diagnostics },
      balances_before: before,
      balances_after: after,
      resimulation: resim,
    });
    say("D4a", r.status, codesFromDiagnostics(r.diagnostics));
    log.D4a_restore = await adminCall(router, "upgrade", [bytes(H.r1)]);
  }

  // ------------------------------------------------------------ D4b: masquerade, via a second session (k2, target act; no token rule)
  {
    const target = await deploy(H.t1);
    const plan2: SessionPlan = { account, pin, session: k2, targets: [{ contract: target, wasmHashes: [H.t1], fns: ["act"] }], tokenRules: [], name: "cp-session-k2" };
    const inst = await installSession(plan2, submit);
    const S2 = inst.sessionRule;
    const actArgs = [addr(account), i128(100)];
    const c = sessionExecute({ account, target, fn: "act", args: actArgs });
    const entry = await sign(k2, c.invocation, [S2]);
    const pre = await net.prepare(relayer, invokeOp(c.contract, c.fn, c.args, [entry])); // valid on H1
    const up = await adminCall(target, "upgrade", [bytes(H.vm)]);
    const setPin = await adminCall(target, "set_pin", [bytes(H.t1)]);
    const stateBefore = { executable: await executableOf(net, target), last: native(await net.read(relayer, target, "last")), version: native(await net.read(relayer, target, "version")) };
    const r = await net.send(pre.tx);
    const stateAfter = { executable: await executableOf(net, target), last: native(await net.read(relayer, target, "last")) };
    log.D4b = json({
      target,
      k2_session_rule: S2,
      install: inst.steps,
      upgrade_to_masquerade: up,
      set_pin_H1: setPin,
      state_before_submit: stateBefore,
      submitted: { status: r.status, hash: r.hash, ledger: r.ledger, result: r.resultCode, error_codes: codesFromDiagnostics(r.diagnostics), diagnostics: r.diagnostics },
      state_after_submit: stateAfter,
    });
    say("D4b", r.status, codesFromDiagnostics(r.diagnostics), stateAfter);
    log.check_with_two_sessions = await check("two sessions");
  }

  // ------------------------------------------------------------ revoke, then owner path
  flow.f6_owner_removes_session_rule = await ownerCall("owner removes k1 session", "remove_context_rule", [xdr.ScVal.scvU32(S)]);
  flow.f6_k1_swap_after_revoke = await kSwap("k1 swap after revoke", 10);
  {
    const c = sessionExecute({ account, target: router, fn: "swap", args: swapArgs(100), transfers: [{ token: tIn, to: router, amount: 100 }] });
    flow.f7_owner_swap = { ...(await attempt("owner swap", c.contract, c.fn, c.args, await sign(owner, c.invocation, [0, 0]))), balances_after: await balances() };
  }
  log.flow = json(flow);
  log.finished = new Date().toISOString();
  console.log(JSON.stringify(json(log), null, 2));
}

main().catch((e) => {
  console.error(e);
  log.fatal = String(e?.stack ?? e);
  console.log(JSON.stringify(json(log), null, 2));
  process.exit(1);
});
