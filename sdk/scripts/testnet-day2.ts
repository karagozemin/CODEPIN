/**
 * Day 2 testnet evidence run (P30): R1 (premise, re-simulation), R4(B), R5(B).
 * Real Ed25519 signatures via the OZ multisig example account (unmodified
 * contract.rs @1f88887) and the OZ ed25519 verifier example.
 *
 * Roles:
 *   admin   - target "upgrader" (CODEPIN_ADMIN_SECRET; a funded testnet key)
 *   relayer - fresh friendbot key; prepares transactions BEFORE the upgrade and
 *             submits them AFTER it (a separate key so sequence numbers don't clash)
 *   owner   - fresh Ed25519 key, the smart account's only signer (Default rule 0)
 *
 * Usage: CODEPIN_ADMIN_SECRET=S... npx tsx scripts/testnet-day2.ts > ../docs/evidence/day2-testnet.json
 */
import { readFileSync } from "node:fs";
import { Address, Keypair, Networks, Operation, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { contractFn, ed25519Signer, randomNonce, signOzAuthEntry, signerScVal } from "../src/ozAuth.js";
import { Net, SimulationError, field, friendbot, invokeOp, simResources } from "../src/net.js";
import { liveDeployment } from "../src/deployments.js";

const W = new URL("../../target/wasm32v1-none/release/", import.meta.url);
const net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
const log: Record<string, unknown> = { started: new Date().toISOString(), network: Networks.TESTNET };
const say = (...a: unknown[]) => console.error("[day2]", ...a);

const admin = Keypair.fromSecret(process.env.CODEPIN_ADMIN_SECRET ?? "");
const relayer = Keypair.random();
const owner = Keypair.random();

const hex = (b: Buffer | Uint8Array) => Buffer.from(b).toString("hex");
const addr = (a: string) => Address.fromString(a).toScVal();
const i128 = (n: number) => nativeToScVal(BigInt(n), { type: "i128" });
const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const wasmExec = (h: string) => xdr.ScVal.scvVec([sym("Wasm"), xdr.ScVal.scvBytes(Buffer.from(h, "hex"))]);
const native = (v?: xdr.ScVal) => (v ? scValToNative(v) : undefined);
const json = (o: unknown) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));

async function upload(file: string): Promise<string> {
  const wasm = readFileSync(new URL(file, W));
  const { tx, sim } = await net.prepare(admin, Operation.uploadContractWasm({ wasm }), "record");
  const res = await net.send(tx);
  const h = hex(scValToNative(sim.result!.retval));
  say("upload", file, h, res.status, res.hash);
  return h;
}

async function deploy(wasmHash: string, ctor: xdr.ScVal[] = []): Promise<{ id: string; hash: string }> {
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
  return { id, hash: res.hash };
}

async function adminCall(contract: string, fn: string, args: xdr.ScVal[]) {
  const { res } = await net.invoke(admin, contract, fn, args);
  say("admin", fn, contract, res.status, res.hash);
  return res;
}

const ONLY = process.env.CODEPIN_ONLY; // e.g. "R5B" to run a single block
const run = (name: string) => !ONLY || ONLY.split(",").includes(name);

/** Raw ledger state of a fixture target: instance executable + Key::Last entry. */
async function targetState(id: string) {
  const c = Address.fromString(id).toScAddress();
  const key = (k: xdr.ScVal) =>
    xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: c, key: k, durability: field(xdr.ContractDataDurability, "persistent") }));
  const inst = key(xdr.ScVal.scvLedgerKeyContractInstance());
  const last = key(xdr.ScVal.scvVec([sym("Last")]));
  const r = await net.server.getLedgerEntries(inst, last);
  const out: Record<string, unknown> = { latest_ledger: r.latestLedger };
  for (const e of r.entries) {
    const isInst = e.key.toXDR("base64") === inst.toXDR("base64");
    const val = field(field(e.val, "contractData"), "val");
    if (isInst) {
      const ex = field(field(val, "instance"), "executable");
      // property-style ({type, wasmHash}) or method-style (switch(), wasmHash()) XDR
      const kind = ex.type?.name ?? ex.type ?? field(ex, "switch")?.name;
      const wasm = field(ex, "wasmHash");
      out.instance = {
        last_modified_ledger: e.lastModifiedLedgerSeq,
        executable: String(kind),
        executable_wasm: wasm ? hex(wasm.value ?? wasm) : null,
      };
    } else {
      out.last_entry = { last_modified_ledger: e.lastModifiedLedgerSeq, value: native(val) };
    }
  }
  if (!out.last_entry) out.last_entry = "absent";
  return out;
}

function simErr(e: unknown) {
  if (e instanceof SimulationError) return { simulation_error: e.message.slice(0, 600) };
  throw e;
}

async function main() {
  await friendbot(relayer.publicKey());
  log.keys = { admin: admin.publicKey(), relayer: relayer.publicKey(), owner_ed25519_pubkey_hex: hex(owner.rawPublicKey()) };

  // ---- setup
  const H1 = await upload("fx_target_v1.wasm");
  const H2 = await upload("fx_target_v2.wasm");
  const HM = await upload("fx_masquerade.wasm");
  // The published CI-built, attested guard if it is live; else this checkout's build.
  const dGuard = await liveDeployment(net, "guard");
  const HG = dGuard?.wasm ?? (await upload("codepin_guard.wasm"));
  const HA = await upload("fx_oz_account.wasm");
  const HV = await upload("fx_oz_ed25519_verifier.wasm");
  const verifier = await deploy(HV);
  const guard = dGuard ? { id: dGuard.id, hash: dGuard.wasm } : await deploy(HG);
  const signer = ed25519Signer(verifier.id, owner);
  const account = await deploy(HA, [
    xdr.ScVal.scvString("owner"),
    xdr.ScVal.scvVec([signerScVal(signer)]),
    xdr.ScVal.scvMap([]),
  ]);
  log.setup = { H: H1, H2, H_m: HM, H_guard: HG, H_oz_account: HA, H_oz_verifier: HV, verifier, guard, guard_source: dGuard ? "published CI-built deployment" : "local build", account };
  const ACC = account.id;

  const actArgs = [addr(ACC), i128(100)];
  const sign = async (inv: xdr.SorobanAuthorizedInvocation, ruleIds: number[]) => {
    const exp = (await net.latestLedger()) + 5000;
    return signOzAuthEntry({ account: ACC, invocation: inv, nonce: randomNonce(), expirationLedger: exp, networkPassphrase: Networks.TESTNET, ruleIds, signers: [signer] });
  };
  const guardedInv = (target: string) =>
    contractFn(guard.id, "call", [addr(ACC), addr(target), wasmExec(H1), sym("act"), xdr.ScVal.scvVec(actArgs)], [contractFn(target, "act", actArgs)]);
  const guardedOp = (target: string, entry: xdr.SorobanAuthorizationEntry) =>
    invokeOp(guard.id, "call", [addr(ACC), addr(target), wasmExec(H1), sym("act"), xdr.ScVal.scvVec(actArgs)], [entry]);

  // ---- R1: stale direct-auth signature
  if (run("R1")) {
    const t = await deploy(H1);
    const entry = await sign(contractFn(t.id, "act", actArgs), [0]);
    const pre = await net.prepare(relayer, invokeOp(t.id, "act", actArgs, [entry])); // prepared on H
    const up = await adminCall(t.id, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(H2, "hex"))]);
    const stale = await net.send(pre.tx); // a) submit the tx prepared before the upgrade
    let resim: unknown;
    try {
      const { tx, sim } = await net.prepare(relayer, invokeOp(t.id, "act", actArgs, [entry])); // b) re-simulate, SAME entry
      const r = await net.send(tx);
      resim = { sim_resources: simResources(sim), ...r, returnValue: native(r.returnValue) };
    } catch (e) {
      resim = simErr(e);
    }
    const last = native(await net.read(relayer, t.id, "last"));
    log.R1 = json({ target: t, entry_xdr: entry.toXDR("base64"), upgrade: up, a_prepared_before_upgrade: stale, b_resimulated_same_entry: resim, last_after: last });
    say("R1", JSON.stringify(log.R1).slice(0, 400));
  }

  // ---- R4(B) control: guarded call on unchanged target
  if (run("R4B")) {
    const t = await deploy(H1);
    const entry = await sign(guardedInv(t.id), [0, 0]);
    const { tx, sim } = await net.prepare(relayer, guardedOp(t.id, entry));
    const r = await net.send(tx);
    log.R4B_control = json({ target: t, sim_resources: simResources(sim), ...r, returnValue: native(r.returnValue) });
    say("R4B control", r.status, native(r.returnValue));
  }

  // ---- R4(B): guarded entry, target upgraded to H2 before submission
  if (run("R4B")) {
    const t = await deploy(H1);
    const entry = await sign(guardedInv(t.id), [0, 0]);
    const pre = await net.prepare(relayer, guardedOp(t.id, entry));
    const up = await adminCall(t.id, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(H2, "hex"))]);
    const r = await net.send(pre.tx);
    let resim: unknown;
    try { await net.prepare(relayer, guardedOp(t.id, entry)); resim = "UNEXPECTED: simulation succeeded"; } catch (e) { resim = simErr(e); }
    const last = native(await net.read(relayer, t.id, "last"));
    log.R4B = json({ target: t, upgrade: up, prepared_before_upgrade_submitted_after: r, resimulation: resim, last_after: last });
    say("R4B", r.status, r.resultCode, "last", last);
  }

  // ---- R5(B): target becomes V_m (masquerade) before submission
  if (run("R5B")) {
    const t = await deploy(H1);
    const entry = await sign(guardedInv(t.id), [0, 0]);
    const pre = await net.prepare(relayer, guardedOp(t.id, entry));
    const up = await adminCall(t.id, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(HM, "hex"))]);
    const pin = await adminCall(t.id, "set_pin", [xdr.ScVal.scvBytes(Buffer.from(H1, "hex"))]);
    // State immediately before submitting the R5 tx. version() is a constant
    // compiled into V_m's code (666), installed by the upgrade tx above.
    const before = {
      last: native(await net.read(relayer, t.id, "last")),
      version: native(await net.read(relayer, t.id, "version")),
      ledger_state: await targetState(t.id),
    };
    const r = await net.send(pre.tx);
    const after_ledger_state = await targetState(t.id);
    let resim: unknown;
    try { await net.prepare(relayer, guardedOp(t.id, entry)); resim = "UNEXPECTED: simulation succeeded"; } catch (e) { resim = simErr(e); }
    const last = native(await net.read(relayer, t.id, "last"));
    const version = native(await net.read(relayer, t.id, "version"));
    log.R5B = json({
      target: t, upgrade_to_vm: up, set_pin: pin,
      state_before_r5_tx: before,
      prepared_before_upgrade_submitted_after: r,
      state_after_r5_tx: { last, version, ledger_state: after_ledger_state },
      resimulation: resim,
    });
    say("R5B", r.status, r.resultCode, "last", last, "version", version);
  }

  log.finished = new Date().toISOString();
  console.log(JSON.stringify(log, null, 2));
}

main().catch((e) => {
  console.error(e);
  log.fatal = String(e?.stack ?? e);
  console.log(JSON.stringify(json(log), null, 2));
  process.exit(1);
});
