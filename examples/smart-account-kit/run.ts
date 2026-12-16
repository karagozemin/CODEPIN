/**
 * CODEPIN with smart-account-kit (testnet).
 *
 * 1. Creates an OZ smart account with the kit (`createWallet`, passkey signer,
 *    the kit's canonical stellar-accounts v0.8.0 account build).
 * 2. Builds a guarded swap with the CODEPIN SDK (`guardedCall`) and signs it
 *    with the kit's passkey (`kit.signAuthEntry`); submits it.
 * 3. Installs a session key with CODEPIN's `installSession`; each owner call is
 *    built by `kit.rules.add` and signed with `kit.signAndSubmitAdmin`.
 * 4. The session key swaps through the pin; then `codepin check` runs on the account.
 *
 * Outside a browser there is no WebAuthn, so the kit gets a software passkey
 * through its `webAuthn` option (a P-256 key held in memory; testnet only).
 *
 * Prerequisites: `make setup build` at the repo root (the CODEPIN SDK's
 * dependencies and the fixture Wasm in target/). Run: `npm start`.
 * Prints a JSON transcript on stdout and progress on stderr.
 */
import { createHash, generateKeyPairSync, randomBytes, sign as ecSign, type KeyObject } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Networks, xdr as kxdr } from "@stellar/stellar-sdk";
import { MemoryStorage, SmartAccountKit, createEd25519Signer } from "smart-account-kit";

import { Net, field, friendbot, invokeOp } from "../../sdk/src/net.js";
import { Ops } from "../../sdk/src/ops.js";
import { ed25519Signer, randomNonce, signOzAuthEntry } from "../../sdk/src/ozAuth.js";
import { guardedCall, i128, sessionExecute } from "../../sdk/src/calls.js";
import { installSession, checkSession, type PlannedCall } from "../../sdk/src/session.js";
import { fetchAccountSnapshot, executableOf } from "../../sdk/src/chain.js";
import { liveDeployment } from "../../sdk/src/deployments.js";
// The CODEPIN SDK's own copy of @stellar/stellar-sdk, for objects passed to its functions.
import { Address, Keypair, scValToNative, xdr } from "../../sdk/src/stellar.js";

const RPC = "https://soroban-testnet.stellar.org";
// The kit's canonical testnet deployments (smart-account-kit v0.11.1, demo/.env.example).
const KIT = {
  accountWasm: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1", // stellar-accounts v0.8.0
  webauthnVerifier: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  ed25519Verifier: "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4",
};
const RP_ID = "codepin.example";
const ORIGIN = `https://${RP_ID}`;
const WASM_DIR = new URL("../../target/wasm32v1-none/release/", import.meta.url);
const wasm = (f: string) => readFileSync(new URL(f, WASM_DIR));
const say = (...a: unknown[]) => console.error("[example]", ...a);
const b64u = (b: Uint8Array | string) => Buffer.from(b).toString("base64url");
const sha256 = (b: Uint8Array | string) => createHash("sha256").update(b).digest();

// ------------------------------------------------------------ software passkey
// Implements the two calls the kit makes (`startRegistration`, `startAuthentication`)
// with a P-256 key in memory: standard WebAuthn responses, verified on chain by the
// kit's WebAuthn verifier contract like any platform authenticator's.
function softwarePasskey() {
  const creds = new Map<string, { key: KeyObject; counter: number }>();
  const authData = (counter: number) => {
    const c = Buffer.alloc(4);
    c.writeUInt32BE(counter);
    return Buffer.concat([sha256(RP_ID), Buffer.from([0x05]) /* UP | UV */, c]);
  };
  return {
    async startRegistration({ optionsJSON }: { optionsJSON: any }) {
      const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
      const id = b64u(randomBytes(16));
      creds.set(id, { key: privateKey, counter: 0 });
      const clientDataJSON = JSON.stringify({ type: "webauthn.create", challenge: optionsJSON.challenge, origin: ORIGIN, crossOrigin: false });
      return {
        id,
        rawId: id,
        type: "public-key",
        authenticatorAttachment: "platform",
        clientExtensionResults: {},
        response: {
          clientDataJSON: b64u(clientDataJSON),
          attestationObject: "",
          authenticatorData: b64u(authData(0)),
          publicKey: b64u(publicKey.export({ type: "spki", format: "der" })),
          publicKeyAlgorithm: -7,
          transports: ["internal"],
        },
      } as any;
    },
    async startAuthentication({ optionsJSON }: { optionsJSON: any }) {
      const id: string = optionsJSON.allowCredentials?.[0]?.id ?? [...creds.keys()][0];
      const c = creds.get(id);
      if (!c) throw new Error(`software passkey: unknown credential ${id}`);
      c.counter += 1;
      const ad = authData(c.counter);
      const clientDataJSON = JSON.stringify({ type: "webauthn.get", challenge: optionsJSON.challenge, origin: ORIGIN, crossOrigin: false });
      const signature = ecSign("sha256", Buffer.concat([ad, sha256(clientDataJSON)]), { key: c.key, dsaEncoding: "der" });
      return {
        id,
        rawId: id,
        type: "public-key",
        authenticatorAttachment: "platform",
        clientExtensionResults: {},
        response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(ad), signature: b64u(signature), userHandle: undefined },
      } as any;
    },
  };
}

// ------------------------------------------------------------ helpers

/** Unsigned smart-account auth entry for a CODEPIN-built invocation tree (for the kit to sign). */
function unsignedEntry(account: string, inv: xdr.SorobanAuthorizedInvocation): string {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: Address.fromString(account).toScAddress(),
        nonce: xdr.Int64.fromString(randomNonce().toString()),
        signatureExpirationLedger: 0,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: inv,
  }).toXDR("base64");
}

/** Converts one CODEPIN `add_context_rule` call into `kit.rules.add` arguments. */
function toKitRule(call: PlannedCall) {
  const [type, name, , signers, policies] = call.args;
  const t = scValToNative(type) as [string, string];
  const signer = scValToNative(signers)[0] as [string, string, Buffer];
  const policyMap = new Map<string, unknown>();
  for (const e of (field(policies, "map") ?? []) as any[]) {
    // CODEPIN's SDK and the kit each load their own copy of @stellar/stellar-sdk:
    // pass XDR across as base64 (the kit documents this boundary).
    policyMap.set(Address.fromScVal(field(e, "key")).toString(), kxdr.ScVal.fromXdr(field(e, "val").toXDR("base64"), "base64"));
  }
  return {
    contextType: { tag: t[0], values: [t[1]] } as any,
    name: scValToNative(name) as string,
    signers: [createEd25519Signer(signer[1], Buffer.from(signer[2]))],
    policies: policyMap,
  };
}

async function main() {
  const out: Record<string, unknown> = { network: Networks.TESTNET, kit: { package: "smart-account-kit@0.11.1", ...KIT } };
  const net = new Net(RPC, Networks.TESTNET);
  const payer = Keypair.random();
  await friendbot(payer.publicKey());
  const ops = new Ops(net, payer);
  out.payer = payer.publicKey();

  // Router world (CODEPIN fixtures) and the published, attested guard and pin.
  const h: Record<string, string> = { r1: await ops.uploadIfMissing(wasm("fx_router_v1.wasm")), rg: await ops.uploadIfMissing(wasm("fx_oz_recipient_guard_policy.wasm")), sl: await ops.uploadIfMissing(wasm("fx_oz_spending_limit_policy.wasm")) };
  const guard = await liveDeployment(net, "guard");
  const pin = await liveDeployment(net, "pin");
  if (!guard || !pin) throw new Error("the published guard or pin is not live on testnet (deployments/testnet.json)");
  const c = {
    guard: guard.id,
    pin: pin.id,
    router: await ops.deploy(h.r1, [], "deploy fx-router (R1)"),
    rg: await ops.deploy(h.rg, [], "deploy OZ recipient_guard policy"),
    sl: await ops.deploy(h.sl, [], "deploy OZ spending_limit policy"),
    tIn: "",
    tOut: "",
    account: "",
  };
  const tag = Math.random().toString(36).slice(2, 6).toUpperCase();
  c.tIn = await ops.sac(`IN${tag}`);
  c.tOut = await ops.sac(`OUT${tag}`);
  await ops.sourceCall(c.tOut, "mint", [Address.fromString(c.router).toScVal(), i128(10_000)], "mint 10000 OUT to the router");

  // 1. The kit creates the smart account (passkey signer, v0.8.0 account build).
  const kit = new SmartAccountKit({
    rpcUrl: RPC,
    networkPassphrase: Networks.TESTNET,
    accountWasmHash: KIT.accountWasm,
    webauthnVerifierAddress: KIT.webauthnVerifier,
    ed25519VerifierAddress: KIT.ed25519Verifier,
    deployerSecret: payer.secret(), // a funded deployer of our own pays the deploy (no relayer)
    rpId: RP_ID,
    rpName: "CODEPIN example",
    allowedOrigins: [ORIGIN],
    webAuthn: softwarePasskey() as any,
    storage: new MemoryStorage(),
    indexerUrl: false,
  });
  const created = await kit.createWallet("CODEPIN example", "example", { autoSubmit: true, forceMethod: "rpc" });
  c.account = created.contractId;
  out.createWallet = { contractId: created.contractId, success: created.submitResult?.success, hash: (created.submitResult as any)?.hash };
  if (!created.submitResult?.success) throw new Error(`createWallet failed: ${JSON.stringify(created.submitResult)}`);
  out.accountWasm = await executableOf(net, c.account);
  say("kit created smart account", c.account, out.accountWasm);
  await ops.sourceCall(c.tIn, "mint", [Address.fromString(c.account).toScVal(), i128(1_000)], "mint 1000 IN to the account");

  const a = (s: string) => Address.fromString(s).toScVal();
  const swapArgs = (n: number, minOut: number) => [a(c.account), a(c.tIn), a(c.tOut), i128(n), i128(minOut)];
  const balances = async () => {
    const bal = async (t: string) => Number(scValToNative(await net.read(payer, t, "balance", [a(c.account)])));
    return { IN: await bal(c.tIn), OUT: await bal(c.tOut) };
  };

  // 2. Guarded swap: CODEPIN builds the tree, the kit's passkey signs it.
  const g = guardedCall({ guard: c.guard, account: c.account, target: c.router, expectedWasm: h.r1, fn: "swap", args: swapArgs(100, 190), transfers: [{ token: c.tIn, to: c.router, amount: 100 }] });
  // Does a recording simulation surface the same tree, nested transfer included?
  const rec = await net.simulate(await net.build(payer, invokeOp(g.contract, g.fn, g.args)), "record");
  const recorded = ((rec as any).result?.auth ?? []).map((e: xdr.SorobanAuthorizationEntry) => field(e, "rootInvocation").toXDR("base64"));
  out.recordingSimulation = { entries: recorded.length, sameTreeAsCodepin: recorded.length === 1 && recorded[0] === g.invocation.toXDR("base64") };
  const signedB64 = await kit.signAuthEntry(unsignedEntry(c.account, g.invocation), { contextRuleIds: Array(g.contexts).fill(0) });
  const signed = xdr.SorobanAuthorizationEntry.fromXDR(signedB64, "base64");
  const before = await balances();
  const gr = await ops.attempt(g.contract, g.fn, g.args, [signed], "enforce", "guarded swap (passkey via kit)");
  out.guardedSwap = { ...gr, before, after: await balances() };
  say("guarded swap", gr.ok ? "SUCCESS" : "FAILED", gr.hash, out.guardedSwap);

  // 3. Session key: CODEPIN plans the rules, the kit signs each as an admin call.
  const sessionKp = Keypair.random();
  const session = ed25519Signer(KIT.ed25519Verifier, sessionKp);
  const adminTxs: { label: string; hash?: string; success: boolean; ruleId?: number }[] = [];
  const install = await installSession(
    {
      account: c.account,
      pin: c.pin,
      session,
      targets: [{ contract: c.router, wasmHashes: [h.r1], fns: ["swap"] }],
      tokenRules: [{ token: c.tIn, recipientGuard: c.rg, spendingLimit: { policy: c.sl, limit: 300n, periodLedgers: 17_280 } }],
    },
    async (call) => {
      const r = toKitRule(call);
      const tx = await kit.rules.add(r.contextType, r.name, r.signers, r.policies);
      const res: any = await kit.signAndSubmitAdmin(tx, { forceMethod: "rpc" });
      const ruleId = Number((tx.result as any).id);
      adminTxs.push({ label: call.label, hash: res.hash, success: !!res.success, ruleId });
      if (!res.success) throw new Error(`${call.label}: ${res.error?.code} ${res.error?.message}`);
      return { ruleId, detail: res.hash };
    },
  );
  out.installSession = { ...install, adminTxs };
  say("session installed", install);

  // 4a. The session key swaps through the pin (signed with the CODEPIN SDK).
  const s = sessionExecute({ account: c.account, target: c.router, fn: "swap", args: swapArgs(100, 190), transfers: [{ token: c.tIn, to: c.router, amount: 100 }] });
  const sEntry = await signOzAuthEntry({
    account: c.account,
    invocation: s.invocation,
    nonce: randomNonce(),
    expirationLedger: (await net.latestLedger()) + 1000,
    networkPassphrase: net.passphrase,
    ruleIds: [install.sessionRule, ...install.tokenRules],
    signers: [session],
  });
  const sb = await balances();
  const sr = await ops.attempt(s.contract, s.fn, s.args, [sEntry], "enforce", "session-key swap through the pin");
  out.sessionSwap = { ...sr, before: sb, after: await balances() };
  say("session swap", sr.ok ? "SUCCESS" : "FAILED", sr.hash);

  // 4b. codepin check on the account (the CLI, with this world's policy hashes).
  const snap = await fetchAccountSnapshot(net, payer, c.account, [pin.wasm], [h.rg], [h.sl]);
  out.check = checkSession(snap, { pinWasm: [pin.wasm], recipientGuardWasm: [h.rg], spendingLimitWasm: [h.sl] });
  const sdkDir = new URL("../../sdk/", import.meta.url).pathname;
  out.checkCli = execFileSync("npx", ["tsx", "src/cli.ts", "check", c.account, "--source", payer.publicKey(), "--pin-wasm", pin.wasm, "--rg-wasm", h.rg, "--sl-wasm", h.sl], { cwd: sdkDir, encoding: "utf8" }).trim().split("\n");

  // 5. D4 on the kit's v0.8.0 account: the router is replaced, and the session key's
  //    swap must be rejected by the pin (#4106) before the router's new code runs.
  //    a) a swap signed and prepared on R1, held by a relayer, submitted after the upgrade;
  //    b) a fresh swap signed after the upgrade (rejected in simulation).
  const relayer = Keypair.random();
  await friendbot(relayer.publicKey());
  const relay = new Ops(net, relayer, ops.txLog);
  const sessionSwapEntry = async () =>
    signOzAuthEntry({
      account: c.account,
      invocation: s.invocation,
      nonce: randomNonce(),
      expirationLedger: (await net.latestLedger()) + 1000,
      networkPassphrase: net.passphrase,
      ruleIds: [install.sessionRule, ...install.tokenRules],
      signers: [session],
    });
  const heldEntry = await sessionSwapEntry();
  const held = await net.prepare(relayer, invokeOp(s.contract, s.fn, s.args, [heldEntry]));
  h.r2 = await ops.uploadIfMissing(wasm("fx_router_v2.wasm"));
  const up = await ops.sourceCall(c.router, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(h.r2, "hex"))], "router.upgrade(R2): malicious code (test fixture)");
  const routerNow = ((await executableOf(net, c.router)) ?? "").replace(/^wasm:/, "");
  const b5 = await balances();
  const heldRes = await relay.submit(held.tx, undefined, "session swap prepared on R1, submitted after the upgrade");
  const fresh = await ops.attempt(s.contract, s.fn, s.args, [await sessionSwapEntry()], "enforce", "session swap signed after the upgrade");
  const a5 = await balances();
  out.d4 = {
    upgrade: { ok: up.ok, hash: up.hash, routerNowR2: routerNow === h.r2 },
    held: heldRes,
    freshAfterUpgrade: fresh,
    balances: { before: b5, after: a5 },
    pass:
      up.ok && routerNow === h.r2 &&
      !heldRes.ok && heldRes.status === "FAILED" && heldRes.errorCodes.includes(4106) &&
      !fresh.ok && fresh.errorCodes.includes(4106) &&
      a5.IN === b5.IN && a5.OUT === b5.OUT,
  };
  say("D4 on v0.8.0:", JSON.stringify({ held: [heldRes.status, heldRes.errorCodes, heldRes.hash], fresh: [fresh.stage, fresh.errorCodes], b5, a5 }));

  out.contracts = c;
  out.wasm = h;
  out.txs = ops.txLog;
  console.log(JSON.stringify(out, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
}

main().catch((e) => {
  console.error("[example] failed:", e?.stack ?? e);
  process.exit(1);
});
