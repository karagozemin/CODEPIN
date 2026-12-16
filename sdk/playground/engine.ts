/**
 * CODEPIN playground engine (testnet). One instance = one isolated demo world:
 * fresh keys, a fresh OZ account, a fresh fx-router, fresh tokens. Nothing is
 * shared between visitors, so one visitor's "malicious upgrade" can't affect
 * another's.
 *
 * Scenario B (one-off authorization, e.g. a relayer-held or multisig-collected
 * signature): the owner signs the same swap twice, once stock and once through
 * the CODEPIN guard. The router is then replaced by malicious code. The relayer
 * submits both exactly as a real relayer would: the held transaction first,
 * then, if that fails, a re-simulation with the same signed entry.
 *
 * Scenario D (standing permission): a session key installed with the SDK
 * installer swaps on the pinned router, then is refused after the upgrade.
 *
 * TEST FIXTURES: fx-router has an UNAUTHENTICATED upgrade() so the demo can
 * play the attacker. Never deploy it for real use.
 */
import { readFileSync } from "node:fs";
import { Address, Keypair, Networks, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk";
import { FriendbotError, Net, SimulationError, friendbot, invokeOp } from "../src/net.js";
import { Ops, codesFromSim, type Attempt, type TxRecord } from "../src/ops.js";
import { contractFn, ed25519Signer, randomNonce, signOzAuthEntry, signerScVal, type OzExternalSigner } from "../src/ozAuth.js";
import { directCall, guardedCall, i128, sessionExecute } from "../src/calls.js";
import { checkSession, installSession, orphanTokenRules, planSessionRevoke, type PlannedCall } from "../src/session.js";
import { executableOf, fetchAccountSnapshot } from "../src/chain.js";
import { liveDeployment } from "../src/deployments.js";

const WASM_DIR = new URL("../../target/wasm32v1-none/release/", import.meta.url);
const wasm = (f: string) => readFileSync(new URL(f, WASM_DIR));

export const ERRORS: Record<number, string> = {
  1: "CODEPIN guard: target executable differs from the signed hash",
  4102: "CODEPIN pin: session keys may only call execute",
  4104: "CODEPIN pin: target not allowed",
  4105: "CODEPIN pin: function not allowed",
  4106: "CODEPIN pin: target executable not on the configured list",
  3000: "OZ account: rule not found (revoked)",
  3016: "OZ account: signer not on the rule",
  3002: "OZ account: no matching rule",
  3221: "OZ spending_limit: limit exceeded",
  3245: "OZ recipient_guard: recipient not allowed",
};

export interface Event {
  at: string;
  step: string;
  ok: boolean;
  summary: string;
  hash?: string;
  errorCodes?: number[];
  explain?: string[];
  /** Every transaction this step sent, in order. */
  txs?: TxRecord[];
}

interface Held {
  entry: xdr.SorobanAuthorizationEntry;
  op: xdr.Operation;
  tx?: Transaction;
}

const SWAP_IN = 100;
const MIN_OUT = 190;

export class Playground {
  readonly net = new Net("https://soroban-testnet.stellar.org", Networks.TESTNET);
  readonly payer = Keypair.random(); // pays fees, issues the demo tokens, plays the router's "admin"
  readonly ownerKp = Keypair.random();
  readonly sessionKp = Keypair.random();
  readonly txLog: TxRecord[] = [];
  private mark = 0;
  readonly ops = new Ops(this.net, this.payer, this.txLog);
  // Separate relayer keys for the two held transactions, so their sequence
  // numbers stay valid while the payer does other things in between.
  readonly relayers = { stock: Keypair.random(), guarded: Keypair.random() };
  events: Event[] = [];
  c: Record<string, string> = {};
  h: Record<string, string> = {};
  held: { stock?: Held; guarded?: Held } = {};
  /** Whether the guard and pin are the published CI-built deployments (else local builds). */
  deployed = { guard: false, pin: false };
  rules: { token?: number; session?: number } = {};
  owner!: OzExternalSigner;
  session!: OzExternalSigner;

  private ev(step: string, ok: boolean, summary: string, a?: Attempt, explain?: string[]) {
    const txs = this.txLog.slice(this.mark);
    this.mark = this.txLog.length;
    const e: Event = { at: new Date().toISOString(), step, ok, summary, hash: a?.hash, errorCodes: a?.errorCodes, explain, txs };
    if (a?.errorCodes?.length) e.explain = [...(explain ?? []), ...a.errorCodes.map((c) => `#${c}: ${ERRORS[c] ?? "contract error"}`)];
    this.events.push(e);
    return e;
  }

  async balances() {
    const read = async (t: string) => Number(scValToNative(await this.net.read(this.payer, t, "balance", [Address.fromString(this.c.account).toScVal()])));
    return { tIn: await read(this.c.tIn), tOut: await read(this.c.tOut) };
  }

  async routerCode(): Promise<"R1" | "R2" | string> {
    const h = ((await executableOf(this.net, this.c.router)) ?? "").replace(/^wasm:/, "");
    return h === this.h.r1 ? "R1" : h === this.h.r2 ? "R2" : h;
  }

  async state() {
    if (!this.c.account) return { ready: false, events: this.events };
    return {
      ready: true,
      contracts: this.c,
      wasm: this.h,
      balances: await this.balances(),
      router: await this.routerCode(),
      held: { stock: !!this.held.stock, guarded: !!this.held.guarded },
      session: this.rules,
      events: this.events,
    };
  }

  // ---------------------------------------------------------------- setup

  async setup() {
    try {
      // One at a time: friendbot rate-limits bursts from one IP.
      for (const k of [this.payer, this.relayers.stock, this.relayers.guarded]) await friendbot(k.publicKey());
    } catch (e) {
      if (!(e instanceof FriendbotError)) throw e;
      this.ev("funding", false,
        `Could not fund the testnet keys: ${e.message}. Nothing was created on chain. ` +
        `Wait a minute and press "Create testnet world" again, or open the recorded run.`);
      return;
    }
    const o = this.ops;
    this.h = {
      account: await o.uploadIfMissing(wasm("fx_oz_account.wasm")),
      verifier: await o.uploadIfMissing(wasm("fx_oz_ed25519_verifier.wasm")),
      rg: await o.uploadIfMissing(wasm("fx_oz_recipient_guard_policy.wasm")),
      sl: await o.uploadIfMissing(wasm("fx_oz_spending_limit_policy.wasm")),
      r1: await o.uploadIfMissing(wasm("fx_router_v1.wasm")),
      r2: await o.uploadIfMissing(wasm("fx_router_v2.wasm")),
    };
    // Guard and pin: the published CI-built, attested deployments (deployments/testnet.json)
    // when they are live on chain; otherwise deploy this checkout's local build.
    const dGuard = await liveDeployment(this.net, "guard");
    const dPin = await liveDeployment(this.net, "pin");
    this.h.guard = dGuard?.wasm ?? (await o.uploadIfMissing(wasm("codepin_guard.wasm")));
    this.h.pin = dPin?.wasm ?? (await o.uploadIfMissing(wasm("codepin_pin.wasm")));
    this.deployed = { guard: !!dGuard, pin: !!dPin };
    const verifier = await o.deploy(this.h.verifier, [], "deploy OZ ed25519 verifier");
    this.owner = ed25519Signer(verifier, this.ownerKp);
    this.session = ed25519Signer(verifier, this.sessionKp);
    this.c = {
      verifier,
      guard: dGuard?.id ?? (await o.deploy(this.h.guard, [], "deploy CODEPIN guard (local build)")),
      pin: dPin?.id ?? (await o.deploy(this.h.pin, [], "deploy CODEPIN pin policy (local build)")),
      rg: await o.deploy(this.h.rg, [], "deploy OZ recipient_guard policy"),
      sl: await o.deploy(this.h.sl, [], "deploy OZ spending_limit policy"),
      router: await o.deploy(this.h.r1, [], "deploy fx-router (R1)"),
      account: await o.deploy(this.h.account, [xdr.ScVal.scvString("owner"), xdr.ScVal.scvVec([signerScVal(this.owner)]), xdr.ScVal.scvMap([])], "deploy OZ smart account (owner key)"),
    };
    const tag = Math.random().toString(36).slice(2, 6).toUpperCase();
    this.c.tIn = await o.sac(`IN${tag}`);
    this.c.tOut = await o.sac(`OUT${tag}`);
    await o.sourceCall(this.c.tIn, "mint", [Address.fromString(this.c.account).toScVal(), i128(1000)], "mint 1000 IN to the account");
    await o.sourceCall(this.c.tOut, "mint", [Address.fromString(this.c.router).toScVal(), i128(10000)], "mint 10000 OUT to the router");
    const src = (k: "guard" | "pin") => (this.deployed[k] ? `published CI-built ${k} ${short(this.c[k])}` : `${k} from your local build`);
    this.ev("setup", true, `Fresh OZ account ${short(this.c.account)} with 1000 IN; router ${short(this.c.router)} on R1 (swap pays 2× input, checks min_out). Uses the ${src("guard")} and the ${src("pin")}.`);
  }

  private async sign(signer: OzExternalSigner, inv: xdr.SorobanAuthorizedInvocation, ruleIds: number[]) {
    return signOzAuthEntry({
      account: this.c.account,
      invocation: inv,
      nonce: randomNonce(),
      expirationLedger: (await this.net.latestLedger()) + 5000,
      networkPassphrase: this.net.passphrase,
      ruleIds,
      signers: [signer],
    });
  }

  private swapArgs(n = SWAP_IN, minOut = MIN_OUT) {
    const a = (s: string) => Address.fromString(s).toScVal();
    return [a(this.c.account), a(this.c.tIn), a(this.c.tOut), i128(n), i128(minOut)];
  }

  // ---------------------------------------------------------------- scenario B

  /** Owner signs the same swap twice (stock, guarded); the relayer prepares and holds both. */
  async signBoth() {
    const transfers = [{ token: this.c.tIn, to: this.c.router, amount: SWAP_IN }];
    const stock = directCall({ account: this.c.account, target: this.c.router, fn: "swap", args: this.swapArgs(), transfers });
    const guarded = guardedCall({ guard: this.c.guard, account: this.c.account, target: this.c.router, expectedWasm: this.h.r1, fn: "swap", args: this.swapArgs(), transfers });
    const sEntry = await this.sign(this.owner, stock.invocation, Array(stock.contexts).fill(0));
    const gEntry = await this.sign(this.owner, guarded.invocation, Array(guarded.contexts).fill(0));
    const sOp = invokeOp(stock.contract, stock.fn, stock.args, [sEntry]);
    const gOp = invokeOp(guarded.contract, guarded.fn, guarded.args, [gEntry]);
    this.held = {
      stock: { entry: sEntry, op: sOp, tx: (await this.net.prepare(this.relayers.stock, sOp)).tx },
      guarded: { entry: gEntry, op: gOp, tx: (await this.net.prepare(this.relayers.guarded, gOp)).tx },
    };
    this.ev("sign", true, `Owner signed swap(${SWAP_IN} IN, min_out ${MIN_OUT}) twice while the router runs R1: a stock entry, and a guarded entry pinned to R1 (${this.h.r1.slice(0, 8)}…). The relayer holds both.`);
  }

  async upgradeRouter(to: "R1" | "R2" = "R2") {
    const a = await this.ops.sourceCall(this.c.router, "upgrade", [xdr.ScVal.scvBytes(Buffer.from(to === "R2" ? this.h.r2 : this.h.r1, "hex"))], `router.upgrade(${to})`);
    this.ev("upgrade", a.ok, to === "R2" ? "Router replaced with malicious R2: same interface, ignores min_out, keeps the input." : "Router restored to R1.", a);
  }

  /** Relayer: submit the held tx; if it fails, re-simulate with the SAME signed entry and submit. */
  async submit(which: "stock" | "guarded") {
    const h = this.held[which];
    if (!h) throw new Error(`no held ${which} entry`);
    const before = await this.balances();
    const relayer = new Ops(this.net, this.relayers[which], this.txLog);
    const first = await relayer.submit(h.tx!, undefined, "relayer submits the held tx (prepared before the upgrade)");
    let final = first;
    const steps: string[] = [
      `held tx (prepared before the upgrade): ${first.status}${first.resultCode ? ` ${first.resultCode}` : ""}${first.errorCodes.length ? ` (#${first.errorCodes.join(", #")})` : ""}${first.hash ? ` tx ${first.hash}` : ""}`,
    ];
    if (!first.ok) {
      try {
        const { tx } = await this.net.prepare(this.relayers[which], h.op);
        final = await relayer.submit(tx, undefined, "relayer re-simulates with the same signed entry and submits");
        steps.push(`re-simulated with the same signed entry: ${final.status}`);
      } catch (e) {
        if (!(e instanceof SimulationError)) throw e;
        final = { ok: false, stage: "simulation", errorCodes: codesFromSim(e) };
        steps.push(`re-simulation rejected${final.errorCodes.length ? ` (#${final.errorCodes.join(", #")})` : ""}`);
      }
    }
    delete this.held[which];
    const after = await this.balances();
    const delta = `IN ${before.tIn}→${after.tIn}, OUT ${before.tOut}→${after.tOut}`;
    const label = which === "stock" ? "Stock signature" : "CODEPIN-guarded signature";
    const summary = final.ok ? `${label} accepted. ${delta}.` : `${label} rejected; no tokens moved (network fees are still charged). ${delta}.`;
    return this.ev(`submit-${which}`, final.ok, summary, final, steps);
  }

  // ---------------------------------------------------------------- scenario D

  async installSession() {
    const submit = async (c: PlannedCall) => {
      const entry = await this.sign(this.owner, contractFn(c.contract, c.fn, c.args), [0]);
      const a = await this.ops.attempt(c.contract, c.fn, c.args, [entry], "enforce", `owner: add_context_rule (${c.label})`);
      if (!a.ok) throw new Error(`${c.label}: #${a.errorCodes.join(", #")}`);
      return { ruleId: Number((a.returnValue as any)?.id), detail: a };
    };
    const r = await installSession(
      {
        account: this.c.account,
        pin: this.c.pin,
        session: this.session,
        targets: [{ contract: this.c.router, wasmHashes: [this.h.r1], fns: ["swap"] }],
        tokenRules: [{ token: this.c.tIn, recipientGuard: this.c.rg, spendingLimit: { policy: this.c.sl, limit: 300n, periodLedgers: 17280 } }],
      },
      submit,
    );
    this.rules = { token: r.tokenRules[0], session: r.sessionRule };
    this.ev("session-install", true, `Owner installed a session key: may swap on the router only while it runs R1; IN spending limit 300; IN transfers only to the router (rules ${r.tokenRules[0]}, ${r.sessionRule}).`);
  }

  /** The checker trusts policies by Wasm hash: give it the builds this world uses. */
  private checkOpts() {
    return { pinWasm: [this.h.pin], recipientGuardWasm: [this.h.rg], spendingLimitWasm: [this.h.sl] };
  }

  async check() {
    const snap = await fetchAccountSnapshot(this.net, this.payer, this.c.account, [this.h.pin], [this.h.rg], [this.h.sl]);
    const res = checkSession(snap, this.checkOpts());
    this.ev("check", res.ok, `codepin check: ${res.verdict}`, undefined, [
      ...res.tokenRules.map((t) => `token rule ${t.ruleId}: ${t.spendingLimit ? `spending limit ${t.spendingLimit.limit} per ${t.spendingLimit.periodLedgers} ledgers` : "no recognised spending limit"}`),
      ...[...res.findings, ...res.gaps, ...res.warnings].map((x) => `${x.code}: ${x.message}`),
    ]);
    return res;
  }

  async sessionSwap(n = SWAP_IN) {
    const c = sessionExecute({ account: this.c.account, target: this.c.router, fn: "swap", args: this.swapArgs(n, 2 * n - 10), transfers: [{ token: this.c.tIn, to: this.c.router, amount: n }] });
    const entry = await this.sign(this.session, c.invocation, [this.rules.session!, this.rules.token!]);
    const before = await this.balances();
    const a = await this.ops.attempt(c.contract, c.fn, c.args, [entry], "enforce", "session key: execute(router, swap)");
    const after = await this.balances();
    return this.ev("session-swap", a.ok, `Session key swap ${n}: ${a.ok ? "accepted" : "rejected"}. IN ${before.tIn}→${after.tIn}, OUT ${before.tOut}→${after.tOut}.`, a);
  }

  /** Owner revokes the session key with planSessionRevoke: the session rule, then its token rules. */
  async revokeSession() {
    if (this.rules.session === undefined) throw new Error("no session key installed");
    const calls = planSessionRevoke(this.c.account, this.rules.session, this.rules.token === undefined ? [] : [this.rules.token]);
    for (const c of calls) {
      const entry = await this.sign(this.owner, contractFn(c.contract, c.fn, c.args), [0]);
      const a = await this.ops.attempt(c.contract, c.fn, c.args, [entry], "enforce", `owner: ${c.label}`);
      if (!a.ok) throw new Error(`${c.label}: #${a.errorCodes.join(", #")}`);
    }
    const removed = calls.map((c) => c.label.replace(/^remove /, "")).join(", ");
    this.rules = {};
    return this.ev("session-revoke", true, `Owner revoked the session key (${removed}).`);
  }

  /** Owner removes one rule by id (used for the partial-revocation control). */
  async ownerRemoveRule(id: number, label: string) {
    const args = [xdr.ScVal.scvU32(id)];
    const entry = await this.sign(this.owner, contractFn(this.c.account, "remove_context_rule", args), [0]);
    return this.ops.attempt(this.c.account, "remove_context_rule", args, [entry], "enforce", `owner: ${label}`);
  }

  /** The session key signs one call naming `ruleIds`, and the call is simulated and, if valid, sent. */
  async sessionTry(label: string, contract: string, fn: string, args: xdr.ScVal[], ruleIds: number[], inv?: xdr.SorobanAuthorizedInvocation) {
    const entry = await this.sign(this.session, inv ?? contractFn(contract, fn, args), ruleIds);
    return this.ops.attempt(contract, fn, args, [entry], "enforce", `session key: ${label}`);
  }

  /** Session rules, session keys and orphan token rules as read from the ledger now. */
  async sessionView(formerKeys: string[] = []) {
    const snap = await fetchAccountSnapshot(this.net, this.payer, this.c.account, [this.h.pin], [this.h.rg], [this.h.sl]);
    const res = checkSession(snap, this.checkOpts());
    return { snapshot: snap, check: res, orphans: orphanTokenRules(snap, formerKeys, this.checkOpts()) };
  }

  async sessionSteal() {
    const a = (s: string) => Address.fromString(s).toScVal();
    const args = [a(this.c.account), a(this.payer.publicKey()), i128(50)];
    const entry = await this.sign(this.session, contractFn(this.c.tIn, "transfer", args), [this.rules.token!]);
    const r = await this.ops.attempt(this.c.tIn, "transfer", args, [entry], "enforce", "session key: IN.transfer to a non-router address");
    return this.ev("session-steal", r.ok, `Session key tries a direct IN transfer to another address: ${r.ok ? "ACCEPTED" : "rejected"}.`, r);
  }
}

function short(s: string) {
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}
